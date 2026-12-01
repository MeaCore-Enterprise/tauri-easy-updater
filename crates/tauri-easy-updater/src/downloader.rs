use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::io::AsyncWriteExt;
use tokio::sync::watch;
use uuid::Uuid;

use crate::crypto::{
    artifact_signing_payload, compute_file_sha256, decode_sha256_hex, verify_ed25519_strict,
    verify_sha256_hex,
};
use crate::error::{UpdaterError, UpdaterResult};
use crate::network::{map_reqwest_error, NetworkClient};
use crate::security::{safe_installer_filename, validate_remote_url};
use crate::types::{
    DownloadParams, DownloadProgressEvent, DownloadResult, DownloadStage, InstallerFormat,
};

const PROGRESS_THROTTLE: Duration = Duration::from_millis(100);

/// Server-side record of an integrity-verified download.
/// IPC callers can only reference downloads by `download_id` — never arbitrary file paths.
#[derive(Debug, Clone)]
pub struct VerifiedDownload {
    pub download_id: String,
    pub path: PathBuf,
    pub file_name: String,
    pub sha256: String,
    pub size: u64,
    pub format: InstallerFormat,
    pub verified_signature: bool,
}

/// Manages streaming, cancellable, integrity-verified downloads and safe no-shell launching.
#[derive(Clone)]
pub struct DownloadManager {
    base_dir: PathBuf,
    active: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
    verified: Arc<Mutex<HashMap<String, VerifiedDownload>>>,
}

impl DownloadManager {
    pub fn new(base_dir: PathBuf) -> UpdaterResult<Self> {
        ensure_private_dir(&base_dir)?;
        Ok(Self {
            base_dir,
            active: Arc::new(Mutex::new(HashMap::new())),
            verified: Arc::new(Mutex::new(HashMap::new())),
        })
    }

    pub fn default_temp() -> UpdaterResult<Self> {
        let dir = std::env::temp_dir().join(format!("tauri-easy-updater-{}", std::process::id()));
        Self::new(dir)
    }

    /// Cancels an active download by its `download_id`. Returns `true` if a live task was signalled.
    pub fn cancel(&self, download_id: &str) -> bool {
        let guard = self.active.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(tx) = guard.get(download_id) {
            let _ = tx.send(true);
            return true;
        }
        false
    }

    /// Streams an installer to a private temporary `.part` file, verifies SHA-256, size, and optional
    /// Ed25519 artifact signature, then atomically promotes it into the verified download registry.
    pub async fn download<F>(
        &self,
        network: &NetworkClient,
        params: &DownloadParams,
        bearer_token: Option<&str>,
        mut on_progress: F,
    ) -> UpdaterResult<DownloadResult>
    where
        F: FnMut(DownloadProgressEvent) + Send,
    {
        let policy = network.policy();

        // Pre-validate checksum requirements before touching the network.
        let expected_sha256 = match params
            .sha256
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(h) => {
                decode_sha256_hex(h)?;
                Some(h.to_ascii_lowercase())
            }
            None => {
                if policy.require_sha256 {
                    return Err(UpdaterError::MissingChecksum);
                }
                None
            }
        };

        if let Some(expected_size) = params.expected_size {
            if expected_size > policy.max_download_bytes {
                return Err(UpdaterError::ResponseTooLarge {
                    max_bytes: policy.max_download_bytes,
                });
            }
        }

        // Validate remote URL and derive a safe basename + installer format.
        let parsed_url = validate_remote_url(&params.url, policy).await?;
        let (safe_name, format) = safe_installer_filename(&parsed_url, params.format)?;

        let download_id = params
            .download_id
            .as_deref()
            .filter(|s| {
                !s.is_empty()
                    && s.len() <= 64
                    && s.chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
            })
            .map(ToString::to_string)
            .unwrap_or_else(|| Uuid::new_v4().to_string());

        let (cancel_tx, cancel_rx) = watch::channel(false);
        {
            let mut active = self.active.lock().unwrap_or_else(|e| e.into_inner());
            active.insert(download_id.clone(), cancel_tx);
        }

