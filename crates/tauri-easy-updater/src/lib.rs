//! Secure, hassle-free auto-updates for Tauri v2 apps.
//!
//! `tauri-easy-updater` combines a hardened keyless mode (strict HTTPS, host allowlists,
//! SSRF/RCE defense, streaming SHA-256 verification, and anti-TOCTOU launching) with
//! optional RFC 8032 strict Ed25519 cryptographic signatures.
//!
//! # Quick Start
//! ```no_run
//! tauri::Builder::default()
//!     .plugin(
//!         tauri_easy_updater::Builder::new()
//!             .github("MeaCore-Enterprise", "my-app")
//!             .lock_config(true)
//!             .build()
//!             .expect("failed to configure updater"),
//!     )
//!     .run(tauri::generate_context!())
//!     .expect("error while running tauri application");
//! ```

pub mod commands;
pub mod crypto;
pub mod downloader;
pub mod error;
pub mod network;
pub mod platform;
pub mod providers;
pub mod security;
pub mod types;

use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Duration;

use tauri::{
    plugin::{Builder as PluginBuilder, TauriPlugin},
    Manager, Runtime,
};

use crate::crypto::parse_public_key;
use crate::downloader::DownloadManager;
use crate::error::{UpdaterError, UpdaterResult};
use crate::network::NetworkClient;
use crate::security::{
    validate_asset_filename, validate_github_ident, HostPattern, SecurityPolicy,
};
use crate::types::{InstallerFormat, UpdateChannel};

/// Provider configuration stored immutably on the Rust side.
#[derive(Debug, Clone)]
pub enum ConfiguredProvider {
    GitHub {
        owner: String,
        repo: String,
        manifest_asset_name: String,
        fallback_to_release_api: bool,
    },
    Http {
        manifest_url: String,
        headers: HashMap<String, String>,
    },
    S3 {
        bucket_url: String,
        manifest_path: Option<String>,
    },
}

/// Shared plugin state managed by Tauri.
pub struct UpdaterState {
    network: NetworkClient,
    downloader: DownloadManager,
    configured_provider: Option<ConfiguredProvider>,
    default_channel: UpdateChannel,
    preferred_format: Option<InstallerFormat>,
    github_token: Option<String>,
}

impl UpdaterState {
    pub fn policy(&self) -> &SecurityPolicy {
        self.network.policy()
    }

    pub fn network(&self) -> &NetworkClient {
        &self.network
    }

    pub fn downloader(&self) -> &DownloadManager {
        &self.downloader
    }

    pub fn configured_provider(&self) -> Option<&ConfiguredProvider> {
        self.configured_provider.as_ref()
    }

    pub fn default_channel(&self) -> &UpdateChannel {
        &self.default_channel
    }

    pub fn preferred_format(&self) -> Option<InstallerFormat> {
        self.preferred_format
    }

    pub fn github_token(&self) -> Option<&str> {
        self.github_token.as_deref()
    }
}

/// Fluent builder for configuring the `tauri-easy-updater` Tauri v2 plugin with
/// Rust-enforced security invariants.
#[derive(Default)]
pub struct Builder {
    policy: SecurityPolicy,
    provider: Option<ConfiguredProvider>,
    channel: UpdateChannel,
    preferred_format: Option<InstallerFormat>,
    github_token: Option<String>,
    download_dir: Option<PathBuf>,
    config_error: Option<UpdaterError>,
    explicit_hosts: bool,
}

impl Builder {
    pub fn new() -> Self {
        Self::default()
    }

    /// Configures GitHub Releases as the default Rust-side provider and automatically
    /// adds GitHub's official domains to the host allowlist (unless custom hosts were set).
    pub fn github(mut self, owner: impl Into<String>, repo: impl Into<String>) -> Self {
        let owner = owner.into();
        let repo = repo.into();
        if let Err(e) = validate_github_ident(&owner, "owner")
            .and_then(|_| validate_github_ident(&repo, "repo"))
        {
            self.record_error(e);
            return self;
        }
        self.provider = Some(ConfiguredProvider::GitHub {
            owner,
            repo,
            manifest_asset_name: "update-manifest.json".to_string(),
            fallback_to_release_api: true,
        });
        if !self.explicit_hosts {
            self.policy.allowed_hosts = SecurityPolicy::github_default_hosts();
        }
        self
    }

