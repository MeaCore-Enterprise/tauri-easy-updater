# tauri-easy-updater

Hardened Tauri v2 auto-update plugin featuring a hybrid update engine (streaming SHA-256 verified in-app download + native no-shell installer launch, or safe HTTPS browser open), Rust-enforced `SecurityPolicy`, anti-SSRF/RCE/TOCTOU defenses, and optional RFC 8032 strict Ed25519 signature verification.

## Installation

Add to `src-tauri/Cargo.toml`:

```toml
[dependencies]
tauri-easy-updater = "1.0"
```

## Usage (`src-tauri/src/lib.rs`)

```rust
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri_easy_updater::Builder::new()
                .github("MeaCore-Enterprise", "my-app")
                .lock_config(true)
                // Optional enterprise Ed25519 signature check:
                // .public_key("teu-pub-v1:YOUR_BASE64_PUBLIC_KEY")
                .build()
                .expect("failed to configure updater"),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

Add `"easy-updater:default"` (or `"easy-updater:read-only"`) to `src-tauri/capabilities/default.json`.

## Full Documentation

- English: https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/docs/rust-plugin-api.md
- Español: https://github.com/MeaCore-Enterprise/tauri-easy-updater/blob/main/docs/es/api-plugin-rust.md

## License

MIT
