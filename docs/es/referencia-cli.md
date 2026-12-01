# Referencia del CLI (`tauri-eu` / `@meacore/tauri-easy-updater-cli`)

El CLI automatiza todo el ciclo de vida de releases: inicialización del proyecto, generación de claves Ed25519, creación de manifiestos v2 con SHA-256, firma criptográfica, validación en CI y publicación en GitHub Releases.

```bash
npm install -g @meacore/tauri-easy-updater-cli
# o sin instalación global:
npx @meacore/tauri-easy-updater-cli <comando> [opciones]
```

---

## `tauri-eu init`

Inicializa `updater.config.json` detectando automáticamente `src-tauri/tauri.conf.json` (Tauri v2) o `tauri.conf.json`.

```bash
# Asistente interactivo
tauri-eu init

# Modo no interactivo para CI
tauri-eu init --provider github --owner MeaCore-Enterprise --repo mi-app --channel stable
```

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--provider <tipo>` | interactivo | `github` \| `http` \| `s3` |
| `--owner <owner>` | interactivo | Organización o usuario de GitHub |
| `--repo <repo>` | interactivo | Nombre del repositorio GitHub |
| `--manifest-url <url>` | interactivo | URL HTTPS del manifiesto (`http`) |
| `--bucket-url <url>` | interactivo | URL HTTPS base del bucket (`s3`) |
| `--channel <canal>` | `stable` | Canal de release por defecto |
| `--manifest-name <nombre>` | `update-manifest.json` | Nombre del archivo de manifiesto |
| `--output <ruta>` | `./updater.config.json` | Ruta del archivo generado |

---

## `tauri-eu keygen`

Genera un par de claves Ed25519 compatible con `Builder::public_key(...)` en Rust.

```bash
tauri-eu keygen --out-private ./tauri-eu.key --out-public ./tauri-eu.pub
```

- Escribe la clave privada con permisos **`0600`** en sistemas POSIX.
- No sobrescribe archivos existentes a menos que pases `--force`.
- Imprime `teu-pub-v1:<base64>` para Rust y guarda `teu-sec-v1:<base64>` para usar en secretos CI como `TAURI_EU_PRIVATE_KEY`.

---

## `tauri-eu generate-manifest`

Escanea los bundles de Tauri v2, detecta todas las arquitecturas y formatos (conservando múltiples formatos por plataforma bajo `artifacts[]`), calcula hashes **SHA-256** y tamaño en bytes en streaming, y firma opcionalmente manifiesto y artefactos con Ed25519.

```bash
tauri-eu generate-manifest \
  --version 1.2.0 \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --base-url "https://github.com/MeaCore-Enterprise/mi-app/releases/download/v1.2.0" \
  --channel stable \
  --min-version 1.0.0 \
  --notes-file ./RELEASE_NOTES.md \
  --sign-key ./tauri-eu.key \
  --output ./update-manifest.json
```

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--version <semver>` | Auto-detectada | Lee `src-tauri/tauri.conf.json` o `[package]` de `src-tauri/Cargo.toml` si se omite. |
| `--artifacts-dir <dir>` | `./src-tauri/target/release/bundle` | Escanea recursivamente `.exe`, `.msi`, `.dmg`, `.pkg`, `.AppImage`, `.deb`, `.rpm`. |
| `--base-url <url>` | **Obligatorio** | URL base HTTPS donde estarán hospedados los artefactos. |
| `--channel <canal>` | `stable` | Canal (`stable`, `beta`, `alpha` o personalizado). |
| `--mandatory` | `false` | Marca la actualización como obligatoria. |
| `--min-version <semver>` | — | Versiones inferiores a esta tratarán la actualización como obligatoria. |
| `--notes <texto>` / `--notes-file <ruta>` | `CHANGELOG.md` | Notas de la versión. |
| `--sign-key <ruta>` | `TAURI_EU_PRIVATE_KEY` | Archivo de clave privada Ed25519 (o variable de entorno). |
| `--allow-http` | `false` | Permite `http://` (solo desarrollo local). |
| `--output <ruta>` | `./update-manifest.json` | Ruta del manifiesto de salida. |

---

## `tauri-eu sign`

Firma un `update-manifest.json` existente (y los artefactos con `sha256` que contenga) usando Ed25519.

```bash
TAURI_EU_PRIVATE_KEY="teu-sec-v1:..." tauri-eu sign --manifest ./update-manifest.json
```

---

## `tauri-eu validate` (alias: `verify`)

Valida esquema JSON, SemVer, URLs HTTPS, hashes SHA-256 y tamaños contra archivos locales, y firmas Ed25519. Retorna código de salida `1` si hay cualquier error — ideal como compuerta en CI.

```bash
tauri-eu validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict
```

| Opción | Descripción |
| :--- | :--- |
| `--manifest <ruta>` | Ruta al manifiesto JSON (por defecto `./update-manifest.json`). |
| `--public-key <clave>` | Clave pública Ed25519 (o variable `TAURI_EU_PUBLIC_KEY`). |
| `--public-key-file <ruta>` | Archivo con la clave pública (`tauri-eu.pub`). |
| `--artifacts-dir <dir>` | Comprueba que cada binario exista localmente y coincida en `sha256` y `size`. |
| `--strict` | Exige `schema_version >= 2`, `platforms` no vacío y `sha256` en todos los artefactos. |
| `--allow-http` | Permite URLs `http://` en pruebas locales. |

---

## `tauri-eu publish`

Valida y sube `update-manifest.json` (y opcionalmente los instaladores locales) a un GitHub Release.

```bash
GITHUB_TOKEN=ghp_... tauri-eu publish \
  --manifest ./update-manifest.json \
  --repo MeaCore-Enterprise/mi-app \
  --tag v1.2.0 \
  --create-release \
  --overwrite
```

| Opción | Por defecto | Descripción |
| :--- | :--- | :--- |
| `--manifest <ruta>` | `./update-manifest.json` | Manifiesto a validar y subir. |
| `--repo <owner/repo>` | `updater.config.json` | Repositorio destino en GitHub. |
| `--tag <tag>` | `v{manifest.version}` | Tag Git del Release. |
| `--overwrite` | `false` | Elimina el asset previo con el mismo nombre antes de subir. |
| `--create-release` | `false` | Crea el Release en GitHub automáticamente si el tag aún no existe. |
| `--draft` / `--prerelease` | `false` | Banderas al crear el Release con `--create-release`. |
| `--upload-artifacts <dir>` | — | Sube también todos los instaladores detectados en `<dir>`. |
| `--dry-run` | `false` | Valida y muestra las acciones sin realizar peticiones de red. |

> [!WARNING]
> Usa siempre la variable de entorno `GITHUB_TOKEN` en lugar de `--token`, ya que los argumentos de CLI quedan visibles en el historial de shell y en la tabla de procesos del SO.
