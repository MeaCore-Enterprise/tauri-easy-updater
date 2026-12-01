import type { CSSProperties } from 'react';
import type {
  DownloadProgress,
  UpdateInfo,
  UpdaterError,
  UpdaterStatus,
} from '../../types';
import { assertSafeRemoteUrl, isSafeRemoteUrl } from '../../utils/security';
import { isTauriRuntime } from '../../utils/platform';
import { formatBytes, formatTemplate, resolveLabels } from '../i18n';
import type { UpdaterLabels, UpdaterLocale } from '../i18n';
import { resolveTheme } from '../theme';
import type { ThemePreference } from '../theme';

export interface UpdateBannerProps {
  updateInfo: UpdateInfo;
  onDismiss?: () => void;
  /**
   * Action invoked when the user clicks the primary update button.
   * When omitted, opens the validated HTTPS download URL safely.
   */
  onUpdate?: () => void | Promise<void>;
  onCancel?: () => void | Promise<void>;
  status?: UpdaterStatus;
  progress?: DownloadProgress | null;
  error?: UpdaterError | null;
  position?: 'top' | 'bottom';
  theme?: ThemePreference;
  locale?: UpdaterLocale;
  labels?: Partial<UpdaterLabels>;
  className?: string;
}

async function defaultSafeOpenUrl(url: string): Promise<void> {
  assertSafeRemoteUrl(url);
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke<void>('plugin:easy-updater|open_url', { url });
    return;
  }
  if (typeof window !== 'undefined' && isSafeRemoteUrl(url)) {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function UpdateBanner(props: UpdateBannerProps) {
  const {
    updateInfo,
    onDismiss,
    onUpdate,
    onCancel,
    status = 'available',
    progress = null,
    error = null,
    position = 'bottom',
    theme = 'auto',
    locale = 'en',
    labels: labelOverrides,
    className,
  } = props;

  const resolvedTheme = resolveTheme(theme);
  const labels = resolveLabels(locale, labelOverrides);
  const isBusy = status === 'downloading' || status === 'verifying' || status === 'installing';
  const canDismiss = !updateInfo.mandatory && Boolean(onDismiss) && !isBusy;

  const vars = {
    latestVersion: updateInfo.latestVersion,
    currentVersion: updateInfo.currentVersion,
  };

  const handlePrimaryClick = () => {
    if (onUpdate) {
      void onUpdate();
    } else if (updateInfo.downloadUrl) {
      void defaultSafeOpenUrl(updateInfo.downloadUrl);
    }
  };

  const isDark = resolvedTheme === 'dark';

  const containerStyle: CSSProperties = {
    position: 'fixed',
    left: 0,
    right: 0,
    ...(position === 'top' ? { top: 0 } : { bottom: 0 }),
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '1rem',
    padding: '0.75rem 1.25rem',
    fontSize: '0.875rem',
    zIndex: 50,
    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(248, 250, 252, 0.98)',
    color: isDark ? '#f8fafc' : '#0f172a',
    borderTop:
      position === 'bottom'
        ? `1px solid ${isDark ? 'rgba(148, 163, 184, 0.35)' : '#e2e8f0'}`
        : undefined,
    borderBottom:
      position === 'top'
        ? `1px solid ${isDark ? 'rgba(148, 163, 184, 0.35)' : '#e2e8f0'}`
        : undefined,
    boxShadow: '0 4px 16px rgba(15, 23, 42, 0.14)',
  };

  const primaryBtnStyle: CSSProperties = {
    backgroundColor: isDark ? '#22c55e' : '#16a34a',
    color: isDark ? '#022c22' : '#ffffff',
    borderRadius: '9999px',
    padding: '0.45rem 1rem',
    border: 'none',
    cursor: isBusy ? 'wait' : 'pointer',
    opacity: isBusy ? 0.75 : 1,
    fontSize: '0.875rem',
    fontWeight: 600,
  };

  const secondaryBtnStyle: CSSProperties = {
    background: 'transparent',
    color: isDark ? '#e2e8f0' : '#334155',
    border: `1px solid ${isDark ? '#475569' : '#cbd5e1'}`,
    borderRadius: '9999px',
    padding: '0.4rem 0.85rem',
    cursor: 'pointer',
    fontSize: '0.8125rem',
    fontWeight: 500,
  };

  const primaryLabel =
    status === 'verifying'
      ? labels.verifying
      : status === 'installing'
        ? labels.installing
        : status === 'downloading'
          ? labels.downloading
          : status === 'ready'
            ? labels.installNow
            : status === 'error'
              ? labels.retry
              : labels.updateNow;

  const percent = progress?.percent ?? null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={containerStyle}
      className={className}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600 }}>{formatTemplate(labels.bannerTitle, vars)}</span>
          {updateInfo.mandatory && (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                padding: '0.125rem 0.5rem',
                borderRadius: '9999px',
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.2)' : '#fee2e2',
                color: isDark ? '#fca5a5' : '#b91c1c',
              }}
            >
              {labels.mandatoryBadge}
            </span>
          )}
        </div>

        {error ? (
          <span style={{ color: isDark ? '#fca5a5' : '#b91c1c', fontSize: '0.8125rem' }}>
            {error.message}
          </span>
        ) : status === 'downloading' || status === 'verifying' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', maxWidth: '28rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', opacity: 0.85 }}>
              <span>{status === 'verifying' ? labels.verifying : labels.downloading}</span>
              {progress && (
                <span>
                  {formatBytes(progress.downloadedBytes)}
                  {progress.totalBytes ? ` / ${formatBytes(progress.totalBytes)}` : ''}
                  {percent !== null ? ` (${percent}%)` : ''}
                </span>
              )}
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent ?? undefined}
              style={{
                height: '0.375rem',
                borderRadius: '9999px',
                overflow: 'hidden',
                backgroundColor: isDark ? '#1e293b' : '#e2e8f0',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${percent ?? 100}%`,
                  backgroundColor: isDark ? '#22c55e' : '#16a34a',
                  transition: 'width 150ms ease',
                }}
              />
            </div>
          </div>
        ) : (
          <span style={{ opacity: 0.85 }}>{formatTemplate(labels.bannerSubtitle, vars)}</span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        {status === 'downloading' && onCancel ? (
          <button type="button" style={secondaryBtnStyle} onClick={() => void onCancel()}>
            {labels.cancel}
          </button>
        ) : (
          <button
            type="button"
            disabled={isBusy || !updateInfo.downloadUrl}
            style={primaryBtnStyle}
            onClick={handlePrimaryClick}
          >
            {primaryLabel}
          </button>
        )}

        {canDismiss && (
          <button
            type="button"
            aria-label={labels.closeAriaLabel}
            style={{
              background: 'transparent',
              border: 'none',
              color: isDark ? '#e2e8f0' : '#475569',
              cursor: 'pointer',
              fontSize: '1.25rem',
              lineHeight: 1,
              padding: '0.25rem 0.4rem',
            }}
            onClick={onDismiss}
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
}
