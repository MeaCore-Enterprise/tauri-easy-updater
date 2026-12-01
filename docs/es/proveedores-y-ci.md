# Proveedores y Recetas de CI/CD

## 1. GitHub Releases (Repositorios Públicos y Privados)

### Repositorio Público (Sin consumir Rate Limit de la API)

```rust
tauri_easy_updater::Builder::new()
    .github("MeaCore-Enterprise", "mi-app")
    .lock_config(true)
    .build()?
```

En el canal `stable` sobre repositorios públicos, el plugin descarga `https://github.com/<owner>/<repo>/releases/latest/download/update-manifest.json` directamente sin consumir la cuota de la API REST de GitHub.

### Repositorio Privado

Mantén el token de GitHub estrictamente en Rust (¡nunca lo pases desde JavaScript!):

```rust
tauri_easy_updater::Builder::new()
    .github("MeaCore-Enterprise", "app-privada")
    .github_token_env("MY_APP_UPDATE_TOKEN") // PAT fine-grained con Contents: Read-only
    .lock_config(true)
    .build()?
```

- `Authorization: Bearer ...` se marca como cabecera sensible y **nunca** se reenvía a redirecciones hacia otros dominios ni aparece en mensajes de error.
- El plugin localiza el asset privado vía `api.github.com` y lo descarga con `Accept: application/octet-stream`.

### Canales de Release (`beta`, `alpha`)

```rust
use tauri_easy_updater::types::UpdateChannel;

tauri_easy_updater::Builder::new()
    .github("MeaCore-Enterprise", "mi-app")
    .channel(UpdateChannel::Beta)
    .lock_config(true)
    .build()?
```

Etiqueta tus versiones beta como `v1.2.0-beta.1` y genera el manifiesto con `--channel beta`.

---

## 2. Amazon S3, Cloudflare R2 o CloudFront

Estructura recomendada del bucket:

```text
https://updates.ejemplo.com/
├── latest/update-manifest.json
├── beta/update-manifest.json
└── releases/v1.2.0/
    ├── MiApp_1.2.0_x64-setup.exe
    ├── MiApp_1.2.0_universal.dmg
    └── MiApp_1.2.0_amd64.AppImage
```

Configuración en Rust:

```rust
tauri_easy_updater::Builder::new()
    .s3("https://updates.ejemplo.com", None) // resuelve latest/ o <canal>/update-manifest.json
    .public_key("teu-pub-v1:TU_CLAVE_PUBLICA")
    .lock_config(true)
    .build()?
```

Generación con CLI:

```bash
npx @meacore/tauri-easy-updater-cli generate-manifest \
  --base-url "https://updates.ejemplo.com/releases/v1.2.0" \
  --artifacts-dir ./release-bundles \
  --sign-key ./tauri-eu.key \
  --output ./update-manifest.json
```

Sube `./release-bundles/*` y `./update-manifest.json` (con `Cache-Control: max-age=60`) usando `aws s3 cp` o `wrangler r2 object put`.

---

## 3. Servidor HTTPS Personalizado (con Headers en Rust)

```rust
tauri_easy_updater::Builder::new()
    .manifest_url("https://api.ejemplo.com/v1/desktop/update-manifest.json")
    .http_header("X-App-Client", "desktop-v2")
    .allowed_hosts(["api.ejemplo.com", "cdn.ejemplo.com"])
    .public_key("teu-pub-v1:TU_CLAVE_PUBLICA")
    .lock_config(true)
    .build()?
```

> [!NOTE]
> Si tu manifiesto se sirve desde `api.ejemplo.com` y los instaladores desde `cdn.ejemplo.com`, incluye **ambos** hosts en `.allowed_hosts([...])` para que `download_update` y `open_url` permitan el CDN.

---

## 4. CI/CD Multi-OS Automatizado con GitHub Actions

Copia [templates/github-actions/release-updater.yml](../../templates/github-actions/release-updater.yml) en `.github/workflows/release-updater.yml` dentro de tu repositorio Tauri v2.

1. (Opcional, recomendado en producción) Ejecuta `npx @meacore/tauri-easy-updater-cli keygen`.
2. Agrega `TAURI_EU_PRIVATE_KEY` en **Settings → Secrets and variables → Actions → Secrets**.
3. Agrega `TAURI_EU_PUBLIC_KEY` en **Settings → Secrets and variables → Actions → Variables**.
4. Embebe `TAURI_EU_PUBLIC_KEY` en Rust con `.public_key("teu-pub-v1:...")`.
5. Publica un tag (`git tag v1.2.0 && git push origin v1.2.0`): GitHub Actions compila Windows, macOS Universal y Linux, calcula SHA-256, firma el manifiesto, lo valida en modo estricto y lo sube al Release automáticamente.
