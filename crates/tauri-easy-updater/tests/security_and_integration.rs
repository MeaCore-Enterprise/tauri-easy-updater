use std::collections::HashMap;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use ed25519_dalek::{Signer, SigningKey};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use tauri_easy_updater::commands::check_update_core;
use tauri_easy_updater::crypto::{
    artifact_signing_payload, canonical_manifest_payload, PUBLIC_KEY_PREFIX,
};
use tauri_easy_updater::error::ErrorCode;
use tauri_easy_updater::platform::current_platform_key;
use tauri_easy_updater::providers::github::{fetch_manifest_from_github, GitHubFetchOptions};
use tauri_easy_updater::types::{
    CheckUpdateParams, DownloadParams, DownloadStage, InstallerFormat, UpdateChannel,
};
use tauri_easy_updater::Builder;

type HandlerFn = Arc<dyn Fn(&str, &str) -> (u16, Vec<(String, String)>, Vec<u8>) + Send + Sync>;

/// Lightweight local HTTP/1.1 test server built on `tokio::net::TcpListener`.
async fn start_mock_server(handler: HandlerFn) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let h = Arc::clone(&handler);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 8192];
                let n = match socket.read(&mut buf).await {
                    Ok(n) if n > 0 => n,
                    _ => return,
                };
                let req_text = String::from_utf8_lossy(&buf[..n]);
                let first_line = req_text.lines().next().unwrap_or("");
                let path = first_line.split_whitespace().nth(1).unwrap_or("/");

                let (status, headers, body) = h(path, &req_text);
                let reason = match status {
                    200 => "OK",
                    302 => "Found",
                    404 => "Not Found",
                    503 => "Service Unavailable",
                    _ => "Error",
                };

                let mut resp = format!(
                    "HTTP/1.1 {status} {reason}\r\nContent-Length: {}\r\nConnection: close\r\n",
                    body.len()
                );
                for (k, v) in headers {
                    resp.push_str(&format!("{k}: {v}\r\n"));
                }
                resp.push_str("\r\n");

                let _ = socket.write_all(resp.as_bytes()).await;
                let _ = socket.write_all(&body).await;
                let _ = socket.shutdown().await;
            });
        }
    });

    format!("http://{addr}")
}

fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

fn sign_manifest_value(signing_key: &SigningKey, mut manifest: Value) -> Value {
    let payload = canonical_manifest_payload(&manifest).unwrap();
    let sig = signing_key.sign(&payload);
    manifest
        .as_object_mut()
        .unwrap()
        .insert("signature".into(), json!(BASE64.encode(sig.to_bytes())));
    manifest
}

#[tokio::test]
async fn update_info_serializes_as_camel_case_and_supports_manifest_v1() {
    let platform = current_platform_key();
    let base_url = start_mock_server(Arc::new(move |path, _| {
        if path == "/manifest.json" {
            // Manifest v1 legacy format (no schema_version, no sha256, no channel).
            let body = json!({
                "version": "2.0.0",
                "pub_date": "2026-11-23T00:00:00Z",
                "notes": "Legacy v1 manifest",
                "platforms": {
                    platform.clone(): {
                        "url": "https://cdn.example.com/MyApp_2.0.0_x64.AppImage"
                    }
                }
            })
            .to_string()
            .into_bytes();
            (
                200,
                vec![("Content-Type".into(), "application/json".into())],
                body,
            )
        } else {
            (404, vec![], b"not found".to_vec())
        }
    }))
    .await;

    let state = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .build_state()
        .unwrap();

    let info = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/manifest.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap();

    let serialized = serde_json::to_value(&info).unwrap();
    assert_eq!(serialized["hasUpdate"], json!(true));
    assert_eq!(serialized["currentVersion"], json!("1.0.0"));
    assert_eq!(serialized["latestVersion"], json!("2.0.0"));
    assert_eq!(
        serialized["downloadUrl"],
        json!("https://cdn.example.com/MyApp_2.0.0_x64.AppImage")
    );
    assert_eq!(serialized["releaseNotes"], json!("Legacy v1 manifest"));
    assert_eq!(serialized["pubDate"], json!("2026-11-23T00:00:00Z"));
    assert_eq!(serialized["verifiedManifest"], json!(false));
    assert_eq!(serialized["mandatory"], json!(false));
    // Ensure snake_case keys are NOT leaked.
    assert!(serialized.get("has_update").is_none());
    assert!(serialized.get("download_url").is_none());
}

