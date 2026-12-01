# Guía de Migración: `v0.1.x` → `v1.0.0`

`v1.0.0` representa una renovación completa de seguridad y arquitectura para Tauri v2 que elimina las vulnerabilidades críticas y errores funcionales de `v0.1.0`.

## Resumen de Cambios Incompatibles (Breaking Changes)

| Área | `v0.1.x` | `v1.0.0` |
| :--- | :--- | :--- |
| **Versión de Tauri** | Tauri v1 (`tauri = "1"`, `@tauri-apps/api ^1`) | **Tauri v2** (`tauri = "2"`, `@tauri-apps/api ^2`) |
| **Permisos / Capabilities** | No existían (allowlist v1) | Debes agregar `"easy-updater:default"` en `src-tauri/capabilities/default.json` |
| **Inicialización en Rust** | `tauri_easy_updater::init()` | Recomendado: `tauri_easy_updater::Builder::new().github(...).lock_config(true).build()?` (`init()` se mantiene como atajo) |
| **Imports de React** | `@meacore/tauri-easy-updater` | **`@meacore/tauri-easy-updater/react`** (el core sin React queda en `@meacore/tauri-easy-updater`) |
| **Serialización IPC** | Desajuste roto `snake_case` vs `camelCase` | **`camelCase`** consistente en Rust y TypeScript |
| **URLs HTTP** | Permitía `http://` sin cifrar | **HTTPS obligatorio por defecto** (`.allow_insecure_http(true)` solo en desarrollo) |
| **Descargas en app** | No soportadas (solo navegador) | Soportadas con `mode: 'hybrid'` / `'download'`; **SHA-256 obligatorio por defecto** |
| **Idioma por defecto en UI** | Español fijo sin configuración | **Inglés por defecto** + español integrado (`locale="es"`) + `labels` personalizables |

---

## Paso a Paso para Actualizar

### 1. Actualizar Rust (`src-tauri/Cargo.toml` y `src-tauri/src/lib.rs`)

```toml
[dependencies]
tauri = "2"
tauri-easy-updater = "1.0"
```

```rust
// Antes (v0.1):
// .plugin(tauri_easy_updater::init())

// Ahora (v1.0 — configuración blindada recomendada):
.plugin(
    tauri_easy_updater::Builder::new()
        .github("miorg", "miapp")
        .lock_config(true)
        .build()
        .expect("error al configurar el actualizador"),
)
```

### 2. Agregar Capability de Tauri v2 (`src-tauri/capabilities/default.json`)

```json
{
  "permissions": ["core:default", "easy-updater:default"]
}
```

### 3. Actualizar Imports y Hook en Frontend

```tsx
// Antes (v0.1):
import { useUpdateChecker, UpdateBanner, createGitHubProvider } from '@meacore/tauri-easy-updater';

// Ahora (v1.0):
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
          locale="es"
        />
      )}
    </>
  );
}
```

### 4. Regenerar Manifiestos con SHA-256 (v2)

Ejecuta el nuevo CLI para incluir `schema_version: 2`, `sha256` y `size` (y opcionalmente `--sign-key`):

```bash
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://github.com/miorg/miapp/releases/download/v1.2.0"
```

Los manifiestos v1 anteriores siguen sirviendo para comprobar versiones y usar `mode: 'browser'`, mientras que los manifiestos v2 habilitan la descarga verificada in-app con barra de progreso.
