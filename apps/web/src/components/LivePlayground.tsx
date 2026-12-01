import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UpdaterError } from '@meacore/tauri-easy-updater';
import type { DownloadProgress, UpdateInfo, UpdaterStatus } from '@meacore/tauri-easy-updater';
import { UpdateBanner, UpdateModal } from '@meacore/tauri-easy-updater/react';
import { useApp } from '../context/AppContext';
import type { Locale, ThemeMode } from '../i18n/ui';

type PreviewVariant = 'banner' | 'modal';

const TOTAL_BYTES = 48_234_496; // ~46.0 MB realistic Tauri v2 bundle

export function LivePlayground() {
  const { locale: appLocale, theme: appTheme, t } = useApp();

  const [variant, setVariant] = useState<PreviewVariant>('banner');
  const [bannerPos, setBannerPos] = useState<'top' | 'bottom'>('bottom');
  const [previewTheme, setPreviewTheme] = useState<ThemeMode>(appTheme);
  const [previewLocale, setPreviewLocale] = useState<Locale>(appLocale);
  const [mandatory, setMandatory] = useState(false);

  const [status, setStatus] = useState<UpdaterStatus>('available');
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [error, setError] = useState<UpdaterError | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [installedMessage, setInstalledMessage] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setPreviewTheme(appTheme);
  }, [appTheme]);

  useEffect(() => {
    setPreviewLocale(appLocale);
  }, [appLocale]);

  const clearSimulationTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearSimulationTimer, [clearSimulationTimer]);

  const updateInfo = useMemo<UpdateInfo>(
    () => ({
      hasUpdate: true,
      currentVersion: '1.3.2',
      latestVersion: '1.4.0',
      channel: 'stable',
      mandatory,
      minVersion: mandatory ? '1.4.0' : '1.0.0',
      platform: 'darwin-aarch64',
      downloadUrl:
        'https://github.com/MeaCore-Enterprise/acme-studio/releases/download/v1.4.0/AcmeStudio_1.4.0_aarch64.dmg',
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      size: TOTAL_BYTES,
      format: 'dmg',
      signature: 'teu-sig-v1:verified-ed25519-demo',
      verifiedManifest: true,
      artifacts: [],
      releaseNotes:
        previewLocale === 'es'
          ? '• Verificación estricta Ed25519 (RFC 8032) y JSON canónico RFC 8785.\n• Descarga en streaming con re-validación anti-TOCTOU antes del lanzamiento.\n• Nuevo soporte multi-arquitectura para Apple Silicon y Windows ARM64.'
          : '• Strict RFC 8032 Ed25519 signature verification with RFC 8785 canonical JSON.\n• Streaming installer downloads with anti-TOCTOU re-hashing before launch.\n• Native multi-arch support for Apple Silicon and Windows ARM64.',
      pubDate: '2026-12-01T00:00:00Z',
    }),
    [mandatory, previewLocale],
  );

  const resetToAvailable = useCallback(() => {
    clearSimulationTimer();
    setDismissed(false);
    setError(null);
    setProgress(null);
    setInstalledMessage(null);
    setStatus('available');
  }, [clearSimulationTimer]);

  const startSimulatedDownload = useCallback(() => {
    clearSimulationTimer();
    setDismissed(false);
    setError(null);
    setInstalledMessage(null);

    if (status === 'ready') {
      setStatus('installing');
      timerRef.current = window.setTimeout(() => {
        setInstalledMessage(t.playground.installedToast);
        setStatus('available');
        setProgress(null);
        timerRef.current = null;
      }, 900);
      return;
    }

    let pct = 8;
    setStatus('downloading');
    setProgress({
      downloadId: 'demo-dl-01',
      downloadedBytes: Math.round((TOTAL_BYTES * pct) / 100),
      totalBytes: TOTAL_BYTES,
      percent: pct,
      stage: 'downloading',
    });

    timerRef.current = window.setInterval(() => {
      pct = Math.min(100, pct + 19);
      if (pct < 100) {
        setProgress({
          downloadId: 'demo-dl-01',
          downloadedBytes: Math.round((TOTAL_BYTES * pct) / 100),
          totalBytes: TOTAL_BYTES,
          percent: pct,
          stage: 'downloading',
        });
      } else {
        clearSimulationTimer();
        setStatus('verifying');
        setProgress({
          downloadId: 'demo-dl-01',
          downloadedBytes: TOTAL_BYTES,
          totalBytes: TOTAL_BYTES,
          percent: 100,
          stage: 'verifying',
        });
        timerRef.current = window.setTimeout(() => {
          setStatus('ready');
          setProgress({
            downloadId: 'demo-dl-01',
            downloadedBytes: TOTAL_BYTES,
            totalBytes: TOTAL_BYTES,
            percent: 100,
            stage: 'completed',
          });
          timerRef.current = null;
        }, 700);
      }
    }, 260);
  }, [clearSimulationTimer, status, t.playground.installedToast]);

  const handleCancel = useCallback(() => {
    clearSimulationTimer();
    setStatus('available');
    setProgress(null);
    setError(null);
  }, [clearSimulationTimer]);

  const triggerChecksumError = useCallback(() => {
    clearSimulationTimer();
    setDismissed(false);
    setInstalledMessage(null);
    setProgress(null);
    setStatus('error');
    setError(
      new UpdaterError(
        'CHECKSUM_MISMATCH',
        previewLocale === 'es'
          ? 'CHECKSUM_MISMATCH: El hash SHA-256 no coincide con el manifiesto firmado. Archivo eliminado.'
          : 'CHECKSUM_MISMATCH: SHA-256 digest did not match the signed manifest. Staged file discarded.',
      ),
    );
  }, [clearSimulationTimer, previewLocale]);

  const handleDismiss = useCallback(() => {
    if (!mandatory) {
      setDismissed(true);
    }
  }, [mandatory]);

  return (
    <div className="playground-shell">
      <div className="playground-controls">
        <div className="control-group">
          <span className="control-label">{t.playground.componentLabel}</span>
          <div className="segmented" role="group" aria-label={t.playground.componentLabel}>
            <button
              id="pg-variant-banner"
              type="button"
              aria-pressed={variant === 'banner'}
              onClick={() => {
                setVariant('banner');
                setDismissed(false);
              }}
            >
              {t.playground.bannerOption}
            </button>
            <button
              id="pg-variant-modal"
              type="button"
              aria-pressed={variant === 'modal'}
              onClick={() => {
                setVariant('modal');
                setDismissed(false);
              }}
            >
              {t.playground.modalOption}
            </button>
          </div>
        </div>

        {variant === 'banner' && (
          <div className="control-group">
            <span className="control-label">{t.playground.positionLabel}</span>
            <div className="segmented" role="group" aria-label={t.playground.positionLabel}>
              <button
                id="pg-pos-top"
                type="button"
                aria-pressed={bannerPos === 'top'}
                onClick={() => setBannerPos('top')}
              >
                {t.playground.topOption}
              </button>
              <button
                id="pg-pos-bottom"
                type="button"
                aria-pressed={bannerPos === 'bottom'}
                onClick={() => setBannerPos('bottom')}
              >
                {t.playground.bottomOption}
              </button>
            </div>
          </div>
        )}

        <div className="control-group">
          <span className="control-label">{t.playground.themeLabel}</span>
          <div className="segmented" role="group" aria-label={t.playground.themeLabel}>
            <button
              id="pg-theme-dark"
              type="button"
              aria-pressed={previewTheme === 'dark'}
              onClick={() => setPreviewTheme('dark')}
            >
              {t.playground.darkOption}
            </button>
            <button
              id="pg-theme-light"
              type="button"
              aria-pressed={previewTheme === 'light'}
              onClick={() => setPreviewTheme('light')}
            >
              {t.playground.lightOption}
            </button>
          </div>
        </div>

        <div className="control-group">
          <span className="control-label">{t.playground.localeLabel}</span>
          <div className="segmented" role="group" aria-label={t.playground.localeLabel}>
            <button
              id="pg-locale-en"
              type="button"
              aria-pressed={previewLocale === 'en'}
              onClick={() => setPreviewLocale('en')}
            >
              English (en)
            </button>
            <button
              id="pg-locale-es"
              type="button"
              aria-pressed={previewLocale === 'es'}
              onClick={() => setPreviewLocale('es')}
            >
              Español (es)
            </button>
          </div>
        </div>

        <label className="toggle-row" htmlFor="pg-mandatory-toggle">
          <span>
            <strong>{t.playground.mandatoryLabel}</strong>
            <br />
            <small style={{ color: 'var(--text-muted)' }}>{t.playground.mandatoryHint}</small>
          </span>
          <input
            id="pg-mandatory-toggle"
            type="checkbox"
            checked={mandatory}
            onChange={(event) => {
              setMandatory(event.target.checked);
              if (event.target.checked) {
                setDismissed(false);
              }
            }}
          />
        </label>

        <div className="control-group">
          <span className="control-label">{t.playground.actionsLabel}</span>
          <div className="sim-actions">
            <button
              id="pg-sim-download"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={startSimulatedDownload}
            >
              {t.playground.simulateDownload}
            </button>
            <button
              id="pg-sim-error"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={triggerChecksumError}
            >
              {t.playground.simulateError}
            </button>
            <button
              id="pg-sim-reset"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={resetToAvailable}
            >
              {t.playground.resetState}
            </button>
          </div>
        </div>

        <div className="sim-status-box" aria-live="polite">
          <span className="meta-k">{t.playground.statusLabel}</span>
          <span>
            status: <strong>{status}</strong>
          </span>
          <span>
            mandatory: <strong>{String(mandatory)}</strong> · verifiedManifest:{' '}
            <strong>true</strong>
          </span>
          <span>
            progress:{' '}
            <strong>
              {progress?.percent !== null && progress?.percent !== undefined
                ? `${progress.percent}%`
                : 'idle'}
            </strong>
          </span>
        </div>
      </div>

      <div className="desktop-window">
        <div className="desktop-titlebar">
          <div className="window-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <span className="desktop-titlebar-label">{t.playground.windowTitle}</span>
          <span className="desktop-titlebar-label">darwin-aarch64</span>
        </div>

        <div
          className="desktop-viewport"
          data-preview-theme={previewTheme}
          data-testid="playground-viewport"
        >
          <div className="mock-app-body">
            <div className="mock-sidebar" aria-hidden="true">
              {t.playground.sidebarItems.map((item, idx) => (
                <div key={item} className={`mock-nav-item${idx === 0 ? ' active' : ''}`}>
                  {item}
                </div>
              ))}
            </div>

            <div className="mock-workspace">
              <h3 className="mock-workspace-heading">{t.playground.workspaceHeading}</h3>
              <pre className="mock-log-lines">
                {[
                  '[easy-updater] policy: lock_config(true) · allowlist=["github.com"]',
                  '[easy-updater] manifest v2 fetched over TLS 1.3 (200 OK)',
                  '[easy-updater] Ed25519 verify_strict(JCS): PASS',
                  `[easy-updater] update available: v1.3.2 -> v1.4.0 (${mandatory ? 'MANDATORY' : 'optional'})`,
                  status === 'downloading'
                    ? `[easy-updater] streaming sha256: ${progress?.percent ?? 0}%`
                    : status === 'verifying'
                      ? '[easy-updater] verifying SHA-256 + anti-TOCTOU re-check...'
                      : status === 'ready'
                        ? '[easy-updater] installer verified and staged (ready to launch)'
                        : status === 'error'
                          ? '[easy-updater] ERROR CHECKSUM_MISMATCH — staged file removed'
                          : '[easy-updater] waiting for user action...',
                ].join('\n')}
              </pre>

              {installedMessage && (
                <div className="mock-dismissed-notice" role="status">
                  <span>{installedMessage}</span>
                </div>
              )}

              {dismissed && (
                <div className="mock-dismissed-notice">
                  <span>{t.playground.dismissedNotice}</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setDismissed(false)}
                  >
                    {t.playground.restoreComponent}
                  </button>
                </div>
              )}
            </div>
          </div>

          {!dismissed && variant === 'banner' && (
            <UpdateBanner
              updateInfo={updateInfo}
              status={status}
              progress={progress}
              error={error}
              position={bannerPos}
              theme={previewTheme}
              locale={previewLocale}
              onUpdate={startSimulatedDownload}
              onCancel={handleCancel}
              onDismiss={handleDismiss}
            />
          )}

          {!dismissed && variant === 'modal' && (
            <UpdateModal
              updateInfo={updateInfo}
              status={status}
              progress={progress}
              error={error}
              appName="Acme Studio"
              theme={previewTheme}
              locale={previewLocale}
              onUpdate={startSimulatedDownload}
              onCancel={handleCancel}
              onDismiss={handleDismiss}
            />
          )}
        </div>
      </div>
    </div>
  );
}
