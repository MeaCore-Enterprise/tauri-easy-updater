import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createGitHubProvider } from '../providers/github';
import type { UpdateInfo } from '../types';
import { UpdateBanner } from '../react/components/UpdateBanner';
import { UpdateModal } from '../react/components/UpdateModal';
import { useUpdateChecker } from '../react/useUpdateChecker';

const sampleUpdateInfo: UpdateInfo = {
  hasUpdate: true,
  currentVersion: '1.0.0',
  latestVersion: '2.0.0',
  channel: 'stable',
  mandatory: false,
  minVersion: null,
  platform: 'linux-x86_64',
  downloadUrl: 'https://github.com/MeaCore-Enterprise/app/releases/download/v2.0.0/App.AppImage',
  sha256: 'a'.repeat(64),
  size: 10_485_760,
  format: 'appimage',
  signature: null,
  verifiedManifest: true,
  artifacts: [],
  releaseNotes: 'Major security overhaul',
  pubDate: '2026-11-23T00:00:00Z',
};

describe('React hooks and accessible UI components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, 'platform', {
      value: 'Linux x86_64',
      configurable: true,
    });
  });

  it('does NOT trigger an infinite request loop when createGitHubProvider is created inline (regression test for BUG-02)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          schema_version: 2,
          version: '2.0.0',
          notes: 'New release',
          platforms: {
            'linux-x86_64': {
              url: 'https://github.com/MeaCore-Enterprise/app/releases/download/v2.0.0/App.AppImage',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    function TestApp() {
      const [ticks, setTicks] = useState(0);
      // Intentionally recreate provider inline on every render just like in real user code!
      const { updateInfo, isDismissed } = useUpdateChecker({
        currentVersion: '1.0.0',
        provider: createGitHubProvider({ owner: 'MeaCore-Enterprise', repo: 'app' }),
      });

      return (
        <div>
          <button type="button" onClick={() => setTicks((t) => t + 1)}>
            Rerender ({ticks})
          </button>
          {updateInfo?.hasUpdate && !isDismissed && <span>Found {updateInfo.latestVersion}</span>}
        </div>
      );
    }

    render(<TestApp />);
    await waitFor(() => {
      expect(screen.getByText('Found 2.0.0')).toBeTruthy();
    });

    // Force multiple re-renders — fetch must STILL have been called exactly once!
    fireEvent.click(screen.getByText('Rerender (0)'));
    fireEvent.click(screen.getByText('Rerender (1)'));
    fireEvent.click(screen.getByText('Rerender (2)'));

    await new Promise((r) => setTimeout(r, 40));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('renders UpdateBanner with i18n EN/ES, live progress bar, and cancel button', () => {
    const onCancel = vi.fn();
    render(
      <UpdateBanner
        updateInfo={sampleUpdateInfo}
        locale="es"
        status="downloading"
        progress={{
          downloadId: 'dl-1',
          downloadedBytes: 5_242_880,
          totalBytes: 10_485_760,
          percent: 50,
          stage: 'downloading',
        }}
        onCancel={onCancel}
      />,
    );

    expect(screen.getByText('Nueva versión 2.0.0 disponible')).toBeTruthy();
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    fireEvent.click(screen.getByText('Cancelar'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders accessible UpdateModal supporting Escape when optional and locking dismissal when mandatory', () => {
    const onDismissOptional = vi.fn();
    const { rerender } = render(
      <UpdateModal
        updateInfo={sampleUpdateInfo}
        appName="DemoApp"
        locale="en"
        theme="dark"
        onDismiss={onDismissOptional}
      />,
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('DemoApp has a new version')).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismissOptional).toHaveBeenCalledTimes(1);

    // Mandatory update hides close/remind buttons and ignores Escape key.
    const onDismissMandatory = vi.fn();
    rerender(
      <UpdateModal
        updateInfo={{ ...sampleUpdateInfo, mandatory: true }}
        appName="DemoApp"
        locale="en"
        onDismiss={onDismissMandatory}
      />,
    );

    expect(screen.getByText('Required update')).toBeTruthy();
    expect(screen.queryByText('Remind me later')).toBeNull();
    expect(screen.queryByLabelText('Close')).toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onDismissMandatory).not.toHaveBeenCalled();
  });
});