    /// Customizes the manifest asset filename when using `.github(...)`.
    pub fn manifest_asset_name(mut self, name: impl Into<String>) -> Self {
        let name = name.into();
        if let Err(e) = validate_asset_filename(&name) {
            self.record_error(e);
            return self;
        }
        if let Some(ConfiguredProvider::GitHub {
            ref mut manifest_asset_name,
            ..
        }) = self.provider
        {
            *manifest_asset_name = name;
        }
        self
    }

    /// Controls whether the GitHub provider falls back to the Releases API when the manifest asset is missing.
    pub fn fallback_to_release_api(mut self, enabled: bool) -> Self {
        if let Some(ConfiguredProvider::GitHub {
            ref mut fallback_to_release_api,
            ..
        }) = self.provider
        {
            *fallback_to_release_api = enabled;
        }
        self
    }

    /// Configures a generic HTTPS manifest endpoint on the Rust side.
    pub fn manifest_url(mut self, url: impl Into<String>) -> Self {
        let url_str = url.into();
        if let Ok(parsed) = url::Url::parse(&url_str) {
            if !self.explicit_hosts {
                if let Some(host) = parsed.host_str() {
                    if let Ok(pat) = HostPattern::parse(host) {
                        self.policy.allowed_hosts = vec![pat];
                    }
                }
            }
        }
        self.provider = Some(ConfiguredProvider::Http {
            manifest_url: url_str,
            headers: HashMap::new(),
        });
        self
    }

    /// Adds a Rust-side HTTP header (such as a private API key) to `.manifest_url(...)`.
    /// Headers configured in Rust are never exposed to the frontend WebView.
    pub fn http_header(mut self, name: impl Into<String>, value: impl Into<String>) -> Self {
        if let Some(ConfiguredProvider::Http {
            ref mut headers, ..
        }) = self.provider
        {
            headers.insert(name.into(), value.into());
        }
        self
    }

    /// Configures an S3, Cloudflare R2, or CloudFront bucket URL on the Rust side.
    pub fn s3(mut self, bucket_url: impl Into<String>, manifest_path: Option<String>) -> Self {
        let bucket = bucket_url.into();
        if let Ok(parsed) = url::Url::parse(&bucket) {
            if !self.explicit_hosts {
                if let Some(host) = parsed.host_str() {
                    if let Ok(pat) = HostPattern::parse(host) {
                        self.policy.allowed_hosts = vec![pat];
                    }
                }
            }
        }
        self.provider = Some(ConfiguredProvider::S3 {
            bucket_url: bucket,
            manifest_path,
        });
        self
    }

    /// Sets the default release channel (`stable`, `beta`, `alpha`, or custom).
    pub fn channel(mut self, channel: UpdateChannel) -> Self {
        self.channel = channel;
        self
    }

    /// Sets a preferred installer format when multiple formats exist for the current OS.
    pub fn preferred_format(mut self, format: InstallerFormat) -> Self {
        self.preferred_format = Some(format);
        self
    }

    /// Configures an Ed25519 public key (Base64, optional `teu-pub-v1:` prefix) to enforce
    /// cryptographic signature verification on manifests and downloaded artifacts.
    pub fn public_key(mut self, encoded_key: impl AsRef<str>) -> Self {
        match parse_public_key(encoded_key.as_ref()) {
            Ok(pk) => self.policy.public_key = Some(pk),
            Err(e) => self.record_error(e),
        }
        self
    }

    /// Sets an explicit host allowlist (e.g. `["github.com", "*.githubusercontent.com"]`).
    pub fn allowed_hosts<I, S>(mut self, hosts: I) -> Self
    where
        I: IntoIterator<Item = S>,
        S: AsRef<str>,
    {
        self.explicit_hosts = true;
        let mut parsed = Vec::new();
        for host in hosts {
            match HostPattern::parse(host.as_ref()) {
                Ok(p) => parsed.push(p),
                Err(e) => {
                    self.record_error(e);
                    return self;
                }
            }
        }
        self.policy.allowed_hosts = parsed;
        self
    }

    /// Locks the Rust-side provider configuration so frontend IPC calls cannot override URLs or providers.
    pub fn lock_config(mut self, locked: bool) -> Self {
        self.policy.lock_config = locked;
        self
    }

    /// Configures whether `download_update` requires a valid SHA-256 digest (defaults to `true`).
    pub fn require_sha256(mut self, required: bool) -> Self {
        self.policy.require_sha256 = required;
        self
    }

