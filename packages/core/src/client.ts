import type {
  CheckUpdateIpcParams,
  DismissStorage,
  DownloadProgress,
  DownloadResult,
  UpdateInfo,
  UpdateMode,
  UpdaterConfig,
  UpdaterState,
} from './types';
import { UpdaterError } from './types';
import {
  getCurrentPlatform,
  isTauriRuntime,
  resolveArtifactsFromPlatform,
  selectPlatformFromManifest,
} from './utils/platform';
import { assertSafeRemoteUrl, isSafeRemoteUrl } from './utils/security';
import { compareSemver, isBelowMinVersion, isNewerVersion } from './utils/semver';

const SESSION_DISMISS_KEY = 'tauri-easy-updater:dismissed-version';
const PROGRESS_EVENT_NAME = 'easy-updater://download-progress';

export type UpdaterListener = (state: UpdaterState) => void;

function defaultStorage(): DismissStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Framework-agnostic update manager supporting Tauri v2 native IPC (hybrid verified download +
 * installer launch or safe browser open) and a hardened pure-JS web fallback.
 *
 * Works seamlessly with Vanilla JS, Vue, Svelte, Solid, Angular, or React (`useSyncExternalStore`).
 */
export class UpdaterClient {
  private readonly config: UpdaterConfig;
  private readonly storage: DismissStorage | null;
  private readonly listeners = new Set<UpdaterListener>();

  private state: UpdaterState = {
    status: 'idle',
    updateInfo: null,
    progress: null,
    downloadResult: null,
    error: null,
    isDismissed: false,
    lastCheckedAt: null,
  };

  private inFlightCheck: Promise<UpdateInfo | null> | null = null;
  private activeDownloadId: string | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private unlistenProgress: (() => void) | null = null;
  private disposed = false;

  constructor(config: UpdaterConfig = {}) {
    this.config = config;
    this.storage = config.storage ?? defaultStorage();
  }

  /** Returns the current immutable state snapshot. */
  public getState(): UpdaterState {
    return this.state;
  }

