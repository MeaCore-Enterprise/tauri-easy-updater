use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::time::Duration;

use url::{Host, Url};

use crate::error::{UpdaterError, UpdaterResult};
use crate::types::InstallerFormat;

/// Host matching rule for the URL allowlist.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HostPattern {
    /// Matches an exact ASCII hostname (case-insensitive), e.g. `github.com`.
    Exact(String),
    /// Matches any subdomain of the given base domain (e.g. `*.githubusercontent.com`
    /// matches `objects.githubusercontent.com` but NOT `evilgithubusercontent.com`).
    Subdomain(String),
}

impl HostPattern {
    /// Parse a host pattern string such as `"github.com"` or `"*.githubusercontent.com"`.
    pub fn parse(raw: &str) -> UpdaterResult<Self> {
        let trimmed = raw.trim().to_ascii_lowercase();
        if trimmed.is_empty() {
            return Err(UpdaterError::InvalidInput(
                "Host pattern cannot be empty".into(),
            ));
        }

        if let Some(rest) = trimmed.strip_prefix("*.") {
            validate_domain_label_chars(rest)?;
            if !rest.contains('.') {
                return Err(UpdaterError::InvalidInput(format!(
                    "Wildcard host pattern '{raw}' is too broad; include at least a domain and TLD"
                )));
            }
            Ok(Self::Subdomain(rest.to_string()))
        } else {
            validate_domain_label_chars(&trimmed)?;
            Ok(Self::Exact(trimmed))
        }
    }

    pub fn matches(&self, host: &str) -> bool {
        let lower = host.trim_end_matches('.').to_ascii_lowercase();
        match self {
            Self::Exact(expected) => lower == *expected,
            Self::Subdomain(base) => {
                if lower.len() <= base.len() + 1 {
                    return false;
                }
                lower.ends_with(base) && lower.as_bytes()[lower.len() - base.len() - 1] == b'.'
            }
        }
    }
}

fn validate_domain_label_chars(host: &str) -> UpdaterResult<()> {
    if host.is_empty() || host.len() > 253 {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid hostname length: '{host}'"
        )));
    }
    if host.starts_with('.') || host.ends_with('.') || host.contains("..") {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid hostname syntax: '{host}'"
        )));
    }
    if !host
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
    {
        return Err(UpdaterError::InvalidInput(format!(
            "Hostname contains disallowed characters: '{host}'"
        )));
    }
    Ok(())
}

/// Immutable security policy enforced on the Rust side for every IPC command.
#[derive(Debug, Clone)]
pub struct SecurityPolicy {
    /// Allow `http://` URLs. Defaults to `false` (strict HTTPS-only).
    pub allow_insecure_http: bool,
    /// Allow connections to private/loopback/link-local IPs. Defaults to `false`.
    pub allow_private_ips: bool,
    /// Optional host allowlist. When non-empty, every manifest, redirect, download,
    /// and browser-open URL must match at least one pattern.
    pub allowed_hosts: Vec<HostPattern>,
    /// When `true`, frontend IPC calls cannot override Rust-configured providers or URLs.
    pub lock_config: bool,
    /// Require a valid SHA-256 checksum for in-app downloads (`download_update`). Defaults to `true`.
    pub require_sha256: bool,
    /// Optional 32-byte Ed25519 verifying key. When set, every manifest (and artifact on download)
    /// must carry a valid RFC 8032 strict signature.
    pub public_key: Option<[u8; 32]>,
    /// Block updates whose version is strictly older than the current app version. Defaults to `true`.
    pub prevent_downgrade: bool,
    /// Hard byte cap for manifest JSON downloads (default 2 MiB).
    pub max_manifest_bytes: u64,
    /// Hard byte cap for installer downloads (default 1 GiB).
    pub max_download_bytes: u64,
    /// TCP/TLS connection timeout (default 10s).
    pub connect_timeout: Duration,
    /// Request timeout for metadata/manifest fetches (default 30s).
    pub request_timeout: Duration,
    /// Idle read timeout for streaming installer downloads (default 60s).
    pub download_idle_timeout: Duration,
    /// Maximum HTTP redirect hops allowed (default 5).
    pub max_redirects: usize,
    /// Maximum automatic retries for transient failures (default 3).
    pub max_retries: usize,
}

