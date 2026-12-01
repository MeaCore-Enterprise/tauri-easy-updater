import { promises as fs } from 'node:fs';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import { computeFileSha256, loadPrivateKey, signArtifact, signManifest } from '../utils/crypto';
import type {
  InstallerFormat,
  ManifestArtifact,
  ManifestDocument,
  ManifestPlatformInfo,
} from '../utils/validation';
import { isSafeRemoteUrl, isValidSemver, normalizeSemver } from '../utils/validation';

export interface GenerateManifestOptions {
  version?: string;
  artifactsDir?: string;
  notes?: string;
  notesFile?: string;
  baseUrl?: string;
  output?: string;
  channel?: string;
  mandatory?: boolean;
  minVersion?: string;
  signKey?: string;
  allowHttp?: boolean;
}

export interface DetectedArtifact {
  platform: string;
  format: InstallerFormat;
  filename: string;
  fullPath: string;
}

const FORMAT_PRIORITY: Record<string, InstallerFormat[]> = {
  windows: ['nsis', 'msi'],
  darwin: ['dmg', 'pkg'],
  linux: ['appimage', 'deb', 'rpm'],
};

/**
 * Extracts `version = "..."` strictly from the `[package]` section of a Cargo.toml file.
 */
export function parseCargoPackageVersion(rawToml: string): string | null {
  let inPackage = false;
  for (const rawLine of rawToml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('[')) {
      inPackage = line === '[package]';
      continue;
    }
    if (inPackage) {
      const m = /^version\s*=\s*"([^"]+)"/.exec(line);
      if (m) return m[1];
    }
  }
  return null;
}

async function detectVersion(cwd: string, explicit?: string): Promise<string> {
  if (explicit) {
    if (!isValidSemver(explicit)) {
      throw new Error(`Invalid SemVer --version: "${explicit}"`);
    }
    return normalizeSemver(explicit);
  }

  for (const rel of ['src-tauri/tauri.conf.json', 'tauri.conf.json']) {
    try {
      const raw = await fs.readFile(path.join(cwd, rel), 'utf8');
      const json = JSON.parse(raw) as { version?: string; package?: { version?: string } };
      const ver = json.version ?? json.package?.version;
      if (ver && isValidSemver(ver)) {
        return normalizeSemver(ver);
      }
    } catch {
      // try next
    }
  }

  for (const rel of ['src-tauri/Cargo.toml', 'Cargo.toml']) {
    try {
      const raw = await fs.readFile(path.join(cwd, rel), 'utf8');
      const ver = parseCargoPackageVersion(raw);
      if (ver && isValidSemver(ver)) {
        return normalizeSemver(ver);
      }
    } catch {
      // try next
    }
  }

  throw new Error(
    'Could not auto-detect SemVer version. Pass --version or configure src-tauri/tauri.conf.json / src-tauri/Cargo.toml.',
  );
}

async function readNotes(cwd: string, opts: GenerateManifestOptions): Promise<string> {
  if (opts.notes !== undefined) return opts.notes;
  if (opts.notesFile) {
    const full = path.isAbsolute(opts.notesFile)
      ? opts.notesFile
      : path.join(cwd, opts.notesFile);
    return fs.readFile(full, 'utf8');
  }

  try {
    return await fs.readFile(path.join(cwd, 'CHANGELOG.md'), 'utf8');
  } catch {
    return '';
  }
}

function inferArchFromPathAndName(relLower: string, filenameLower: string): 'aarch64' | 'x86_64' | 'universal' {
  if (filenameLower.includes('universal') || relLower.includes('universal-apple-darwin')) {
    return 'universal';
  }
  if (
    filenameLower.includes('aarch64') ||
    filenameLower.includes('arm64') ||
    relLower.includes('/aarch64-') ||
    relLower.includes('/arm64-')
  ) {
    return 'aarch64';
  }
  return 'x86_64';
}

