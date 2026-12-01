# Frontend SDK Guide (`@meacore/tauri-easy-updater`)

The frontend package ships two clean entry points:

1. **`@meacore/tauri-easy-updater`** — Zero-React, framework-agnostic TypeScript core (`UpdaterClient`, providers, SemVer 2.0.0, security helpers).
2. **`@meacore/tauri-easy-updater/react`** — React 18+ hooks (`useUpdater`, `useUpdateChecker`), i18n presets (`en` / `es`), and accessible UI components (`UpdateBanner`, `UpdateModal`).

---

## Core State Machine (`UpdaterClient`)

States flow deterministically:

```text
idle ─▶ checking ─┬─▶ up-to-date
                  ├─▶ available ─▶ downloading ─▶ verifying ─▶ ready ─▶ installing
                  └─▶ error
```

### Delivery Modes (`mode`)

- **`'hybrid'` (default)**: When running inside Tauri v2 and the manifest includes a `sha256` digest, `applyUpdate()` downloads in-app with live progress, verifies integrity, and launches the native installer. Otherwise (e.g. legacy v1 manifest without checksum or browser preview), it safely opens the validated HTTPS download URL in the browser.
- **`'download'`**: Always uses in-app verified download + native installer launch.
- **`'browser'`**: Lightweight mode — always opens the validated HTTPS download URL in the browser.

### Vanilla JS / TypeScript

```ts
import { createUpdaterClient, createGitHubProvider } from '@meacore/tauri-easy-updater';

const updater = createUpdaterClient({
  // Optional if configured & locked in Rust:
  provider: createGitHubProvider({ owner: 'MeaCore-Enterprise', repo: 'my-app' }),
  mode: 'hybrid',
});

updater.subscribe((state) => {
  console.log({
    status: state.status,
    latest: state.updateInfo?.latestVersion,
    percent: state.progress?.percent,
    error: state.error?.code,
  });
});

const info = await updater.check();
if (info?.hasUpdate) {
  await updater.applyUpdate();
}
```

### Vue 3 Example

```ts
import { onMounted, onUnmounted, shallowRef } from 'vue';
import { createUpdaterClient } from '@meacore/tauri-easy-updater';

export function useTauriUpdater() {
  const client = createUpdaterClient({ mode: 'hybrid' });
  const state = shallowRef(client.getState());
  const stop = client.subscribe((next) => {
    state.value = next;
  });

  onMounted(() => void client.check());
  onUnmounted(() => {
    stop();
    client.dispose();
  });

  return {
    state,
    checkNow: () => client.check(),
    applyUpdate: () => client.applyUpdate(),
    cancelDownload: () => client.cancelDownload(),
    dismiss: () => client.dismiss(),
  };
}
```

### Svelte 4 / 5 Store Example

```ts
import { readable } from 'svelte/store';
import { createUpdaterClient } from '@meacore/tauri-easy-updater';

export const updaterClient = createUpdaterClient({ mode: 'hybrid' });
export const updaterState = readable(updaterClient.getState(), (set) => {
  const unsub = updaterClient.subscribe(set);
  void updaterClient.check();
  return () => {
    unsub();
    updaterClient.dispose();
  };
});
```

---

## React Hooks & UI (`@meacore/tauri-easy-updater/react`)

### `useUpdater(config)` / `useUpdateChecker(config)`

Both hooks use stable configuration fingerprinting so passing inline providers (`createGitHubProvider(...)`) inside render **never causes infinite network loops**.

```tsx
import { useUpdater, UpdateBanner, UpdateModal } from '@meacore/tauri-easy-updater/react';

export function UpdaterBar() {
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
    mode: 'hybrid',
    checkIntervalMs: 30 * 60 * 1000,
  });

  if (!updateInfo?.hasUpdate || isDismissed) return null;

  // Use a blocking modal for mandatory security updates, and a sleek banner for regular ones:
  if (updateInfo.mandatory) {
    return (
      <UpdateModal
        appName="MyApp"
        updateInfo={updateInfo}
        status={status}
        progress={progress}
        error={error}
        onUpdate={() => applyUpdate()}
        onCancel={cancelDownload}
        locale="en"
      />
    );
  }

  return (
    <UpdateBanner
      updateInfo={updateInfo}
      status={status}
      progress={progress}
      error={error}
      onUpdate={() => applyUpdate()}
      onCancel={cancelDownload}
      onDismiss={dismiss}
      position="bottom"
      theme="auto"
      locale="en"
    />
  );
}
```

### Internationalization (`locale` & `labels`)

Both `UpdateBanner` and `UpdateModal` include built-in English (`locale="en"`, default) and Spanish (`locale="es"`) presets, plus full override support:

```tsx
<UpdateBanner
  updateInfo={updateInfo}
  locale="en"
  labels={{
    bannerTitle: 'MyApp {latestVersion} is ready!',
    updateNow: 'Install update',
  }}
  onUpdate={() => applyUpdate()}
  onDismiss={dismiss}
/>
```

### Mandatory Updates & Accessibility

- When `updateInfo.mandatory === true`:
  - `client.dismiss()` is a no-op.
  - Both `UpdateBanner` and `UpdateModal` show a red **Required update** badge, hide Close / Remind-me-later buttons, and disable `Escape` / backdrop dismissal.
- `UpdateModal` sets `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, and closes on `Escape` for optional updates.
- Progress bars expose `role="progressbar"`, `aria-valuemin="0"`, `aria-valuemax="100"`, and `aria-valuenow`.
