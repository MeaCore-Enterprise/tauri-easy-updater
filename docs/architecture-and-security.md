# Architecture & Security Model

`tauri-easy-updater` is engineered under a **zero-trust WebView** assumption: even if an attacker achieves Cross-Site Scripting (XSS) inside your frontend WebView, or intercepts traffic on an untrusted Wi-Fi network, the Rust plugin enforces strict security boundaries so the updater cannot be turned into an attack vector.

---

## Threat Model & Defenses

| Threat | Attack Surface | Defense in `tauri-easy-updater` v1.0 |
| :--- | :--- | :--- |
| **OS Command Injection (RCE)** | Malicious `downloadUrl` or XSS calling `open_url` / `install_update` | Zero shell invocation (`cmd.exe` and `/bin/sh` are never used). `open_url` parses URLs strictly, enforces `https://`, rejects shell metacharacters, control chars, leading `-`, credentials, and unescaped `%VAR%`, and launches via OS-native APIs (`ShellExecuteW`, LaunchServices, `xdg-open`). |
| **Arbitrary Path Execution** | Compromised WebView passing `/bin/sh` or malicious binary path to `install_update` | `install_update` **never accepts a file path** from IPC. It accepts only an opaque `downloadId` registered in Rust after successful download and verification. |
| **WebView Provider Hijacking / SSRF** | XSS overriding `manifestUrl` to `http://169.254.169.254` or attacker host | `.lock_config(true)` locks provider/URLs in Rust. Even when unlocked, `SecurityPolicy` blocks `http://`, loopback (`127.0.0.0/8`, `::1`, `localhost`), RFC 1918 private IPs, link-local metadata, CGNAT, and IPv4-mapped IPv6 via both sync check and async DNS lookup. |
| **HTTP Redirect SSRF / Allowlist Bypass** | Allowed origin returning `302 Location: http://127.0.0.1/...` or untrusted host | Custom `reqwest::redirect::Policy` re-validates **every redirect hop** against scheme, credentials, private IPs, host allowlist, and hop limit (`max_redirects = 5`), plus post-redirect DNS re-validation. `Authorization` headers are marked sensitive and never forwarded cross-origin. |
| **Supply-Chain Tampering / Compromised CDN** | Altered installer binary or manipulated manifest on S3/CDN/mirror | Streaming constant-time **SHA-256** verification (`require_sha256 = true` default) + optional **Ed25519** strict verification (`VerifyingKey::verify_strict`) over both the canonical manifest and binary digest. |
| **Signature Downgrade to Unsigned API** | Attacker deleting `update-manifest.json` so updater falls back to unsigned GitHub Releases API | Whenever `.public_key(...)` is set, fallback to unsigned GitHub Releases API metadata is **hard-blocked** with `INVALID_SIGNATURE`. |
| **TOCTOU & Symlink Swap** | Local process swapping verified installer in temp dir between download and launch | Private staging dir (`0700`) and `.part` files (`0600`). Immediately before launch, Rust checks `symlink_metadata` (rejects symlinks/non-files) and re-hashes the entire file on disk against the stored SHA-256 and byte size. |
| **Version Downgrade Attack** | Serving an older vulnerable release (`latest < current`) | `prevent_downgrade = true` (default) rejects older versions with `DOWNGRADE_BLOCKED`. |
| **Memory Exhaustion / Slowloris DoS** | Malicious server streaming gigabytes of JSON or stalling TCP forever | Async `reqwest` (`rustls`, TLS 1.2+) with hard caps (`max_manifest_bytes = 2 MiB`, `max_download_bytes = 1 GiB`) and connect (10s), request (30s), and stream idle (60s) timeouts. |

---

## Cryptographic Specification (Optional Ed25519 Mode)

When you enable `.public_key("teu-pub-v1:...")` in Rust and sign with `tauri-eu generate-manifest --sign-key ...` or `tauri-eu sign`:

1. **Key Format**:
   - Public key: `teu-pub-v1:<base64(32-byte raw Ed25519 public key)>` (bare Base64 is also accepted).
   - Private key: `teu-sec-v1:<base64(32-byte Ed25519 seed)>` (PKCS#8 PEM is also accepted). Written with `0o600` permissions by `tauri-eu keygen`.
2. **Manifest Canonicalization (RFC 8785 / JCS style)**:
   - Remove the top-level `"signature"` field from the JSON object.
   - Recursively sort all object keys by UTF-16 code unit order (identical in Rust `encode_utf16().cmp()` and JavaScript `Array.prototype.sort()`).
   - Serialize without insignificant whitespace.
   - Prepend the domain separator:
     ```text
     tauri-easy-updater:v1:manifest\n<canonical-json>
     ```
3. **Artifact Signature Payload**:
   - Domain-separated UTF-8 string preventing cross-domain or cross-version replay:
     ```text
     tauri-easy-updater:v1:artifact\n<lowercase-sha256-hex>\n<version>\n<platform-key>
     ```
4. **Strict Verification**:
   - Rust verifies signatures via `ed25519_dalek::VerifyingKey::verify_strict`, enforcing RFC 8032 cofactor checks and rejecting malleable or small-order signatures.

---

## Manifest v2 Schema (Backwards-Compatible with v1)

```json
{
  "schema_version": 2,
  "version": "1.2.0",
  "channel": "stable",
  "pub_date": "2026-11-26T10:00:00Z",
  "notes": "### Security & Improvements\n- Added Ed25519 verification",
  "mandatory": false,
  "min_version": "1.0.0",
  "signature": "<optional-base64-ed25519-manifest-signature>",
  "platforms": {
    "windows-x86_64": {
      "url": "https://github.com/org/app/releases/download/v1.2.0/App_1.2.0_x64-setup.exe",
      "sha256": "<64-char-lowercase-hex>",
      "size": 15482912,
      "format": "nsis",
      "signature": "<optional-base64-ed25519-artifact-signature>",
      "artifacts": [
        {
          "format": "nsis",
          "url": "https://github.com/org/app/releases/download/v1.2.0/App_1.2.0_x64-setup.exe",
          "sha256": "<64-char-lowercase-hex>",
          "size": 15482912,
          "signature": "<optional>"
        },
        {
          "format": "msi",
          "url": "https://github.com/org/app/releases/download/v1.2.0/App_1.2.0_x64_en-US.msi",
          "sha256": "<64-char-lowercase-hex>",
          "size": 16124000,
          "signature": "<optional>"
        }
      ]
    }
  }
}
```

Legacy **v1** manifests (`{ "version", "pub_date", "notes", "platforms": { "<key>": { "url" } } }`) remain fully parseable for `check_update` and browser-mode `open_url`.
