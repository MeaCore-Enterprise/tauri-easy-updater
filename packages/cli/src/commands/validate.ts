import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import {
  computeFileSha256,
  verifyArtifactSignature,
  verifyManifestSignature,
} from '../utils/crypto';
import type { ManifestDocument, ValidationIssue } from '../utils/validation';
import { validateManifestStructure } from '../utils/validation';

export interface ValidateCommandOptions {
  manifest: string;
  publicKey?: string;
  publicKeyFile?: string;
  artifactsDir?: string;
  strict?: boolean;
  allowHttp?: boolean;
}

export async function runManifestValidation(
  cwd: string,
  opts: ValidateCommandOptions,
): Promise<{ valid: boolean; issues: ValidationIssue[] }> {
  const manifestPath = path.isAbsolute(opts.manifest)
    ? opts.manifest
    : path.join(cwd, opts.manifest);

  let parsed: unknown;
  try {
    const raw = await fs.readFile(manifestPath, 'utf8');
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      valid: false,
      issues: [
        {
          level: 'error',
          message: `Failed to read/parse manifest JSON: ${err instanceof Error ? err.message : String(err)}`,
        },
      ],
    };
  }

  const issues = validateManifestStructure(parsed, {
    allowHttp: Boolean(opts.allowHttp),
    strict: Boolean(opts.strict),
  });

  const manifest = parsed as ManifestDocument;

  let publicKey = opts.publicKey?.trim() || process.env.TAURI_EU_PUBLIC_KEY?.trim() || '';
  if (!publicKey && opts.publicKeyFile) {
    const pkPath = path.isAbsolute(opts.publicKeyFile)
      ? opts.publicKeyFile
      : path.join(cwd, opts.publicKeyFile);
    publicKey = (await fs.readFile(pkPath, 'utf8')).trim();
  }

  if (publicKey) {
    try {
      const ok = verifyManifestSignature(parsed as Record<string, unknown>, publicKey);
      if (!ok) {
        issues.push({
          level: 'error',
          message: 'Ed25519 manifest signature is missing or INVALID.',
        });
      }
    } catch (err) {
      issues.push({
        level: 'error',
        message: `Ed25519 verification error: ${err instanceof Error ? err.message : String(err)}`,
      });
    }

    for (const [platformKey, entry] of Object.entries(manifest.platforms ?? {})) {
      if (entry.signature && entry.sha256) {
        if (
          !verifyArtifactSignature(
            entry.sha256,
            manifest.version,
            platformKey,
            entry.signature,
            publicKey,
          )
        ) {
          issues.push({
            level: 'error',
            message: `Artifact Ed25519 signature INVALID for platform "${platformKey}".`,
          });
        }
      }
      for (const art of entry.artifacts ?? []) {
        if (art.signature && art.sha256) {
          if (
            !verifyArtifactSignature(
              art.sha256,
              manifest.version,
              platformKey,
              art.signature,
              publicKey,
            )
          ) {
            issues.push({
              level: 'error',
              message: `Artifact (${art.format}) Ed25519 signature INVALID for platform "${platformKey}".`,
            });
          }
        }
      }
    }
  }

  if (opts.artifactsDir) {
    const baseDir = path.isAbsolute(opts.artifactsDir)
      ? opts.artifactsDir
      : path.join(cwd, opts.artifactsDir);

    const files = await indexFilesByBasename(baseDir);

    for (const [platformKey, entry] of Object.entries(manifest.platforms ?? {})) {
      const checkItems = entry.artifacts?.length ? entry.artifacts : [entry];
      for (const item of checkItems) {
        let filename = '';
        try {
          const u = new URL(item.url);
          filename = decodeURIComponent(path.basename(u.pathname));
        } catch {
          continue;
        }
        const localPath = files.get(filename);
        if (!localPath) {
          issues.push({
            level: 'error',
            message: `Local artifact "${filename}" for "${platformKey}" not found in ${opts.artifactsDir}.`,
          });
          continue;
        }
        const { sha256, size } = await computeFileSha256(localPath);
        if (item.sha256 && sha256 !== item.sha256.toLowerCase()) {
          issues.push({
            level: 'error',
            message: `SHA-256 mismatch for "${filename}" (${platformKey}): manifest=${item.sha256}, disk=${sha256}`,
          });
        }
        if (item.size !== undefined && size !== item.size) {
          issues.push({
            level: 'error',
            message: `Size mismatch for "${filename}" (${platformKey}): manifest=${item.size}, disk=${size}`,
          });
        }
      }
    }
  }

  const hasErrors = issues.some((i) => i.level === 'error');
  return { valid: !hasErrors, issues };
}

async function indexFilesByBasename(dir: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  async function walk(cur: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(cur, e.name);
      if (e.isDirectory()) {
        await walk(full);
      } else if (e.isFile()) {
        map.set(e.name, full);
      }
    }
  }
  await walk(dir);
  return map;
}

/**
 * Register the `validate` (alias `verify`) command for CI manifest and signature verification.
 */
export function validateCommand(program: Command): void {
  program
    .command('validate')
    .alias('verify')
    .description('Validate manifest JSON schema, HTTPS URLs, local SHA-256 hashes, and Ed25519 signatures')
    .option('--manifest <path>', 'Path to manifest JSON', './update-manifest.json')
    .option('--public-key <key>', 'Ed25519 public key (teu-pub-v1:... or base64, or TAURI_EU_PUBLIC_KEY env)')
    .option('--public-key-file <path>', 'Path to file containing the Ed25519 public key')
    .option('--artifacts-dir <dir>', 'Verify local artifact files match manifest SHA-256 and byte sizes')
    .option('--strict', 'Require schema_version >= 2, non-empty platforms, and sha256 on all artifacts', false)
    .option('--allow-http', 'Allow http:// URLs (local testing only)', false)
    .action(async (opts: ValidateCommandOptions) => {
      const cwd = process.cwd();
      const { valid, issues } = await runManifestValidation(cwd, opts);

      for (const issue of issues) {
        const prefix = issue.level === 'error' ? '❌' : '⚠️ ';
        console.error(`${prefix} ${issue.message}`);
      }

      if (!valid) {
        process.exitCode = 1;
        return;
      }

      console.log(`✓ Manifest ${opts.manifest} passed all validation checks.`);
    });
}
