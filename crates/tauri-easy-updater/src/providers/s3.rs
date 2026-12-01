use std::collections::HashMap;

use crate::error::UpdaterResult;
use crate::network::NetworkClient;
use crate::providers::http::fetch_manifest;
use crate::types::{UpdateChannel, UpdateManifest};

/// Resolves an S3/R2/CloudFront manifest URL from `bucket_url`, optional `channel`, and `manifest_path`.
pub fn build_s3_manifest_url(
    bucket_url: &str,
    manifest_path: Option<&str>,
    channel: &UpdateChannel,
) -> String {
    let base = bucket_url.trim().trim_end_matches('/');
    let default_path = match channel {
        UpdateChannel::Stable => "latest/update-manifest.json".to_string(),
        other => format!("{}/update-manifest.json", other.as_str()),
    };
    let path = manifest_path
        .map(|p| p.trim().trim_start_matches('/'))
        .filter(|p| !p.is_empty())
        .map(ToString::to_string)
        .unwrap_or(default_path);

    format!("{base}/{path}")
}

/// Fetches an update manifest stored on S3, Cloudflare R2, or CloudFront.
pub async fn fetch_manifest_from_s3(
    network: &NetworkClient,
    bucket_url: &str,
    manifest_path: Option<&str>,
    channel: &UpdateChannel,
    headers: Option<&HashMap<String, String>>,
) -> UpdaterResult<(UpdateManifest, bool)> {
    let url = build_s3_manifest_url(bucket_url, manifest_path, channel);
    fetch_manifest(network, &url, headers).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_s3_paths_per_channel() {
        assert_eq!(
            build_s3_manifest_url("https://cdn.example.com/", None, &UpdateChannel::Stable),
            "https://cdn.example.com/latest/update-manifest.json"
        );
        assert_eq!(
            build_s3_manifest_url("https://cdn.example.com", None, &UpdateChannel::Beta),
            "https://cdn.example.com/beta/update-manifest.json"
        );
        assert_eq!(
            build_s3_manifest_url(
                "https://cdn.example.com/",
                Some("/custom/manifest.json"),
                &UpdateChannel::Stable
            ),
            "https://cdn.example.com/custom/manifest.json"
        );
    }
}
