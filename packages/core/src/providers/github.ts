import type {
  InstallerFormat,
  UpdateChannel,
  UpdateManifest,
  UpdateProvider,
} from '../types';
import { UpdaterError } from '../types';
import { getCurrentPlatform, inferInstallerFormat } from '../utils/platform';
import {
  assertValidGitHubIdent,
  fetchWithTimeout,
  validateManifest,
} from '../utils/security';

export interface GitHubProviderConfig {
  owner: string;
  repo: string;
  /**
   * Asset name for the JSON update manifest attached to the release.
   * @default "update-manifest.json"
   */
  manifestAssetName?: string;
  /**
   * If true, falls back to the GitHub Releases API when the manifest asset is missing (404).
   * @default true
   */
  fallbackToReleaseApi?: boolean;
  /**
   * Release channel (`stable` | `beta` | `alpha` | custom).
   * @default "stable"
   */
  channel?: UpdateChannel;
  /**
   * Preferred installer format when multiple formats exist for the current OS.
   */
  preferredFormat?: InstallerFormat;
  /**
   * Timeout in milliseconds for pure-JS fallback fetches.
   * @default 15000
   */
  timeoutMs?: number;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size?: number;
}

interface GitHubReleaseResponse {
  tag_name: string;
  prerelease?: boolean;
  draft?: boolean;
  published_at?: string | null;
  body?: string | null;
  assets?: GitHubReleaseAsset[];
}

/**
 * Creates a GitHub Releases update provider with full Tauri v2 IPC forwarding
 * and hardened pure-JS fallback.
 */
export function createGitHubProvider(config: GitHubProviderConfig): UpdateProvider {
  const {
    owner,
    repo,
    manifestAssetName = 'update-manifest.json',
    fallbackToReleaseApi = true,
    channel = 'stable',
    preferredFormat,
    timeoutMs = 15_000,
  } = config;

  assertValidGitHubIdent(owner, 'owner');
  assertValidGitHubIdent(repo, 'repo');

  if (
    !manifestAssetName ||
    manifestAssetName.includes('/') ||
    manifestAssetName.includes('\\') ||
    manifestAssetName.includes('..')
  ) {
    throw new UpdaterError('INVALID_INPUT', `Unsafe manifestAssetName: "${manifestAssetName}"`);
  }

  const manifestUrl = `https://github.com/${owner}/${repo}/releases/latest/download/${manifestAssetName}`;
  const isPrereleaseChannel = channel !== 'stable';

  const fingerprint = JSON.stringify([
    'github',
    owner,
    repo,
    manifestAssetName,
    fallbackToReleaseApi,
    channel,
    preferredFormat ?? null,
  ]);

  return {
    type: 'github',
    fingerprint,
    tauriParams: {
      githubOwner: owner,
      githubRepo: repo,
      manifestAssetName,
      fallbackToReleaseApi,
      channel,
      preferredFormat,
    },
    async fetchManifest(): Promise<UpdateManifest> {
      // 1. For stable releases, try the direct manifest asset download URL first.
      if (!isPrereleaseChannel) {
        try {
          const res = await fetchWithTimeout(manifestUrl, { method: 'GET' }, timeoutMs);
          if (res.ok) {
            const json: unknown = await res.json();
            return validateManifest(json);
          }
          if (!fallbackToReleaseApi || res.status !== 404) {
            throw new UpdaterError(
              'NETWORK_ERROR',
              `GitHub manifest request failed with HTTP ${res.status}`,
            );
          }
        } catch (err) {
          if (err instanceof UpdaterError && err.code === 'INVALID_MANIFEST') {
            throw err;
          }
          if (!fallbackToReleaseApi) {
            throw UpdaterError.fromUnknown(err);
          }
        }
      }

      // 2. Fallback to GitHub Releases API (or query prerelease channel).
      const apiUrl = isPrereleaseChannel
        ? `https://api.github.com/repos/${owner}/${repo}/releases?per_page=20`
        : `https://api.github.com/repos/${owner}/${repo}/releases/latest`;

      const res = await fetchWithTimeout(
        apiUrl,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
        },
        timeoutMs,
      );

      if (!res.ok) {
        throw new UpdaterError(
          'NETWORK_ERROR',
          `GitHub Releases API failed with HTTP ${res.status}`,
        );
      }

      const raw: unknown = await res.json();
      const release = isPrereleaseChannel
        ? selectReleaseForChannel(Array.isArray(raw) ? (raw as GitHubReleaseResponse[]) : [], channel)
        : (raw as GitHubReleaseResponse);

      if (!release) {
        throw new UpdaterError(
          'INVALID_MANIFEST',
          `No matching GitHub release found for channel "${channel}"`,
        );
      }

      const assets = release.assets ?? [];

      // If the selected release includes the manifest asset, fetch it directly.
      const manifestAsset = assets.find((a) => a.name === manifestAssetName);
      if (manifestAsset) {
        const assetRes = await fetchWithTimeout(
          manifestAsset.browser_download_url,
          { method: 'GET' },
          timeoutMs,
        );
        if (assetRes.ok) {
          return validateManifest(await assetRes.json());
        }
      }

      if (!fallbackToReleaseApi) {
        throw new UpdaterError(
          'INVALID_MANIFEST',
          `Manifest asset "${manifestAssetName}" not found in release "${release.tag_name}"`,
        );
      }

      const platform = await getCurrentPlatform();
      const asset = platform ? selectAssetForPlatform(assets, platform, preferredFormat) : undefined;

      const manifest: UpdateManifest = {
        schema_version: 1,
        version: release.tag_name,
        channel,
        pub_date: release.published_at ?? '',
        notes: release.body ?? '',
        platforms:
          asset && platform
            ? {
                [platform]: {
                  url: asset.browser_download_url,
                  size: asset.size,
                  format: inferInstallerFormat(asset.name) ?? undefined,
                },
              }
            : {},
      };

      return validateManifest(manifest);
    },
  };
}

