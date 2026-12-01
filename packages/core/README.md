# @meacore/tauri-easy-updater

Framework-agnostic TypeScript SDK + optional `/react` hooks and accessible UI components for `tauri-easy-updater` v1.0 (Tauri v2).

## Installation

```bash
pnpm add @meacore/tauri-easy-updater
```

## Entry Points

- `@meacore/tauri-easy-updater` — Zero-React core (`UpdaterClient`, `createGitHubProvider`, `createHttpProvider`, `createS3Provider`, SemVer 2.0.0 & security utilities). Compatible with Vanilla JS, Vue, Svelte, Solid, Angular, and React.
- `@meacore/tauri-easy-updater/react` — React 18+ hooks (`useUpdater`, `useUpdateChecker`) and accessible UI (`UpdateBanner`, `UpdateModal`) with built-in English & Spanish i18n, live download progress bars, cancel/retry controls, and mandatory update locking.

## Quick Example (React)

```tsx
import { useUpdater, UpdateModal } from '@meacore/tauri-easy-updater/react';

export function UpdaterOverlay() {
  const { updateInfo, status, progress, error, isDismissed, applyUpdate, cancelDownload, dismiss } =
    useUpdater({ mode: 'hybrid' });

  if (!updateInfo?.hasUpdate || isDismissed) return null;

  return (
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
  );
}
```

## Full Documentation

- English: https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/docs/frontend-sdk.md
- Español: https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/docs/es/sdk-frontend.md

## License

MIT
