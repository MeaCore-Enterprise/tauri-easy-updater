# Migration Guide: `v0.1.x` → `v1.0.0`

`v1.0.0` is a complete security and Tauri v2 upgrade that fixes critical vulnerabilities and breaking runtime bugs from `v0.1.0`.

## Summary of Breaking Changes

| Area | `v0.1.x` | `v1.0.0` |
| :--- | :--- | :--- |
| **Tauri version** | Tauri v1 (`tauri = "1"`, `@tauri-apps/api ^1`) | **Tauri v2** (`tauri = "2"`, `@tauri-apps/api ^2`) |
| **Capabilities** | None (Tauri v1 allowlist) | Must add `"easy-updater:default"` to `src-tauri/capabilities/default.json` |
| **Rust initialization** | `tauri_easy_updater::init()` | Recommended: `tauri_easy_updater::Builder::new().github(...).lock_config(true).build()?` (`init()` still exists for quick prototyping) |
| **React imports** | `@meacore/tauri-easy-updater` | **`@meacore/tauri-easy-updater/react`** (core remains at `@meacore/tauri-easy-updater` without React) |
| **IPC field casing** | Broken `snake_case` in Rust vs `camelCase` in TS | Consistent **`camelCase`** everywhere |
| **HTTP URLs** | Allowed plain `http://` | **HTTPS required by default** (use `.allow_insecure_http(true)` only in local dev) |
| **In-app downloads** | Not supported (browser open only) | Supported via `mode: 'hybrid'` / `'download'`; **SHA-256 required by default** |
| **Default UI language** | Hardcoded Spanish only | **English default** + built-in Spanish (`locale="es"`) + custom `labels` |

---

## Step-by-Step Upgrade

### 1. Update Rust (`src-tauri/Cargo.toml` & `src-tauri/src/lib.rs`)

```toml
[dependencies]
tauri = "2"
tauri-easy-updater = "1.0"
```

```rust
// Before (v0.1):
// .plugin(tauri_easy_updater::init())

// After (v1.0 — recommended hardened setup):
.plugin(
    tauri_easy_updater::Builder::new()
        .github("myorg", "myapp")
        .lock_config(true)
        .build()
        .expect("failed to configure updater"),
)
```

### 2. Add Tauri v2 Capability (`src-tauri/capabilities/default.json`)

```json
{
  "permissions": ["core:default", "easy-updater:default"]
}
```

### 3. Update Frontend Imports & Hook Usage

```tsx
// Before (v0.1):
import { useUpdateChecker, UpdateBanner, createGitHubProvider } from '@meacore/tauri-easy-updater';

// After (v1.0):
import { useUpdater, UpdateBanner } from '@meacore/tauri-easy-updater/react';

function App() {
  const { updateInfo, status, progress, error, isDismissed, applyUpdate, cancelDownload, dismiss } =
    useUpdater({ mode: 'hybrid' });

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
          locale="es" // preserve Spanish UI if desired
        />
      )}
    </>
  );
}
```

### 4. Re-generate Manifests with SHA-256 (v2)

Run the updated CLI to include `schema_version: 2`, `sha256`, and `size` (plus optional Ed25519 `--sign-key`):

```bash
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://github.com/myorg/myapp/releases/download/v1.2.0"
```

Legacy v1 manifests still work for update checks and `mode: 'browser'`, while v2 manifests unlock verified in-app downloads with progress bars.
