# CLI Reference (`tauri-eu` / `@meacore/tauri-easy-updater-cli`)

The CLI automates your entire release workflow: project setup, Ed25519 key generation, SHA-256 manifest generation, signing, CI validation, and GitHub Releases publishing.

```bash
npm install -g @meacore/tauri-easy-updater-cli
# or run via npx:
npx @meacore/tauri-easy-updater-cli <command> [options]
```

---

## `tauri-eu init`

Initializes `updater.config.json` and auto-detects `src-tauri/tauri.conf.json` (Tauri v2) or `tauri.conf.json`.

```bash
# Interactive setup
tauri-eu init

# Non-interactive CI setup
tauri-eu init --provider github --owner MeaCore-Enterprise --repo my-app --channel stable
```

| Option | Default | Description |
| :--- | :--- | :--- |
| `--provider <type>` | interactive | `github` \| `http` \| `s3` |
| `--owner <owner>` | interactive | GitHub organization or user |
| `--repo <repo>` | interactive | GitHub repository name |
| `--manifest-url <url>` | interactive | HTTPS manifest URL (`http` provider) |
| `--bucket-url <url>` | interactive | HTTPS bucket base URL (`s3` provider) |
| `--channel <channel>` | `stable` | Default release channel |
| `--manifest-name <name>` | `update-manifest.json` | Manifest asset filename |
| `--output <path>` | `./updater.config.json` | Destination config file path |

---

## `tauri-eu keygen`

Generates an Ed25519 signing keypair compatible with `tauri-easy-updater`'s Rust `Builder::public_key(...)`.

```bash
tauri-eu keygen --out-private ./tauri-eu.key --out-public ./tauri-eu.pub
```

- Writes the private key with mode **`0600`** on POSIX systems.
- Refuses to overwrite existing files unless `--force` is passed.
- Outputs `teu-pub-v1:<base64>` for embedding in Rust and `teu-sec-v1:<base64>` for storing in CI secrets as `TAURI_EU_PRIVATE_KEY`.

---

## `tauri-eu generate-manifest`

Scans your Tauri v2 bundle directory, detects all architectures and installer formats (preserving multiple formats per platform under `artifacts[]`), computes streaming **SHA-256** digests and byte sizes, and optionally signs the manifest and every artifact with Ed25519.

```bash
tauri-eu generate-manifest \
  --version 1.2.0 \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --base-url "https://github.com/MeaCore-Enterprise/my-app/releases/download/v1.2.0" \
  --channel stable \
  --min-version 1.0.0 \
  --notes-file ./RELEASE_NOTES.md \
  --sign-key ./tauri-eu.key \
  --output ./update-manifest.json
```

| Option | Default | Description |
| :--- | :--- | :--- |
| `--version <semver>` | Auto-detected | Reads `src-tauri/tauri.conf.json` or `[package]` in `src-tauri/Cargo.toml` when omitted. |
| `--artifacts-dir <dir>` | `./src-tauri/target/release/bundle` | Recursively scans for `.exe`, `.msi`, `.dmg`, `.pkg`, `.AppImage`, `.deb`, `.rpm`. |
| `--base-url <url>` | **Required** | HTTPS base URL where artifacts are hosted. |
| `--channel <channel>` | `stable` | Release channel (`stable`, `beta`, `alpha`, or custom). |
| `--mandatory` | `false` | Marks the update as mandatory in the manifest. |
| `--min-version <semver>` | — | Clients older than this version automatically treat the update as mandatory. |
| `--notes <text>` / `--notes-file <path>` | `CHANGELOG.md` | Release notes markdown/plain text. |
| `--sign-key <path>` | `TAURI_EU_PRIVATE_KEY` env | Ed25519 private key file (or set `TAURI_EU_PRIVATE_KEY` env var). |
| `--allow-http` | `false` | Allows `http://` base URL (local dev/tests only). |
| `--output <path>` | `./update-manifest.json` | Output manifest JSON path. |

---

## `tauri-eu sign`

Signs an existing `update-manifest.json` (and any hashed artifacts inside it) using Ed25519.

```bash
TAURI_EU_PRIVATE_KEY="teu-sec-v1:..." tauri-eu sign --manifest ./update-manifest.json
```

---

## `tauri-eu validate` (alias: `verify`)

Validates manifest JSON structure, SemVer, HTTPS URLs, optional local file SHA-256/sizes, and Ed25519 signatures. Exits with code `1` on any failure — ideal as a CI gate before publishing.

```bash
tauri-eu validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict
```

| Option | Description |
| :--- | :--- |
| `--manifest <path>` | Path to manifest JSON (default `./update-manifest.json`). |
| `--public-key <key>` | Public key string (or `TAURI_EU_PUBLIC_KEY` env var). |
| `--public-key-file <path>` | Path to public key file (`tauri-eu.pub`). |
| `--artifacts-dir <dir>` | Verifies every referenced file exists locally and matches `sha256` & `size`. |
| `--strict` | Requires `schema_version >= 2`, non-empty `platforms`, and `sha256` on all artifacts. |
| `--allow-http` | Allows `http://` URLs during local testing. |

---

## `tauri-eu publish`

Validates and uploads `update-manifest.json` (and optionally local installer binaries) to a GitHub Release.

```bash
GITHUB_TOKEN=ghp_... tauri-eu publish \
  --manifest ./update-manifest.json \
  --repo MeaCore-Enterprise/my-app \
  --tag v1.2.0 \
  --create-release \
  --overwrite
```

| Option | Default | Description |
| :--- | :--- | :--- |
| `--manifest <path>` | `./update-manifest.json` | Manifest file to validate and upload. |
| `--repo <owner/repo>` | `updater.config.json` | Target GitHub repository. |
| `--tag <tag>` | `v{manifest.version}` | Git tag of the GitHub Release. |
| `--overwrite` | `false` | Deletes conflicting release asset with the same filename before uploading. |
| `--create-release` | `false` | Creates the GitHub Release automatically if the tag has no release yet. |
| `--draft` / `--prerelease` | `false` | Release flags when combined with `--create-release`. |
| `--upload-artifacts <dir>` | — | Also uploads all detected installer binaries from `<dir>`. |
| `--dry-run` | `false` | Runs validation and prints planned actions without network requests. |

> [!WARNING]
> Always supply your GitHub token via the `GITHUB_TOKEN` environment variable rather than `--token`, which can leak into shell history and OS process tables.
