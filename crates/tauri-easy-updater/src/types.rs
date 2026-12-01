use std::collections::HashMap;

use serde::{Deserialize, Serialize};

/// Supported release channels.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    #[default]
    Stable,
    Beta,
    Alpha,
    #[serde(untagged)]
    Custom(String),
}

impl UpdateChannel {
    pub fn as_str(&self) -> &str {
        match self {
            Self::Stable => "stable",
            Self::Beta => "beta",
            Self::Alpha => "alpha",
            Self::Custom(s) => s.as_str(),
        }
    }

    pub fn is_prerelease_channel(&self) -> bool {
        !matches!(self, Self::Stable)
    }
}

/// Supported native installer / package formats.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InstallerFormat {
    Nsis,
    Msi,
    Dmg,
    Pkg,
    AppImage,
    Deb,
    Rpm,
}

impl InstallerFormat {
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Nsis => "exe",
            Self::Msi => "msi",
            Self::Dmg => "dmg",
            Self::Pkg => "pkg",
            Self::AppImage => "AppImage",
            Self::Deb => "deb",
            Self::Rpm => "rpm",
        }
    }

    pub fn from_filename(filename: &str) -> Option<Self> {
        let lower = filename.to_ascii_lowercase();
        if lower.ends_with(".exe") {
            Some(Self::Nsis)
        } else if lower.ends_with(".msi") {
            Some(Self::Msi)
        } else if lower.ends_with(".dmg") {
            Some(Self::Dmg)
        } else if lower.ends_with(".pkg") {
            Some(Self::Pkg)
        } else if lower.ends_with(".appimage") {
            Some(Self::AppImage)
        } else if lower.ends_with(".deb") {
            Some(Self::Deb)
        } else if lower.ends_with(".rpm") {
            Some(Self::Rpm)
        } else {
            None
        }
    }
}

/// Individual installer artifact entry inside a platform section (Manifest v2).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ManifestArtifact {
    pub format: InstallerFormat,
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
}

/// Platform entry in `UpdateManifest`. Backwards-compatible with Manifest v1 (`{ "url": "..." }`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlatformInfo {
    pub url: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub format: Option<InstallerFormat>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub artifacts: Vec<ManifestArtifact>,
}

fn default_schema_version() -> u32 {
    1
}

/// Update manifest supporting both v1 (legacy) and v2 (hardened) schemas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateManifest {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    pub version: String,
    #[serde(default)]
    pub channel: UpdateChannel,
    #[serde(default)]
    pub pub_date: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub mandatory: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub signature: Option<String>,
    #[serde(default)]
    pub platforms: HashMap<String, PlatformInfo>,
}

/// Artifact metadata returned to the frontend (camelCase IPC contract).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtifactInfo {
    pub format: Option<InstallerFormat>,
    pub url: String,
    pub sha256: Option<String>,
    pub size: Option<u64>,
    pub signature: Option<String>,
}

/// Update check result returned to the frontend (camelCase IPC contract).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub has_update: bool,
    pub current_version: String,
    pub latest_version: String,
    pub channel: UpdateChannel,
    pub mandatory: bool,
    pub min_version: Option<String>,
    pub platform: String,
    pub download_url: Option<String>,
    pub sha256: Option<String>,
    pub size: Option<u64>,
    pub format: Option<InstallerFormat>,
    pub signature: Option<String>,
    pub verified_manifest: bool,
    pub artifacts: Vec<ArtifactInfo>,
    pub release_notes: String,
    pub pub_date: String,
}

/// Parameters accepted by the `check_update` IPC command.
/// All fields are optional when configured on the Rust side via `Builder`.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckUpdateParams {
    #[serde(default)]
    pub current_version: Option<String>,
    #[serde(default)]
    pub manifest_url: Option<String>,
    #[serde(default)]
    pub github_owner: Option<String>,
    #[serde(default)]
    pub github_repo: Option<String>,
    #[serde(default)]
    pub manifest_asset_name: Option<String>,
    #[serde(default)]
    pub fallback_to_release_api: Option<bool>,
    #[serde(default)]
    pub s3_bucket_url: Option<String>,
    #[serde(default)]
    pub s3_manifest_path: Option<String>,
    #[serde(default)]
    pub headers: Option<HashMap<String, String>>,
    #[serde(default)]
    pub channel: Option<UpdateChannel>,
    #[serde(default)]
    pub preferred_format: Option<InstallerFormat>,
}

/// Parameters accepted by `download_update`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadParams {
    pub url: String,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default)]
    pub platform: Option<String>,
    #[serde(default)]
    pub sha256: Option<String>,
    #[serde(default)]
    pub expected_size: Option<u64>,
    #[serde(default)]
    pub signature: Option<String>,
    #[serde(default)]
    pub format: Option<InstallerFormat>,
    #[serde(default)]
    pub download_id: Option<String>,
}

/// Event emitted on `easy-updater://download-progress`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub download_id: String,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
    pub stage: DownloadStage,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadStage {
    Started,
    Downloading,
    Verifying,
    Completed,
    Cancelled,
    Failed,
}

/// Result returned when `download_update` completes and passes all integrity checks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    pub download_id: String,
    pub file_name: String,
    pub sha256: String,
    pub size: u64,
    pub format: InstallerFormat,
    pub verified_signature: bool,
}

/// Platform capabilities returned by `get_platform`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformSummary {
    pub os: String,
    pub arch: String,
    pub key: String,
    pub supported_formats: Vec<InstallerFormat>,
}
