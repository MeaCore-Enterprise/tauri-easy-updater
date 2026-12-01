# tauri-easy-updater

> **Secure, hassle-free auto-updates for Tauri v2 apps.**  
> Hardened keyless mode by default (strict HTTPS, host allowlists, anti-SSRF/RCE, streaming SHA-256, anti-TOCTOU) + optional RFC 8032 strict Ed25519 cryptographic signatures.

[![CI](https://github.com/MeaCore-Enterprise/tauri-easy-updater/actions/workflows/test.yml/badge.svg)](https://github.com/MeaCore-Enterprise/tauri-easy-updater/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Docs & Playground](https://img.shields.io/badge/Docs%20%26%20Playground-tauri--easy--updater.pages.dev-ea7c2b)](https://tauri-easy-updater.pages.dev/)

🌐 **Official Website, Live Playground & Full Docs (`EN / ES`)**: [https://tauri-easy-updater.pages.dev/](https://tauri-easy-updater.pages.dev/)  
🇪🇸 **¿Prefieres español?** Lee la documentación completa en [README.es.md](README.es.md) y [docs/es/](docs/es/primeros-pasos.md).

---

## Why `tauri-easy-updater` v1.0?

- **Tauri v2 Native**: Built from the ground up for Tauri v2 (`tauri = "2"`, granular capabilities/permissions, async IPC, Ubuntu 24.04 / WebKitGTK 4.1).
- **Hybrid Update Engine**:
  - **In-app verified download**: Streams installers with real-time progress events, cancellation, SHA-256 + optional Ed25519 verification, and safe native launching (no shells).
  - **Lightweight browser mode**: Opens the validated HTTPS release URL directly in the user's browser when you prefer zero disk management.
- **Defense-in-Depth Security**:
  - Zero shell execution (`cmd.exe` / `/bin/sh` are never spawned).
  - Immutable Rust-side `SecurityPolicy` (`lock_config(true)`) so WebView XSS cannot hijack update endpoints.
  - Strict TLS 1.2+ / HTTPS-only, host allowlists, anti-SSRF (blocks loopback, RFC 1918, cloud metadata `169.254.169.254`, IPv4-mapped IPv6, and per-hop HTTP redirect bypasses).
  - Anti-TOCTOU & anti-symlink re-verification immediately before launching installers.
  - Optional **Ed25519** signing (`verify_strict` + RFC 8785 canonical JSON) in 1 CLI command (`tauri-eu keygen`).
- **Framework-Agnostic Core + `/react`**: Use `UpdaterClient` in **Vanilla JS, Vue, Svelte, Solid, Angular, or React**, plus ready-to-use WCAG/ARIA React hooks and components (`UpdateBanner`, `UpdateModal`) with built-in English & Spanish i18n.
- **Production Providers & Channels**: GitHub Releases (public & private repos), generic HTTPS, and S3 / Cloudflare R2 / CloudFront; release channels (`stable`, `beta`, `alpha`); `mandatory` & `min_version` security releases; full multi-arch (`x86_64`, `aarch64`, `darwin-universal`) and multi-format (`.exe`/NSIS, `.msi`, `.dmg`, `.pkg`, `.AppImage`, `.deb`, `.rpm`).

---

## Quick Start (Tauri v2)

### 1. Rust Plugin (`src-tauri/Cargo.toml`)

```toml
[dependencies]
tauri-easy-updater = "1.0"
```

Register and harden the plugin in `src-tauri/src/lib.rs`:

```rust
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_easy_updater::Builder::new()
                .github("MeaCore-Enterprise", "my-app")
                .lock_config(true) // prevents frontend IPC from overriding provider/URLs
                // Optional enterprise Ed25519 signature verification:
                // .public_key("teu-pub-v1:YOUR_BASE64_PUBLIC_KEY")
                .build()
                .expect("failed to configure tauri-easy-updater"),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

Grant the plugin permission in `src-tauri/capabilities/default.json`:

```json
{
  "identifier": "default",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "easy-updater:default"
  ]
}
```

### 2. Frontend SDK

```bash
pnpm add @meacore/tauri-easy-updater
```

#### React (`@meacore/tauri-easy-updater/react`)

```tsx
import {
  useUpdater,
  UpdateBanner,
} from '@meacore/tauri-easy-updater/react';

export function App() {
  const {
    updateInfo,
    status,
    progress,
    error,
    isDismissed,
    applyUpdate,
    cancelDownload,
    dismiss,
  } = useUpdater({
    mode: 'hybrid', // downloads & verifies in-app when sha256 exists, else opens HTTPS URL safely
  });

  return (
    <>
      {updateInfo?.hasUpdate && !isDismissed && (
        <UpdateBanner
          updateInfo={updateInfo}
          status={status}
          progress={progress}
          error={error}
          onUpdate={() => applyUpdate()}
          onCancel={cancelDownload}
          onDismiss={dismiss}
          locale="en" // or "es"
        />
      )}
      {/* your application */}
    </>
  );
}
```

#### Vanilla JS / Vue / Svelte / Solid (`@meacore/tauri-easy-updater`)

```ts
import { createUpdaterClient } from '@meacore/tauri-easy-updater';

const updater = createUpdaterClient({ mode: 'hybrid' });

updater.subscribe((state) => {
  console.log(state.status, state.progress?.percent, state.updateInfo?.latestVersion);
});

const info = await updater.check();
if (info?.hasUpdate) {
  await updater.applyUpdate();
}
```

### 3. Generate, Validate & Publish Manifests (`@meacore/tauri-easy-updater-cli`)

```bash
# (Optional) Generate an Ed25519 keypair once for cryptographic signing
npx @meacore/tauri-easy-updater-cli keygen

# Generate a v2 manifest with automatic SHA-256 digests (and optional Ed25519 signature)
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://github.com/myorg/myapp/releases/download/v1.2.0" \
  --artifacts-dir "./src-tauri/target/release/bundle" \
  --sign-key ./tauri-eu.key

# Validate schema, local SHA-256 hashes, and Ed25519 signature before publishing
npx @meacore/tauri-easy-updater-cli validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict

# Publish to GitHub Release (uses GITHUB_TOKEN env var)
GITHUB_TOKEN=... npx @meacore/tauri-easy-updater-cli publish --overwrite
```

Want fully automated CI releases? Copy [templates/github-actions/release-updater.yml](templates/github-actions/release-updater.yml) into your app.

---

## Documentation

| Topic | English | Español |
| :--- | :--- | :--- |
| Getting Started | [docs/getting-started.md](docs/getting-started.md) | [docs/es/primeros-pasos.md](docs/es/primeros-pasos.md) |
| Architecture & Security (Threat Model) | [docs/architecture-and-security.md](docs/architecture-and-security.md) | [docs/es/arquitectura-y-seguridad.md](docs/es/arquitectura-y-seguridad.md) |
| Rust Plugin API & Capabilities | [docs/rust-plugin-api.md](docs/rust-plugin-api.md) | [docs/es/api-plugin-rust.md](docs/es/api-plugin-rust.md) |
| Frontend SDK (Core & React) | [docs/frontend-sdk.md](docs/frontend-sdk.md) | [docs/es/sdk-frontend.md](docs/es/sdk-frontend.md) |
| CLI Reference (`tauri-eu`) | [docs/cli-reference.md](docs/cli-reference.md) | [docs/es/referencia-cli.md](docs/es/referencia-cli.md) |
| Providers (GitHub/S3/HTTP) & CI/CD | [docs/providers-and-ci.md](docs/providers-and-ci.md) | [docs/es/proveedores-y-ci.md](docs/es/proveedores-y-ci.md) |
| Migration Guide (`v0.1` → `v1.0`) | [docs/migration-v0-to-v1.md](docs/migration-v0-to-v1.md) | [docs/es/migracion-v0-a-v1.md](docs/es/migracion-v0-a-v1.md) |
| Security Policy | [SECURITY.md](SECURITY.md) | [SECURITY.md](SECURITY.md) |
| Changelog | [CHANGELOG.md](CHANGELOG.md) | [CHANGELOG.md](CHANGELOG.md) |

---

## Monorepo Packages

| Package | Registry | Description |
| :--- | :--- | :--- |
| `crates/tauri-easy-updater` | [crates.io (`tauri-easy-updater`)](crates/tauri-easy-updater/README.md) | Hardened Tauri v2 Rust plugin |
| `packages/core` | [npm (`@meacore/tauri-easy-updater`)](packages/core/README.md) | Framework-agnostic TypeScript SDK + `/react` |
| `packages/cli` | [npm (`@meacore/tauri-easy-updater-cli`)](packages/cli/README.md) | `tauri-eu` manifest, keygen, signing & publishing CLI |
| `apps/web` | Private (Cloudflare Pages) | Official bilingual (`EN / ES`) website, live playground & docs portal |

### Deploying the Docs Website to Cloudflare Pages

Connect this repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**:

- **Build command**: `pnpm web:build`
- **Build output directory**: `apps/web/dist`
- **Root directory**: `/`
- **Environment variables**: `NODE_VERSION = 22` and `PNPM_VERSION = 12.21.0`

Security headers (`apps/web/public/_headers`) and SPA rewrites (`apps/web/public/_redirects`) are bundled automatically into `apps/web/dist`.

## License

MIT — see [LICENSE](packages/core/LICENSE).