    /// Prevents installing or accepting versions older than the running app (defaults to `true`).
    pub fn prevent_downgrade(mut self, prevent: bool) -> Self {
        self.policy.prevent_downgrade = prevent;
        self
    }

    /// Allows plain `http://` URLs. **For local development/testing only.** Defaults to `false`.
    pub fn allow_insecure_http(mut self, allow: bool) -> Self {
        self.policy.allow_insecure_http = allow;
        self
    }

    /// Allows connections to private/loopback IPs. **For local development/testing only.** Defaults to `false`.
    pub fn allow_private_ips(mut self, allow: bool) -> Self {
        self.policy.allow_private_ips = allow;
        self
    }

    /// Sets the GitHub Bearer token directly on the Rust side (for private repositories).
    /// Never exposed to JavaScript or serialized in errors.
    pub fn github_token(mut self, token: impl Into<String>) -> Self {
        let t = token.into();
        if !t.trim().is_empty() {
            self.github_token = Some(t);
        }
        self
    }

    /// Reads a GitHub Bearer token from an environment variable at plugin initialization time.
    pub fn github_token_env(mut self, env_var: &str) -> Self {
        if let Ok(val) = std::env::var(env_var) {
            if !val.trim().is_empty() {
                self.github_token = Some(val);
            }
        }
        self
    }

    /// Configures maximum manifest response size in bytes (default 2 MiB).
    pub fn max_manifest_bytes(mut self, bytes: u64) -> Self {
        self.policy.max_manifest_bytes = bytes;
        self
    }

    /// Configures maximum installer download size in bytes (default 1 GiB).
    pub fn max_download_bytes(mut self, bytes: u64) -> Self {
        self.policy.max_download_bytes = bytes;
        self
    }

    /// Configures network timeouts (connect, metadata request, streaming idle read).
    pub fn timeouts(
        mut self,
        connect: Duration,
        request: Duration,
        download_idle: Duration,
    ) -> Self {
        self.policy.connect_timeout = connect;
        self.policy.request_timeout = request;
        self.policy.download_idle_timeout = download_idle;
        self
    }

    /// Configures maximum retries for transient network errors (default 3).
    pub fn max_retries(mut self, retries: usize) -> Self {
        self.policy.max_retries = retries;
        self
    }

    /// Overrides the temporary directory used to stage verified installer downloads.
    pub fn download_dir(mut self, dir: PathBuf) -> Self {
        self.download_dir = Some(dir);
        self
    }

    /// Builds an `UpdaterState` directly (useful for standalone Rust usage and integration tests).
    pub fn build_state(self) -> UpdaterResult<UpdaterState> {
        if let Some(err) = self.config_error {
            return Err(err);
        }
        if self.policy.lock_config && self.provider.is_none() {
            return Err(UpdaterError::InvalidInput(
                "lock_config(true) requires a Rust-configured provider (.github, .manifest_url, or .s3)".into(),
            ));
        }

        let network = NetworkClient::new(self.policy)?;
        let downloader = match self.download_dir {
            Some(dir) => DownloadManager::new(dir)?,
            None => DownloadManager::default_temp()?,
        };

        Ok(UpdaterState {
            network,
            downloader,
            configured_provider: self.provider,
            default_channel: self.channel,
            preferred_format: self.preferred_format,
            github_token: self.github_token,
        })
    }

    /// Builds the Tauri v2 plugin with validated configuration and managed state.
    pub fn build<R: Runtime>(self) -> UpdaterResult<TauriPlugin<R>> {
        let state = self.build_state()?;
        Ok(PluginBuilder::new("easy-updater")
            .invoke_handler(tauri::generate_handler![
                commands::check_update,
                commands::download_update,
                commands::cancel_download,
                commands::install_update,
                commands::open_url,
                commands::get_platform,
            ])
            .setup(move |app, _api| {
                app.manage(state);
                Ok(())
            })
            .build())
    }

    fn record_error(&mut self, err: UpdaterError) {
        if self.config_error.is_none() {
            self.config_error = Some(err);
        }
    }
}

/// Initializes the `tauri-easy-updater` Tauri v2 plugin with secure defaults.
///
/// For production apps, prefer [`Builder::new()`] with `.github(...)` / `.manifest_url(...)`
/// and `.lock_config(true)` so frontend code cannot redirect update checks.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new()
        .build()
        .expect("default tauri-easy-updater configuration must be valid")
}
