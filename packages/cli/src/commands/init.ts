import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import prompts from 'prompts';
import { isSafeRemoteUrl, isValidGitHubIdent } from '../utils/validation';

interface TauriConfigV2OrV1 {
  productName?: string;
  version?: string;
  package?: {
    productName?: string;
    version?: string;
  };
}

export interface UpdaterProjectConfig {
  provider: 'github' | 'http' | 's3';
  channel: string;
  manifestFileName: string;
  github?: {
    owner: string;
    repo: string;
  };
  http?: {
    manifestUrl: string;
  };
  s3?: {
    bucketUrl: string;
    manifestPath: string;
  };
}

interface InitOptions {
  provider?: 'github' | 'http' | 's3';
  owner?: string;
  repo?: string;
  manifestUrl?: string;
  bucketUrl?: string;
  channel?: string;
  manifestName?: string;
  output?: string;
}

async function readJsonIfExists<T>(filePath: string): Promise<T | null> {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

async function detectTauriConfig(cwd: string): Promise<{ path: string; conf: TauriConfigV2OrV1 } | null> {
  const candidates = [
    path.join(cwd, 'src-tauri', 'tauri.conf.json'),
    path.join(cwd, 'tauri.conf.json'),
  ];
  for (const candidate of candidates) {
    const conf = await readJsonIfExists<TauriConfigV2OrV1>(candidate);
    if (conf) {
      return { path: candidate, conf };
    }
  }
  return null;
}

/**
 * Register the `init` command.
 */
export function initCommand(program: Command): void {
  program
    .command('init')
    .description('Initialize updater.config.json for a Tauri v2 project')
    .option('--provider <type>', 'Provider type: github | http | s3')
    .option('--owner <owner>', 'GitHub owner/org (for --provider github)')
    .option('--repo <repo>', 'GitHub repository name (for --provider github)')
    .option('--manifest-url <url>', 'Manifest HTTPS URL (for --provider http)')
    .option('--bucket-url <url>', 'Bucket HTTPS URL (for --provider s3)')
    .option('--channel <channel>', 'Default release channel', 'stable')
    .option('--manifest-name <name>', 'Manifest filename', 'update-manifest.json')
    .option('--output <path>', 'Output config path', './updater.config.json')
    .action(async (opts: InitOptions) => {
      const cwd = process.cwd();
      const detected = await detectTauriConfig(cwd);

      if (detected) {
        const appName = detected.conf.productName ?? detected.conf.package?.productName ?? '';
        const version = detected.conf.version ?? detected.conf.package?.version ?? '';
        console.log(
          `Detected Tauri config at ${path.relative(cwd, detected.path)} (app="${appName}", version="${version}")`,
        );
      } else {
        console.log('No src-tauri/tauri.conf.json or tauri.conf.json found — continuing anyway.');
      }

      let provider = opts.provider;
      if (!provider) {
        const res = await prompts({
          type: 'select',
          name: 'provider',
          message: 'Select update provider:',
          choices: [
            { title: 'GitHub Releases (recommended)', value: 'github' },
            { title: 'Generic HTTPS Manifest Endpoint', value: 'http' },
            { title: 'S3 / Cloudflare R2 / CloudFront Bucket', value: 's3' },
          ],
        });
        provider = res.provider as 'github' | 'http' | 's3' | undefined;
      }

      if (!provider) {
        console.error('Initialization cancelled.');
        process.exitCode = 1;
        return;
      }

      const config: UpdaterProjectConfig = {
        provider,
        channel: opts.channel ?? 'stable',
        manifestFileName: opts.manifestName ?? 'update-manifest.json',
      };

      if (provider === 'github') {
        let owner = opts.owner;
        let repo = opts.repo;
        if (!owner || !repo) {
          const ans = await prompts([
            {
              type: owner ? null : 'text',
              name: 'owner',
              message: 'GitHub owner / organization:',
              validate: (v: string) =>
                isValidGitHubIdent(v.trim()) ? true : 'Invalid GitHub owner identifier',
            },
            {
              type: repo ? null : 'text',
              name: 'repo',
              message: 'GitHub repository name:',
              validate: (v: string) =>
                isValidGitHubIdent(v.trim()) ? true : 'Invalid GitHub repository identifier',
            },
          ]);
          owner = owner ?? (ans.owner as string | undefined);
          repo = repo ?? (ans.repo as string | undefined);
        }

        if (!owner || !repo || !isValidGitHubIdent(owner) || !isValidGitHubIdent(repo)) {
          throw new Error('Valid GitHub owner and repository are required.');
        }
        config.github = { owner: owner.trim(), repo: repo.trim() };
      } else if (provider === 'http') {
        let manifestUrl = opts.manifestUrl;
        if (!manifestUrl) {
          const ans = await prompts({
            type: 'text',
            name: 'manifestUrl',
            message: 'HTTPS manifest URL:',
            validate: (v: string) =>
              isSafeRemoteUrl(v.trim()) ? true : 'Must be a valid HTTPS URL',
          });
          manifestUrl = ans.manifestUrl as string | undefined;
        }
        if (!manifestUrl || !isSafeRemoteUrl(manifestUrl)) {
          throw new Error('A valid HTTPS --manifest-url is required.');
        }
        config.http = { manifestUrl: manifestUrl.trim() };
      } else if (provider === 's3') {
        let bucketUrl = opts.bucketUrl;
        if (!bucketUrl) {
          const ans = await prompts({
            type: 'text',
            name: 'bucketUrl',
            message: 'S3 / R2 / CloudFront HTTPS bucket base URL:',
            validate: (v: string) =>
              isSafeRemoteUrl(v.trim()) ? true : 'Must be a valid HTTPS URL',
          });
          bucketUrl = ans.bucketUrl as string | undefined;
        }
        if (!bucketUrl || !isSafeRemoteUrl(bucketUrl)) {
          throw new Error('A valid HTTPS --bucket-url is required.');
        }
        config.s3 = {
          bucketUrl: bucketUrl.trim().replace(/\/+$/, ''),
          manifestPath: `latest/${config.manifestFileName}`,
        };
      }

      const outPath = path.isAbsolute(opts.output!) ? opts.output! : path.join(cwd, opts.output!);
      await fs.writeFile(outPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

      console.log(`✓ Created ${path.relative(cwd, outPath)}`);
      console.log('\nNext steps for Tauri v2:');
      console.log('1. Add "easy-updater:default" to src-tauri/capabilities/default.json permissions.');
      console.log('2. Optional enterprise signing: run `tauri-eu keygen` to create an Ed25519 keypair.');
    });
}
