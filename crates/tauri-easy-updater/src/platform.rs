use crate::types::{ArtifactInfo, InstallerFormat, PlatformInfo, PlatformSummary, UpdateManifest};

/// Normalized OS name used in manifest platform keys (`windows`, `darwin`, `linux`).
pub fn current_os() -> &'static str {
    match std::env::consts::OS {
        "windows" => "windows",
        "macos" => "darwin",
        "linux" => "linux",
        other => other,
    }
}

/// Normalized architecture name (`x86_64`, `aarch64`, etc.).
pub fn current_arch() -> &'static str {
    std::env::consts::ARCH
}

/// Returns the canonical platform identifier for the current host, e.g. `darwin-aarch64`.
pub fn current_platform_key() -> String {
    format!("{}-{}", current_os(), current_arch())
}

/// Returns the default priority-ordered list of supported installer formats for an OS.
pub fn supported_formats_for_os(os: &str) -> Vec<InstallerFormat> {
    match os {
        "windows" => vec![InstallerFormat::Nsis, InstallerFormat::Msi],
        "darwin" => vec![InstallerFormat::Dmg, InstallerFormat::Pkg],
        "linux" => vec![
            InstallerFormat::AppImage,
            InstallerFormat::Deb,
            InstallerFormat::Rpm,
        ],
        _ => Vec::new(),
    }
}

/// Returns a complete summary of the current platform.
pub fn current_platform_summary() -> PlatformSummary {
    let os = current_os().to_string();
    let arch = current_arch().to_string();
    let key = format!("{os}-{arch}");
    let supported_formats = supported_formats_for_os(&os);
    PlatformSummary {
        os,
        arch,
        key,
        supported_formats,
    }
}

/// Resolves the best matching `PlatformInfo` from a manifest for the given platform key,
/// including `darwin-universal` fallback on macOS.
pub fn select_platform<'a>(
    manifest: &'a UpdateManifest,
    platform_key: &str,
) -> Option<(&'a str, &'a PlatformInfo)> {
    if let Some((k, v)) = manifest.platforms.get_key_value(platform_key) {
        return Some((k.as_str(), v));
    }

    if platform_key.starts_with("darwin-") {
        if let Some((k, v)) = manifest.platforms.get_key_value("darwin-universal") {
            return Some((k.as_str(), v));
        }
    }

    None
}

/// Resolves the primary artifact and full artifact list from a `PlatformInfo`,
/// respecting `preferred_format` when multiple bundle formats are present.
pub fn resolve_artifacts(
    platform_info: &PlatformInfo,
    preferred_format: Option<InstallerFormat>,
) -> (ArtifactInfo, Vec<ArtifactInfo>) {
    let mut all: Vec<ArtifactInfo> = platform_info
        .artifacts
        .iter()
        .map(|a| ArtifactInfo {
            format: Some(a.format),
            url: a.url.clone(),
            sha256: a.sha256.clone(),
            size: a.size,
            signature: a.signature.clone(),
        })
        .collect();

    let primary_default = ArtifactInfo {
        format: platform_info
            .format
            .or_else(|| InstallerFormat::from_filename(&platform_info.url)),
        url: platform_info.url.clone(),
        sha256: platform_info.sha256.clone(),
        size: platform_info.size,
        signature: platform_info.signature.clone(),
    };

    if all.is_empty() {
        all.push(primary_default.clone());
    } else if !all.iter().any(|a| a.url == primary_default.url) {
        all.insert(0, primary_default.clone());
    }

    let selected = if let Some(pref) = preferred_format {
        all.iter()
            .find(|a| a.format == Some(pref))
            .cloned()
            .unwrap_or(primary_default)
    } else {
        primary_default
    };

    (selected, all)
}

