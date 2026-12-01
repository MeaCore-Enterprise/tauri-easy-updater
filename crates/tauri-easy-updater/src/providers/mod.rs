pub mod github;
pub mod http;
pub mod s3;

use serde_json::Value;

use crate::crypto::{canonical_manifest_payload, verify_ed25519_strict};
use crate::error::{UpdaterError, UpdaterResult};
use crate::types::UpdateManifest;

/// Parses manifest JSON bytes and verifies its Ed25519 signature if `public_key` is configured.
/// Returns `(manifest, verified_signature)`.
pub fn parse_and_verify_manifest(
    bytes: &[u8],
    public_key: Option<[u8; 32]>,
) -> UpdaterResult<(UpdateManifest, bool)> {
    let raw_value: Value = serde_json::from_slice(bytes)
        .map_err(|e| UpdaterError::InvalidManifest(format!("Malformed JSON: {e}")))?;

    let mut verified_signature = false;

    if let Some(pk) = public_key {
        let sig = raw_value
            .get("signature")
            .and_then(Value::as_str)
            .ok_or_else(|| {
                UpdaterError::InvalidSignature(
                    "Manifest is missing required Ed25519 'signature' field".into(),
                )
            })?;

        let payload = canonical_manifest_payload(&raw_value)?;
        verify_ed25519_strict(&pk, &payload, sig)?;
        verified_signature = true;
    }

    let manifest: UpdateManifest = serde_json::from_value(raw_value)
        .map_err(|e| UpdaterError::InvalidManifest(format!("Schema validation failed: {e}")))?;

    if manifest.version.trim().is_empty() {
        return Err(UpdaterError::InvalidManifest(
            "Manifest 'version' cannot be empty".into(),
        ));
    }

    Ok((manifest, verified_signature))
}