impl Default for SecurityPolicy {
    fn default() -> Self {
        Self {
            allow_insecure_http: false,
            allow_private_ips: false,
            allowed_hosts: Vec::new(),
            lock_config: false,
            require_sha256: true,
            public_key: None,
            prevent_downgrade: true,
            max_manifest_bytes: 2 * 1024 * 1024,
            max_download_bytes: 1024 * 1024 * 1024,
            connect_timeout: Duration::from_secs(10),
            request_timeout: Duration::from_secs(30),
            download_idle_timeout: Duration::from_secs(60),
            max_redirects: 5,
            max_retries: 3,
        }
    }
}

impl SecurityPolicy {
    /// Default host patterns trusted for GitHub Releases and their asset CDN redirects.
    pub fn github_default_hosts() -> Vec<HostPattern> {
        vec![
            HostPattern::Exact("github.com".into()),
            HostPattern::Exact("api.github.com".into()),
            HostPattern::Subdomain("githubusercontent.com".into()),
        ]
    }
}

/// Returns `true` if `ip` belongs to a loopback, private, link-local, unspecified,
/// multicast, CGNAT, benchmark, documentation, or reserved range.
pub fn is_restricted_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_restricted_ipv4(v4),
        IpAddr::V6(v6) => is_restricted_ipv6(v6),
    }
}

fn is_restricted_ipv4(ip: Ipv4Addr) -> bool {
    let octets = ip.octets();
    let is_cgnat = octets[0] == 100 && (octets[1] & 0b1100_0000) == 64;
    let is_benchmark = octets[0] == 198 && (octets[1] == 18 || octets[1] == 19);
    let is_reserved = octets[0] >= 240;
    let is_this_network = octets[0] == 0;

    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || is_cgnat
        || is_benchmark
        || is_reserved
        || is_this_network
}

fn is_restricted_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_restricted_ipv4(v4);
    }
    if let Some(v4) = ip.to_ipv4() {
        if !ip.is_loopback() && !ip.is_unspecified() {
            return is_restricted_ipv4(v4);
        }
    }
    let segs = ip.segments();
    let is_unique_local = (segs[0] & 0xfe00) == 0xfc00;
    let is_link_local = (segs[0] & 0xffc0) == 0xfe80;
    let is_site_local = (segs[0] & 0xffc0) == 0xfec0;
    let is_documentation = segs[0] == 0x2001 && segs[1] == 0x0db8;

    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || is_unique_local
        || is_link_local
        || is_site_local
        || is_documentation
}

fn is_restricted_hostname(host: &str) -> bool {
    let lower = host.trim_end_matches('.').to_ascii_lowercase();
    lower == "localhost"
        || lower.ends_with(".localhost")
        || lower == "ip6-localhost"
        || lower == "ip6-loopback"
        || lower.ends_with(".local")
        || lower.ends_with(".internal")
        || lower == "metadata.google.internal"
}

/// Synchronous URL validation against scheme, credentials, allowlist, and literal SSRF targets.
pub fn validate_remote_url_sync(raw: &str, policy: &SecurityPolicy) -> UpdaterResult<Url> {
    if raw.is_empty() {
        return Err(UpdaterError::InvalidUrl("URL cannot be empty".into()));
    }
    if raw.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return Err(UpdaterError::InvalidUrl(
            "URL contains whitespace or control characters".into(),
        ));
    }

    let url = Url::parse(raw).map_err(|e| UpdaterError::InvalidUrl(e.to_string()))?;
    validate_parsed_url_sync(&url, policy)?;
    Ok(url)
}

