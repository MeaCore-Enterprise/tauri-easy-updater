use serde::Serialize;
use thiserror::Error;

/// Structured error codes exposed across the Tauri IPC boundary.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ErrorCode {
    InvalidUrl,
    InsecureScheme,
    DisallowedHost,
    SsrfBlocked,
    InvalidInput,
    ConfigLocked,
    NetworkError,
    Timeout,
    ResponseTooLarge,
    InvalidManifest,
    InvalidVersion,
    InvalidSignature,
    MissingChecksum,
    ChecksumMismatch,
    SizeMismatch,
    DowngradeBlocked,
    PlatformNotFound,
    DownloadCancelled,
    DownloadNotFound,
    TamperingDetected,
    InstallFailed,
    OpenUrlFailed,
    IoError,
}

/// Typed updater error that serializes cleanly to `{ code, message }` over IPC
/// without ever exposing credentials or authorization headers.
#[derive(Debug, Error)]
pub enum UpdaterError {
    #[error("Invalid URL: {0}")]
    InvalidUrl(String),

    #[error("Insecure URL scheme rejected (HTTPS required): {0}")]
    InsecureScheme(String),

    #[error("Host is not in the configured allowlist: {0}")]
    DisallowedHost(String),

    #[error("Blocked connection to private or restricted network address: {0}")]
    SsrfBlocked(String),

    #[error("Invalid input: {0}")]
    InvalidInput(String),

    #[error("Updater configuration is locked on the Rust side and cannot be overridden via IPC")]
    ConfigLocked,

    #[error("Network request failed: {0}")]
    NetworkError(String),

    #[error("Request timed out: {0}")]
    Timeout(String),

    #[error("Response exceeded maximum permitted size ({max_bytes} bytes)")]
    ResponseTooLarge { max_bytes: u64 },

    #[error("Invalid update manifest: {0}")]
    InvalidManifest(String),

    #[error("Invalid semantic version '{value}': {reason}")]
    InvalidVersion { value: String, reason: String },

    #[error("Cryptographic signature verification failed: {0}")]
    InvalidSignature(String),

    #[error("SHA-256 checksum is required by security policy for in-app downloads")]
    MissingChecksum,

    #[error("SHA-256 checksum mismatch (expected {expected}, got {actual})")]
    ChecksumMismatch { expected: String, actual: String },

    #[error("Downloaded size mismatch (expected {expected} bytes, got {actual} bytes)")]
    SizeMismatch { expected: u64, actual: u64 },

    #[error("Downgrade blocked: target version {target} is older than current version {current}")]
    DowngradeBlocked { current: String, target: String },

    #[error("No update artifact available for platform '{0}'")]
    PlatformNotFound(String),

    #[error("Download was cancelled")]
    DownloadCancelled,

    #[error("Verified download record not found for id '{0}'")]
    DownloadNotFound(String),

    #[error("Artifact integrity violation detected before launch: {0}")]
    TamperingDetected(String),

    #[error("Failed to launch installer: {0}")]
    InstallFailed(String),

    #[error("Failed to open URL: {0}")]
    OpenUrlFailed(String),

    #[error("Filesystem error: {0}")]
    IoError(String),
}

impl UpdaterError {
    pub fn code(&self) -> ErrorCode {
        match self {
            Self::InvalidUrl(_) => ErrorCode::InvalidUrl,
            Self::InsecureScheme(_) => ErrorCode::InsecureScheme,
            Self::DisallowedHost(_) => ErrorCode::DisallowedHost,
            Self::SsrfBlocked(_) => ErrorCode::SsrfBlocked,
            Self::InvalidInput(_) => ErrorCode::InvalidInput,
            Self::ConfigLocked => ErrorCode::ConfigLocked,
            Self::NetworkError(_) => ErrorCode::NetworkError,
            Self::Timeout(_) => ErrorCode::Timeout,
            Self::ResponseTooLarge { .. } => ErrorCode::ResponseTooLarge,
            Self::InvalidManifest(_) => ErrorCode::InvalidManifest,
            Self::InvalidVersion { .. } => ErrorCode::InvalidVersion,
            Self::InvalidSignature(_) => ErrorCode::InvalidSignature,
            Self::MissingChecksum => ErrorCode::MissingChecksum,
            Self::ChecksumMismatch { .. } => ErrorCode::ChecksumMismatch,
            Self::SizeMismatch { .. } => ErrorCode::SizeMismatch,
            Self::DowngradeBlocked { .. } => ErrorCode::DowngradeBlocked,
            Self::PlatformNotFound(_) => ErrorCode::PlatformNotFound,
            Self::DownloadCancelled => ErrorCode::DownloadCancelled,
            Self::DownloadNotFound(_) => ErrorCode::DownloadNotFound,
            Self::TamperingDetected(_) => ErrorCode::TamperingDetected,
            Self::InstallFailed(_) => ErrorCode::InstallFailed,
            Self::OpenUrlFailed(_) => ErrorCode::OpenUrlFailed,
            Self::IoError(_) => ErrorCode::IoError,
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SerializedError {
    code: ErrorCode,
    message: String,
}

impl Serialize for UpdaterError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        SerializedError {
            code: self.code(),
            message: self.to_string(),
        }
        .serialize(serializer)
    }
}

pub type UpdaterResult<T> = Result<T, UpdaterError>;