#[tokio::test]
async fn signed_manifest_v2_verifies_strictly_and_blocks_tampering() {
    let signing_key = SigningKey::from_bytes(&[42u8; 32]);
    let pub_key_str = format!(
        "{PUBLIC_KEY_PREFIX}{}",
        BASE64.encode(signing_key.verifying_key().to_bytes())
    );
    let platform = current_platform_key();

    let raw_manifest = json!({
        "schema_version": 2,
        "version": "2.1.0",
        "channel": "stable",
        "pub_date": "2026-11-23T12:00:00Z",
        "notes": "Signed release",
        "mandatory": false,
        "min_version": "1.5.0",
        "platforms": {
            platform.clone(): {
                "url": "https://downloads.example.com/App_2.1.0.AppImage",
                "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                "size": 1024,
                "format": "appimage"
            }
        }
    });
    let signed = sign_manifest_value(&signing_key, raw_manifest.clone());

    let mut tampered = signed.clone();
    tampered["notes"] = json!("Injected release notes");

    let signed_bytes = signed.to_string().into_bytes();
    let tampered_bytes = tampered.to_string().into_bytes();
    let unsigned_bytes = raw_manifest.to_string().into_bytes();

    let base_url = start_mock_server(Arc::new(move |path, _| match path {
        "/signed.json" => (200, vec![], signed_bytes.clone()),
        "/tampered.json" => (200, vec![], tampered_bytes.clone()),
        "/unsigned.json" => (200, vec![], unsigned_bytes.clone()),
        _ => (404, vec![], vec![]),
    }))
    .await;

    let state = Builder::new()
        .public_key(&pub_key_str)
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .build_state()
        .unwrap();

    // 1. Valid signature succeeds and computes mandatory = true because 1.0.0 < min_version 1.5.0.
    let ok = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/signed.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap();
    assert!(ok.verified_manifest);
    assert!(ok.mandatory);

    // 2. Tampered manifest fails signature verification.
    let err = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/tampered.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err.code(), ErrorCode::InvalidSignature);

    // 3. Unsigned manifest fails signature verification.
    let err = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/unsigned.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err.code(), ErrorCode::InvalidSignature);
}

#[tokio::test]
async fn config_lock_prevents_ipc_provider_override() {
    let state = Builder::new()
        .manifest_url("https://updates.example.com/manifest.json")
        .lock_config(true)
        .build_state()
        .unwrap();

    let err = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some("https://evil.attacker.com/manifest.json".into()),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err.code(), ErrorCode::ConfigLocked);
}

