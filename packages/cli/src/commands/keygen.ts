import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import { generateEd25519KeyPair } from '../utils/crypto';

interface KeygenOptions {
  outPrivate: string;
  outPublic: string;
  force?: boolean;
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Register the `keygen` command for generating an Ed25519 signing keypair.
 */
export function keygenCommand(program: Command): void {
  program
    .command('keygen')
    .description('Generate an Ed25519 signing keypair for optional cryptographic verification')
    .option('--out-private <path>', 'Path to write the private signing key (mode 0600)', './tauri-eu.key')
    .option('--out-public <path>', 'Path to write the public verifying key', './tauri-eu.pub')
    .option('--force', 'Overwrite existing key files if present', false)
    .action(async (opts: KeygenOptions) => {
      const cwd = process.cwd();
      const privPath = path.isAbsolute(opts.outPrivate)
        ? opts.outPrivate
        : path.join(cwd, opts.outPrivate);
      const pubPath = path.isAbsolute(opts.outPublic)
        ? opts.outPublic
        : path.join(cwd, opts.outPublic);

      if (!opts.force && ((await fileExists(privPath)) || (await fileExists(pubPath)))) {
        throw new Error(
          'Key file already exists. Pass --force to overwrite (make sure you have backed up any existing production signing key!).',
        );
      }

      const pair = generateEd25519KeyPair();

      await fs.mkdir(path.dirname(privPath), { recursive: true });
      await fs.mkdir(path.dirname(pubPath), { recursive: true });

      await fs.writeFile(privPath, `${pair.privateKey}\n`, { encoding: 'utf8', mode: 0o600 });
      try {
        await fs.chmod(privPath, 0o600);
      } catch {
        // Ignore on Windows where POSIX chmod bits are not supported.
      }

      await fs.writeFile(pubPath, `${pair.publicKey}\n`, 'utf8');

      console.log(`✓ Private key written to ${path.relative(cwd, privPath)} (permissions 0600)`);
      console.log(`✓ Public key written to  ${path.relative(cwd, pubPath)}`);
      console.log(`\nPublic key for Rust Builder::public_key(...):\n  ${pair.publicKey}`);
      console.log(
        '\n⚠️  SECURITY WARNING: NEVER commit your private key file. Add it to .gitignore and store it in CI secrets as TAURI_EU_PRIVATE_KEY.',
      );
    });
}
