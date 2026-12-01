# Arquitectura y Modelo de Seguridad

`tauri-easy-updater` está diseñado bajo el principio de **WebView de confianza cero (Zero-Trust WebView)**: incluso si un atacante consigue ejecutar Cross-Site Scripting (XSS) dentro del WebView o intercepta tráfico en una red Wi-Fi hostil, el plugin Rust impone límites de seguridad estrictos para que el actualizador nunca pueda convertirse en un vector de ataque.

---

## Modelo de Amenazas y Defensas

| Amenaza | Superficie de Ataque | Defensa en `tauri-easy-updater` v1.0 |
| :--- | :--- | :--- |
| **Inyección de Comandos OS (RCE)** | `downloadUrl` malicioso o XSS llamando a `open_url` / `install_update` | **Cero invocación de shells** (`cmd.exe` y `/bin/sh` jamás se ejecutan). `open_url` valida estrictamente `https://`, rechaza metacaracteres de shell, caracteres de control, prefijo `-`, credenciales embebidas y `%VAR%` sin escapar, y abre URLs vía API nativa del SO (`ShellExecuteW`, LaunchServices, `xdg-open`). |
| **Ejecución de Rutas Arbitrarias** | WebView comprometido enviando `/bin/sh` o un binario local a `install_update` | `install_update` **nunca acepta rutas de archivo** desde IPC. Solo acepta un `downloadId` opaco registrado internamente en Rust tras una descarga verificada. |
| **Secuestro de Proveedor / SSRF desde WebView** | XSS cambiando `manifestUrl` a `http://169.254.169.254` o dominio atacante | `.lock_config(true)` fija el proveedor en Rust. Incluso desbloqueado, `SecurityPolicy` bloquea `http://`, loopback (`127.0.0.0/8`, `::1`, `localhost`), redes privadas RFC 1918, metadatos cloud, CGNAT e IPv6 mapeado a IPv4 tanto en validación síncrona como por resolución DNS asíncrona. |
| **Bypass por Redirección HTTP (302)** | Host permitido redirigiendo a `http://127.0.0.1` o host malicioso | `reqwest::redirect::Policy` personalizada re-valida **cada salto de redirección** contra esquema, credenciales, IPs privadas, allowlist y límite de saltos (`max_redirects = 5`), además de re-validar DNS al destino final. `Authorization` se marca sensible y nunca se reenvía a otros orígenes. |
| **Manipulación Supply-Chain / CDN Comprometido** | Instalador alterado o manifiesto falsificado en S3/CDN/mirror | Verificación **SHA-256** en streaming con comparación en tiempo constante (`require_sha256 = true` por defecto) + verificación opcional **Ed25519** estricta (`VerifyingKey::verify_strict`) sobre manifiesto canónico y binario. |
| **Downgrade de Firma hacia API sin Firmar** | Atacante borrando `update-manifest.json` para forzar fallback a GitHub API sin firma | Cuando `.public_key(...)` está configurado, el fallback a metadatos sin firma de la API de GitHub queda **bloqueado automáticamente** (`INVALID_SIGNATURE`). |
| **Ataque TOCTOU / Symlink Swap** | Proceso local sustituyendo el instalador en `/tmp` entre descarga y ejecución | Directorio temporal privado (`0700`) y archivos `.part` (`0600`). Justo antes de ejecutar, Rust comprueba `symlink_metadata` (rechaza symlinks) y vuelve a calcular el SHA-256 completo del archivo en disco. |
| **Ataque de Downgrade de Versión** | Servir una versión antigua con vulnerabilidades conocidas (`latest < current`) | `prevent_downgrade = true` (por defecto) rechaza versiones anteriores con `DOWNGRADE_BLOCKED`. |
| **Agotamiento de Memoria (OOM) / Slowloris** | Servidor malicioso enviando GB de JSON o congelando la conexión TCP | `reqwest` asíncrono (`rustls`, TLS 1.2+) con límites duros (`max_manifest_bytes = 2 MiB`, `max_download_bytes = 1 GiB`) y timeouts de conexión (10s), metadata (30s) e inactividad de descarga (60s). |

---

## Especificación Criptográfica (Modo Ed25519 Opcional)

Al activar `.public_key("teu-pub-v1:...")` en Rust y firmar con `tauri-eu generate-manifest --sign-key ...` o `tauri-eu sign`:

1. **Formato de Claves**:
   - Clave pública: `teu-pub-v1:<base64(32 bytes Ed25519)>` (también acepta Base64 sin prefijo).
   - Clave privada: `teu-sec-v1:<base64(32 bytes semilla Ed25519)>` (también acepta PKCS#8 PEM). `tauri-eu keygen` la guarda con permisos `0o600`.
2. **Canonicalización de Manifiesto (estilo RFC 8785 / JCS)**:
   - Se elimina el campo raíz `"signature"`.
   - Se ordenan recursivamente todas las claves de objetos JSON por orden de unidades de código UTF-16 (idéntico en Rust `encode_utf16().cmp()` y JavaScript `Array.prototype.sort()`).
   - Se serializa sin espacios innecesarios y se antepone el separador de dominio:
     ```text
     tauri-easy-updater:v1:manifest\n<json-canónico>
     ```
3. **Payload de Firma de Artefacto**:
   - Cadena UTF-8 con separación de dominio para impedir reutilización entre dominios o versiones:
     ```text
     tauri-easy-updater:v1:artifact\n<sha256-hex-minúsculas>\n<versión>\n<plataforma>
     ```
4. **Verificación Estricta**:
   - Rust verifica con `ed25519_dalek::VerifyingKey::verify_strict`, aplicando comprobaciones RFC 8032 completas que rechazan firmas maleables o puntos de orden pequeño.

---

## Esquema de Manifiesto v2 (Retrocompatible con v1)

```json
{
  "schema_version": 2,
  "version": "1.2.0",
  "channel": "stable",
  "pub_date": "2026-11-26T10:00:00Z",
  "notes": "### Seguridad y Mejoras\n- Verificación Ed25519 agregada",
  "mandatory": false,
  "min_version": "1.0.0",
  "signature": "<firma-ed25519-base64-opcional>",
  "platforms": {
    "windows-x86_64": {
      "url": "https://github.com/org/app/releases/download/v1.2.0/App_1.2.0_x64-setup.exe",
      "sha256": "<64-caracteres-hex-minúsculas>",
      "size": 15482912,
      "format": "nsis",
      "signature": "<firma-artefacto-base64-opcional>",
      "artifacts": [
        {
          "format": "nsis",
          "url": "https://github.com/org/app/releases/download/v1.2.0/App_1.2.0_x64-setup.exe",
          "sha256": "<64-caracteres-hex-minúsculas>",
          "size": 15482912
        },
        {
          "format": "msi",
          "url": "https://github.com/org/app/releases/download/v1.2.0/App_1.2.0_x64_en-US.msi",
          "sha256": "<64-caracteres-hex-minúsculas>",
          "size": 16124000
        }
      ]
    }
  }
}
```

Los manifiestos **v1** heredados (`{ "version", "pub_date", "notes", "platforms": { "<clave>": { "url" } } }`) siguen funcionando para `check_update` y modo navegador (`open_url`).
