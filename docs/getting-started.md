# Getting Started with `tauri-easy-updater` v1.0

This guide walks you through integrating `tauri-easy-updater` into a **Tauri v2** desktop application with secure defaults in under 5 minutes.

## Prerequisites

- **Tauri v2** (`tauri >= 2.0`, `@tauri-apps/api >= 2.0`)
- **Rust** `>= 1.77`
- **Node.js** `>= 20` (for the frontend SDK and release CLI)

---

## Step 1 — Install the Rust Plugin

Add `tauri-easy-updater` to `src-tauri/Cargo.toml`:

```toml
[dependencies]
tauri-easy-updater = "1.0"
```

Configure and register the plugin in `src-tauri/src/lib.rs`:

```rust
use tauri_easy_updater::types::UpdateChannel;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_easy_updater::Builder::new()
                .github("MeaCore-Enterprise", "my-app")
                .channel(UpdateChannel::Stable)
                // Locks the update origin in Rust so a compromised WebView cannot redirect updates:
                .lock_config(true)
                // Optional: enable RFC 8032 strict Ed25519 signature verification
                // .public_key("teu-pub-v1:YOUR_PUBLIC_KEY_FROM_TAURI_EU_KEYGEN")
                .build()
                .expect("invalid tauri-easy-updater configuration"),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

> [!TIP]
> Because `.github("owner", "repo")` is configured in Rust, `tauri-easy-updater` automatically restricts outbound requests and browser URLs to `github.com`, `api.github.com`, and `*.githubusercontent.com`.

---

## Step 2 — Grant Tauri v2 Capabilities

Tauri v2 blocks all plugin IPC commands by default unless explicitly permitted in a capability file.

Add `"easy-updater:default"` to `src-tauri/capabilities/default.json`:

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Default capability for the main window",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "easy-updater:default"
  ]
}
```

If you have a secondary window that should only *check* for updates without downloading or installing, grant `"easy-updater:read-only"` instead.

---

## Step 3 — Install and Wire the Frontend SDK

```bash
pnpm add @meacore/tauri-easy-updater
# or: npm install @meacore/tauri-easy-updater
```

### Option A: React (`@meacore/tauri-easy-updater/react`)

```tsx
import { useUpdater, UpdateModal } from '@meacore/tauri-easy-updater/react';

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
    // currentVersion is auto-detected from Cargo.toml / tauri.conf.json inside Tauri v2!
    // provider is already locked on the Rust side!
    mode: 'hybrid',
    checkOnStartup: true,
    checkIntervalMs: 60 * 60 * 1000, // re-check every hour
  });

  return (
    <main>
      {updateInfo?.hasUpdate && !isDismissed && (
        <UpdateModal
          appName="MyApp"
          updateInfo={updateInfo}
          status={status}
          progress={progress}
          error={error}
          onUpdate={() => applyUpdate()}
          onCancel={cancelDownload}
          onDismiss={dismiss}
          locale="en"
        />
      )}
      <h1>My Tauri v2 App</h1>
    </main>
  );
}
```

### Option B: Vanilla JS / Vue / Svelte / Solid (`@meacore/tauri-easy-updater`)

```ts
import { createUpdaterClient } from '@meacore/tauri-easy-updater';

const updater = createUpdaterClient({ mode: 'hybrid' });

const unsubscribe = updater.subscribe((state) => {
  if (state.status === 'downloading' && state.progress) {
    console.log(`Downloading: ${state.progress.percent ?? 0}%`);
  }
  if (state.status === 'error' && state.error) {
    console.error(`[${state.error.code}] ${state.error.message}`);
  }
});

const info = await updater.check();
if (info?.hasUpdate) {
  await updater.applyUpdate();
}
```

---

## Step 4 — Publish Your First Release Manifest

After running `pnpm tauri build`:

```bash
# Optional: generate an Ed25519 keypair once (never commit tauri-eu.key!)
npx @meacore/tauri-easy-updater-cli keygen

# Generate a v2 manifest with automatic SHA-256 digests (and optional signature)
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://github.com/MeaCore-Enterprise/my-app/releases/download/v1.1.0" \
  --artifacts-dir "./src-tauri/target/release/bundle" \
  --notes-file "./RELEASE_NOTES.md" \
  --sign-key ./tauri-eu.key

# Validate the manifest locally before uploading
npx @meacore/tauri-easy-updater-cli validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict

# Upload update-manifest.json to your GitHub Release
GITHUB_TOKEN=ghp_... npx @meacore/tauri-easy-updater-cli publish \
  --repo MeaCore-Enterprise/my-app \
  --tag v1.1.0 \
  --overwrite
```

Next steps:
- Read [Architecture & Security](architecture-and-security.md) to understand the threat model and hardening controls.
- Copy [templates/github-actions/release-updater.yml](../templates/github-actions/release-updater.yml) to automate multi-OS builds and signed releases.
