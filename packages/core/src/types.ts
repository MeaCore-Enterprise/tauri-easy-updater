/**
 * Supported release channels.
 */
export type UpdateChannel = 'stable' | 'beta' | 'alpha' | (string & {});

/**
 * Supported native installer / package formats.
 */
export type InstallerFormat = 'nsis' | 'msi' | 'dmg' | 'pkg' | 'appimage' | 'deb' | 'rpm';

/**
 * Structured error codes returned by the Rust plugin or frontend validator.
 */
export type UpdaterErrorCode =
  | 'INVALID_URL'
  | 'INSECURE_SCHEME'
  | 'DISALLOWED_HOST'
  | 'SSRF_BLOCKED'
  | 'INVALID_INPUT'
  | 'CONFIG_LOCKED'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'RESPONSE_TOO_LARGE'
  | 'INVALID_MANIFEST'
  | 'INVALID_VERSION'
  | 'INVALID_SIGNATURE'
  | 'MISSING_CHECKSUM'
  | 'CHECKSUM_MISMATCH'
  | 'SIZE_MISMATCH'
  | 'DOWNGRADE_BLOCKED'
  | 'PLATFORM_NOT_FOUND'
  | 'DOWNLOAD_CANCELLED'
  | 'DOWNLOAD_NOT_FOUND'
  | 'TAMPERING_DETECTED'
  | 'INSTALL_FAILED'
  | 'OPEN_URL_FAILED'
  | 'IO_ERROR'
  | 'UNKNOWN_ERROR';

/**
 * Typed Error preserving the structured `code` emitted by the Rust plugin.
 */
export class UpdaterError extends Error {
  public readonly code: UpdaterErrorCode;

  constructor(code: UpdaterErrorCode, message: string) {
    super(message);
    this.name = 'UpdaterError';
    this.code = code;
  }

  static fromUnknown(err: unknown): UpdaterError {
    if (err instanceof UpdaterError) {
      return err;
    }
    if (err && typeof err === 'object') {
      const obj = err as { code?: unknown; message?: unknown };
      if (typeof obj.code === 'string' && typeof obj.message === 'string') {
        return new UpdaterError(obj.code as UpdaterErrorCode, obj.message);
      }
      if (err instanceof Error) {
        return new UpdaterError('UNKNOWN_ERROR', err.message);
      }
    }
    if (typeof err === 'string') {
      return new UpdaterError('UNKNOWN_ERROR', err);
    }
    return new UpdaterError('UNKNOWN_ERROR', 'An unexpected updater error occurred');
  }
}

/**
 * Individual artifact entry inside a platform section (Manifest v2).
 */
export interface ManifestArtifact {
  format: InstallerFormat;
  url: string;
  sha256?: string;
  size?: number;
  signature?: string;
}

/**
 * Platform entry in an update manifest (compatible with v1 and v2).
 */
export interface PlatformManifestEntry {
  url: string;
  sha256?: string;
  size?: number;
  format?: InstallerFormat;
  signature?: string;
  artifacts?: ManifestArtifact[];
}

/**
 * Manifest JSON structure supporting both v1 (legacy) and v2 (hardened).
 */
export interface UpdateManifest {
  schema_version?: number;
  version: string;
  channel?: UpdateChannel;
  pub_date?: string;
  notes?: string;
  mandatory?: boolean;
  min_version?: string;
  signature?: string;
  platforms: Record<string, PlatformManifestEntry>;
}

/**
 * Artifact metadata returned over IPC (camelCase).
 */
export interface ArtifactInfo {
  format: InstallerFormat | null;
  url: string;
  sha256: string | null;
  size: number | null;
  signature: string | null;
}

/**
 * Update check result returned by the Rust plugin or JS fallback (camelCase).
 */
export interface UpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  channel: UpdateChannel;
  mandatory: boolean;
  minVersion: string | null;
  platform: string;
  downloadUrl: string | null;
  sha256: string | null;
  size: number | null;
  format: InstallerFormat | null;
  signature: string | null;
  verifiedManifest: boolean;
  artifacts: ArtifactInfo[];
  releaseNotes: string;
  pubDate: string;
}

/**
 * Stage reported during an in-app streaming download.
 */
export type DownloadStage =
  | 'started'
  | 'downloading'
  | 'verifying'
  | 'completed'
  | 'cancelled'
  | 'failed';

