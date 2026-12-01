# @meacore/tauri-easy-updater-cli

Release lifecycle CLI (`tauri-eu`) for `tauri-easy-updater` v1.0: initialize configs, generate Ed25519 signing keys, build SHA-256 hashed v2 manifests, sign, validate in CI, and publish to GitHub Releases.

## Installation

```bash
npm install -g @meacore/tauri-easy-updater-cli
# or run without installing:
npx @meacore/tauri-easy-updater-cli --help
```

## Commands

```bash
# 1. Initialize updater.config.json (auto-detects src-tauri/tauri.conf.json)
tauri-eu init

# 2. (Optional) Generate an Ed25519 keypair (0600 private key)
tauri-eu keygen

# 3. Generate v2 manifest with SHA-256 digests and optional Ed25519 signature
tauri-eu generate-manifest \
  --base-url "https://github.com/myorg/myapp/releases/download/v1.2.0" \
  --artifacts-dir "./src-tauri/target/release/bundle" \
  --sign-key ./tauri-eu.key

# 4. Sign an existing manifest
tauri-eu sign --manifest ./update-manifest.json --key ./tauri-eu.key

# 5. Validate schema, local SHA-256 hashes, and Ed25519 signatures (CI gate)
tauri-eu validate \
  --manifest ./update-manifest.json \
  --public-key-file ./tauri-eu.pub \
  --artifacts-dir ./src-tauri/target/release/bundle \
  --strict

# 6. Publish manifest (and optional artifacts) to GitHub Releases
GITHUB_TOKEN=... tauri-eu publish --overwrite
```

## Full Documentation

- English: https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/docs/cli-reference.md
- Español: https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/docs/es/referencia-cli.md

## License

MIT
