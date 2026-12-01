import { UpdaterError } from '../types';
import type { UpdateManifest } from '../types';

const FORBIDDEN_URL_SYMBOLS = /[\s&|^<>;"'`\\$(){}!]/;
const GITHUB_IDENT_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;

function hasForbiddenUrlChars(rawUrl: string): boolean {
  if (FORBIDDEN_URL_SYMBOLS.test(rawUrl)) return true;
  for (let i = 0; i < rawUrl.length; i += 1) {
    const code = rawUrl.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Returns `true` if `rawUrl` is a safe remote URL (`https:` by default, no credentials,
 * no control characters or shell metacharacters).
 */
export function isSafeRemoteUrl(rawUrl: string, allowInsecureHttp = false): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) return false;
  if (rawUrl.startsWith('-')) return false;
  if (hasForbiddenUrlChars(rawUrl)) return false;

  try {
    const parsed = new URL(rawUrl);
    const schemeAllowed =
      parsed.protocol === 'https:' || (allowInsecureHttp && parsed.protocol === 'http:');
    if (!schemeAllowed) return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates `rawUrl` and throws a typed `UpdaterError` on unsafe schemes or syntax.
 */
export function assertSafeRemoteUrl(rawUrl: string, allowInsecureHttp = false): string {
  if (!isSafeRemoteUrl(rawUrl, allowInsecureHttp)) {
    throw new UpdaterError(
      rawUrl.startsWith('http://') ? 'INSECURE_SCHEME' : 'INVALID_URL',
      `Blocked unsafe or non-HTTPS URL: ${rawUrl.slice(0, 120)}`,
    );
  }
  return rawUrl;
}

/**
 * Validates a GitHub owner or repository name to prevent path traversal or query injection.
 */
export function assertValidGitHubIdent(value: string, fieldName: string): void {
  if (
    typeof value !== 'string' ||
    !GITHUB_IDENT_RE.test(value) ||
    value === '.' ||
    value === '..' ||
    value.includes('..')
  ) {
    throw new UpdaterError(
      'INVALID_INPUT',
      `Invalid GitHub ${fieldName}: must match [A-Za-z0-9][A-Za-z0-9_.-]* without '..'`,
    );
  }
}

/**
 * Runtime schema validator for update manifests received over the network.
 */
export function validateManifest(data: unknown, allowInsecureHttp = false): UpdateManifest {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new UpdaterError('INVALID_MANIFEST', 'Manifest must be a JSON object');
  }

  const obj = data as Record<string, unknown>;
  if (typeof obj.version !== 'string' || !obj.version.trim()) {
    throw new UpdaterError('INVALID_MANIFEST', 'Manifest is missing a valid "version" string');
  }

  if (!obj.platforms || typeof obj.platforms !== 'object' || Array.isArray(obj.platforms)) {
    throw new UpdaterError('INVALID_MANIFEST', 'Manifest is missing a valid "platforms" map');
  }

  const platforms = obj.platforms as Record<string, unknown>;
  for (const [key, entry] of Object.entries(platforms)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new UpdaterError('INVALID_MANIFEST', `Platform "${key}" must be an object`);
    }
    const p = entry as Record<string, unknown>;
    if (typeof p.url !== 'string' || !isSafeRemoteUrl(p.url, allowInsecureHttp)) {
      throw new UpdaterError(
        'INVALID_MANIFEST',
        `Platform "${key}" has an invalid or non-HTTPS download URL`,
      );
    }
    if (p.sha256 !== undefined && (typeof p.sha256 !== 'string' || !SHA256_HEX_RE.test(p.sha256))) {
      throw new UpdaterError(
        'INVALID_MANIFEST',
        `Platform "${key}" has an invalid sha256 digest`,
      );
    }
  }

  return data as UpdateManifest;
}

/**
 * Performs `fetch` with an explicit `AbortController` timeout.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new UpdaterError('TIMEOUT', `Request timed out after ${timeoutMs}ms`);
    }
    throw new UpdaterError(
      'NETWORK_ERROR',
      err instanceof Error ? err.message : 'Network request failed',
    );
  } finally {
    clearTimeout(timer);
  }
}
