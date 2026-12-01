# Changelog

All notable changes to `tauri-easy-updater` are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-11-26

Massive security, architecture, and Tauri v2 production overhaul across all three packages (`tauri-easy-updater`, `@meacore/tauri-easy-updater`, `@meacore/tauri-easy-updater-cli`).

### Security Fixes
- **CRITICAL**: Eliminated OS command injection and arbitrary scheme/executable execution in `open_url` (removed Windows `cmd /C start` shell invocation; enforced strict HTTPS validation, host allowlist, anti-flag/metacharacter validation, and native OS opener via `open::that_detached`).
- **CRITICAL**: Added cryptographic integrity enforcement — streaming constant-time SHA-256 verification required by default for in-app downloads + optional RFC 8032 strict Ed25519 signature verification (`verify_strict`) for manifests (RFC 8785 canonical JSON) and binary artifacts with domain separation.
- **HIGH**: Added Rust-enforced `SecurityPolicy` with `lock_config(true)` (prevents XSS/IPC from redirecting update sources), host allowlists, strict GitHub `owner`/`repo` validation, IPC header smuggling protection, and anti-SSRF IP + DNS + per-hop HTTP redirect validation.
- **HIGH**: Migrated all Rust commands to `async` with shared `reqwest` (`rustls`, TLS 1.2+), connect/request/idle timeouts, hard manifest/download byte caps (anti-OOM), and exponential backoff retries.
- **HIGH**: Implemented atomic private downloads (`0700` dir / `0600` `.part`), server-side `download_id` registry (frontend can never supply arbitrary paths to `install_update`), symlink rejection, and anti-TOCTOU SHA-256 re-verification immediately before launching native installers without shells.
- **MEDIUM**: Added frontend URL safety guards (`assertSafeRemoteUrl`) on browser fallbacks and deprecated CLI `--token` argument in favor of `GITHUB_TOKEN`.

### Added
- **Tauri v2 migration**: Native `tauri = "2"`, `tauri-plugin` build-time permissions (`easy-updater:default`, `easy-updater:read-only`, and per-command permissions), and `@tauri-apps/api ^2.0.0`.
- **Hybrid update engine**: Streaming in-app download (`download_update`), real-time throttled progress events (`easy-updater://download-progress`), cooperative cancellation (`cancel_download`), native installer launch (`install_update`), and lightweight browser mode (`open_url`).
- **Manifest v2 schema** (backwards-compatible with v1): `schema_version`, `channel`, `mandatory`, `min_version`, `sha256`, `size`, `format`, `signature`, and multi-format `artifacts[]`.
- **Production providers & multi-arch**: Private GitHub repository support (Rust-side Bearer token never leaked to WebView or cross-origin redirects), release channels (`stable`, `beta`, `alpha`), `darwin-universal` fallback, `windows-aarch64`, `linux-aarch64`, `.exe` (NSIS), `.msi`, `.dmg`, `.pkg`, `.AppImage`, `.deb`, and `.rpm`.
- **Framework-agnostic TypeScript SDK + `/react` subpath**: Pure `UpdaterClient` state machine usable in Vanilla JS, Vue, Svelte, Solid, Angular, and React; `@meacore/tauri-easy-updater/react` with `useUpdater`, `useUpdateChecker`, built-in EN/ES i18n, live progress bars, cancel/retry controls, mandatory lock, and WCAG/ARIA accessible `UpdateBanner` & `UpdateModal`.
- **Full lifecycle CLI (`tauri-eu`)**: Added `keygen`, `sign`, and `validate` (`verify`) commands; upgraded `init`, `generate-manifest` (Tauri v2 detection, multi-arch/multi-format, auto SHA-256, optional Ed25519 signing), and `publish` (`--overwrite`, `--create-release`, `--upload-artifacts`, `--dry-run`).
- **Automated testing & CI/CD**: Full Rust unit/integration/negative-security test suite, Vitest + React Testing Library suites, CLI E2E + cross-language Ed25519 vector tests, hardened Ubuntu 24.04 CI/publish workflows, and a reusable GitHub Actions user template.
- **Complete bilingual documentation (EN + ES)**: `README.md`, `README.es.md`, `SECURITY.md`, `CONTRIBUTING.md`, `docs/`, and `docs/es/`.

### Fixed
- Fixed `snake_case` vs `camelCase` IPC mismatch between Rust `UpdateInfo` and TypeScript SDK.
- Fixed React infinite request loop when passing inline `createGitHubProvider(...)` calls.
- Fixed macOS platform detection (`Darwin` now properly normalizes to `darwin`).
- Fixed pure-JS fallback hardcoding `hasUpdate: true` and picking arbitrary platforms.
- Fixed Rust GitHub provider crashing when release `body` or `published_at` is `null`.
- Fixed `isDismissed` remaining stuck across newer versions and allowed mandatory updates to bypass dismissal.
- Fixed false `PlatformNotFound` errors when already up-to-date.
- Fixed strict SemVer 2.0.0 parsing (`+build`, multi-hyphen prereleases, rejecting malformed inputs).
- Fixed dark-mode contrast on `UpdateModal` close button.
- Removed duplicate `package-lock.json` and cleaned ignored files from Git tracking.

## [0.1.0] - 2026-04-30
- Initial prototype for Tauri v1.
