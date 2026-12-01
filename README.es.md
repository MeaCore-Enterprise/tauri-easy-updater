# tauri-easy-updater

> **Actualizaciones seguras y sin fricción para aplicaciones Tauri v2.**  
> Modo sin llaves endurecido por defecto (HTTPS estricto, allowlist de hosts, anti-SSRF/RCE, SHA-256 en streaming, anti-TOCTOU) + firmas criptográficas Ed25519 opcionales (RFC 8032 estricto).

[![CI](https://github.com/MeaCore-Enterprise/tauri-easy-updater/actions/workflows/test.yml/badge.svg)](https://github.com/MeaCore-Enterprise/tauri-easy-updater/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](packages/core/LICENSE)
[![Docs & Playground](https://img.shields.io/badge/Docs%20%26%20Playground-tauri--easy--updater.pages.dev-ea7c2b)](https://tauri-easy-updater.pages.dev/?lang=es)

🌐 **Sitio Web Oficial, Playground en Vivo y Documentación (`EN / ES`)**: [https://tauri-easy-updater.pages.dev/?lang=es](https://tauri-easy-updater.pages.dev/?lang=es)  
🇺🇸 **Prefer English?** Read the main documentation in [README.md](README.md) and [docs/](docs/getting-started.md).

---

## ¿Por qué `tauri-easy-updater` v1.0?

- **Nativo para Tauri v2**: Construido sobre `tauri = "2"`, sistema granular de permissions/capabilities, IPC asíncrono y compatibilidad total con Ubuntu 24.04 / WebKitGTK 4.1.
- **Motor de Actualización Híbrido**:
  - **Descarga verificada dentro de la app**: Descarga en streaming con progreso en tiempo real, cancelación, verificación SHA-256 + Ed25519 opcional y lanzamiento seguro del instalador nativo (sin shells).
  - **Modo navegador ligero**: Abre la URL HTTPS validada en el navegador del usuario cuando prefieres no gestionar archivos en disco.
- **Seguridad con Defensa en Profundidad**:
  - **Cero ejecución de shells**: Jamás invoca `cmd.exe`, `/bin/sh` ni shells intermedios.
  - **`SecurityPolicy` inmutable en Rust (`lock_config(true)`)**: Incluso si un XSS compromete el WebView, no puede desviar el origen de las actualizaciones.
  - **HTTPS estricto (TLS 1.2+) y Anti-SSRF**: Bloquea `http://`, loopback (`127.0.0.1`, `::1`, `localhost`), redes privadas RFC 1918, metadatos cloud (`169.254.169.254`) y bypasses en cada salto de redirección HTTP.
  - **Anti-TOCTOU y Anti-Symlink**: Re-calcula el SHA-256 en disco justo antes de lanzar el instalador y jamás acepta rutas arbitrarias desde JavaScript.
  - **Firmas Ed25519 opcionales** en 1 comando (`tauri-eu keygen`) con verificación estricta `verify_strict` y JSON canónico RFC 8785.
- **Core Agnóstico + `/react`**: Usa `UpdaterClient` en **Vanilla JS, Vue, Svelte, Solid, Angular o React**, más hooks y componentes React accesibles (WCAG/ARIA) con soporte integrado en español e inglés (`UpdateBanner`, `UpdateModal`).
- **Proveedores y Canales de Producción**: GitHub Releases (repos públicos y privados), HTTP genérico y S3 / Cloudflare R2 / CloudFront; canales (`stable`, `beta`, `alpha`); actualizaciones obligatorias (`mandatory` y `min_version`); soporte multi-arquitectura (`x86_64`, `aarch64`, `darwin-universal`) y multi-formato (`.exe`/NSIS, `.msi`, `.dmg`, `.pkg`, `.AppImage`, `.deb`, `.rpm`).

---

## Inicio Rápido (Tauri v2)

### 1. Plugin Rust (`src-tauri/Cargo.toml`)

```toml
[dependencies]
tauri-easy-updater = "1.0"
```

Registra y blinda el plugin en `src-tauri/src/lib.rs`:

```rust
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_easy_updater::Builder::new()
                .github("MeaCore-Enterprise", "mi-app")
                .lock_config(true) // impide que el frontend altere el proveedor o URLs
                // Verificación criptográfica Ed25519 opcional (nivel enterprise):
                // .public_key("teu-pub-v1:TU_CLAVE_PUBLICA_BASE64")
                .build()
                .expect("error al configurar tauri-easy-updater"),
        )
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación tauri");
}
```

Habilita el permiso en `src-tauri/capabilities/default.json`:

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

### 2. SDK Frontend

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
    mode: 'hybrid',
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
          locale="es"
        />
      )}
      {/* tu aplicación */}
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

### 3. Generar, Validar y Publicar Manifiestos (`@meacore/tauri-easy-updater-cli`)

```bash
# (Opcional) Genera un par de claves Ed25519 una sola vez para firma criptográfica
npx @meacore/tauri-easy-updater-cli keygen

# Genera el manifiesto v2 con hashes SHA-256 automáticos y firma Ed25519 opcional
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://github.com/miorg/miapp/releases/download/v1.2.0" \
  --artifacts-dir "./src-tauri/target/release/bundle" \
  --sign-key ./tauri-eu.key

# Valida esquema, SHA-256 locales y firma Ed25519 antes de publicar
npx @meacore/tauri-easy-updater-cli validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict

# Publica en GitHub Releases (usando la variable de entorno GITHUB_TOKEN)
GITHUB_TOKEN=... npx @meacore/tauri-easy-updater-cli publish --overwrite
```

Para automatizar releases completos en GitHub Actions, copia [templates/github-actions/release-updater.yml](templates/github-actions/release-updater.yml) en tu proyecto.

---

## Documentación Completa en Español

- [Primeros pasos (Tauri v2)](docs/es/primeros-pasos.md)
- [Arquitectura, Seguridad y Modelo de Amenazas](docs/es/arquitectura-y-seguridad.md)
- [Referencia API del Plugin Rust y Permisos](docs/es/api-plugin-rust.md)
- [SDK Frontend (Core Agnóstico y React)](docs/es/sdk-frontend.md)
- [Referencia completa del CLI (`tauri-eu`)](docs/es/referencia-cli.md)
- [Proveedores (GitHub, S3/R2, HTTP) y CI/CD](docs/es/proveedores-y-ci.md)
- [Guía de migración (`v0.1` → `v1.0`)](docs/es/migracion-v0-a-v1.md)
- [Política de Seguridad (`SECURITY.md`)](SECURITY.md)
- [Registro de cambios (`CHANGELOG.md`)](CHANGELOG.md)

## Sitio Web y Portal de Documentación (Cloudflare Pages)

El monorepo incluye el portal web oficial bilingüe (`EN / ES`) con playground interactivo en [`apps/web`](apps/web), alimentado directamente desde los archivos Markdown de este repositorio.

Para desplegarlo en **Cloudflare Pages** (**Workers & Pages → Create → Pages → Connect to Git**):

- **Build command**: `pnpm web:build`
- **Build output directory**: `apps/web/dist`
- **Directorio raíz**: `/`
- **Variables de entorno**: `NODE_VERSION = 22` y `PNPM_VERSION = 12.21.0`

Los headers de seguridad (`apps/web/public/_headers`) y redirecciones SPA (`apps/web/public/_redirects`) se empaquetan automáticamente en `apps/web/dist`.

## Licencia

MIT — ver [LICENSE](packages/core/LICENSE).