/**
 * Real-time download progress event (`easy-updater://download-progress`).
 */
export interface DownloadProgress {
  downloadId: string;
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  stage: DownloadStage;
}

/**
 * Result of a completed, integrity-verified in-app download.
 */
export interface DownloadResult {
  downloadId: string;
  fileName: string;
  sha256: string;
  size: number;
  format: InstallerFormat;
  verifiedSignature: boolean;
}

/**
 * Current host platform details returned by `get_platform`.
 */
export interface PlatformSummary {
  os: string;
  arch: string;
  key: string;
  supportedFormats: InstallerFormat[];
}

/**
 * IPC parameters sent to `plugin:easy-updater|check_update`.
 */
export interface CheckUpdateIpcParams {
  currentVersion?: string;
  manifestUrl?: string;
  githubOwner?: string;
  githubRepo?: string;
  manifestAssetName?: string;
  fallbackToReleaseApi?: boolean;
  s3BucketUrl?: string;
  s3ManifestPath?: string;
  headers?: Record<string, string>;
  channel?: UpdateChannel;
  preferredFormat?: InstallerFormat;
}

/**
 * Provider interface implemented by GitHub, HTTP, S3, or custom providers.
 */
export interface UpdateProvider {
  readonly type: 'github' | 'http' | 's3' | 'custom';
  /**
   * Stable fingerprint used by hooks to avoid unnecessary re-checks on re-render.
   */
  readonly fingerprint: string;
  /**
   * Optional parameters forwarded to the Rust plugin IPC when not locked in Rust.
   */
  readonly tauriParams?: Omit<CheckUpdateIpcParams, 'currentVersion'>;
  /**
   * Pure JS fallback manifest fetcher (used outside Tauri or by custom providers).
   */
  fetchManifest(): Promise<UpdateManifest>;
}

/**
 * High-level lifecycle status of the `UpdaterClient` state machine.
 */
export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'verifying'
  | 'ready'
  | 'installing'
  | 'error';

/**
 * Delivery mode for applying updates:
 * - `hybrid` (default): download + verify in-app when checksum/Tauri is available, otherwise open browser URL safely.
 * - `download`: always use in-app verified download + native installer launch.
 * - `browser`: lightweight mode that opens the verified HTTPS URL in the user's browser.
 */
export type UpdateMode = 'hybrid' | 'download' | 'browser';

/**
 * Immutable snapshot emitted by `UpdaterClient`.
 */
export interface UpdaterState {
  status: UpdaterStatus;
  updateInfo: UpdateInfo | null;
  progress: DownloadProgress | null;
  downloadResult: DownloadResult | null;
  error: UpdaterError | null;
  isDismissed: boolean;
  lastCheckedAt: number | null;
}

/**
 * Optional storage adapter for tracking dismissed versions.
 */
export interface DismissStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Configuration options for `UpdaterClient` and React hooks.
 */
export interface UpdaterConfig {
  /**
   * Current running app version. Optional in Tauri v2 (auto-detected from Cargo/tauri.conf.json).
   */
  currentVersion?: string;
  /**
   * Update provider. Optional when configured and locked on the Rust side via `Builder`.
   */
  provider?: UpdateProvider;
  /**
   * Preferred release channel (`stable`, `beta`, `alpha`, or custom).
   */
  channel?: UpdateChannel;
  /**
   * Preferred installer format when multiple formats exist for the current OS.
   */
  preferredFormat?: InstallerFormat;
  /**
   * Delivery strategy (`hybrid` | `download` | `browser`).
   * @default 'hybrid'
   */
  mode?: UpdateMode;
  /**
   * Whether to check automatically on startup/mount.
   * @default true
   */
  checkOnStartup?: boolean;
  /**
   * Interval in milliseconds between automatic checks (`0` disables polling).
   * @default 0
   */
  checkIntervalMs?: number;
  /**
   * When true, suppresses storing non-critical check errors in UI state.
   * @default false
   */
  silent?: boolean;
  /**
   * Allow `http://` URLs in pure web fallback mode (local development only).
   * @default false
   */
  allowInsecureHttp?: boolean;
  /**
   * Custom storage for dismissed versions (defaults to `window.sessionStorage`).
   */
  storage?: DismissStorage;
}
