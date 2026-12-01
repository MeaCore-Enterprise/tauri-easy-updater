use std::collections::HashMap;

use crate::error::{UpdaterError, UpdaterResult};
use crate::network::NetworkClient;
use crate::providers::parse_and_verify_manifest;
use crate::types::UpdateManifest;

/// Fetches and validates an update manifest from a direct HTTP(S) URL.
pub async fn fetch_manifest(
    network: &NetworkClient,
    manifest_url: &str,
    headers: Option<&HashMap<String, String>>,
) -> UpdaterResult<(UpdateManifest, bool)> {
    let policy = network.policy();
    let (status, bytes, _final_url) = network
        .get_bounded_bytes(manifest_url, headers, None, policy.max_manifest_bytes)
        .await?;

    if !status.is_success() {
        return Err(UpdaterError::NetworkError(format!(
            "Manifest endpoint returned HTTP {status}"
        )));
    }

    parse_and_verify_manifest(&bytes, policy.public_key)
}
