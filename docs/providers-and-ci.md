# Providers & CI/CD Recipes

## 1. GitHub Releases (Public & Private Repositories)

### Public Repository (Zero API Rate-Limit Usage)

```rust
tauri_easy_updater::Builder::new()
    .github("MeaCore-Enterprise", "my-app")
    .lock_config(true)
    .build()?
```

When using the `stable` channel on a public repo, the plugin fetches `https://github.com/<owner>/<repo>/releases/latest/download/update-manifest.json` directly without consuming GitHub REST API rate limits.

### Private Repository

Keep the GitHub token strictly on the Rust side (never pass tokens from JavaScript!):

```rust
tauri_easy_updater::Builder::new()
    .github("MeaCore-Enterprise", "private-app")
    .github_token_env("MY_APP_UPDATE_TOKEN") // fine-grained PAT with Contents: Read-only
    .lock_config(true)
    .build()?
```

- `Authorization: Bearer ...` is marked sensitive and is **never** forwarded to cross-origin redirects or exposed in error messages.
- The plugin resolves the private release asset via `api.github.com` and downloads the manifest using `Accept: application/octet-stream`.

### Release Channels (`beta`, `alpha`)

```rust
use tauri_easy_updater::types::UpdateChannel;

tauri_easy_updater::Builder::new()
    .github("MeaCore-Enterprise", "my-app")
    .channel(UpdateChannel::Beta)
    .lock_config(true)
    .build()?
```

Tag beta releases as `v1.2.0-beta.1` and generate manifests with `--channel beta`.

---

## 2. Amazon S3, Cloudflare R2, or CloudFront

Recommended bucket layout:

```text
https://updates.example.com/
├── latest/update-manifest.json
├── beta/update-manifest.json
└── releases/v1.2.0/
    ├── MyApp_1.2.0_x64-setup.exe
    ├── MyApp_1.2.0_universal.dmg
    └── MyApp_1.2.0_amd64.AppImage
```

Rust configuration:

```rust
tauri_easy_updater::Builder::new()
    .s3("https://updates.example.com", None) // auto-resolves latest/ or <channel>/update-manifest.json
    .public_key("teu-pub-v1:YOUR_PUBLIC_KEY")
    .lock_config(true)
    .build()?
```

CLI generation:

```bash
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://updates.example.com/releases/v1.2.0" \
  --artifacts-dir ./release-bundles \
  --sign-key ./tauri-eu.key \
  --output ./update-manifest.json
```

Upload both `./release-bundles/*` and `./update-manifest.json` (`Cache-Control: max-age=60`) to your bucket using `aws s3 cp` or `wrangler r2 object put`.

---

## 3. Custom HTTPS Server (with Rust-Side Headers)

```rust
tauri_easy_updater::Builder::new()
    .manifest_url("https://api.example.com/v1/desktop/update-manifest.json")
    .http_header("X-App-Client", "desktop-v2")
    .allowed_hosts(["api.example.com", "cdn.example.com"])
    .public_key("teu-pub-v1:YOUR_PUBLIC_KEY")
    .lock_config(true)
    .build()?
```

> [!NOTE]
> If your manifest is hosted on `api.example.com` while binaries live on `cdn.example.com`, list **both** hosts in `.allowed_hosts([...])` so `download_update` and `open_url` permit the CDN host.

---

## 4. Automated Multi-OS CI/CD with GitHub Actions

Copy [templates/github-actions/release-updater.yml](../templates/github-actions/release-updater.yml) to `.github/workflows/release-updater.yml` in your Tauri v2 repository.

1. (Optional, recommended for production) Run `npx @meacore/tauri-easy-updater-cli keygen`.
2. Add `TAURI_EU_PRIVATE_KEY` under **Settings → Secrets and variables → Actions → Secrets**.
3. Add `TAURI_EU_PUBLIC_KEY` under **Settings → Secrets and variables → Actions → Variables**.
4. Embed `TAURI_EU_PUBLIC_KEY` in Rust via `.public_key("teu-pub-v1:...")`.
5. Push a tag (`git tag v1.2.0 && git push origin v1.2.0`) — GitHub Actions builds Windows, macOS Universal, and Linux bundles, hashes & signs `update-manifest.json`, validates it strictly, and attaches it to the release.