/// Matches GitHub Release asset filenames for a target platform key and optional preferred format.
pub fn match_github_asset<T, F>(
    assets: &[T],
    platform_key: &str,
    preferred_format: Option<InstallerFormat>,
    get_name: F,
) -> Option<usize>
where
    F: Fn(&T) -> &str,
{
    let platform = platform_key.to_ascii_lowercase();
    let (os, arch) = platform.split_once('-')?;

    let mut candidates: Vec<(usize, InstallerFormat, u8)> = Vec::new();

    for (idx, asset) in assets.iter().enumerate() {
        let name = get_name(asset).to_ascii_lowercase();
        let Some(fmt) = InstallerFormat::from_filename(&name) else {
            continue;
        };

        let os_ok = match os {
            "windows" => matches!(fmt, InstallerFormat::Nsis | InstallerFormat::Msi),
            "darwin" => matches!(fmt, InstallerFormat::Dmg | InstallerFormat::Pkg),
            "linux" => matches!(
                fmt,
                InstallerFormat::AppImage | InstallerFormat::Deb | InstallerFormat::Rpm
            ),
            _ => false,
        };
        if !os_ok {
            continue;
        }

        let is_arm = name.contains("arm64") || name.contains("aarch64");
        let is_x64 = name.contains("x86_64") || name.contains("x64") || name.contains("amd64");
        let is_universal = name.contains("universal");

        let arch_score: Option<u8> = match arch {
            "aarch64" => {
                if is_arm {
                    Some(3)
                } else if is_universal && os == "darwin" {
                    Some(2)
                } else {
                    None
                }
            }
            "x86_64" => {
                if is_x64 {
                    Some(3)
                } else if is_universal && os == "darwin" {
                    Some(2)
                } else if !is_arm {
                    // Untyped x86_64 installer name (common on Windows/macOS).
                    Some(1)
                } else {
                    None
                }
            }
            _ => None,
        };

        if let Some(score) = arch_score {
            let format_bonus = if Some(fmt) == preferred_format { 10 } else { 0 };
            candidates.push((idx, fmt, score + format_bonus));
        }
    }

    let default_priority = supported_formats_for_os(os);
    candidates.sort_by(|a, b| {
        b.2.cmp(&a.2).then_with(|| {
            let pa = default_priority
                .iter()
                .position(|f| *f == a.1)
                .unwrap_or(usize::MAX);
            let pb = default_priority
                .iter()
                .position(|f| *f == b.1)
                .unwrap_or(usize::MAX);
            pa.cmp(&pb)
        })
    });

    candidates.first().map(|c| c.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::ManifestArtifact;
    use std::collections::HashMap;

    #[test]
    fn darwin_universal_fallback_works() {
        let mut platforms = HashMap::new();
        platforms.insert(
            "darwin-universal".to_string(),
            PlatformInfo {
                url: "https://example.com/App_universal.dmg".into(),
                sha256: None,
                size: None,
                format: Some(InstallerFormat::Dmg),
                signature: None,
                artifacts: vec![],
            },
        );
        let manifest = UpdateManifest {
            schema_version: 2,
            version: "1.2.0".into(),
            channel: Default::default(),
            pub_date: "".into(),
            notes: "".into(),
            mandatory: false,
            min_version: None,
            signature: None,
            platforms,
        };

        let (key, info) = select_platform(&manifest, "darwin-aarch64").unwrap();
        assert_eq!(key, "darwin-universal");
        assert!(info.url.ends_with(".dmg"));
    }

    #[test]
    fn preferred_format_selects_matching_artifact() {
        let info = PlatformInfo {
            url: "https://example.com/app.exe".into(),
            sha256: Some("a".repeat(64)),
            size: Some(100),
            format: Some(InstallerFormat::Nsis),
            signature: None,
            artifacts: vec![
                ManifestArtifact {
                    format: InstallerFormat::Nsis,
                    url: "https://example.com/app.exe".into(),
                    sha256: Some("a".repeat(64)),
                    size: Some(100),
                    signature: None,
                },
                ManifestArtifact {
                    format: InstallerFormat::Msi,
                    url: "https://example.com/app.msi".into(),
                    sha256: Some("b".repeat(64)),
                    size: Some(200),
                    signature: None,
                },
            ],
        };

        let (selected, all) = resolve_artifacts(&info, Some(InstallerFormat::Msi));
        assert_eq!(all.len(), 2);
        assert_eq!(selected.format, Some(InstallerFormat::Msi));
        assert!(selected.url.ends_with(".msi"));
    }

    #[test]
    fn github_asset_matcher_handles_multi_arch_and_formats() {
        let assets = vec![
            "MyApp_1.0.0_x64-setup.exe",
            "MyApp_1.0.0_x64_en-US.msi",
            "MyApp_1.0.0_arm64-setup.exe",
            "MyApp_1.0.0_aarch64.dmg",
            "MyApp_1.0.0_x64.dmg",
            "MyApp_1.0.0_amd64.AppImage",
            "MyApp_1.0.0_amd64.deb",
            "MyApp_1.0.0_aarch64.rpm",
        ];

        assert_eq!(
            match_github_asset(&assets, "windows-x86_64", None, |s| s),
            Some(0)
        );
        assert_eq!(
            match_github_asset(&assets, "windows-x86_64", Some(InstallerFormat::Msi), |s| s),
            Some(1)
        );
        assert_eq!(
            match_github_asset(&assets, "windows-aarch64", None, |s| s),
            Some(2)
        );
        assert_eq!(
            match_github_asset(&assets, "darwin-aarch64", None, |s| s),
            Some(3)
        );
        assert_eq!(
            match_github_asset(&assets, "darwin-x86_64", None, |s| s),
            Some(4)
        );
        assert_eq!(
            match_github_asset(&assets, "linux-x86_64", None, |s| s),
            Some(5)
        );
        assert_eq!(
            match_github_asset(&assets, "linux-x86_64", Some(InstallerFormat::Deb), |s| s),
            Some(6)
        );
        assert_eq!(
            match_github_asset(&assets, "linux-aarch64", None, |s| s),
            Some(7)
        );
    }
}
