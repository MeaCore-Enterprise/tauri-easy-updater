# Rust Plugin API Reference (`tauri-easy-updater`)

## `Builder` Configuration

Configure the plugin cleanly in `src-tauri/src/lib.rs`:

```rust
use std::time::Duration;
use tauri_easy_updater::types::{InstallerFormat, UpdateChannel};

let updater = tauri_easy_updater::Builder::new()
    // Provider (pick one):
    .github("MeaCore-Enterprise", "my-app")
    // .manifest_url("https://updates.example.com/manifest.json")
    // .s3("https://cdn.example.com", Some("latest/update-manifest.json".into()))

    // Optional provider tuning:
    .manifest_asset_name("update-manifest.json")
    .fallback_to_release_api(true)
    .channel(UpdateChannel::Stable)
    .preferred_format(InstallerFormat::Nsis)

    // Private GitHub repos (token stays in Rust memory, never sent to WebView):
    .github_token_env("MY_APP_GITHUB_TOKEN")

    // Defense-in-depth security controls:
    .lock_config(true)
    .allowed_hosts(["github.com", "api.github.com", "*.githubusercontent.com"])
    .public_key("teu-pub-v1:YOUR_BASE64_PUBLIC_KEY")
    .require_sha256(true)
    .prevent_downgrade(true)

    // Limits & resilience:
    .max_manifest_bytes(2 * 1024 * 1024)
    .max_download_bytes(1024 * 1024 * 1024)
    .timeouts(
        Duration::from_secs(10),
        Duration::from_secs(30),
        Duration::from_secs(60),
    )
    .max_retries(3)
    .build()
    .expect("failed to configure updater");
```

### Method Reference

| Method | Default | Description |
| :--- | :--- | :--- |
| `.github(owner, repo)` | — | Configures GitHub Releases provider and sets default GitHub host allowlist. |
| `.manifest_asset_name(name)` | `"update-manifest.json"` | Customizes the manifest asset filename for GitHub Releases. |
| `.fallback_to_release_api(bool)` | `true` | Falls back to GitHub Releases API if the manifest asset is 404 (disabled automatically if `.public_key` is set). |
| `.manifest_url(url)` | — | Configures a generic HTTPS manifest endpoint and pins its host by default. |
| `.http_header(name, value)` | — | Adds a Rust-side HTTP header (e.g. API key) for `.manifest_url(...)`. |
| `.s3(bucket_url, path)` | — | Configures an S3 / Cloudflare R2 / CloudFront bucket endpoint. |
| `.channel(UpdateChannel)` | `Stable` | Default release channel (`Stable`, `Beta`, `Alpha`, or `Custom(String)`). |
| `.preferred_format(InstallerFormat)` | OS default | Selects preferred format (`Nsis`, `Msi`, `Dmg`, `Pkg`, `AppImage`, `Deb`, `Rpm`) when multiple artifacts exist. |
| `.public_key(str)` | `None` | Enables mandatory RFC 8032 strict Ed25519 verification on manifests and artifacts. |
| `.allowed_hosts(iter)` | Provider hosts | Explicit allowlist supporting exact hosts (`updates.acme.com`) and subdomains (`*.cloudfront.net`). |
| `.lock_config(bool)` | `false` | When `true`, rejects any IPC attempt from JS to override provider or URLs (`CONFIG_LOCKED`). |
| `.require_sha256(bool)` | `true` | Requires a valid SHA-256 digest for `download_update`. |
| `.prevent_downgrade(bool)` | `true` | Rejects manifests with `latest < current` (`DOWNGRADE_BLOCKED`). |
| `.github_token(token)` / `.github_token_env(var)` | `None` | Authenticates against private GitHub repositories without exposing tokens to JS. |
| `.allow_insecure_http(bool)` | `false` | **Dev/test only.** Permits `http://` URLs. |
| `.allow_private_ips(bool)` | `false` | **Dev/test only.** Permits loopback/private IPs. |
| `.download_dir(PathBuf)` | OS temp subdir | Overrides the private directory (`0700`) used to stage verified downloads. |

---

## Tauri v2 Permissions & Capabilities

The plugin autogenerates granular permissions via `build.rs`:

- **`easy-updater:default`**: Grants all 6 commands (`check_update`, `download_update`, `cancel_download`, `install_update`, `open_url`, `get_platform`).
- **`easy-updater:read-only`**: Grants only `check_update` and `get_platform`.
- **Per-command**: `easy-updater:allow-check-update`, `easy-updater:allow-download-update`, `easy-updater:allow-cancel-download`, `easy-updater:allow-install-update`, `easy-updater:allow-open-url`, `easy-updater:allow-get-platform` (plus matching `deny-*` identifiers).

---

## IPC Commands & Events

| Command (`plugin:easy-updater\|<name>`) | Description |
| :--- | :--- |
| `check_update(params?)` | Fetches and validates the manifest, verifies signature/SemVer/downgrade rules, and returns `UpdateInfo` in `camelCase`. |
| `download_update(params)` | Streams the installer to a private `.part` file, emits `easy-updater://download-progress` (throttled ≤ 100ms), verifies SHA-256 + optional Ed25519 signature, and returns `DownloadResult` with `downloadId`. |
| `cancel_download(downloadId)` | Cooperatively cancels an active download and cleans up its `.part` file. |
| `install_update(downloadId)` | Checks `symlink_metadata`, re-verifies SHA-256 on disk (anti-TOCTOU), and launches the installer natively without spawning a shell. |
| `open_url(url)` | Validates the URL strictly (`https://`, allowlist, anti-injection) and opens it via the OS native opener (`open::that_detached`). |
| `get_platform()` | Returns `{ os, arch, key, supportedFormats }`. |

### Structured Error Codes (`{ code, message }`)

All commands return structured errors:
`INVALID_URL`, `INSECURE_SCHEME`, `DISALLOWED_HOST`, `SSRF_BLOCKED`, `INVALID_INPUT`, `CONFIG_LOCKED`, `NETWORK_ERROR`, `TIMEOUT`, `RESPONSE_TOO_LARGE`, `INVALID_MANIFEST`, `INVALID_VERSION`, `INVALID_SIGNATURE`, `MISSING_CHECKSUM`, `CHECKSUM_MISMATCH`, `SIZE_MISMATCH`, `DOWNGRADE_BLOCKED`, `PLATFORM_NOT_FOUND`, `DOWNLOAD_CANCELLED`, `DOWNLOAD_NOT_FOUND`, `TAMPERING_DETECTED`, `INSTALL_FAILED`, `OPEN_URL_FAILED`, `IO_ERROR`.
