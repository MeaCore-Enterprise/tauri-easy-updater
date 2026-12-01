# Guía del SDK Frontend (`@meacore/tauri-easy-updater`)

El paquete frontend expone dos puntos de entrada limpios:

1. **`@meacore/tauri-easy-updater`** — Núcleo TypeScript agnóstico sin dependencia de React (`UpdaterClient`, proveedores, SemVer 2.0.0 y validadores de seguridad).
2. **`@meacore/tauri-easy-updater/react`** — Hooks para React 18+ (`useUpdater`, `useUpdateChecker`), presets i18n (`en` / `es`) y componentes accesibles (`UpdateBanner`, `UpdateModal`).

---

## Máquina de Estados Core (`UpdaterClient`)

```text
idle ─▶ checking ─┬─▶ up-to-date
                  ├─▶ available ─▶ downloading ─▶ verifying ─▶ ready ─▶ installing
                  └─▶ error
```

### Modos de Entrega (`mode`)

- **`'hybrid'` (por defecto)**: Dentro de Tauri v2, si el manifiesto incluye `sha256`, `applyUpdate()` descarga con progreso en vivo, verifica integridad y lanza el instalador nativo. Si no hay checksum (manifiesto v1) o estás en navegador web, abre la URL HTTPS validada en el navegador.
- **`'download'`**: Siempre usa descarga verificada dentro de la app + lanzamiento del instalador nativo.
- **`'browser'`**: Modo ligero — siempre abre la URL HTTPS validada en el navegador.

### Vanilla JS / TypeScript

```ts
import { createUpdaterClient, createGitHubProvider } from '@meacore/tauri-easy-updater';

const updater = createUpdaterClient({
  // Opcional si ya configuraste y bloqueaste el proveedor en Rust:
  provider: createGitHubProvider({ owner: 'MeaCore-Enterprise', repo: 'mi-app' }),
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

### Ejemplo con Vue 3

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

### Ejemplo con Svelte 4 / 5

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

## Hooks y Componentes React (`@meacore/tauri-easy-updater/react`)

### `useUpdater(config)` / `useUpdateChecker(config)`

Ambos hooks calculan una huella estable de configuración, por lo que pasar `createGitHubProvider(...)` inline dentro del render **nunca provoca bucles infinitos de peticiones**.

```tsx
import { useUpdater, UpdateBanner, UpdateModal } from '@meacore/tauri-easy-updater/react';

export function UpdaterUI() {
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

  // Modal bloqueante para actualizaciones críticas de seguridad, banner discreto para las opcionales:
  if (updateInfo.mandatory) {
    return (
      <UpdateModal
        appName="MiApp"
        updateInfo={updateInfo}
        status={status}
        progress={progress}
        error={error}
        onUpdate={() => applyUpdate()}
        onCancel={cancelDownload}
        locale="es"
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
      locale="es"
    />
  );
}
```

### Internacionalización (`locale` y `labels`)

`UpdateBanner` y `UpdateModal` incluyen presets completos en inglés (`locale="en"`, por defecto) y español (`locale="es"`), y permiten sobrescribir cualquier texto:

```tsx
<UpdateBanner
  updateInfo={updateInfo}
  locale="es"
  labels={{
    bannerTitle: '¡MiApp {latestVersion} ya está lista!',
    updateNow: 'Instalar actualización',
  }}
  onUpdate={() => applyUpdate()}
  onDismiss={dismiss}
/>
```

### Actualizaciones Obligatorias y Accesibilidad

- Cuando `updateInfo.mandatory === true`:
  - `client.dismiss()` no tiene efecto.
  - `UpdateBanner` y `UpdateModal` muestran la etiqueta **Actualización obligatoria**, ocultan los botones de cerrar/postergar y bloquean el cierre con `Escape` o clic fuera del modal.
- `UpdateModal` incluye `role="dialog"`, `aria-modal="true"`, `aria-labelledby` y soporte de teclado (`Escape` en actualizaciones opcionales).
- Las barras de progreso exponen `role="progressbar"`, `aria-valuemin="0"`, `aria-valuemax="100"` y `aria-valuenow`.
