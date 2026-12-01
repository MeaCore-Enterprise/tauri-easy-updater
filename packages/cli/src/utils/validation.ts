const STRICT_SEMVER_RE =
  /^[vV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const GITHUB_IDENT_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/;
const SHA256_RE = /^[a-fA-F0-9]{64}$/;
const FORBIDDEN_URL_SYMBOLS = /[\s&|^<>;"'`\\$(){}!]/;

function hasForbiddenUrlChars(rawUrl: string): boolean {
  if (FORBIDDEN_URL_SYMBOLS.test(rawUrl)) return true;
  for (let i = 0; i < rawUrl.length; i += 1) {
    const code = rawUrl.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export type InstallerFormat = 'nsis' | 'msi' | 'dmg' | 'pkg' | 'appimage' | 'deb' | 'rpm';

export interface ManifestArtifact {
  format: InstallerFormat;
  url: string;
  sha256?: string;
  size?: number;
  signature?: string;
}

export interface ManifestPlatformInfo {
  url: string;
  sha256?: string;
  size?: number;
  format?: InstallerFormat;
  signature?: string;
  artifacts?: ManifestArtifact[];
}

export interface ManifestDocument {
  schema_version?: number;
  version: string;
  channel?: string;
  pub_date?: string;
  notes?: string;
  mandatory?: boolean;
  min_version?: string;
  signature?: string;
  platforms: Record<string, ManifestPlatformInfo>;
}

export function isValidSemver(value: string): boolean {
  return typeof value === 'string' && STRICT_SEMVER_RE.test(value.trim());
}

export function normalizeSemver(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith('v') || trimmed.startsWith('V') ? trimmed.slice(1) : trimmed;
}

export function isValidGitHubIdent(value: string): boolean {
  return (
    typeof value === 'string' &&
    GITHUB_IDENT_RE.test(value) &&
    value !== '.' &&
    value !== '..' &&
    !value.includes('..')
  );
}

export function isSafeRemoteUrl(rawUrl: string, allowHttp = false): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl || rawUrl.startsWith('-')) return false;
  if (hasForbiddenUrlChars(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && !(allowHttp && parsed.protocol === 'http:')) {
      return false;
    }
    if (parsed.username || parsed.password || !parsed.hostname) return false;
    return true;
  } catch {
    return false;
  }
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  message: string;
}

export interface ValidateManifestOptions {
  allowHttp?: boolean;
  strict?: boolean;
}

/**
 * Validates a manifest document structurally and against security invariants.
 */
export function validateManifestStructure(
  doc: unknown,
  opts: ValidateManifestOptions = {},
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { allowHttp = false, strict = false } = opts;

  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    issues.push({ level: 'error', message: 'Manifest root must be a JSON object.' });
    return issues;
  }

  const m = doc as Record<string, unknown>;

  if (typeof m.version !== 'string' || !isValidSemver(m.version)) {
    issues.push({
      level: 'error',
      message: `Invalid SemVer "version": ${JSON.stringify(m.version)}`,
    });
  }

  if (strict && (typeof m.schema_version !== 'number' || m.schema_version < 2)) {
    issues.push({
      level: 'error',
      message: 'Strict mode requires "schema_version": 2 or higher.',
    });
  }

  if (m.min_version !== undefined && (typeof m.min_version !== 'string' || !isValidSemver(m.min_version))) {
    issues.push({
      level: 'error',
      message: `Invalid SemVer "min_version": ${JSON.stringify(m.min_version)}`,
    });
  }

  if (!m.platforms || typeof m.platforms !== 'object' || Array.isArray(m.platforms)) {
    issues.push({ level: 'error', message: 'Manifest must contain a "platforms" object.' });
    return issues;
  }

  const entries = Object.entries(m.platforms as Record<string, unknown>);
  if (entries.length === 0) {
    issues.push({
      level: strict ? 'error' : 'warning',
      message: 'Manifest "platforms" map is empty.',
    });
  }

  for (const [platformKey, entry] of entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push({ level: 'error', message: `Platform "${platformKey}" must be an object.` });
      continue;
    }
    const p = entry as Record<string, unknown>;
    if (typeof p.url !== 'string' || !isSafeRemoteUrl(p.url, allowHttp)) {
      issues.push({
        level: 'error',
        message: `Platform "${platformKey}" has an invalid or non-HTTPS URL: ${JSON.stringify(p.url)}`,
      });
    }

    if (p.sha256 !== undefined) {
      if (typeof p.sha256 !== 'string' || !SHA256_RE.test(p.sha256)) {
        issues.push({
          level: 'error',
          message: `Platform "${platformKey}" has a malformed sha256 digest.`,
        });
      }
    } else if (strict) {
      issues.push({
        level: 'error',
        message: `Platform "${platformKey}" is missing required "sha256" in strict mode.`,
      });
    }

    if (p.size !== undefined && (typeof p.size !== 'number' || !Number.isInteger(p.size) || p.size < 0)) {
      issues.push({
        level: 'error',
        message: `Platform "${platformKey}" has an invalid integer "size".`,
      });
    }

    if (Array.isArray(p.artifacts)) {
      for (const [idx, art] of p.artifacts.entries()) {
        if (!art || typeof art !== 'object' || Array.isArray(art)) {
          issues.push({
            level: 'error',
            message: `Platform "${platformKey}" artifact[${idx}] must be an object.`,
          });
          continue;
        }
        const a = art as Record<string, unknown>;
        if (typeof a.url !== 'string' || !isSafeRemoteUrl(a.url, allowHttp)) {
          issues.push({
            level: 'error',
            message: `Platform "${platformKey}" artifact[${idx}] has an invalid or non-HTTPS URL.`,
          });
        }
        if (a.sha256 !== undefined && (typeof a.sha256 !== 'string' || !SHA256_RE.test(a.sha256))) {
          issues.push({
            level: 'error',
            message: `Platform "${platformKey}" artifact[${idx}] has a malformed sha256 digest.`,
          });
        } else if (strict && a.sha256 === undefined) {
          issues.push({
            level: 'error',
            message: `Platform "${platformKey}" artifact[${idx}] is missing "sha256" in strict mode.`,
          });
        }
      }
    }
  }

  return issues;
}