/// Validates an already-parsed URL (also called for every HTTP redirect hop).
pub fn validate_parsed_url_sync(url: &Url, policy: &SecurityPolicy) -> UpdaterResult<()> {
    match url.scheme() {
        "https" => {}
        "http" if policy.allow_insecure_http => {}
        other => {
            return Err(UpdaterError::InsecureScheme(format!(
                "Scheme '{other}' is not permitted"
            )));
        }
    }

    if !url.username().is_empty() || url.password().is_some() {
        return Err(UpdaterError::InvalidUrl(
            "Embedded credentials in URL are not permitted".into(),
        ));
    }

    let host = url
        .host()
        .ok_or_else(|| UpdaterError::InvalidUrl("URL is missing a host".into()))?;

    let host_str = match host {
        Host::Domain(domain) => {
            if !policy.allow_private_ips && is_restricted_hostname(domain) {
                return Err(UpdaterError::SsrfBlocked(domain.to_string()));
            }
            domain.to_string()
        }
        Host::Ipv4(v4) => {
            if !policy.allow_private_ips && is_restricted_ipv4(v4) {
                return Err(UpdaterError::SsrfBlocked(v4.to_string()));
            }
            v4.to_string()
        }
        Host::Ipv6(v6) => {
            if !policy.allow_private_ips && is_restricted_ipv6(v6) {
                return Err(UpdaterError::SsrfBlocked(v6.to_string()));
            }
            v6.to_string()
        }
    };

    if !policy.allowed_hosts.is_empty()
        && !policy.allowed_hosts.iter().any(|p| p.matches(&host_str))
    {
        return Err(UpdaterError::DisallowedHost(host_str));
    }

    Ok(())
}

/// Asynchronous URL validation adding DNS resolution checks to defend against
/// SSRF and DNS rebinding to private/loopback/metadata IP ranges.
pub async fn validate_remote_url(raw: &str, policy: &SecurityPolicy) -> UpdaterResult<Url> {
    let url = validate_remote_url_sync(raw, policy)?;

    if !policy.allow_private_ips {
        if let Some(Host::Domain(domain)) = url.host() {
            let port = url.port_or_known_default().unwrap_or(443);
            let addrs = tokio::net::lookup_host((domain, port))
                .await
                .map_err(|e| UpdaterError::NetworkError(format!("DNS resolution failed: {e}")))?;

            let mut resolved_any = false;
            for addr in addrs {
                resolved_any = true;
                if is_restricted_ip(addr.ip()) {
                    return Err(UpdaterError::SsrfBlocked(format!(
                        "Host '{domain}' resolved to restricted IP {}",
                        addr.ip()
                    )));
                }
            }
            if !resolved_any {
                return Err(UpdaterError::NetworkError(format!(
                    "DNS resolution returned no addresses for '{domain}'"
                )));
            }
        }
    }

    Ok(url)
}

/// Strict validation before handing a URL to the OS browser opener.
/// Eliminates OS command injection, shell metacharacters, flag injection (`-...`),
/// dangerous schemes (`file://`, `javascript:`, `smb://`, `ms-msdt:`), and unescaped `%VAR%`.
pub fn validate_open_url(raw: &str, policy: &SecurityPolicy) -> UpdaterResult<Url> {
    if raw.is_empty() {
        return Err(UpdaterError::InvalidUrl("URL cannot be empty".into()));
    }
    if raw.starts_with('-') {
        return Err(UpdaterError::InvalidUrl("URL cannot start with '-'".into()));
    }

    // Reject shell metacharacters and quotes defensively even though we never spawn a shell.
    const FORBIDDEN_CHARS: &[char] = &[
        '&', '|', '^', '<', '>', ';', '`', '"', '\'', '\\', '$', '(', ')', '!', '{', '}',
    ];
    if raw
        .chars()
        .any(|c| c.is_control() || c.is_whitespace() || FORBIDDEN_CHARS.contains(&c))
    {
        return Err(UpdaterError::InvalidUrl(
            "URL contains forbidden characters".into(),
        ));
    }

    // Reject raw `%VAR%` environment expansion patterns while permitting valid `%XX` URL encoding.
    let bytes = raw.as_bytes();
    for (idx, &b) in bytes.iter().enumerate() {
        if b == b'%' {
            let valid_pct = idx + 2 < bytes.len()
                && bytes[idx + 1].is_ascii_hexdigit()
                && bytes[idx + 2].is_ascii_hexdigit();
            if !valid_pct {
                return Err(UpdaterError::InvalidUrl(
                    "URL contains invalid percent-encoding".into(),
                ));
            }
        }
    }

    validate_remote_url_sync(raw, policy)
}

