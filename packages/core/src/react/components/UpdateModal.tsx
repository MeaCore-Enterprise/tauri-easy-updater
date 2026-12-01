import { useEffect, useId } from 'react';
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

export interface UpdateModalProps {
  updateInfo: UpdateInfo;
  onDismiss?: () => void;
  /**
   * Action invoked when the user clicks the primary update/install button.
   * When omitted, safely opens the validated HTTPS download URL.
   */
  onUpdate?: () => void | Promise<void>;
  onCancel?: () => void | Promise<void>;
  status?: UpdaterStatus;
  progress?: DownloadProgress | null;
  error?: UpdaterError | null;
  appName?: string;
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

export function UpdateModal(props: UpdateModalProps) {
  const {
    updateInfo,
    onDismiss,
    onUpdate,
    onCancel,
    status = 'available',
    progress = null,
    error = null,
    appName,
    theme = 'auto',
    locale = 'en',
    labels: labelOverrides,
    className,
  } = props;

  const titleId = useId();
  const resolvedTheme = resolveTheme(theme);
  const labels = resolveLabels(locale, labelOverrides);
  const isBusy = status === 'downloading' || status === 'verifying' || status === 'installing';
  const canDismiss = !updateInfo.mandatory && Boolean(onDismiss) && !isBusy;
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    if (!canDismiss || !onDismiss) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [canDismiss, onDismiss]);

  const vars = {
    appName: appName ?? '',
    latestVersion: updateInfo.latestVersion,
    currentVersion: updateInfo.currentVersion,
  };

  const title = appName
    ? formatTemplate(labels.modalTitleWithApp, vars)
    : labels.modalTitle;

  const handlePrimaryClick = () => {
    if (onUpdate) {
      void onUpdate();
    } else if (updateInfo.downloadUrl) {
      void defaultSafeOpenUrl(updateInfo.downloadUrl);
    }
  };

  const overlayStyle: CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '1rem',
    zIndex: 60,
  };

  const modalStyle: CSSProperties = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    color: isDark ? '#f8fafc' : '#0f172a',
    border: `1px solid ${isDark ? 'rgba(148, 163, 184, 0.25)' : '#e2e8f0'}`,
    borderRadius: '0.75rem',
    padding: '1.5rem',
    maxWidth: '28rem',
    width: '100%',
    boxShadow: isDark
      ? '0 20px 30px -5px rgba(2, 6, 23, 0.85)'
      : '0 20px 25px -5px rgba(15, 23, 42, 0.2)',
  };

  const primaryButtonStyle: CSSProperties = {
    backgroundColor: isDark ? '#22c55e' : '#16a34a',
    color: isDark ? '#022c22' : '#ffffff',
    padding: '0.5rem 1rem',
    borderRadius: '9999px',
    border: 'none',
    cursor: isBusy ? 'wait' : 'pointer',
    opacity: isBusy ? 0.75 : 1,
    fontSize: '0.875rem',
    fontWeight: 600,
  };

  const secondaryButtonStyle: CSSProperties = {
    background: 'transparent',
    borderColor: isDark ? '#475569' : '#cbd5e1',
    color: isDark ? '#e2e8f0' : '#1e293b',
    padding: '0.5rem 1rem',
    borderRadius: '9999px',
    borderWidth: 1,
    borderStyle: 'solid',
    cursor: 'pointer',
    fontSize: '0.875rem',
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
              : labels.downloadNow;

  const percent = progress?.percent ?? null;

  return (
    <div
      style={overlayStyle}
      onClick={(e) => {
        if (e.target === e.currentTarget && canDismiss && onDismiss) {
          onDismiss();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={modalStyle}
        className={className}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '0.75rem',
            marginBottom: '0.75rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2
                id={titleId}
                style={{
                  fontSize: '1.125rem',
                  fontWeight: 600,
                  margin: 0,
                }}
              >
                {title}
              </h2>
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
            <p style={{ opacity: 0.8, fontSize: '0.875rem', margin: '0.25rem 0 0' }}>
              {formatTemplate(labels.versionSummary, vars)}
            </p>
          </div>

          {canDismiss && (
            <button
              type="button"
              aria-label={labels.closeAriaLabel}
              onClick={onDismiss}
              style={{
                background: 'transparent',
                border: 'none',
                color: isDark ? '#e2e8f0' : '#475569',
                cursor: 'pointer',
                fontSize: '1.25rem',
                lineHeight: 1,
                padding: '0.2rem 0.4rem',
              }}
            >
              ×
            </button>
          )}
        </div>

        <div
          style={{
            marginTop: '0.75rem',
            marginBottom: '1rem',
            maxHeight: '12rem',
            overflowY: 'auto',
            padding: '0.75rem',
            borderRadius: '0.5rem',
            backgroundColor: isDark ? '#020617' : '#f1f5f9',
            border: `1px solid ${isDark ? '#1e293b' : '#e2e8f0'}`,
            fontSize: '0.875rem',
            whiteSpace: 'pre-wrap',
            lineHeight: 1.5,
          }}
        >
          {updateInfo.releaseNotes || labels.defaultReleaseNotes}
        </div>

        {(status === 'downloading' || status === 'verifying') && (
          <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8125rem', opacity: 0.85 }}>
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
                height: '0.5rem',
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
        )}

        {error && (
          <div
            role="alert"
            style={{
              marginBottom: '1rem',
              padding: '0.6rem 0.75rem',
              borderRadius: '0.5rem',
              backgroundColor: isDark ? 'rgba(239, 68, 68, 0.16)' : '#fef2f2',
              color: isDark ? '#fca5a5' : '#b91c1c',
              fontSize: '0.8125rem',
            }}
          >
            {error.message}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.5rem',
            marginTop: '0.5rem',
          }}
        >
          {status === 'downloading' && onCancel ? (
            <button type="button" onClick={() => void onCancel()} style={secondaryButtonStyle}>
              {labels.cancel}
            </button>
          ) : (
            <>
              {canDismiss && (
                <button type="button" onClick={onDismiss} style={secondaryButtonStyle}>
                  {labels.remindLater}
                </button>
              )}
              <button
                type="button"
                disabled={isBusy || !updateInfo.downloadUrl}
                onClick={handlePrimaryClick}
                style={primaryButtonStyle}
              >
                {primaryLabel}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
