use std::fs::File;
use std::io::Read;
use std::path::Path;

use base64::engine::general_purpose::STANDARD as BASE64_STANDARD;
use base64::Engine;
use ed25519_dalek::{Signature, VerifyingKey};
use serde_json::Value;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::error::{UpdaterError, UpdaterResult};

pub const MANIFEST_DOMAIN_PREFIX: &[u8] = b"tauri-easy-updater:v1:manifest\n";
pub const ARTIFACT_DOMAIN_PREFIX: &[u8] = b"tauri-easy-updater:v1:artifact\n";
pub const PUBLIC_KEY_PREFIX: &str = "teu-pub-v1:";

/// Parses an Ed25519 32-byte public key from standard Base64 (with optional `teu-pub-v1:` prefix).
pub fn parse_public_key(encoded: &str) -> UpdaterResult<[u8; 32]> {
    let trimmed = encoded.trim();
    let raw_b64 = trimmed.strip_prefix(PUBLIC_KEY_PREFIX).unwrap_or(trimmed);

    let decoded = BASE64_STANDARD
        .decode(raw_b64)
        .map_err(|e| UpdaterError::InvalidSignature(format!("Invalid base64 public key: {e}")))?;

    let bytes: [u8; 32] = decoded.try_into().map_err(|v: Vec<u8>| {
        UpdaterError::InvalidSignature(format!(
            "Ed25519 public key must be exactly 32 bytes, got {}",
            v.len()
        ))
    })?;

    // Validate the key represents a valid Edwards curve point right away.
    VerifyingKey::from_bytes(&bytes)
        .map_err(|e| UpdaterError::InvalidSignature(format!("Invalid Ed25519 public key: {e}")))?;

    Ok(bytes)
}

/// Produces deterministic canonical JSON (RFC 8785-style sorted object keys, no whitespace),
/// byte-for-byte compatible with the Node.js CLI canonicalizer.
pub fn canonicalize_json(value: &Value) -> UpdaterResult<String> {
    let mut out = String::new();
    write_canonical_value(value, &mut out)?;
    Ok(out)
}

fn write_canonical_value(value: &Value, out: &mut String) -> UpdaterResult<()> {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => {
            let s = serde_json::to_string(n)
                .map_err(|e| UpdaterError::InvalidManifest(e.to_string()))?;
            out.push_str(&s);
        }
        Value::String(s) => {
            let escaped = serde_json::to_string(s)
                .map_err(|e| UpdaterError::InvalidManifest(e.to_string()))?;
            out.push_str(&escaped);
        }
        Value::Array(arr) => {
            out.push('[');
            for (i, item) in arr.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_canonical_value(item, out)?;
            }
            out.push(']');
        }
        Value::Object(map) => {
            // Sort by UTF-16 code units (RFC 8785 JCS) to match JavaScript's default string sort.
            let mut entries: Vec<(&String, &Value)> = map.iter().collect();
            entries.sort_by(|(a, _), (b, _)| a.encode_utf16().cmp(b.encode_utf16()));

            out.push('{');
            for (i, (k, v)) in entries.into_iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                let key_json = serde_json::to_string(k)
                    .map_err(|e| UpdaterError::InvalidManifest(e.to_string()))?;
                out.push_str(&key_json);
                out.push(':');
                write_canonical_value(v, out)?;
            }
            out.push('}');
        }
    }
    Ok(())
}

/// Builds the domain-separated signing payload for a JSON manifest (excluding top-level `signature`).
pub fn canonical_manifest_payload(manifest_json: &Value) -> UpdaterResult<Vec<u8>> {
    let obj = manifest_json.as_object().ok_or_else(|| {
        UpdaterError::InvalidManifest("Manifest root must be a JSON object".into())
    })?;

    let mut stripped = obj.clone();
    stripped.remove("signature");

    let canonical = canonicalize_json(&Value::Object(stripped))?;
    let mut payload = Vec::with_capacity(MANIFEST_DOMAIN_PREFIX.len() + canonical.len());
    payload.extend_from_slice(MANIFEST_DOMAIN_PREFIX);
    payload.extend_from_slice(canonical.as_bytes());
    Ok(payload)
}

/// Builds the domain-separated signing payload for a binary artifact digest.
pub fn artifact_signing_payload(sha256_hex: &str, version: &str, platform: &str) -> Vec<u8> {
    let mut payload = Vec::new();
    payload.extend_from_slice(ARTIFACT_DOMAIN_PREFIX);
    payload.extend_from_slice(sha256_hex.trim().to_ascii_lowercase().as_bytes());
    payload.push(b'\n');
    payload.extend_from_slice(version.trim().as_bytes());
    payload.push(b'\n');
    payload.extend_from_slice(platform.trim().as_bytes());
    payload
}

/// Verifies an Ed25519 signature strictly per RFC 8032 (`verify_strict`),
/// rejecting small-order keys and malleable signatures.
pub fn verify_ed25519_strict(
    public_key: &[u8; 32],
    message: &[u8],
    signature_b64: &str,
) -> UpdaterResult<()> {
    let sig_bytes = BASE64_STANDARD
        .decode(signature_b64.trim())
        .map_err(|e| UpdaterError::InvalidSignature(format!("Invalid base64 signature: {e}")))?;

    let sig_arr: [u8; 64] = sig_bytes.try_into().map_err(|v: Vec<u8>| {
        UpdaterError::InvalidSignature(format!(
            "Ed25519 signature must be exactly 64 bytes, got {}",
            v.len()
        ))
    })?;

    let verifying_key = VerifyingKey::from_bytes(public_key)
        .map_err(|e| UpdaterError::InvalidSignature(format!("Invalid public key: {e}")))?;

    let signature = Signature::from_bytes(&sig_arr);
    verifying_key
        .verify_strict(message, &signature)
        .map_err(|_| UpdaterError::InvalidSignature("Signature verification failed".into()))
}