/// Validates a GitHub owner or repository identifier to prevent path traversal or query injection.
pub fn validate_github_ident(value: &str, field_name: &str) -> UpdaterResult<()> {
    if value.is_empty() || value.len() > 100 {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid GitHub {field_name}: length must be between 1 and 100"
        )));
    }
    if value == "." || value == ".." || value.contains("..") {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid GitHub {field_name}: path traversal sequence rejected"
        )));
    }
    let mut chars = value.chars();
    let Some(first) = chars.next() else {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid GitHub {field_name}"
        )));
    };
    if !first.is_ascii_alphanumeric() {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid GitHub {field_name}: must start with an alphanumeric character"
        )));
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.') {
        return Err(UpdaterError::InvalidInput(format!(
            "Invalid GitHub {field_name}: contains disallowed characters"
        )));
    }
    Ok(())
}

/// Validates a manifest asset filename (e.g. `update-manifest.json`), disallowing slashes and traversal.
pub fn validate_asset_filename(name: &str) -> UpdaterResult<()> {
    if name.is_empty() || name.len() > 255 {
        return Err(UpdaterError::InvalidInput(
            "Asset filename length must be between 1 and 255".into(),
        ));
    }
    if name == "."
        || name == ".."
        || name.contains("..")
        || name.contains('/')
        || name.contains('\\')
        || name.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(UpdaterError::InvalidInput(format!(
            "Unsafe asset filename rejected: '{name}'"
        )));
    }
    Ok(())
}

/// Extracts and validates a safe installer filename + format from a download URL.
pub fn safe_installer_filename(
    url: &Url,
    explicit_format: Option<InstallerFormat>,
) -> UpdaterResult<(String, InstallerFormat)> {
    let raw_name = url
        .path_segments()
        .and_then(|mut s| s.next_back())
        .filter(|seg| !seg.is_empty())
        .unwrap_or("");

    let format = explicit_format
        .or_else(|| InstallerFormat::from_filename(raw_name))
        .ok_or_else(|| {
            UpdaterError::InvalidInput(format!(
                "Unsupported or unrecognized installer format for '{raw_name}'"
            ))
        })?;

    // Sanitize basename strictly to ASCII alphanumeric, dash, underscore, and dot.
    let sanitized: String = raw_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect();

    let clean = sanitized.trim_start_matches('.');
    let final_name = if clean.is_empty() || clean.contains("..") || clean.len() > 180 {
        format!("installer.{}", format.extension())
    } else if InstallerFormat::from_filename(clean) == Some(format) {
        clean.to_string()
    } else {
        format!("{clean}.{}", format.extension())
    };

    Ok((final_name, format))
}

