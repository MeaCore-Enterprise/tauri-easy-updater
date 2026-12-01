import type {
  ArtifactInfo,
  InstallerFormat,
  PlatformManifestEntry,
  PlatformSummary,
  UpdateManifest,
} from '../types';

/**
 * Returns `true` when executing inside a Tauri v2 WebView.
 */
export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

/**
 * Normalizes OS strings from Tauri, Node, or browser user agents into
 * manifest OS keys (`windows`, `darwin`, `linux`).
 *
 * Properly maps `'Darwin'`, `'macos'`, `'macOS'` -> `'darwin'` (fixing v0.1 bug).
 */
export function normalizeOs(os: string): string {
  const lower = os.trim().toLowerCase();
  if (lower.startsWith('win')) return 'windows';
  if (lower.startsWith('darwin') || lower.startsWith('mac')) return 'darwin';
  if (lower.startsWith('linux')) return 'linux';
  return '';
}

/**
 * Normalizes architecture strings into canonical manifest keys (`x86_64`, `aarch64`).
 */
export function normalizeArch(arch: string): string {
  const lower = arch.trim().toLowerCase();
  if (lower === 'x86_64' || lower === 'x64' || lower === 'amd64') {
    return 'x86_64';
  }
  if (lower === 'aarch64' || lower === 'arm64') {
    return 'aarch64';
  }
  return '';
}

/**
 * Infers an installer format from a URL or filename.
 */
export function inferInstallerFormat(urlOrFilename: string): InstallerFormat | null {
  const clean = urlOrFilename.split('?')[0]?.toLowerCase() ?? '';
  if (clean.endsWith('.exe')) return 'nsis';
  if (clean.endsWith('.msi')) return 'msi';
  if (clean.endsWith('.dmg')) return 'dmg';
  if (clean.endsWith('.pkg')) return 'pkg';
  if (clean.endsWith('.appimage')) return 'appimage';
  if (clean.endsWith('.deb')) return 'deb';
  if (clean.endsWith('.rpm')) return 'rpm';
  return null;
}

/**
 * Queries the current host platform summary from the Tauri v2 plugin,
 * falling back to safe browser/navigator heuristics outside Tauri.
 */
export async function getPlatformSummary(): Promise<PlatformSummary | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<PlatformSummary>('plugin:easy-updater|get_platform');
    } catch {
      // Fall through to navigator heuristic below.
    }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform : '';
  const combined = `${platform} ${ua}`.toLowerCase();

  let os = '';
  if (combined.includes('win')) os = 'windows';
  else if (combined.includes('mac') || combined.includes('darwin')) os = 'darwin';
  else if (combined.includes('linux')) os = 'linux';

  if (!os) return null;

  const isArm = combined.includes('arm64') || combined.includes('aarch64');
  const arch = isArm ? 'aarch64' : 'x86_64';

  const supportedFormats: InstallerFormat[] =
    os === 'windows'
      ? ['nsis', 'msi']
      : os === 'darwin'
        ? ['dmg', 'pkg']
        : ['appimage', 'deb', 'rpm'];

  return {
    os,
    arch,
    key: `${os}-${arch}`,
    supportedFormats,
  };
}

/**
 * Returns the canonical current platform key (e.g. `darwin-aarch64`, `windows-x86_64`, `linux-x86_64`),
 * or an empty string in SSR environments.
 */
export async function getCurrentPlatform(): Promise<string> {
  const summary = await getPlatformSummary();
  return summary?.key ?? '';
}

/**
 * Selects the matching platform entry from a manifest, including `darwin-universal` fallback on macOS.
 */
export function selectPlatformFromManifest(
  manifest: UpdateManifest,
  platformKey: string,
): { key: string; entry: PlatformManifestEntry } | null {
  if (!platformKey) return null;

  const direct = manifest.platforms[platformKey];
  if (direct) {
    return { key: platformKey, entry: direct };
  }

  if (platformKey.startsWith('darwin-') && manifest.platforms['darwin-universal']) {
    return { key: 'darwin-universal', entry: manifest.platforms['darwin-universal'] };
  }

  return null;
}

/**
 * Resolves the primary artifact and complete artifacts list from a manifest platform entry,
 * honoring `preferredFormat` when present.
 */
export function resolveArtifactsFromPlatform(
  entry: PlatformManifestEntry,
  preferredFormat?: InstallerFormat,
): { primary: ArtifactInfo; all: ArtifactInfo[] } {
  const defaultPrimary: ArtifactInfo = {
    format: entry.format ?? inferInstallerFormat(entry.url),
    url: entry.url,
    sha256: entry.sha256 ?? null,
    size: entry.size ?? null,
    signature: entry.signature ?? null,
  };

  const all: ArtifactInfo[] = (entry.artifacts ?? []).map((a) => ({
    format: a.format,
    url: a.url,
    sha256: a.sha256 ?? null,
    size: a.size ?? null,
    signature: a.signature ?? null,
  }));

  if (all.length === 0) {
    all.push(defaultPrimary);
  } else if (!all.some((a) => a.url === defaultPrimary.url)) {
    all.unshift(defaultPrimary);
  }

  const primary = preferredFormat
    ? (all.find((a) => a.format === preferredFormat) ?? defaultPrimary)
    : defaultPrimary;

  return { primary, all };
}
