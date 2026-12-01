use std::collections::HashMap;

use serde::Deserialize;

use crate::error::{UpdaterError, UpdaterResult};
use crate::network::NetworkClient;
use crate::platform::{current_platform_key, match_github_asset};
use crate::providers::parse_and_verify_manifest;
use crate::security::{validate_asset_filename, validate_github_ident};
use crate::types::{InstallerFormat, PlatformInfo, UpdateChannel, UpdateManifest};

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    url: String,
    browser_download_url: String,
    #[serde(default)]
    size: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

pub struct GitHubFetchOptions<'a> {
    pub owner: &'a str,
    pub repo: &'a str,
    pub manifest_asset_name: &'a str,
    pub manifest_url_override: Option<&'a str>,
    pub fallback_to_release_api: bool,
    pub channel: &'a UpdateChannel,
    pub preferred_format: Option<InstallerFormat>,
    pub token: Option<&'a str>,
    /// Override base URLs for unit/integration testing.
    pub web_base_url: Option<&'a str>,
    pub api_base_url: Option<&'a str>,
}

/// Fetches an update manifest from GitHub Releases (supporting public and private repositories,
/// release channels, `Option<String>` release metadata, and optional Releases API fallback).
pub async fn fetch_manifest_from_github(
    network: &NetworkClient,
    opts: &GitHubFetchOptions<'_>,
) -> UpdaterResult<(UpdateManifest, bool)> {
    validate_github_ident(opts.owner, "owner")?;
    validate_github_ident(opts.repo, "repo")?;
    validate_asset_filename(opts.manifest_asset_name)?;

    let policy = network.policy();
    let web_base = opts
        .web_base_url
        .unwrap_or("https://github.com")
        .trim_end_matches('/');
    let api_base = opts
        .api_base_url
        .unwrap_or("https://api.github.com")
        .trim_end_matches('/');

    // 1. For public stable releases without private token, try the direct latest/download URL first
    //    (does not consume GitHub REST API rate limits).
    if opts.token.is_none() && !opts.channel.is_prerelease_channel() {
        let direct_url = opts
            .manifest_url_override
            .filter(|s| !s.trim().is_empty())
            .map(ToString::to_string)
            .unwrap_or_else(|| {
                format!(
                    "{web_base}/{}/{}/releases/latest/download/{}",
                    opts.owner, opts.repo, opts.manifest_asset_name
                )
            });

        match network
            .get_bounded_bytes(&direct_url, None, None, policy.max_manifest_bytes)
            .await
        {
            Ok((status, bytes, _)) if status.is_success() => {
                return parse_and_verify_manifest(&bytes, policy.public_key);
            }
            Ok((status, _, _)) => {
                if !opts.fallback_to_release_api || status.as_u16() != 404 {
                    return Err(UpdaterError::NetworkError(format!(
                        "GitHub manifest request failed with HTTP {status}"
                    )));
                }
            }
            Err(err) => {
                // Propagate explicit security violations immediately; never silently fall back.
                if is_security_error(&err) || !opts.fallback_to_release_api {
                    return Err(err);
                }
            }
        }
    }

    // 2. Query GitHub Releases API (supports private repos via Bearer token and prerelease channels).
    let mut api_headers = HashMap::new();
    api_headers.insert(
        "Accept".to_string(),
        "application/vnd.github+json".to_string(),
    );
    api_headers.insert("X-GitHub-Api-Version".to_string(), "2022-11-28".to_string());

    let release = if opts.channel.is_prerelease_channel() {
        let list_url = format!(
            "{api_base}/repos/{}/{}/releases?per_page=20",
            opts.owner, opts.repo
        );
        let (status, bytes, _) = network
            .get_bounded_bytes(
                &list_url,
                Some(&api_headers),
                opts.token,
                policy.max_manifest_bytes,
            )
            .await?;
        if !status.is_success() {
            return Err(UpdaterError::NetworkError(format!(
                "GitHub Releases API returned HTTP {status}"
            )));
        }
        let releases: Vec<GitHubRelease> = serde_json::from_slice(&bytes).map_err(|e| {
            UpdaterError::InvalidManifest(format!("Invalid GitHub releases JSON: {e}"))
        })?;

        select_release_for_channel(releases, opts.channel).ok_or_else(|| {
            UpdaterError::InvalidManifest(format!(
                "No matching release found for channel '{}'",
                opts.channel.as_str()
            ))
        })?
    } else {
        let latest_url = format!(
            "{api_base}/repos/{}/{}/releases/latest",
            opts.owner, opts.repo
        );
        let (status, bytes, _) = network
            .get_bounded_bytes(
                &latest_url,
                Some(&api_headers),
                opts.token,
                policy.max_manifest_bytes,
            )
            .await?;
        if !status.is_success() {
            return Err(UpdaterError::NetworkError(format!(
                "GitHub Releases API returned HTTP {status}"
            )));
        }
        serde_json::from_slice(&bytes).map_err(|e| {
            UpdaterError::InvalidManifest(format!("Invalid GitHub release JSON: {e}"))
        })?
    };

    // 3. If the release contains the manifest asset, download & verify it (works for private repos too!).
    if let Some(manifest_asset) = release
        .assets
        .iter()
        .find(|a| a.name == opts.manifest_asset_name)
    {
        let (asset_url, asset_headers, token_to_use) = if opts.token.is_some() {
            let mut h = HashMap::new();
            h.insert("Accept".to_string(), "application/octet-stream".to_string());
            (manifest_asset.url.as_str(), Some(h), opts.token)
        } else {
            (manifest_asset.browser_download_url.as_str(), None, None)
        };

        let (status, bytes, _) = network
            .get_bounded_bytes(
                asset_url,
                asset_headers.as_ref(),
                token_to_use,
                policy.max_manifest_bytes,
            )
            .await?;

        if status.is_success() {
            return parse_and_verify_manifest(&bytes, policy.public_key);
        }
        if !opts.fallback_to_release_api {
            return Err(UpdaterError::NetworkError(format!(
                "Failed to fetch GitHub manifest asset: HTTP {status}"
            )));
        }
    } else if !opts.fallback_to_release_api {
        return Err(UpdaterError::InvalidManifest(format!(
            "Manifest asset '{}' not found in release '{}'",
            opts.manifest_asset_name, release.tag_name
        )));
    }

    // 4. Synthesize manifest from release assets — refused when Ed25519 signature verification is enabled
    //    so an attacker cannot downgrade a signed setup to unsigned API metadata.
    if policy.public_key.is_some() {
        return Err(UpdaterError::InvalidSignature(
            "Cannot fall back to unsigned GitHub Releases API when a public key is configured"
                .into(),
        ));
    }

    let platform_key = current_platform_key();
    let mut platforms = HashMap::new();

    if let Some(idx) =
        match_github_asset(&release.assets, &platform_key, opts.preferred_format, |a| {
            a.name.as_str()
        })
    {
        let asset = &release.assets[idx];
        platforms.insert(
            platform_key,
            PlatformInfo {
                url: asset.browser_download_url.clone(),
                sha256: None,
                size: asset.size,
                format: InstallerFormat::from_filename(&asset.name),
                signature: None,
                artifacts: Vec::new(),
            },
        );
    }

    Ok((
        UpdateManifest {
            schema_version: 1,
            version: release.tag_name,
            channel: opts.channel.clone(),
            pub_date: release.published_at.unwrap_or_default(),
            notes: release.body.unwrap_or_default(),
            mandatory: false,
            min_version: None,
            signature: None,
            platforms,
        },
        false,
    ))
}