/// Validates custom HTTP headers coming from IPC (prevents smuggling or credential spoofing).
pub fn validate_ipc_header(name: &str, value: &str) -> UpdaterResult<()> {
    let lower = name.trim().to_ascii_lowercase();
    if lower.is_empty() || lower.len() > 128 {
        return Err(UpdaterError::InvalidInput(
            "Invalid HTTP header name".into(),
        ));
    }
    const FORBIDDEN_IPC_HEADERS: &[&str] = &[
        "host",
        "content-length",
        "transfer-encoding",
        "connection",
        "upgrade",
        "proxy-authorization",
        "cookie",
        "authorization",
    ];
    if FORBIDDEN_IPC_HEADERS.contains(&lower.as_str()) {
        return Err(UpdaterError::InvalidInput(format!(
            "Header '{name}' cannot be set from frontend IPC; configure sensitive headers in Rust"
        )));
    }
    if name.chars().any(|c| c.is_control() || c.is_whitespace())
        || value.chars().any(|c| c == '\r' || c == '\n' || c == '\0')
    {
        return Err(UpdaterError::InvalidInput(
            "Header contains forbidden control characters".into(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_pattern_matching_is_strict() {
        let exact = HostPattern::parse("GitHub.com").unwrap();
        assert!(exact.matches("github.com"));
        assert!(exact.matches("GITHUB.COM."));
        assert!(!exact.matches("api.github.com"));
        assert!(!exact.matches("evilgithub.com"));

        let wild = HostPattern::parse("*.githubusercontent.com").unwrap();
        assert!(wild.matches("objects.githubusercontent.com"));
        assert!(wild.matches("release-assets.githubusercontent.com"));
        assert!(!wild.matches("githubusercontent.com"));
        assert!(!wild.matches("evilgithubusercontent.com"));

        assert!(HostPattern::parse("*.com").is_err());
        assert!(HostPattern::parse("").is_err());
    }

    #[test]
    fn open_url_rejects_command_injection_and_dangerous_schemes() {
        let policy = SecurityPolicy::default();

        let malicious_inputs = [
            "",
            "http://example.com/app.exe",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "smb://attacker/share/payload.exe",
            "ms-msdt:/id PCWDiagnostic",
            "https://github.com/a/b&calc.exe",
            "https://github.com/a/b|whoami",
            "https://github.com/a/b^calc",
            "https://github.com/%PATH%/app.exe",
            "-a /Applications/Calculator.app",
            "https://user:pass@github.com/a/b",
            "https://github.com/a/b\ncalc",
            "https://127.0.0.1/app.exe",
            "https://localhost/app.exe",
            "https://169.254.169.254/latest/meta-data/",
            "https://[::1]/app.exe",
            "https://[::ffff:127.0.0.1]/app.exe",
            "https://10.0.0.1/app.exe",
            "https://192.168.1.1/app.exe",
            "https://172.16.0.1/app.exe",
        ];

        for bad in malicious_inputs {
            assert!(
                validate_open_url(bad, &policy).is_err(),
                "Expected malicious URL to be rejected: {bad}"
            );
        }

        // Valid HTTPS URL including valid percent-encoding (%20) MUST pass.
        assert!(validate_open_url(
            "https://github.com/MeaCore-Enterprise/app/releases/download/v1.0.0/My%20App_1.0.0.exe",
            &policy
        )
        .is_ok());
    }

    #[test]
    fn open_url_enforces_host_allowlist() {
        let policy = SecurityPolicy {
            allowed_hosts: SecurityPolicy::github_default_hosts(),
            ..SecurityPolicy::default()
        };
        assert!(validate_open_url(
            "https://github.com/org/repo/releases/download/v1/app.dmg",
            &policy
        )
        .is_ok());
        assert!(validate_open_url(
            "https://objects.githubusercontent.com/some/asset.exe",
            &policy
        )
        .is_ok());
        let err = validate_open_url("https://evil.example.com/app.exe", &policy).unwrap_err();
        assert_eq!(err.code(), crate::error::ErrorCode::DisallowedHost);
    }

    #[test]
    fn github_ident_rejects_traversal_and_injection() {
        assert!(validate_github_ident("MeaCore-Enterprise", "owner").is_ok());
        assert!(validate_github_ident("tauri_easy.updater", "repo").is_ok());
        for bad in [
            "",
            ".",
            "..",
            "../evil",
            "owner/repo",
            "owner?foo=bar",
            "owner#frag",
            "-leadingdash",
            "owner%2frepo",
        ] {
            assert!(
                validate_github_ident(bad, "owner").is_err(),
                "Expected bad ident to be rejected: {bad}"
            );
        }
    }

    #[test]
    fn safe_installer_filename_prevents_traversal_and_enforces_extension() {
        let u = Url::parse("https://github.com/org/repo/releases/download/v1/App_1.0.0_x64.exe")
            .unwrap();
        let (name, fmt) = safe_installer_filename(&u, None).unwrap();
        assert_eq!(name, "App_1.0.0_x64.exe");
        assert_eq!(fmt, InstallerFormat::Nsis);

        let bad = Url::parse("https://github.com/org/repo/releases/download/v1/script.sh").unwrap();
        assert!(safe_installer_filename(&bad, None).is_err());
    }
}
