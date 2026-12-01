# Contributing to `tauri-easy-updater`

Thank you for your interest in contributing! This repository is a monorepo containing:

- `crates/tauri-easy-updater` — Rust plugin for Tauri v2
- `packages/core` — `@meacore/tauri-easy-updater` (framework-agnostic TypeScript SDK + `/react`)
- `packages/cli` — `@meacore/tauri-easy-updater-cli` (`tauri-eu` release CLI)

## Prerequisites

- **Node.js** `>= 20` and **pnpm** `>= 9`
- **Rust** `>= 1.77` with `rustfmt` and `clippy`
- On Linux (Ubuntu 24.04):
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
    librsvg2-dev libssl-dev pkg-config build-essential
  ```

## Local Development Workflow

```bash
# Install JavaScript/TypeScript workspace dependencies
pnpm install

# Run linters, typechecks, unit/component tests, and builds
pnpm lint
pnpm typecheck
pnpm test
pnpm build

# Run Rust formatting, Clippy (deny warnings), and full unit/integration/security tests
pnpm rust:check
```

## Security Guidelines for Contributors

Any PR modifying networking, URL handling, filesystem access, crypto, or IPC commands **must**:

1. Never spawn a shell (`cmd.exe`, `sh`, `bash`, `powershell`) or pass unvalidated strings to OS launchers.
2. Preserve `SecurityPolicy` invariants (HTTPS-only default, host allowlist, anti-SSRF IP/DNS/redirect checks, byte limits, timeouts).
3. Include **negative security tests** proving malicious inputs are rejected.
4. Keep canonical JSON and Ed25519 test vectors passing identically in both Rust and Node.js CLI.

## Pull Request Checklist

- [ ] All JS/TS checks pass (`pnpm lint && pnpm typecheck && pnpm test && pnpm build`)
- [ ] All Rust checks pass (`pnpm rust:check`)
- [ ] Documentation updated in both English (`docs/`) and Spanish (`docs/es/`) when adding or changing public APIs
- [ ] No private keys, tokens, or lockfile duplicates committed