function selectReleaseForChannel(
  releases: GitHubReleaseResponse[],
  channel: UpdateChannel,
): GitHubReleaseResponse | undefined {
  const published = releases.filter((r) => !r.draft);
  const needle = channel.toLowerCase();

  return (
    published.find((r) => {
      const tag = r.tag_name.toLowerCase();
      return tag.includes(`-${needle}`) || tag.includes(`.${needle}`);
    }) ??
    published.find((r) => Boolean(r.prerelease)) ??
    published[0]
  );
}

function selectAssetForPlatform(
  assets: GitHubReleaseAsset[],
  platform: string,
  preferredFormat?: InstallerFormat,
): GitHubReleaseAsset | undefined {
  const [os, arch] = platform.toLowerCase().split('-');
  if (!os || !arch) return undefined;

  const scored: Array<{ asset: GitHubReleaseAsset; score: number }> = [];

  for (const asset of assets) {
    const name = asset.name.toLowerCase();
    const fmt = inferInstallerFormat(name);
    if (!fmt) continue;

    const osOk =
      (os === 'windows' && (fmt === 'nsis' || fmt === 'msi')) ||
      (os === 'darwin' && (fmt === 'dmg' || fmt === 'pkg')) ||
      (os === 'linux' && (fmt === 'appimage' || fmt === 'deb' || fmt === 'rpm'));
    if (!osOk) continue;

    const isArm = name.includes('arm64') || name.includes('aarch64');
    const isX64 = name.includes('x86_64') || name.includes('x64') || name.includes('amd64');
    const isUniversal = name.includes('universal');

    let score = 0;
    if (arch === 'aarch64') {
      if (isArm) score = 3;
      else if (isUniversal && os === 'darwin') score = 2;
      else continue;
    } else if (arch === 'x86_64') {
      if (isX64) score = 3;
      else if (isUniversal && os === 'darwin') score = 2;
      else if (!isArm) score = 1;
      else continue;
    } else {
      continue;
    }

    if (preferredFormat && fmt === preferredFormat) {
      score += 10;
    }

    scored.push({ asset, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.asset;
}