/// Validates and verifies a SHA-256 hex digest using constant-time byte equality.
pub fn verify_sha256_hex(actual_hex: &str, expected_hex: &str) -> UpdaterResult<()> {
    let expected_clean = expected_hex.trim().to_ascii_lowercase();
    let actual_clean = actual_hex.trim().to_ascii_lowercase();

    let expected_bytes = decode_sha256_hex(&expected_clean)?;
    let actual_bytes = decode_sha256_hex(&actual_clean)?;

    if bool::from(actual_bytes.ct_eq(&expected_bytes)) {
        Ok(())
    } else {
        Err(UpdaterError::ChecksumMismatch {
            expected: expected_clean,
            actual: actual_clean,
        })
    }
}

/// Validates that a string is a properly formatted 64-character SHA-256 hex string.
pub fn decode_sha256_hex(input: &str) -> UpdaterResult<[u8; 32]> {
    let trimmed = input.trim();
    if trimmed.len() != 64 {
        return Err(UpdaterError::InvalidInput(format!(
            "SHA-256 hex digest must be 64 characters, got {}",
            trimmed.len()
        )));
    }
    let decoded = hex::decode(trimmed)
        .map_err(|_| UpdaterError::InvalidInput("SHA-256 digest is not valid hex".into()))?;
    decoded
        .try_into()
        .map_err(|_| UpdaterError::InvalidInput("SHA-256 digest must decode to 32 bytes".into()))
}

/// Computes the lowercase hex SHA-256 digest of a file on disk using streaming I/O.
pub fn compute_file_sha256(path: &Path) -> UpdaterResult<(String, u64)> {
    let mut file = File::open(path).map_err(|e| UpdaterError::IoError(e.to_string()))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    let mut total: u64 = 0;

    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| UpdaterError::IoError(e.to_string()))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
        total = total.saturating_add(n as u64);
    }

    Ok((hex::encode(hasher.finalize()), total))
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use serde_json::json;

    #[test]
    fn canonical_json_sorts_keys_recursively() {
        let a = json!({
            "version": "1.2.0",
            "platforms": {
                "windows-x86_64": { "url": "https://a.test/x.exe", "sha256": "abc" },
                "darwin-aarch64": { "sha256": "def", "url": "https://a.test/x.dmg" }
            },
            "notes": "hi",
            "signature": "ignored-sig"
        });
        let b = json!({
            "notes": "hi",
            "platforms": {
                "darwin-aarch64": { "url": "https://a.test/x.dmg", "sha256": "def" },
                "windows-x86_64": { "sha256": "abc", "url": "https://a.test/x.exe" }
            },
            "version": "1.2.0"
        });

        let payload_a = canonical_manifest_payload(&a).unwrap();
        let payload_b = canonical_manifest_payload(&b).unwrap();
        assert_eq!(payload_a, payload_b);
        assert!(payload_a.starts_with(MANIFEST_DOMAIN_PREFIX));
    }

    #[test]
    fn ed25519_strict_verification_accepts_valid_and_rejects_tampering() {
        let secret = [7u8; 32];
        let signing_key = SigningKey::from_bytes(&secret);
        let pub_bytes = signing_key.verifying_key().to_bytes();
        let pub_b64 = format!("{PUBLIC_KEY_PREFIX}{}", BASE64_STANDARD.encode(pub_bytes));
        let parsed_pub = parse_public_key(&pub_b64).unwrap();
        assert_eq!(parsed_pub, pub_bytes);

        let manifest = json!({
            "schema_version": 2,
            "version": "2.0.0",
            "channel": "stable",
            "notes": "Security update",
            "platforms": {
                "linux-x86_64": { "url": "https://example.com/app.AppImage" }
            }
        });

        let payload = canonical_manifest_payload(&manifest).unwrap();
        let sig = signing_key.sign(&payload);
        let sig_b64 = BASE64_STANDARD.encode(sig.to_bytes());

        // Valid signature passes.
        assert!(verify_ed25519_strict(&parsed_pub, &payload, &sig_b64).is_ok());

        // Single-byte mutation fails.
        let mut tampered_manifest = manifest.clone();
        tampered_manifest["version"] = json!("2.0.1");
        let tampered_payload = canonical_manifest_payload(&tampered_manifest).unwrap();
        assert!(verify_ed25519_strict(&parsed_pub, &tampered_payload, &sig_b64).is_err());

        // Wrong public key fails.
        let other_pub = SigningKey::from_bytes(&[9u8; 32])
            .verifying_key()
            .to_bytes();
        assert!(verify_ed25519_strict(&other_pub, &payload, &sig_b64).is_err());

        // Cross-domain replay (artifact sig used on manifest) fails.
        let artifact_payload = artifact_signing_payload(&"a".repeat(64), "2.0.0", "linux-x86_64");
        let art_sig = BASE64_STANDARD.encode(signing_key.sign(&artifact_payload).to_bytes());
        assert!(verify_ed25519_strict(&parsed_pub, &payload, &art_sig).is_err());
        assert!(verify_ed25519_strict(&parsed_pub, &artifact_payload, &art_sig).is_ok());
    }

    #[test]
    fn sha256_constant_time_verification() {
        let digest = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
        assert!(verify_sha256_hex(digest, &digest.to_uppercase()).is_ok());
        assert!(verify_sha256_hex(digest, &"0".repeat(64)).is_err());
        assert!(verify_sha256_hex(digest, "short").is_err());
    }
}
