import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import { loadPrivateKey, signArtifact, signManifest } from '../utils/crypto';
import type { ManifestDocument } from '../utils/validation';

interface SignOptions {
  manifest: string;
  key?: string;
  output?: string;
}

/**
 * Register the `sign` command to sign an existing update manifest (and its hashed artifacts) with Ed25519.
 */
export function signCommand(program: Command): void {
  program
    .command('sign')
    .description('Sign an existing update-manifest.json and its hashed artifacts using Ed25519')
    .option('--manifest <path>', 'Path to manifest JSON', './update-manifest.json')
    .option('--key <path>', 'Path to Ed25519 private key (or set TAURI_EU_PRIVATE_KEY env)')
    .option('--output <path>', 'Output path (defaults to overwriting --manifest in place)')
    .action(async (opts: SignOptions) => {
      const cwd = process.cwd();
      const manifestPath = path.isAbsolute(opts.manifest)
        ? opts.manifest
        : path.join(cwd, opts.manifest);
      const outPath = opts.output
        ? path.isAbsolute(opts.output)
          ? opts.output
          : path.join(cwd, opts.output)
        : manifestPath;

      const privateKey = await loadPrivateKey(opts.key);
      if (!privateKey) {
        throw new Error('Ed25519 private key required (--key <path> or TAURI_EU_PRIVATE_KEY env).');
      }

      const raw = await fs.readFile(manifestPath, 'utf8');
      const manifest = JSON.parse(raw) as ManifestDocument;

      for (const [platformKey, entry] of Object.entries(manifest.platforms ?? {})) {
        if (entry.sha256) {
          entry.signature = signArtifact(entry.sha256, manifest.version, platformKey, privateKey);
        }
        if (Array.isArray(entry.artifacts)) {
          for (const art of entry.artifacts) {
            if (art.sha256) {
              art.signature = signArtifact(art.sha256, manifest.version, platformKey, privateKey);
            }
          }
        }
      }

      manifest.signature = signManifest(manifest as unknown as Record<string, unknown>, privateKey);
      await fs.writeFile(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
      console.log(`✓ Signed manifest written to ${path.relative(cwd, outPath)}`);
    });
}
