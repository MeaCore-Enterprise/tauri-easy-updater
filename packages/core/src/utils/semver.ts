export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
  build: string | null;
}

const STRICT_SEMVER_RE =
  /^[vV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const NUMERIC_IDENT_RE = /^(0|[1-9]\d*)$/;

/**
 * Strictly parses a SemVer 2.0.0 version string (with optional leading `v`/`V`).
 * Supports multi-hyphen prereleases (`1.0.0-rc-1.2`) and build metadata (`1.0.0+build.42`).
 * Rejects malformed inputs (`1..0`, `-1.0.0`, `01.0.0`, empty strings).
 */
export function parseSemver(input: string): ParsedSemver | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = STRICT_SEMVER_RE.exec(trimmed);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null;
  }

  const prerelease = match[4] ? match[4].split('.') : [];
  const build = match[5] ?? null;

  return { major, minor, patch, prerelease, build };
}

function comparePrerelease(a: string[], b: string[]): number {
  const aEmpty = a.length === 0;
  const bEmpty = b.length === 0;
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1; // Release has higher precedence than prerelease.
  if (bEmpty) return -1;

  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const ai = a[i];
    const bi = b[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    const aNum = NUMERIC_IDENT_RE.test(ai);
    const bNum = NUMERIC_IDENT_RE.test(bi);

    if (aNum && bNum) {
      const av = BigInt(ai);
      const bv = BigInt(bi);
      if (av > bv) return 1;
      if (av < bv) return -1;
    } else if (aNum && !bNum) {
      return -1; // Numeric identifiers always have lower precedence than non-numeric.
    } else if (!aNum && bNum) {
      return 1;
    } else {
      return ai > bi ? 1 : -1;
    }
  }

  return 0;
}

/**
 * Compares two SemVer 2.0.0 versions per spec (build metadata ignored in precedence).
 * Returns `1` if `a > b`, `-1` if `a < b`, `0` if equal, or `null` if either is invalid.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return null;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  const pre = comparePrerelease(pa.prerelease, pb.prerelease);
  if (pre > 0) return 1;
  if (pre < 0) return -1;
  return 0;
}

/**
 * Returns `true` if `latest` is strictly newer than `current`.
 * Returns `false` if either version fails strict SemVer 2.0.0 parsing.
 */
export function isNewerVersion(latest: string, current: string): boolean {
  return compareSemver(latest, current) === 1;
}

/**
 * Returns `true` if `current` is strictly older than `minVersion`.
 */
export function isBelowMinVersion(current: string, minVersion: string): boolean {
  return compareSemver(current, minVersion) === -1;
}
