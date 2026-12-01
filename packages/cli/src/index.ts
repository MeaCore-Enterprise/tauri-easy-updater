import { Command } from 'commander';
import pkg from '../package.json';
import { initCommand } from './commands/init';
import { keygenCommand } from './commands/keygen';
import { generateManifestCommand } from './commands/generate-manifest';
import { signCommand } from './commands/sign';
import { validateCommand } from './commands/validate';
import { publishCommand } from './commands/publish';

export function createProgram(): Command {
  const program = new Command();

  program
    .name('tauri-eu')
    .description('CLI for generating, signing (Ed25519), validating, and publishing tauri-easy-updater manifests')
    .version(pkg.version)
    .enablePositionalOptions();

  initCommand(program);
  keygenCommand(program);
  generateManifestCommand(program);
  signCommand(program);
  validateCommand(program);
  publishCommand(program);

  return program;
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  !process.env.VITEST;

if (isDirectExecution) {
  createProgram()
    .parseAsync(process.argv)
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    });
}