function classifyArtifact(relPath: string, fullPath: string): DetectedArtifact | null {
  const relLower = relPath.replace(/\\/g, '/').toLowerCase();
  const filename = path.basename(fullPath);
  const lowerName = filename.toLowerCase();

  // Skip detached signature files, checksums, and updater metadata.
  if (
    lowerName.endsWith('.sig') ||
    lowerName.endsWith('.json') ||
    lowerName.endsWith('.sha256') ||
    lowerName.endsWith('.txt')
  ) {
    return null;
  }

  const arch = inferArchFromPathAndName(relLower, lowerName);

  if (lowerName.endsWith('.exe')) {
    const targetArch = arch === 'aarch64' ? 'aarch64' : 'x86_64';
    return { platform: `windows-${targetArch}`, format: 'nsis', filename, fullPath };
  }
  if (lowerName.endsWith('.msi')) {
    const targetArch = arch === 'aarch64' ? 'aarch64' : 'x86_64';
    return { platform: `windows-${targetArch}`, format: 'msi', filename, fullPath };
  }
  if (lowerName.endsWith('.dmg')) {
    return { platform: `darwin-${arch}`, format: 'dmg', filename, fullPath };
  }
  if (lowerName.endsWith('.pkg')) {
    return { platform: `darwin-${arch}`, format: 'pkg', filename, fullPath };
  }
  if (lowerName.endsWith('.appimage')) {
    const targetArch = arch === 'aarch64' ? 'aarch64' : 'x86_64';
    return { platform: `linux-${targetArch}`, format: 'appimage', filename, fullPath };
  }
  if (lowerName.endsWith('.deb')) {
    const targetArch = arch === 'aarch64' ? 'aarch64' : 'x86_64';
    return { platform: `linux-${targetArch}`, format: 'deb', filename, fullPath };
  }
  if (lowerName.endsWith('.rpm')) {
    const targetArch = arch === 'aarch64' ? 'aarch64' : 'x86_64';
    return { platform: `linux-${targetArch}`, format: 'rpm', filename, fullPath };
  }

  return null;
}

export async function detectArtifacts(artifactsDir: string): Promise<DetectedArtifact[]> {
  const results: DetectedArtifact[] = [];

  async function walk(dir: string): Promise<void> {
    let items: Dirent[];
    try {
      items = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    items.sort((a, b) => a.name.localeCompare(b.name));

    for (const item of items) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        await walk(full);
      } else if (item.isFile()) {
        const rel = path.relative(artifactsDir, full);
        const classified = classifyArtifact(rel, full);
        if (classified) {
          results.push(classified);
        }
      }
    }
  }

  await walk(artifactsDir);
  return results;
}

