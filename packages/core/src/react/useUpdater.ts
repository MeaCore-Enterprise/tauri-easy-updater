import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { UpdaterClient } from '../client';
import type {
  DownloadProgress,
  DownloadResult,
  UpdateInfo,
  UpdateMode,
  UpdaterConfig,
  UpdaterError,
  UpdaterState,
  UpdaterStatus,
} from '../types';

export interface UseUpdaterReturn {
  state: UpdaterState;
  status: UpdaterStatus;
  updateInfo: UpdateInfo | null;
  progress: DownloadProgress | null;
  downloadResult: DownloadResult | null;
  isChecking: boolean;
  isDownloading: boolean;
  error: UpdaterError | null;
  isDismissed: boolean;
  checkNow: () => Promise<UpdateInfo | null>;
  download: () => Promise<DownloadResult>;
  cancelDownload: () => Promise<boolean>;
  install: () => Promise<void>;
  applyUpdate: (modeOverride?: UpdateMode) => Promise<void>;
  openDownloadUrl: () => Promise<void>;
  dismiss: () => void;
}

function buildConfigKey(config: UpdaterConfig): string {
  return JSON.stringify([
    config.currentVersion ?? null,
    config.provider?.fingerprint ?? null,
    config.channel ?? null,
    config.preferredFormat ?? null,
    config.mode ?? 'hybrid',
    Boolean(config.silent),
    Boolean(config.allowInsecureHttp),
  ]);
}

/**
 * Primary React hook backed by `UpdaterClient`.
 *
 * Uses a stable configuration fingerprint so passing inline `createGitHubProvider(...)`
 * calls during render will NEVER trigger infinite network loops.
 */
export function useUpdater(config: UpdaterConfig = {}): UseUpdaterReturn {
  const { checkOnStartup = true, checkIntervalMs = 0 } = config;
  const configKey = buildConfigKey(config);

  const clientRef = useRef<{ key: string; client: UpdaterClient } | null>(null);
  if (!clientRef.current || clientRef.current.key !== configKey) {
    clientRef.current?.client.dispose();
    clientRef.current = {
      key: configKey,
      client: new UpdaterClient(config),
    };
  }
  const client = clientRef.current.client;

  const subscribe = useCallback(
    (onStoreChange: () => void) => client.subscribe(onStoreChange),
    [client],
  );
  const getSnapshot = useCallback(() => client.getState(), [client]);

  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    if (checkOnStartup) {
      void client.check();
    }
  }, [client, checkOnStartup]);

  useEffect(() => {
    if (checkIntervalMs > 0) {
      client.startPolling(checkIntervalMs);
    } else {
      client.stopPolling();
    }
    return () => {
      client.stopPolling();
    };
  }, [client, checkIntervalMs]);

  useEffect(() => {
    return () => {
      client.dispose();
    };
  }, [client]);

  const checkNow = useCallback(() => client.check(), [client]);
  const download = useCallback(() => client.download(), [client]);
  const cancelDownload = useCallback(() => client.cancelDownload(), [client]);
  const install = useCallback(() => client.install(), [client]);
  const applyUpdate = useCallback(
    (modeOverride?: UpdateMode) => client.applyUpdate(modeOverride),
    [client],
  );
  const openDownloadUrl = useCallback(() => client.openDownloadUrl(), [client]);
  const dismiss = useCallback(() => client.dismiss(), [client]);

  return useMemo<UseUpdaterReturn>(
    () => ({
      state,
      status: state.status,
      updateInfo: state.updateInfo,
      progress: state.progress,
      downloadResult: state.downloadResult,
      isChecking: state.status === 'checking',
      isDownloading: state.status === 'downloading' || state.status === 'verifying',
      error: state.error,
      isDismissed: state.isDismissed,
      checkNow,
      download,
      cancelDownload,
      install,
      applyUpdate,
      openDownloadUrl,
      dismiss,
    }),
    [state, checkNow, download, cancelDownload, install, applyUpdate, openDownloadUrl, dismiss],
  );
}