#[tokio::test]
async fn anti_downgrade_and_up_to_date_missing_platform_handling() {
    let base_url = start_mock_server(Arc::new(|path, _| match path {
        "/old.json" => (
            200,
            vec![],
            json!({
                "version": "1.0.0",
                "platforms": {}
            })
            .to_string()
            .into_bytes(),
        ),
        "/same.json" => (
            200,
            vec![],
            json!({
                "version": "2.0.0",
                "platforms": {}
            })
            .to_string()
            .into_bytes(),
        ),
        _ => (404, vec![], vec![]),
    }))
    .await;

    let state = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .build_state()
        .unwrap();

    // Downgrade from 2.0.0 -> 1.0.0 must be blocked.
    let err = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("2.0.0".into()),
            manifest_url: Some(format!("{base_url}/old.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err.code(), ErrorCode::DowngradeBlocked);

    // Same version with empty platforms must succeed with has_update == false (fixes BUG-07).
    let info = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("2.0.0".into()),
            manifest_url: Some(format!("{base_url}/same.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap();
    assert!(!info.has_update);
    assert!(info.download_url.is_none());
}

#[tokio::test]
async fn ssrf_and_redirect_bypass_and_response_size_cap_are_enforced() {
    let base_url = start_mock_server(Arc::new(|path, _| match path {
        "/redirect-metadata" => (
            302,
            vec![(
                "Location".into(),
                "http://169.254.169.254/latest/meta-data/".into(),
            )],
            vec![],
        ),
        "/redirect-disallowed" => (
            302,
            vec![(
                "Location".into(),
                "https://evil.example.org/manifest.json".into(),
            )],
            vec![],
        ),
        "/huge" => (200, vec![], vec![b'a'; 8192]),
        _ => (404, vec![], vec![]),
    }))
    .await;

    // 1. Default strict policy blocks plain HTTP and loopback immediately.
    let strict_state = Builder::new().build_state().unwrap();
    let err = check_update_core(
        &strict_state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/huge")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err.code(), ErrorCode::InsecureScheme);

    let err_ssrf = check_update_core(
        &strict_state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some("https://169.254.169.254/latest/meta-data/".into()),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err_ssrf.code(), ErrorCode::SsrfBlocked);

    // 2. Redirect to disallowed host is blocked mid-flight by custom RedirectPolicy.
    let allow_local_only = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .allowed_hosts(["127.0.0.1"])
        .max_manifest_bytes(1024)
        .max_retries(0)
        .build_state()
        .unwrap();

    let err_redir = check_update_core(
        &allow_local_only,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/redirect-disallowed")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err_redir.code(), ErrorCode::DisallowedHost);

    // 3. Oversized manifest response is rejected with ResponseTooLarge (OOM defense).
    let err_size = check_update_core(
        &allow_local_only,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/huge")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err_size.code(), ErrorCode::ResponseTooLarge);

    // 4. Forbidden IPC headers (Authorization / Host) are rejected.
    let mut bad_headers = HashMap::new();
    bad_headers.insert("Authorization".into(), "Bearer injected".into());
    let err_hdr = check_update_core(
        &allow_local_only,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/huge")),
            headers: Some(bad_headers),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(err_hdr.code(), ErrorCode::InvalidInput);
}

#[tokio::test]
async fn transient_503_retries_with_backoff_and_succeeds() {
    let attempts = Arc::new(AtomicUsize::new(0));
    let attempts_clone = Arc::clone(&attempts);
    let platform = current_platform_key();

    let base_url = start_mock_server(Arc::new(move |_, _| {
        let n = attempts_clone.fetch_add(1, Ordering::SeqCst);
        if n < 2 {
            (503, vec![], b"temporarily unavailable".to_vec())
        } else {
            (
                200,
                vec![],
                json!({
                    "version": "1.5.0",
                    "platforms": {
                        platform.clone(): {
                            "url": "https://cdn.example.com/App_1.5.0.AppImage"
                        }
                    }
                })
                .to_string()
                .into_bytes(),
            )
        }
    }))
    .await;

    let state = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .max_retries(3)
        .build_state()
        .unwrap();

    let info = check_update_core(
        &state,
        CheckUpdateParams {
            current_version: Some("1.0.0".into()),
            manifest_url: Some(format!("{base_url}/manifest.json")),
            ..Default::default()
        },
        None,
    )
    .await
    .unwrap();

    assert!(info.has_update);
    assert_eq!(info.latest_version, "1.5.0");
    assert_eq!(attempts.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn github_provider_handles_null_body_private_token_and_blocks_unsigned_fallback_with_pubkey()
{
    let base_url = start_mock_server(Arc::new(|path, req_text| {
        if path == "/org/repo/releases/latest/download/update-manifest.json" {
            (404, vec![], b"Not Found".to_vec())
        } else if path == "/repos/org/repo/releases/latest" {
            let has_token = req_text.contains("authorization: Bearer secret-gh-token")
                || req_text.contains("Authorization: Bearer secret-gh-token");
            let body_json = if has_token {
                json!({
                    "tag_name": "v3.0.0",
                    "published_at": null,
                    "body": null,
                    "assets": [
                        {
                            "name": "MyApp_3.0.0_amd64.AppImage",
                            "url": "https://api.github.com/repos/org/repo/releases/assets/1",
                            "browser_download_url": "https://github.com/org/repo/releases/download/v3.0.0/MyApp_3.0.0_amd64.AppImage",
                            "size": 5000
                        }
                    ]
                })
            } else {
                json!({
                    "tag_name": "v2.5.0",
                    "published_at": null,
                    "body": null,
                    "assets": [
                        {
                            "name": "MyApp_2.5.0_amd64.AppImage",
                            "url": "https://api.github.com/repos/org/repo/releases/assets/2",
                            "browser_download_url": "https://github.com/org/repo/releases/download/v2.5.0/MyApp_2.5.0_amd64.AppImage",
                            "size": 4000
                        }
                    ]
                })
            };
            (200, vec![], body_json.to_string().into_bytes())
        } else {
            (404, vec![], vec![])
        }
    }))
    .await;

    // Keyless fallback succeeds even when `body` and `published_at` are `null` (fixes BUG-05).
    let state = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .github_token("secret-gh-token")
        .build_state()
        .unwrap();

    let (manifest, verified) = fetch_manifest_from_github(
        state.network(),
        &GitHubFetchOptions {
            owner: "org",
            repo: "repo",
            manifest_asset_name: "update-manifest.json",
            manifest_url_override: None,
            fallback_to_release_api: true,
            channel: &UpdateChannel::Stable,
            preferred_format: None,
            token: state.github_token(),
            web_base_url: Some(&base_url),
            api_base_url: Some(&base_url),
        },
    )
    .await
    .unwrap();
    assert_eq!(manifest.version, "v3.0.0");
    assert_eq!(manifest.notes, "");
    assert!(!verified);

    // With public_key configured, unsigned API fallback MUST be rejected (prevents signature bypass).
    let pk = BASE64.encode(
        SigningKey::from_bytes(&[1u8; 32])
            .verifying_key()
            .to_bytes(),
    );
    let signed_state = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .public_key(&pk)
        .build_state()
        .unwrap();

    let err = fetch_manifest_from_github(
        signed_state.network(),
        &GitHubFetchOptions {
            owner: "org",
            repo: "repo",
            manifest_asset_name: "update-manifest.json",
            manifest_url_override: None,
            fallback_to_release_api: true,
            channel: &UpdateChannel::Stable,
            preferred_format: None,
            token: None,
            web_base_url: Some(&base_url),
            api_base_url: Some(&base_url),
        },
    )
    .await
    .unwrap_err();
    assert_eq!(err.code(), ErrorCode::InvalidSignature);
}

#[tokio::test]
async fn streaming_download_verifies_sha256_ed25519_and_blocks_toctou_and_symlinks() {
    let payload_bytes = b"fake-appimage-binary-contents-for-testing-integrity".to_vec();
    let payload_sha256 = sha256_hex(&payload_bytes);
    let payload_len = payload_bytes.len() as u64;

    let signing_key = SigningKey::from_bytes(&[77u8; 32]);
    let pub_key_b64 = BASE64.encode(signing_key.verifying_key().to_bytes());
    let art_msg = artifact_signing_payload(&payload_sha256, "2.0.0", "linux-x86_64");
    let art_sig_b64 = BASE64.encode(signing_key.sign(&art_msg).to_bytes());

    let serve_bytes = payload_bytes.clone();
    let base_url = start_mock_server(Arc::new(move |path, _| {
        if path == "/App_2.0.0_amd64.AppImage" {
            (
                200,
                vec![("Content-Type".into(), "application/octet-stream".into())],
                serve_bytes.clone(),
            )
        } else {
            (404, vec![], vec![])
        }
    }))
    .await;

    let temp_dir = tempfile::tempdir().unwrap();
    let state = Builder::new()
        .allow_insecure_http(true)
        .allow_private_ips(true)
        .public_key(&pub_key_b64)
        .download_dir(temp_dir.path().to_path_buf())
        .build_state()
        .unwrap();

    // 1. Missing SHA-256 fails when require_sha256 is true (default).
    let missing_err = state
        .downloader()
        .download(
            state.network(),
            &DownloadParams {
                url: format!("{base_url}/App_2.0.0_amd64.AppImage"),
                version: Some("2.0.0".into()),
                platform: Some("linux-x86_64".into()),
                sha256: None,
                expected_size: Some(payload_len),
                signature: Some(art_sig_b64.clone()),
                format: Some(InstallerFormat::AppImage),
                download_id: None,
            },
            None,
            |_| {},
        )
        .await
        .unwrap_err();
    assert_eq!(missing_err.code(), ErrorCode::MissingChecksum);

    // 2. Wrong SHA-256 fails and cleans up .part file.
    let bad_hash_err = state
        .downloader()
        .download(
            state.network(),
            &DownloadParams {
                url: format!("{base_url}/App_2.0.0_amd64.AppImage"),
                version: Some("2.0.0".into()),
                platform: Some("linux-x86_64".into()),
                sha256: Some("0".repeat(64)),
                expected_size: Some(payload_len),
                signature: Some(art_sig_b64.clone()),
                format: Some(InstallerFormat::AppImage),
                download_id: Some("bad-hash-id".into()),
            },
            None,
            |_| {},
        )
        .await
        .unwrap_err();
    assert_eq!(bad_hash_err.code(), ErrorCode::ChecksumMismatch);
    assert!(!temp_dir
        .path()
        .join("bad-hash-id-App_2.0.0_amd64.AppImage.part")
        .exists());

    // 3. Valid download passes SHA-256 + Ed25519 signature and emits lifecycle progress events.
    let mut events = Vec::new();
    let result = state
        .downloader()
        .download(
            state.network(),
            &DownloadParams {
                url: format!("{base_url}/App_2.0.0_amd64.AppImage"),
                version: Some("2.0.0".into()),
                platform: Some("linux-x86_64".into()),
                sha256: Some(payload_sha256.clone()),
                expected_size: Some(payload_len),
                signature: Some(art_sig_b64.clone()),
                format: Some(InstallerFormat::AppImage),
                download_id: Some("good-download".into()),
            },
            None,
            |ev| events.push(ev),
        )
        .await
        .unwrap();

    assert_eq!(result.download_id, "good-download");
    assert_eq!(result.sha256, payload_sha256);
    assert_eq!(result.size, payload_len);
    assert!(result.verified_signature);
    assert!(events.iter().any(|e| e.stage == DownloadStage::Started));
    assert!(events.iter().any(|e| e.stage == DownloadStage::Verifying));
    assert!(events.iter().any(|e| e.stage == DownloadStage::Completed));

    // 4. Pre-launch check passes on untouched verified file.
    let verified_rec = state
        .downloader()
        .verify_before_launch("good-download")
        .unwrap();
    assert_eq!(verified_rec.sha256, payload_sha256);

    // 5. Anti-TOCTOU: mutating a single byte on disk causes verify_before_launch to fail!
    let mut modified = payload_bytes.clone();
    modified[0] ^= 0xFF;
    std::fs::write(&verified_rec.path, &modified).unwrap();
    let toctou_err = state
        .downloader()
        .verify_before_launch("good-download")
        .unwrap_err();
    assert_eq!(toctou_err.code(), ErrorCode::TamperingDetected);

    // 6. Anti-symlink (Unix): replacing verified file with a symlink causes verify_before_launch to fail!
    #[cfg(unix)]
    {
        let decoy = temp_dir.path().join("decoy.bin");
        std::fs::write(&decoy, &payload_bytes).unwrap();
        std::fs::remove_file(&verified_rec.path).unwrap();
        std::os::unix::fs::symlink(&decoy, &verified_rec.path).unwrap();
        let sym_err = state
            .downloader()
            .verify_before_launch("good-download")
            .unwrap_err();
        assert_eq!(sym_err.code(), ErrorCode::TamperingDetected);
    }

    // 7. Unknown download_id is rejected.
    let unknown_err = state
        .downloader()
        .verify_before_launch("does-not-exist")
        .unwrap_err();
    assert_eq!(unknown_err.code(), ErrorCode::DownloadNotFound);
}

#[tokio::test]
async fn streaming_download_can_be_cancelled_cleanly() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();

    tokio::spawn(async move {
        if let Ok((mut socket, _)) = listener.accept().await {
            let mut req_buf = [0u8; 1024];
            let _ = socket.read(&mut req_buf).await;
            let header = "HTTP/1.1 200 OK\r\nContent-Length: 100000\r\n\r\n";
            let _ = socket.write_all(header.as_bytes()).await;
            let _ = socket.write_all(&[1u8; 16]).await;
            // Hold the stream open so cancellation triggers.
            tokio::time::sleep(Duration::from_secs(10)).await;
        }
    });

    let temp_dir = tempfile::tempdir().unwrap();
    let state = Arc::new(
        Builder::new()
            .allow_insecure_http(true)
            .allow_private_ips(true)
            .require_sha256(false)
            .download_dir(temp_dir.path().to_path_buf())
            .build_state()
            .unwrap(),
    );

    let state_clone = Arc::clone(&state);
    let url = format!("http://{addr}/SlowInstaller.AppImage");
    let dl_task = tokio::spawn(async move {
        state_clone
            .downloader()
            .download(
                state_clone.network(),
                &DownloadParams {
                    url,
                    version: None,
                    platform: None,
                    sha256: None,
                    expected_size: None,
                    signature: None,
                    format: Some(InstallerFormat::AppImage),
                    download_id: Some("cancel-me".into()),
                },
                None,
                |_| {},
            )
            .await
    });

    // Wait briefly until download starts, then cancel it.
    tokio::time::sleep(Duration::from_millis(120)).await;
    assert!(state.downloader().cancel("cancel-me"));

    let res = dl_task.await.unwrap();
    assert_eq!(res.unwrap_err().code(), ErrorCode::DownloadCancelled);
    assert!(!temp_dir
        .path()
        .join("cancel-me-SlowInstaller.AppImage.part")
        .exists());
}

#[test]
fn cross_language_node_cli_signature_verifies_in_rust() {
    use tauri_easy_updater::crypto::parse_public_key;
    use tauri_easy_updater::providers::parse_and_verify_manifest;

    // Exact public key and signature produced by `@meacore/tauri-easy-updater-cli` (Node.js `node:crypto`).
    let pub_key =
        parse_public_key("teu-pub-v1:GX9rI+FshTLGq8g4+s1ep4m+DHaykgM0A5v6iz02jWE=").unwrap();

    // Intentionally scrambled key order to prove canonical JSON parity between Rust and Node.js.
    let node_signed_manifest = json!({
        "signature": "CFamq+TmxK1grsDO5i9Z88QhFRzcHQyguv8taDEBN3snJxrBjFwOpBF3ZKGP75m395ct6fguNKq5pZRLbo1xBQ==",
        "version": "2.1.0",
        "mandatory": false,
        "notes": "Cross-language vector",
        "platforms": {
            "linux-x86_64": {
                "url": "https://downloads.example.com/App_2.1.0.AppImage",
                "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
            }
        },
        "schema_version": 2,
        "pub_date": "2026-11-23T12:00:00Z",
        "channel": "stable"
    })
    .to_string()
    .into_bytes();

    let (manifest, verified) =
        parse_and_verify_manifest(&node_signed_manifest, Some(pub_key)).unwrap();
    assert!(verified);
    assert_eq!(manifest.version, "2.1.0");
}