export async function generateManifestDocument(
  cwd: string,
  opts: GenerateManifestOptions,
): Promise<{ manifest: ManifestDocument; outPath: string; signed: boolean }> {
  const version = await detectVersion(cwd, opts.version);
  const notes = await readNotes(cwd, opts);

  if (!opts.baseUrl || !isSafeRemoteUrl(opts.baseUrl, Boolean(opts.allowHttp))) {
    throw new Error('--base-url is required and must be a valid HTTPS URL (pass --allow-http only for local tests).');
  }

  if (opts.minVersion && !isValidSemver(opts.minVersion)) {
    throw new Error(`Invalid SemVer --min-version: "${opts.minVersion}"`);
  }

  const artifactsDir = path.isAbsolute(opts.artifactsDir ?? './src-tauri/target/release/bundle')
    ? (opts.artifactsDir ?? './src-tauri/target/release/bundle')
    : path.join(cwd, opts.artifactsDir ?? './src-tauri/target/release/bundle');

  const detected = await detectArtifacts(artifactsDir);
  const privateKey = await loadPrivateKey(opts.signKey);

  const grouped = new Map<string, DetectedArtifact[]>();
  for (const item of detected) {
    const list = grouped.get(item.platform) ?? [];
    list.push(item);
    grouped.set(item.platform, list);
  }

  const baseUrlClean = opts.baseUrl.replace(/\/+$/, '');
  const platforms: Record<string, ManifestPlatformInfo> = {};

  for (const platformKey of Array.from(grouped.keys()).sort()) {
    const items = grouped.get(platformKey)!;
    const os = platformKey.split('-')[0] ?? '';
    const priority = FORMAT_PRIORITY[os] ?? [];

    items.sort((a, b) => {
      const pa = priority.indexOf(a.format);
      const pb = priority.indexOf(b.format);
      const ra = pa === -1 ? 99 : pa;
      const rb = pb === -1 ? 99 : pb;
      return ra - rb || a.filename.localeCompare(b.filename);
    });

    const artifacts: ManifestArtifact[] = [];
    for (const item of items) {
      const { sha256, size } = await computeFileSha256(item.fullPath);
      const url = `${baseUrlClean}/${encodeURIComponent(item.filename)}`;
      const artifact: ManifestArtifact = {
        format: item.format,
        url,
        sha256,
        size,
      };
      if (privateKey) {
        artifact.signature = signArtifact(sha256, version, platformKey, privateKey);
      }
      artifacts.push(artifact);
    }

    const primary = artifacts[0];
    if (primary) {
      platforms[platformKey] = {
        url: primary.url,
        sha256: primary.sha256,
        size: primary.size,
        format: primary.format,
        ...(primary.signature ? { signature: primary.signature } : {}),
        artifacts,
      };
    }
  }

  const manifest: ManifestDocument = {
    schema_version: 2,
    version,
    channel: opts.channel ?? 'stable',
    pub_date: new Date().toISOString(),
    notes,
    mandatory: Boolean(opts.mandatory),
    ...(opts.minVersion ? { min_version: normalizeSemver(opts.minVersion) } : {}),
    platforms,
  };

  let signed = false;
  if (privateKey) {
    manifest.signature = signManifest(manifest as unknown as Record<string, unknown>, privateKey);
    signed = true;
  }

  const outRel = opts.output ?? './update-manifest.json';
  const outPath = path.isAbsolute(outRel) ? outRel : path.join(cwd, outRel);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return { manifest, outPath, signed };
}

/**
 * Register the `generate-manifest` command.
 */
export function generateManifestCommand(program: Command): void {
  program
    .command('generate-manifest')
    .description('Generate a v2 update-manifest.json with automatic SHA-256 digests and optional Ed25519 signatures')
    .option('--version <version>', 'Release SemVer version (auto-detected from Tauri v2 / Cargo.toml if omitted)')
    .option(
      '--artifacts-dir <dir>',
      'Directory containing Tauri build artifacts',
      './src-tauri/target/release/bundle',
    )
    .option('--notes <text>', 'Release notes text')
    .option('--notes-file <path>', 'Path to a markdown file with release notes')
    .option('--base-url <url>', 'HTTPS base URL where release artifacts will be hosted')
    .option('--channel <channel>', 'Release channel (stable | beta | alpha)', 'stable')
    .option('--mandatory', 'Mark this update as mandatory (blocks dismissal in UI)', false)
    .option('--min-version <version>', 'Minimum supported version (older versions treat update as mandatory)')
    .option('--sign-key <path>', 'Path to Ed25519 private key (or set TAURI_EU_PRIVATE_KEY env)')
    .option('--allow-http', 'Allow plain http:// base URL (local development only)', false)
    .option('--output <path>', 'Output manifest JSON path', './update-manifest.json')
    .action(async (opts: GenerateManifestOptions) => {
      const cwd = process.cwd();
      const { manifest, outPath, signed } = await generateManifestDocument(cwd, opts);

      const platformKeys = Object.keys(manifest.platforms);
      if (platformKeys.length === 0) {
        console.warn('⚠️  No artifacts detected. Generated manifest with empty platforms map.');
      } else {
        for (const key of platformKeys) {
          const entry = manifest.platforms[key];
          const count = entry.artifacts?.length ?? 1;
          console.log(
            `✓ ${key} (${count} artifact${count > 1 ? 's' : ''}) → ${entry.format ?? 'unknown'} [sha256: ${entry.sha256?.slice(0, 12)}…]`,
          );
        }
      }

      console.log(
        `✓ Generated v${manifest.version} (${manifest.channel}) manifest at ${path.relative(cwd, outPath)}${signed ? ' [Ed25519 SIGNED]' : ''}`,
      );
    });
}
