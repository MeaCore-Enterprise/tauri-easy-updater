# Primeros Pasos con `tauri-easy-updater` v1.0

Esta guía te muestra cómo integrar `tauri-easy-updater` en una aplicación de escritorio **Tauri v2** con seguridad de producción en menos de 5 minutos.

## Requisitos previos

- **Tauri v2** (`tauri >= 2.0`, `@tauri-apps/api >= 2.0`)
- **Rust** `>= 1.77`
- **Node.js** `>= 20` (para el SDK frontend y el CLI de releases)

---

## Paso 1 — Instalar el Plugin Rust

Agrega `tauri-easy-updater` en `src-tauri/Cargo.toml`:

```toml
[dependencies]
tauri-easy-updater = "1.0"
```

Configura y registra el plugin en `src-tauri/src/lib.rs`:

```rust
use tauri_easy_updater::types::UpdateChannel;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_easy_updater::Builder::new()
                .github("MeaCore-Enterprise", "mi-app")
                .channel(UpdateChannel::Stable)
                // Bloquea el origen en Rust para que un XSS en el WebView no pueda desviar actualizaciones:
                .lock_config(true)
                // Opcional: activa verificación criptográfica Ed25519 (RFC 8032 estricta)
                // .public_key("teu-pub-v1:TU_CLAVE_PUBLICA_DE_TAURI_EU_KEYGEN")
                .build()
                .expect("configuración inválida de tauri-easy-updater"),
        )
        .run(tauri::generate_context!())
        .expect("error al ejecutar la aplicación Tauri");
}
```

> [!TIP]
> Al configurar `.github("owner", "repo")` en Rust, el plugin restringe automáticamente las peticiones y enlaces del navegador a `github.com`, `api.github.com` y `*.githubusercontent.com`.

---

## Paso 2 — Habilitar Capabilities de Tauri v2

Tauri v2 bloquea todos los comandos IPC de plugins por defecto hasta que se declaran en un archivo de capabilities.

Agrega `"easy-updater:default"` en `src-tauri/capabilities/default.json`:

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Permisos por defecto para la ventana principal",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "easy-updater:default"
  ]
}
```

Si una ventana secundaria solo debe *consultar* actualizaciones sin descargar ni instalar, otórgale `"easy-updater:read-only"`.

---

## Paso 3 — Instalar y Conectar el SDK Frontend

```bash
pnpm add @meacore/tauri-easy-updater
# o: npm install @meacore/tauri-easy-updater
```

### Opción A: React (`@meacore/tauri-easy-updater/react`)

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
    // currentVersion se detecta automáticamente desde Cargo.toml / tauri.conf.json en Tauri v2
    // El proveedor ya está bloqueado en Rust con lock_config(true)
    mode: 'hybrid',
    checkOnStartup: true,
    checkIntervalMs: 60 * 60 * 1000, // verificar cada hora
  });

  return (
    <main>
      {updateInfo?.hasUpdate && !isDismissed && (
        <UpdateModal
          appName="MiApp"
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
      <h1>Mi App Tauri v2</h1>
    </main>
  );
}
```

### Opción B: Vanilla JS / Vue / Svelte / Solid (`@meacore/tauri-easy-updater`)

```ts
import { createUpdaterClient } from '@meacore/tauri-easy-updater';

const updater = createUpdaterClient({ mode: 'hybrid' });

updater.subscribe((state) => {
  if (state.status === 'downloading' && state.progress) {
    console.log(`Descargando: ${state.progress.percent ?? 0}%`);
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

## Paso 4 — Publicar tu Primer Manifiesto de Release

Tras ejecutar `pnpm tauri build`:

```bash
# Opcional: genera un par de claves Ed25519 una sola vez (¡jamás subas tauri-eu.key a Git!)
npx @meacore/tauri-easy-updater-cli keygen

# Genera el manifiesto v2 con hashes SHA-256 automáticos y firma opcional
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://github.com/MeaCore-Enterprise/mi-app/releases/download/v1.1.0" \
  --artifacts-dir "./src-tauri/target/release/bundle" \
  --notes-file "./RELEASE_NOTES.md" \
  --sign-key ./tauri-eu.key

# Valida el manifiesto, hashes locales y firma antes de subir
npx @meacore/tauri-easy-updater-cli validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict

# Sube update-manifest.json al Release de GitHub
GITHUB_TOKEN=ghp_... npx @meacore/tauri-easy-updater-cli publish \
  --repo MeaCore-Enterprise/mi-app \
  --tag v1.1.0 \
  --overwrite
```

Siguientes pasos:
- Revisa [Arquitectura y Seguridad](arquitectura-y-seguridad.md) para conocer el modelo de amenazas y todas las capas de blindaje.
- Copia [templates/github-actions/release-updater.yml](../../templates/github-actions/release-updater.yml) para automatizar builds multi-OS y releases firmados.
