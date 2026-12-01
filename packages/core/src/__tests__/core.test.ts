import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { UpdaterClient } from '../client';
import { createGitHubProvider } from '../providers/github';
import { createHttpProvider } from '../providers/http';
import { createS3Provider } from '../providers/s3';
import type { DismissStorage, UpdateManifest, UpdateProvider } from '../types';
import { UpdaterError } from '../types';
import {
  normalizeArch,
  normalizeOs,
  resolveArtifactsFromPlatform,
  selectPlatformFromManifest,
} from '../utils/platform';
import {
  assertSafeRemoteUrl,
  isSafeRemoteUrl,
  validateManifest,
} from '../utils/security';
import {
  compareSemver,
  isBelowMinVersion,
  isNewerVersion,
  parseSemver,
} from '../utils/semver';

describe('strict SemVer 2.0.0 utilities', () => {
  it('parses valid versions including v prefix, multi-hyphen prereleases, and build metadata', () => {
    expect(parseSemver('v1.2.3')).toEqual({
      major: 1,
      minor: 2,
      patch: 3,
      prerelease: [],
      build: null,
    });
    expect(parseSemver('1.0.0-rc-1.2+build.99')).toEqual({
      major: 1,
      minor: 0,
      patch: 0,
      prerelease: ['rc-1', '2'],
      build: 'build.99',
    });
  });

  it('rejects malformed versions that v0.1 wrongly accepted', () => {
    for (const invalid of ['', '1..0', '-1.0.0', '01.2.3', '1.2', 'abc', '1.2.3-']) {
      expect(parseSemver(invalid), `Expected "${invalid}" to be invalid`).toBeNull();
    }
  });

  it('compares precedence accurately per SemVer 2.0.0', () => {
    expect(isNewerVersion('1.1.0', '1.0.0')).toBe(true);
    expect(isNewerVersion('1.0.0', '1.0.0-rc.1')).toBe(true);
    expect(isNewerVersion('1.0.0-beta.11', '1.0.0-beta.2')).toBe(true);
    expect(isNewerVersion('1.0.0-rc-2', '1.0.0-rc-1')).toBe(true);
    expect(compareSemver('1.0.0+build.1', '1.0.0+build.2')).toBe(0);
    expect(isNewerVersion('1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('0.9.0', '1.0.0')).toBe(false);
    expect(isBelowMinVersion('1.0.0', '1.2.0')).toBe(true);
    expect(isBelowMinVersion('1.2.0', '1.2.0')).toBe(false);
  });
});

describe('platform normalization and artifact resolution', () => {
  it('normalizes Darwin correctly to darwin (regression test for BUG-03)', () => {
    expect(normalizeOs('Darwin')).toBe('darwin');
    expect(normalizeOs('macOS')).toBe('darwin');
    expect(normalizeOs('Windows_NT')).toBe('windows');
    expect(normalizeOs('Linux')).toBe('linux');
    expect(normalizeArch('arm64')).toBe('aarch64');
    expect(normalizeArch('x64')).toBe('x86_64');
  });

  it('falls back to darwin-universal on macOS and respects preferredFormat', () => {
    const manifest: UpdateManifest = {
      schema_version: 2,
      version: '2.0.0',
      platforms: {
        'darwin-universal': {
          url: 'https://cdn.example.com/App_universal.dmg',
          format: 'dmg',
          artifacts: [
            { format: 'dmg', url: 'https://cdn.example.com/App_universal.dmg' },
            { format: 'pkg', url: 'https://cdn.example.com/App_universal.pkg' },
          ],
        },
      },
    };

    const match = selectPlatformFromManifest(manifest, 'darwin-aarch64');
    expect(match?.key).toBe('darwin-universal');
    const { primary, all } = resolveArtifactsFromPlatform(match!.entry, 'pkg');
    expect(all).toHaveLength(2);
    expect(primary.format).toBe('pkg');
    expect(primary.url).toBe('https://cdn.example.com/App_universal.pkg');
  });
});

describe('frontend security guards', () => {
  it('rejects non-HTTPS, credentials, control chars, and shell metacharacters', () => {
    const badUrls = [
      'http://example.com/app.exe',
      'javascript:alert(1)',
      'data:text/html,hi',
      'file:///etc/passwd',
      'https://user:pass@example.com/app.exe',
      'https://example.com/app.exe&calc',
      'https://example.com/app.exe|whoami',
      '-a Calculator',
    ];
    for (const u of badUrls) {
      expect(isSafeRemoteUrl(u), `Expected "${u}" to be rejected`).toBe(false);
      expect(() => assertSafeRemoteUrl(u)).toThrow(UpdaterError);
    }
    expect(isSafeRemoteUrl('https://github.com/MeaCore-Enterprise/app/releases/download/v1/My%20App.dmg')).toBe(
      true,
    );
  });

  it('validates manifest schema and blocks unsafe download URLs or bad SHA-256', () => {
    expect(() =>
      validateManifest({
        version: '1.2.0',
        platforms: { 'linux-x86_64': { url: 'javascript:alert(1)' } },
      }),
    ).toThrow(UpdaterError);

    expect(() =>
      validateManifest({
        version: '1.2.0',
        platforms: {
          'linux-x86_64': { url: 'https://cdn.example.com/app.AppImage', sha256: 'not-hex' },
        },
      }),
    ).toThrow(UpdaterError);

    expect(() => createGitHubProvider({ owner: '../evil', repo: 'app' })).toThrow(UpdaterError);
    expect(() => createHttpProvider({ manifestUrl: 'http://insecure.example.com/m.json' })).toThrow(
      UpdaterError,
    );
  });

  it('forwards full provider config to tauriParams', () => {
    const gh = createGitHubProvider({
      owner: 'MeaCore-Enterprise',
      repo: 'app',
      channel: 'beta',
      fallbackToReleaseApi: false,
      preferredFormat: 'msi',
    });
    expect(gh.tauriParams).toMatchObject({
      githubOwner: 'MeaCore-Enterprise',
      githubRepo: 'app',
      channel: 'beta',
      fallbackToReleaseApi: false,
      preferredFormat: 'msi',
    });

    const http = createHttpProvider({
      manifestUrl: 'https://updates.example.com/manifest.json',
      headers: { 'X-Custom': '1' },
    });
    expect(http.tauriParams?.headers).toEqual({ 'X-Custom': '1' });

    const s3 = createS3Provider({
      bucketUrl: 'https://bucket.example.com',
      channel: 'beta',
    });
    expect(s3.tauriParams?.s3ManifestPath).toBe('beta/update-manifest.json');
  });
});

describe('UpdaterClient state machine', () => {
  let memoryStore: Record<string, string>;
  let storage: DismissStorage;

  beforeEach(() => {
    memoryStore = {};
    storage = {
      getItem: (k) => memoryStore[k] ?? null,
      setItem: (k, v) => {
        memoryStore[k] = v;
      },
    };
    Object.defineProperty(window.navigator, 'platform', {
      value: 'Linux x86_64',
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeMockProvider(manifest: UpdateManifest, delayMs = 0): {
    provider: UpdateProvider;
    calls: () => number;
  } {
    let count = 0;
    return {
      calls: () => count,
      provider: {
        type: 'custom',
        fingerprint: `mock-${manifest.version}`,
        async fetchManifest() {
          count += 1;
          if (delayMs > 0) {
            await new Promise((r) => setTimeout(r, delayMs));
          }
          return manifest;
        },
      },
    };
  }

  it('compares semver properly in JS fallback, deduplicates concurrent checks, and resets dismiss on newer version', async () => {
    const v11 = makeMockProvider(
      {
        schema_version: 2,
        version: '1.1.0',
        notes: 'Release 1.1',
        platforms: {
          'linux-x86_64': {
            url: 'https://cdn.example.com/App_1.1.0.AppImage',
            sha256: 'a'.repeat(64),
          },
        },
      },
      20,
    );

    const client = new UpdaterClient({
      currentVersion: '1.0.0',
      provider: v11.provider,
      storage,
    });

    // Concurrent check() calls must deduplicate into 1 network request.
    const [r1, r2] = await Promise.all([client.check(), client.check()]);
    expect(v11.calls()).toBe(1);
    expect(r1?.hasUpdate).toBe(true);
    expect(r2?.latestVersion).toBe('1.1.0');
    expect(client.getState().status).toBe('available');
    expect(client.getState().isDismissed).toBe(false);

    // Dismissing 1.1.0 persists in storage.
    client.dismiss();
    expect(client.getState().isDismissed).toBe(true);

    // A newer release 1.2.0 must NOT remain dismissed (fixes BUG-06).
    const v12 = makeMockProvider({
      schema_version: 2,
      version: '1.2.0',
      notes: 'Release 1.2',
      platforms: {
        'linux-x86_64': { url: 'https://cdn.example.com/App_1.2.0.AppImage' },
      },
    });
    const client2 = new UpdaterClient({
      currentVersion: '1.0.0',
      provider: v12.provider,
      storage,
    });
    await client2.check();
    expect(client2.getState().isDismissed).toBe(false);
    expect(client2.getState().updateInfo?.latestVersion).toBe('1.2.0');
  });

  it('blocks downgrades and prevents dismissing mandatory updates', async () => {
    const downgradeProvider = makeMockProvider({
      version: '0.9.0',
      platforms: { 'linux-x86_64': { url: 'https://cdn.example.com/old.AppImage' } },
    });
    const downgradeClient = new UpdaterClient({
      currentVersion: '1.0.0',
      provider: downgradeProvider.provider,
      storage,
    });
    await downgradeClient.check();
    expect(downgradeClient.getState().status).toBe('error');
    expect(downgradeClient.getState().error?.code).toBe('DOWNGRADE_BLOCKED');

    const mandatoryProvider = makeMockProvider({
      version: '2.0.0',
      min_version: '1.5.0',
      platforms: { 'linux-x86_64': { url: 'https://cdn.example.com/sec.AppImage' } },
    });
    const mandatoryClient = new UpdaterClient({
      currentVersion: '1.0.0',
      provider: mandatoryProvider.provider,
      storage,
    });
    await mandatoryClient.check();
    expect(mandatoryClient.getState().updateInfo?.mandatory).toBe(true);
    mandatoryClient.dismiss();
    expect(mandatoryClient.getState().isDismissed).toBe(false);
  });

  it('reports up-to-date cleanly when versions are equal (regression test for BUG-04)', async () => {
    const sameProvider = makeMockProvider({
      version: '1.0.0',
      platforms: {},
    });
    const client = new UpdaterClient({
      currentVersion: '1.0.0',
      provider: sameProvider.provider,
      storage,
    });
    const info = await client.check();
    expect(info?.hasUpdate).toBe(false);
    expect(client.getState().status).toBe('up-to-date');
  });
});