        let result = self
            .download_inner(
                network,
                &download_id,
                &safe_name,
                format,
                params,
                expected_sha256.as_deref(),
                bearer_token,
                cancel_rx,
                &mut on_progress,
            )
            .await;

        {
            let mut active = self.active.lock().unwrap_or_else(|e| e.into_inner());
            active.remove(&download_id);
        }

        if let Err(ref err) = result {
            let stage = if matches!(err, UpdaterError::DownloadCancelled) {
                DownloadStage::Cancelled
            } else {
                DownloadStage::Failed
            };
            on_progress(DownloadProgressEvent {
                download_id,
                downloaded_bytes: 0,
                total_bytes: params.expected_size,
                percent: None,
                stage,
            });
        }

        result
    }

    #[allow(clippy::too_many_arguments)]
    async fn download_inner<F>(
        &self,
        network: &NetworkClient,
        download_id: &str,
        safe_name: &str,
        format: InstallerFormat,
        params: &DownloadParams,
        expected_sha256: Option<&str>,
        bearer_token: Option<&str>,
        mut cancel_rx: watch::Receiver<bool>,
        on_progress: &mut F,
    ) -> UpdaterResult<DownloadResult>
    where
        F: FnMut(DownloadProgressEvent) + Send,
    {
        let policy = network.policy();

        ensure_private_dir(&self.base_dir)?;
        let resp = network
            .get_with_retry(&params.url, None, bearer_token, None)
            .await?;

        if !resp.status().is_success() {
            return Err(UpdaterError::NetworkError(format!(
                "Download failed with HTTP {}",
                resp.status()
            )));
        }

        let total_bytes = params.expected_size.or_else(|| resp.content_length());
        if let Some(len) = resp.content_length() {
            if len > policy.max_download_bytes {
                return Err(UpdaterError::ResponseTooLarge {
                    max_bytes: policy.max_download_bytes,
                });
            }
            if let Some(exp) = params.expected_size {
                if len != exp {
                    return Err(UpdaterError::SizeMismatch {
                        expected: exp,
                        actual: len,
                    });
                }
            }
        }

        let part_path = self
            .base_dir
            .join(format!("{download_id}-{safe_name}.part"));
        let final_path = self.base_dir.join(format!("{download_id}-{safe_name}"));

        let mut file = create_private_file(&part_path).await?;
        let mut hasher = Sha256::new();
        let mut downloaded: u64 = 0;
        let mut last_emit = Instant::now() - PROGRESS_THROTTLE;

        on_progress(DownloadProgressEvent {
            download_id: download_id.to_string(),
            downloaded_bytes: 0,
            total_bytes,
            percent: total_bytes.map(|_| 0),
            stage: DownloadStage::Started,
        });

        let mut stream = resp.bytes_stream();
        loop {
            if *cancel_rx.borrow() {
                drop(file);
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdaterError::DownloadCancelled);
            }

            let next_chunk = tokio::select! {
                _ = cancel_rx.changed() => {
                    drop(file);
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(UpdaterError::DownloadCancelled);
                }
                res = tokio::time::timeout(policy.download_idle_timeout, stream.next()) => {
                    match res {
                        Ok(opt) => opt,
                        Err(_) => {
                            drop(file);
                            let _ = tokio::fs::remove_file(&part_path).await;
                            return Err(UpdaterError::Timeout("Download stream stalled".into()));
                        }
                    }
                }
            };

            let Some(chunk_res) = next_chunk else {
                break;
            };
            let chunk = match chunk_res {
                Ok(c) => c,
                Err(e) => {
                    drop(file);
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(map_reqwest_error(e));
                }
            };

            let next_downloaded = downloaded.saturating_add(chunk.len() as u64);
            if next_downloaded > policy.max_download_bytes {
                drop(file);
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdaterError::ResponseTooLarge {
                    max_bytes: policy.max_download_bytes,
                });
            }
            if let Some(exp) = params.expected_size {
                if next_downloaded > exp {
                    drop(file);
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(UpdaterError::SizeMismatch {
                        expected: exp,
                        actual: next_downloaded,
                    });
                }
            }

            if let Err(e) = file.write_all(&chunk).await {
                drop(file);
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdaterError::IoError(e.to_string()));
            }
            hasher.update(&chunk);
            downloaded = next_downloaded;

            if last_emit.elapsed() >= PROGRESS_THROTTLE {
                last_emit = Instant::now();
                on_progress(DownloadProgressEvent {
                    download_id: download_id.to_string(),
                    downloaded_bytes: downloaded,
                    total_bytes,
                    percent: compute_percent(downloaded, total_bytes),
                    stage: DownloadStage::Downloading,
                });
            }
        }

        if let Err(e) = file.flush().await {
            drop(file);
            let _ = tokio::fs::remove_file(&part_path).await;
            return Err(UpdaterError::IoError(e.to_string()));
        }
        drop(file);

        on_progress(DownloadProgressEvent {
            download_id: download_id.to_string(),
            downloaded_bytes: downloaded,
            total_bytes: total_bytes.or(Some(downloaded)),
            percent: Some(100),
            stage: DownloadStage::Verifying,
        });

        // Verify exact size if declared in manifest.
        if let Some(exp) = params.expected_size {
            if downloaded != exp {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdaterError::SizeMismatch {
                    expected: exp,
                    actual: downloaded,
                });
            }
        }

        // Verify SHA-256 checksum.
        let actual_sha256 = hex::encode(hasher.finalize());
        if let Some(exp_hash) = expected_sha256 {
            if let Err(err) = verify_sha256_hex(&actual_sha256, exp_hash) {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(err);
            }
        }

        // Verify optional Ed25519 artifact signature if a public key is configured.
        let mut verified_signature = false;
        if let Some(pk) = policy.public_key {
            if let Some(sig) = params.signature.as_deref().filter(|s| !s.trim().is_empty()) {
                let version = params.version.as_deref().unwrap_or("");
                let platform = params.platform.as_deref().unwrap_or("");
                let payload = artifact_signing_payload(&actual_sha256, version, platform);
                if let Err(err) = verify_ed25519_strict(&pk, &payload, sig) {
                    let _ = tokio::fs::remove_file(&part_path).await;
                    return Err(err);
                }
                verified_signature = true;
            } else if expected_sha256.is_none() {
                // When public key is active and neither signed manifest SHA-256 nor artifact sig exists, fail closed.
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdaterError::InvalidSignature(
                    "Artifact requires either a signed manifest SHA-256 or an artifact signature"
                        .into(),
                ));
            }
        }

        // Atomically promote verified `.part` file to final location.
        tokio::fs::rename(&part_path, &final_path)
            .await
            .map_err(|e| UpdaterError::IoError(e.to_string()))?;

        let record = VerifiedDownload {
            download_id: download_id.to_string(),
            path: final_path,
            file_name: safe_name.to_string(),
            sha256: actual_sha256.clone(),
            size: downloaded,
            format,
            verified_signature,
        };

        {
            let mut verified = self.verified.lock().unwrap_or_else(|e| e.into_inner());
            verified.insert(download_id.to_string(), record);
        }

        on_progress(DownloadProgressEvent {
            download_id: download_id.to_string(),
            downloaded_bytes: downloaded,
            total_bytes: Some(downloaded),
            percent: Some(100),
            stage: DownloadStage::Completed,
        });

        Ok(DownloadResult {
            download_id: download_id.to_string(),
            file_name: safe_name.to_string(),
            sha256: actual_sha256,
            size: downloaded,
            format,
            verified_signature,
        })
    }

    /// Anti-TOCTOU & anti-symlink verification executed immediately before launching an installer.
    pub fn verify_before_launch(&self, download_id: &str) -> UpdaterResult<VerifiedDownload> {
        let record = {
            let guard = self.verified.lock().unwrap_or_else(|e| e.into_inner());
            guard
                .get(download_id)
                .cloned()
                .ok_or_else(|| UpdaterError::DownloadNotFound(download_id.to_string()))?
        };

        let meta = std::fs::symlink_metadata(&record.path).map_err(|e| {
            UpdaterError::TamperingDetected(format!("Verified file is no longer accessible: {e}"))
        })?;

        if meta.file_type().is_symlink() || !meta.file_type().is_file() {
            return Err(UpdaterError::TamperingDetected(
                "Target installer path is a symlink or non-regular file".into(),
            ));
        }

        let (disk_sha256, disk_size) = compute_file_sha256(&record.path)?;
        if disk_size != record.size {
            return Err(UpdaterError::TamperingDetected(format!(
                "File size changed on disk since download (expected {}, got {disk_size})",
                record.size
            )));
        }
        verify_sha256_hex(&disk_sha256, &record.sha256).map_err(|_| {
            UpdaterError::TamperingDetected(
                "File SHA-256 changed on disk since verification".into(),
            )
        })?;

        Ok(record)
    }

    /// Re-verifies integrity and launches the native installer directly without any shell.
    pub fn install(&self, download_id: &str) -> UpdaterResult<()> {
        let record = self.verify_before_launch(download_id)?;
        launch_installer_no_shell(&record.path, record.format)
    }

    #[cfg(test)]
    pub fn get_verified_path(&self, download_id: &str) -> Option<PathBuf> {
        let guard = self.verified.lock().unwrap_or_else(|e| e.into_inner());
        guard.get(download_id).map(|r| r.path.clone())
    }
}

