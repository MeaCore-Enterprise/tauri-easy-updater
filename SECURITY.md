# Security Policy

`tauri-easy-updater` is designed with **defense in depth** so desktop applications can deliver updates safely even in hostile network environments or under WebView compromise (XSS).

## Supported Versions

| Version | Tauri Target | Security Support |
| :--- | :--- | :--- |
| `1.x` | Tauri v2 | Active security fixes |
| `0.1.x` | Tauri v1 | End of life — upgrade to `1.0.0` immediately |

> [!CAUTION]
> Versions `0.1.x` contained a critical OS command injection vulnerability in `open_url` on Windows (`cmd /C start`) and lacked HTTPS/SSRF/integrity enforcement. All users should migrate to `1.0.0`.

## Security Architecture Highlights

1. **Zero Shell Execution**: Neither `open_url` nor `install_update` ever spawns `cmd.exe`, `/bin/sh`, or any intermediate shell. URLs are strictly validated (`https://`, host allowlist, no credentials, no control characters, no leading `-`, no unescaped `%VAR%`) and opened through OS-native APIs (`ShellExecuteW`, LaunchServices, `xdg-open`).
2. **Rust-Enforced Security Policy (`lock_config`)**: Applications can pin their provider, allowed hosts, private tokens, and public keys inside Rust so a compromised WebView cannot redirect update checks or trigger SSRF.
3. **Anti-SSRF & Per-Hop Redirect Validation**: Connections to loopback (`127.0.0.0/8`, `::1`, `localhost`), RFC 1918 private networks, link-local cloud metadata (`169.254.169.254`), and IPv4-mapped IPv6 addresses are blocked at both URL validation time (including DNS lookup) and on every HTTP redirect hop.
4. **TLS 1.2+ Only & Bounded I/O**: Plain `http://` is blocked by default. Manifests (default 2 MiB) and downloads (default 1 GiB) enforce strict byte limits and connect/request/idle timeouts to prevent OOM and hanging threads.
5. **Atomic SHA-256 & Anti-TOCTOU Launch**: Downloads stream into private `0o600` `.part` files inside a `0o700` directory, are verified with constant-time SHA-256 comparison, and are registered internally by `download_id`. `install_update` never accepts raw paths from JavaScript, refuses symlinks, and re-hashes the binary immediately before launching.
6. **Optional RFC 8032 Strict Ed25519 Signatures**: When `.public_key(...)` is configured in Rust, both manifests (via canonical RFC 8785 JSON) and downloaded artifacts are verified with `ed25519_dalek::VerifyingKey::verify_strict` using domain separation (`tauri-easy-updater:v1:manifest` / `tauri-easy-updater:v1:artifact`). Falling back to unsigned GitHub Releases API metadata is automatically blocked when a public key is active.
7. **Anti-Downgrade & Mandatory Security Releases**: Versions older than the running app are rejected by default (`prevent_downgrade`), and `mandatory` / `min_version` updates prevent UI dismissal.

## Handling Signing Keys Safely

- Generate keys with `tauri-eu keygen`, which writes the private key with mode `0600`.
- **Never commit** `*.key` files to version control.
- Store the private key exclusively in CI/CD encrypted secrets (`TAURI_EU_PRIVATE_KEY`) and rotate immediately if exposure is suspected.
- Embed only the public key (`teu-pub-v1:...`) in your Rust application binary.

## Reporting a Vulnerability

Please **do not** open public GitHub issues for undisclosed security vulnerabilities.

1. Use **GitHub Private Vulnerability Reporting** under the repository's **Security** tab (`https://github.com/MeaCore-Enterprise/tauri-easy-updater/security/advisories/new`).
2. Include affected version(s), platform/OS, reproduction steps or failing test case, and impact assessment.
3. We aim to acknowledge reports within **48 hours** and deliver a coordinated fix and advisory as quickly as possible.