fn select_release_for_channel(
    releases: Vec<GitHubRelease>,
    channel: &UpdateChannel,
) -> Option<GitHubRelease> {
    let channel_needle = channel.as_str().to_ascii_lowercase();
    let published: Vec<GitHubRelease> = releases.into_iter().filter(|r| !r.draft).collect();

    // First look for a release whose tag explicitly matches the channel (e.g. `-beta`, `-alpha`).
    if let Some(found) = published.iter().position(|r| {
        let tag = r.tag_name.to_ascii_lowercase();
        tag.contains(&format!("-{channel_needle}")) || tag.contains(&format!(".{channel_needle}"))
    }) {
        return Some(published.into_iter().nth(found).unwrap());
    }

    // Otherwise fall back to the newest prerelease or stable release.
    if let Some(found) = published.iter().position(|r| r.prerelease) {
        return Some(published.into_iter().nth(found).unwrap());
    }

    published.into_iter().next()
}

fn is_security_error(err: &UpdaterError) -> bool {
    matches!(
        err,
        UpdaterError::InsecureScheme(_)
            | UpdaterError::DisallowedHost(_)
            | UpdaterError::SsrfBlocked(_)
            | UpdaterError::InvalidSignature(_)
            | UpdaterError::ResponseTooLarge { .. }
    )
}