  /** Subscribes to state transitions. Returns an unsubscribe function. */
  public subscribe(listener: UpdaterListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Starts periodic update checks (`intervalMs > 0`). */
  public startPolling(intervalMs: number): void {
    this.stopPolling();
    if (intervalMs <= 0 || this.disposed) return;
    this.pollTimer = setInterval(() => {
      void this.check();
    }, intervalMs);
  }

  /** Stops periodic update checks. */
  public stopPolling(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /** Releases timers and Tauri event listeners. */
  public dispose(): void {
    this.disposed = true;
    this.stopPolling();
    this.detachProgressListener();
    this.listeners.clear();
  }

  /**
   * Checks for an available update. Concurrent calls share the same in-flight promise.
   */
  public async check(): Promise<UpdateInfo | null> {
    if (this.disposed) return null;
    if (this.inFlightCheck) {
      return this.inFlightCheck;
    }

    const promise = this.performCheck().finally(() => {
      this.inFlightCheck = null;
    });
    this.inFlightCheck = promise;
    return promise;
  }

  private async performCheck(): Promise<UpdateInfo | null> {
    this.setState({
      status: 'checking',
      error: null,
    });

    try {
      const info = await this.fetchUpdateInfo();
      if (this.disposed) return null;

      const dismissedVersion = this.readDismissedVersion();
      // Mandatory updates can NEVER be dismissed, and a newer latestVersion automatically clears prior dismissals.
      const isDismissed =
        !info.mandatory &&
        Boolean(dismissedVersion) &&
        dismissedVersion === info.latestVersion;

      this.setState({
        status: info.hasUpdate ? 'available' : 'up-to-date',
        updateInfo: info,
        isDismissed,
        error: null,
        lastCheckedAt: Date.now(),
      });

      return info;
    } catch (rawErr) {
      if (this.disposed) return null;
      const err = UpdaterError.fromUnknown(rawErr);
      if (this.config.silent) {
        this.setState({
          status: this.state.updateInfo?.hasUpdate ? 'available' : 'idle',
          error: null,
        });
      } else {
        this.setState({
          status: 'error',
          error: err,
        });
      }
      return null;
    }
  }

  private async fetchUpdateInfo(): Promise<UpdateInfo> {
    const provider = this.config.provider;
    const useTauriPlugin = isTauriRuntime() && (!provider || Boolean(provider.tauriParams));

    if (useTauriPlugin) {
      const { invoke } = await import('@tauri-apps/api/core');
      const params: CheckUpdateIpcParams = {
        ...(provider?.tauriParams ?? {}),
      };
      if (this.config.currentVersion) {
        params.currentVersion = this.config.currentVersion;
      }
      if (this.config.channel) {
        params.channel = this.config.channel;
      }
      if (this.config.preferredFormat) {
        params.preferredFormat = this.config.preferredFormat;
      }

      return await invoke<UpdateInfo>('plugin:easy-updater|check_update', { params });
    }

    if (!provider) {
      throw new UpdaterError(
        'INVALID_INPUT',
        'A provider is required when running outside a Tauri v2 runtime',
      );
    }

    if (!this.config.currentVersion) {
      throw new UpdaterError(
        'INVALID_INPUT',
        'currentVersion is required when using pure JS fallback outside Tauri',
      );
    }

    const manifest = await provider.fetchManifest();
    const currentVersion = this.config.currentVersion;
    const cmp = compareSemver(manifest.version, currentVersion);
    if (cmp === null) {
      throw new UpdaterError(
        'INVALID_VERSION',
        `Unable to compare versions "${manifest.version}" and "${currentVersion}"`,
      );
    }
    if (cmp < 0) {
      throw new UpdaterError(
        'DOWNGRADE_BLOCKED',
        `Downgrade blocked: target ${manifest.version} is older than ${currentVersion}`,
      );
    }

    const hasUpdate = isNewerVersion(manifest.version, currentVersion);
    const belowMin = manifest.min_version
      ? isBelowMinVersion(currentVersion, manifest.min_version)
      : false;
    const mandatory = hasUpdate && (Boolean(manifest.mandatory) || belowMin);

    const platformKey = await getCurrentPlatform();
    const matched = selectPlatformFromManifest(manifest, platformKey);

    if (!matched) {
      if (hasUpdate) {
        throw new UpdaterError(
          'PLATFORM_NOT_FOUND',
          `No update artifact available for platform "${platformKey || 'unknown'}"`,
        );
      }
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: manifest.version,
        channel: manifest.channel ?? this.config.channel ?? 'stable',
        mandatory: false,
        minVersion: manifest.min_version ?? null,
        platform: platformKey,
        downloadUrl: null,
        sha256: null,
        size: null,
        format: null,
        signature: null,
        verifiedManifest: false,
        artifacts: [],
        releaseNotes: manifest.notes ?? '',
        pubDate: manifest.pub_date ?? '',
      };
    }

    const { primary, all } = resolveArtifactsFromPlatform(
      matched.entry,
      this.config.preferredFormat,
    );
    assertSafeRemoteUrl(primary.url, Boolean(this.config.allowInsecureHttp));

    return {
      hasUpdate,
      currentVersion,
      latestVersion: manifest.version,
      channel: manifest.channel ?? this.config.channel ?? 'stable',
      mandatory,
      minVersion: manifest.min_version ?? null,
      platform: matched.key,
      downloadUrl: primary.url,
      sha256: primary.sha256,
      size: primary.size,
      format: primary.format,
      signature: primary.signature,
      verifiedManifest: false,
      artifacts: all,
      releaseNotes: manifest.notes ?? '',
      pubDate: manifest.pub_date ?? '',
    };
  }

  /**
   * Downloads and verifies the currently available update inside Tauri (streaming + SHA-256/Ed25519).
   */
  public async download(overrideInfo?: UpdateInfo): Promise<DownloadResult> {
    const info = overrideInfo ?? this.state.updateInfo;
    if (!info?.downloadUrl) {
      throw new UpdaterError('INVALID_INPUT', 'No downloadable update is currently available');
    }
    if (!isTauriRuntime()) {
      throw new UpdaterError(
        'INVALID_INPUT',
        'In-app verified downloads require the Tauri v2 runtime; use openDownloadUrl() on the web',
      );
    }

    const downloadId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    this.activeDownloadId = downloadId;
    this.setState({
      status: 'downloading',
      error: null,
      downloadResult: null,
      progress: {
        downloadId,
        downloadedBytes: 0,
        totalBytes: info.size,
        percent: info.size ? 0 : null,
        stage: 'started',
      },
    });

    await this.attachProgressListener(downloadId);

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const result = await invoke<DownloadResult>('plugin:easy-updater|download_update', {
        params: {
          url: info.downloadUrl,
          version: info.latestVersion,
          platform: info.platform,
          sha256: info.sha256,
          expectedSize: info.size,
          signature: info.signature,
          format: info.format,
          downloadId,
        },
      });

      if (!this.disposed) {
        this.setState({
          status: 'ready',
          downloadResult: result,
          progress: {
            downloadId: result.downloadId,
            downloadedBytes: result.size,
            totalBytes: result.size,
            percent: 100,
            stage: 'completed',
          },
          error: null,
        });
      }
      return result;
    } catch (rawErr) {
      const err = UpdaterError.fromUnknown(rawErr);
      if (!this.disposed) {
        if (err.code === 'DOWNLOAD_CANCELLED') {
          this.setState({
            status: 'available',
            progress: null,
            error: null,
          });
        } else {
          this.setState({
            status: 'error',
            error: err,
          });
        }
      }
      throw err;
    } finally {
      this.activeDownloadId = null;
      this.detachProgressListener();
    }
  }