fn compute_percent(downloaded: u64, total: Option<u64>) -> Option<u8> {
    let total = total?;
    if total == 0 {
        return Some(100);
    }
    let pct = downloaded.saturating_mul(100) / total;
    Some(pct.min(100) as u8)
}

fn ensure_private_dir(dir: &Path) -> UpdaterResult<()> {
    std::fs::create_dir_all(dir).map_err(|e| UpdaterError::IoError(e.to_string()))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))
            .map_err(|e| UpdaterError::IoError(e.to_string()))?;
    }
    Ok(())
}

async fn create_private_file(path: &Path) -> UpdaterResult<tokio::fs::File> {
    let mut opts = tokio::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        opts.mode(0o600);
    }
    opts.open(path)
        .await
        .map_err(|e| UpdaterError::IoError(e.to_string()))
}

/// Launches a verified installer natively without invoking `cmd.exe`, `/bin/sh`, or any shell.
fn launch_installer_no_shell(path: &Path, format: InstallerFormat) -> UpdaterResult<()> {
    #[cfg(target_os = "windows")]
    {
        match format {
            InstallerFormat::Nsis => {
                Command::new(path)
                    .spawn()
                    .map_err(|e| UpdaterError::InstallFailed(e.to_string()))?;
                Ok(())
            }
            InstallerFormat::Msi => {
                Command::new("msiexec")
                    .arg("/i")
                    .arg(path)
                    .spawn()
                    .map_err(|e| UpdaterError::InstallFailed(e.to_string()))?;
                Ok(())
            }
            _ => open::that_detached(path).map_err(|e| UpdaterError::InstallFailed(e.to_string())),
        }
    }

    #[cfg(target_os = "macos")]
    {
        let _ = format;
        open::that_detached(path).map_err(|e| UpdaterError::InstallFailed(e.to_string()))
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        use std::os::unix::fs::PermissionsExt;
        match format {
            InstallerFormat::AppImage => {
                std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o700))
                    .map_err(|e| UpdaterError::InstallFailed(e.to_string()))?;
                Command::new(path)
                    .spawn()
                    .map_err(|e| UpdaterError::InstallFailed(e.to_string()))?;
                Ok(())
            }
            _ => open::that_detached(path).map_err(|e| UpdaterError::InstallFailed(e.to_string())),
        }
    }
}
