# Referencia API del Plugin Rust (`tauri-easy-updater`)

## Configuración con `Builder`

Configura el plugin en `src-tauri/src/lib.rs`:

```rust
use std::time::Duration;
use tauri_easy_updater::types::{InstallerFormat, UpdateChannel};

let updater = tauri_easy_updater::Builder::new()
    // Proveedor (elige uno):
    .github("MeaCore-Enterprise", "mi-app")
    // .manifest_url("https://updates.ejemplo.com/manifest.json")
    // .s3("https://cdn.ejemplo.com", Some("latest/update-manifest.json".into()))

    // Opciones del proveedor:
    .manifest_asset_name("update-manifest.json")
    .fallback_to_release_api(true)
    .channel(UpdateChannel::Stable)
    .preferred_format(InstallerFormat::Nsis)

    // Repositorios privados de GitHub (el token nunca sale de Rust):
    .github_token_env("MY_APP_GITHUB_TOKEN")

    // Controles de seguridad (defensa en profundidad):
    .lock_config(true)
    .allowed_hosts(["github.com", "api.github.com", "*.githubusercontent.com"])
    .public_key("teu-pub-v1:TU_CLAVE_PUBLICA_BASE64")
    .require_sha256(true)
    .prevent_downgrade(true)

    // Límites y resiliencia de red:
    .max_manifest_bytes(2 * 1024 * 1024)
    .max_download_bytes(1024 * 1024 * 1024)
    .timeouts(
        Duration::from_secs(10),
        Duration::from_secs(30),
        Duration::from_secs(60),
    )
    .max_retries(3)
    .build()
    .expect("error al configurar el actualizador");
```

### Tabla de Métodos

| Método | Valor por defecto | Descripción |
| :--- | :--- | :--- |
| `.github(owner, repo)` | — | Configura GitHub Releases y fija automáticamente los hosts oficiales de GitHub en la allowlist. |
| `.manifest_asset_name(name)` | `"update-manifest.json"` | Personaliza el nombre del asset JSON en GitHub Releases. |
| `.fallback_to_release_api(bool)` | `true` | Usa la API de Releases si el asset devuelve 404 (desactivado automáticamente si hay `.public_key`). |
| `.manifest_url(url)` | — | Configura un endpoint HTTPS genérico y añade su host a la allowlist por defecto. |
| `.http_header(name, value)` | — | Agrega un header HTTP en Rust (p. ej. API key) para `.manifest_url(...)`. |
| `.s3(bucket_url, path)` | — | Configura un bucket S3 / Cloudflare R2 / CloudFront. |
| `.channel(UpdateChannel)` | `Stable` | Canal de actualizaciones (`Stable`, `Beta`, `Alpha` o `Custom(String)`). |
| `.preferred_format(InstallerFormat)` | Default del SO | Formato preferido (`Nsis`, `Msi`, `Dmg`, `Pkg`, `AppImage`, `Deb`, `Rpm`). |
| `.public_key(str)` | `None` | Activa verificación Ed25519 estricta (RFC 8032) sobre manifiestos y artefactos. |
| `.allowed_hosts(iter)` | Hosts del proveedor | Lista blanca explícita con soporte exacto (`updates.acme.com`) y subdominios (`*.cloudfront.net`). |
| `.lock_config(bool)` | `false` | Si es `true`, rechaza cualquier intento desde JS de cambiar proveedor o URL (`CONFIG_LOCKED`). |
| `.require_sha256(bool)` | `true` | Exige digest SHA-256 válido para `download_update`. |
| `.prevent_downgrade(bool)` | `true` | Bloquea versiones anteriores a la actual (`DOWNGRADE_BLOCKED`). |
| `.github_token(t)` / `.github_token_env(var)` | `None` | Autenticación para repositorios privados de GitHub únicamente en Rust. |
| `.allow_insecure_http(bool)` | `false` | **Solo desarrollo/pruebas.** Permite `http://`. |
| `.allow_private_ips(bool)` | `false` | **Solo desarrollo/pruebas.** Permite IPs privadas/loopback. |
| `.download_dir(PathBuf)` | Subdir temporal del SO | Cambia la carpeta privada (`0700`) donde se guardan descargas verificadas. |

---

## Permisos y Capabilities en Tauri v2

El script `build.rs` autogenera los permisos granulares:

- **`easy-updater:default`**: Habilita los 6 comandos (`check_update`, `download_update`, `cancel_download`, `install_update`, `open_url`, `get_platform`).
- **`easy-updater:read-only`**: Permite únicamente `check_update` y `get_platform`.
- **Granulares por comando**: `easy-updater:allow-check-update`, `easy-updater:allow-download-update`, `easy-updater:allow-cancel-download`, `easy-updater:allow-install-update`, `easy-updater:allow-open-url`, `easy-updater:allow-get-platform` (y sus equivalentes `deny-*`).

---

## Comandos IPC y Eventos

| Comando (`plugin:easy-updater\|<nombre>`) | Descripción |
| :--- | :--- |
| `check_update(params?)` | Descarga y valida el manifiesto, verifica firma/SemVer/anti-downgrade y devuelve `UpdateInfo` en `camelCase`. |
| `download_update(params)` | Descarga en streaming a `.part` privado, emite `easy-updater://download-progress` (máx. cada 100ms), verifica SHA-256 + Ed25519 opcional y devuelve `DownloadResult` con `downloadId`. |
| `cancel_download(downloadId)` | Cancela cooperativamente una descarga activa y elimina el `.part`. |
| `install_update(downloadId)` | Verifica que no sea symlink, re-verifica el SHA-256 en disco (anti-TOCTOU) y lanza el instalador nativo sin invocar ningún shell. |
| `open_url(url)` | Valida estrictamente la URL (`https://`, allowlist, anti-inyección) y la abre con la API nativa del SO (`open::that_detached`). |
| `get_platform()` | Devuelve `{ os, arch, key, supportedFormats }`. |

### Códigos de Error Estructurados (`{ code, message }`)

`INVALID_URL`, `INSECURE_SCHEME`, `DISALLOWED_HOST`, `SSRF_BLOCKED`, `INVALID_INPUT`, `CONFIG_LOCKED`, `NETWORK_ERROR`, `TIMEOUT`, `RESPONSE_TOO_LARGE`, `INVALID_MANIFEST`, `INVALID_VERSION`, `INVALID_SIGNATURE`, `MISSING_CHECKSUM`, `CHECKSUM_MISMATCH`, `SIZE_MISMATCH`, `DOWNGRADE_BLOCKED`, `PLATFORM_NOT_FOUND`, `DOWNLOAD_CANCELLED`, `DOWNLOAD_NOT_FOUND`, `TAMPERING_DETECTED`, `INSTALL_FAILED`, `OPEN_URL_FAILED`, `IO_ERROR`.