  /**
   * Cancels an active in-app download cleanly.
   */
  public async cancelDownload(): Promise<boolean> {
    if (!this.activeDownloadId || !isTauriRuntime()) {
      return false;
    }
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<boolean>('plugin:easy-updater|cancel_download', {
      downloadId: this.activeDownloadId,
    });
  }

  /**
   * Launches the previously downloaded & verified installer (anti-TOCTOU re-verified in Rust).
   */
  public async install(downloadId?: string): Promise<void> {
    const id = downloadId ?? this.state.downloadResult?.downloadId;
    if (!id) {
      throw new UpdaterError('DOWNLOAD_NOT_FOUND', 'No verified download is ready to install');
    }
    if (!isTauriRuntime()) {
      throw new UpdaterError('INSTALL_FAILED', 'Native installation requires Tauri v2 runtime');
    }

    this.setState({ status: 'installing', error: null });
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke<void>('plugin:easy-updater|install_update', { downloadId: id });
      if (!this.disposed) {
        this.setState({ status: 'ready' });
      }
    } catch (rawErr) {
      const err = UpdaterError.fromUnknown(rawErr);
      if (!this.disposed) {
        this.setState({ status: 'error', error: err });
      }
      throw err;
    }
  }

  /**
   * Opens the verified HTTPS update URL in the user's default browser (lightweight mode).
   */
  public async openDownloadUrl(urlOverride?: string): Promise<void> {
    const url = urlOverride ?? this.state.updateInfo?.downloadUrl;
    if (!url) {
      throw new UpdaterError('INVALID_URL', 'No download URL available');
    }

    assertSafeRemoteUrl(url, Boolean(this.config.allowInsecureHttp));

    if (isTauriRuntime()) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke<void>('plugin:easy-updater|open_url', { url });
      return;
    }

    if (typeof window !== 'undefined' && isSafeRemoteUrl(url, Boolean(this.config.allowInsecureHttp))) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  /**
   * Applies the available update according to the configured `mode` (`hybrid`, `download`, or `browser`).
   */
  public async applyUpdate(modeOverride?: UpdateMode): Promise<void> {
    const mode = modeOverride ?? this.config.mode ?? 'hybrid';
    const info = this.state.updateInfo;
    if (!info?.downloadUrl) {
      throw new UpdaterError('INVALID_INPUT', 'No update available to apply');
    }

    if (mode === 'browser') {
      await this.openDownloadUrl(info.downloadUrl);
      return;
    }

    if (mode === 'download') {
      const result = this.state.downloadResult ?? (await this.download(info));
      await this.install(result.downloadId);
      return;
    }

    // Hybrid mode: use verified in-app download when inside Tauri AND a SHA-256 digest is present,
    // otherwise safely open the HTTPS download URL in the browser.
    if (isTauriRuntime() && info.sha256) {
      const result = this.state.downloadResult ?? (await this.download(info));
      await this.install(result.downloadId);
    } else {
      await this.openDownloadUrl(info.downloadUrl);
    }
  }

  /**
   * Dismisses the currently available update for this session.
   * Ignored if the update is `mandatory`.
   */
  public dismiss(): void {
    const info = this.state.updateInfo;
    if (info?.mandatory) {
      return;
    }
    if (info) {
      this.writeDismissedVersion(info.latestVersion);
    }
    this.setState({ isDismissed: true });
  }

  private async attachProgressListener(downloadId: string): Promise<void> {
    this.detachProgressListener();
    if (!isTauriRuntime()) return;
    try {
      const { listen } = await import('@tauri-apps/api/event');
      const unlisten = await listen<DownloadProgress>(PROGRESS_EVENT_NAME, (event) => {
        if (this.disposed) return;
        const payload = event.payload;
        if (!payload || payload.downloadId !== downloadId) return;
        const nextStatus =
          payload.stage === 'verifying'
            ? 'verifying'
            : payload.stage === 'completed'
              ? 'ready'
              : 'downloading';
        this.setState({
          status: nextStatus,
          progress: payload,
        });
      });
      this.unlistenProgress = unlisten;
    } catch {
      // Non-fatal if event system is unavailable in test mocks.
    }
  }

  private detachProgressListener(): void {
    if (this.unlistenProgress) {
      try {
        this.unlistenProgress();
      } catch {
        // ignore
      }
      this.unlistenProgress = null;
    }
  }

  private readDismissedVersion(): string | null {
    try {
      return this.storage?.getItem(SESSION_DISMISS_KEY) ?? null;
    } catch {
      return null;
    }
  }

  private writeDismissedVersion(version: string): void {
    try {
      this.storage?.setItem(SESSION_DISMISS_KEY, version);
    } catch {
      // ignore
    }
  }

  private setState(partial: Partial<UpdaterState>): void {
    this.state = {
      ...this.state,
      ...partial,
    };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}

/**
 * Convenience factory for creating a framework-agnostic `UpdaterClient`.
 */
export function createUpdaterClient(config: UpdaterConfig = {}): UpdaterClient {
  return new UpdaterClient(config);
}
