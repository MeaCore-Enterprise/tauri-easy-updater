import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Command } from 'commander';
import { fetchWithRetry } from '../utils/http';
import {
  isValidGitHubIdent,
  validateManifestStructure,
} from '../utils/validation';
import type { ManifestDocument } from '../utils/validation';
import { detectArtifacts } from './generate-manifest';

export interface PublishOptions {
  manifest: string;
  token?: string;
  tag?: string;
  repo?: string;
  overwrite?: boolean;
  createRelease?: boolean;
  draft?: boolean;
  prerelease?: boolean;
  uploadArtifacts?: string;
  dryRun?: boolean;
  allowHttp?: boolean;
}

interface UpdaterConfigGitHub {
  github?: {
    owner?: string;
    repo?: string;
  };
}

interface GitHubAssetInfo {
  id: number;
  name: string;
}

interface GitHubReleaseInfo {
  id: number;
  tag_name: string;
  assets?: GitHubAssetInfo[];
}

async function readJson<T>(filePath: string): Promise<T> {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
}

async function resolveRepo(cwd: string, explicit?: string): Promise<{ owner: string; repo: string }> {
  let owner = '';
  let repo = '';

  if (explicit) {
    const parts = explicit.split('/');
    if (parts.length !== 2) {
      throw new Error('--repo must be in the exact format owner/repo');
    }
    [owner, repo] = parts;
  } else {
    const conf = await readJson<UpdaterConfigGitHub>(path.join(cwd, 'updater.config.json')).catch(
      () => null,
    );
    owner = conf?.github?.owner ?? '';
    repo = conf?.github?.repo ?? '';
  }

  if (!isValidGitHubIdent(owner) || !isValidGitHubIdent(repo)) {
    throw new Error(
      'Invalid or missing repository. Pass --repo owner/repo or configure updater.config.json with valid GitHub identifiers.',
    );
  }

  return { owner, repo };
}

function githubHeaders(token: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    'User-Agent': 'tauri-easy-updater-cli',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

async function getOrCreateRelease(
  token: string,
  owner: string,
  repo: string,
  tag: string,
  manifest: ManifestDocument,
  opts: PublishOptions,
): Promise<GitHubReleaseInfo> {
  const getUrl = `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`;
  const res = await fetchWithRetry(getUrl, {
    method: 'GET',
    headers: githubHeaders(token),
  });

  if (res.ok) {
    return (await res.json()) as GitHubReleaseInfo;
  }

  if (res.status === 404 && opts.createRelease) {
    const createUrl = `https://api.github.com/repos/${owner}/${repo}/releases`;
    const createRes = await fetchWithRetry(createUrl, {
      method: 'POST',
      headers: githubHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        tag_name: tag,
        name: tag,
        body: manifest.notes ?? '',
        draft: Boolean(opts.draft),
        prerelease: Boolean(opts.prerelease) || (manifest.channel !== undefined && manifest.channel !== 'stable'),
      }),
    });
    if (!createRes.ok) {
      throw new Error(
        `Failed to create GitHub release ${tag} (HTTP ${createRes.status}): ${await createRes.text()}`,
      );
    }
    return (await createRes.json()) as GitHubReleaseInfo;
  }

  throw new Error(
    `Failed to fetch GitHub release for tag "${tag}" (HTTP ${res.status}). Use --create-release to create it automatically.`,
  );
}

async function deleteExistingAsset(
  token: string,
  owner: string,
  repo: string,
  assetId: number,
): Promise<void> {
  const delUrl = `https://api.github.com/repos/${owner}/${repo}/releases/assets/${assetId}`;
  const res = await fetchWithRetry(delUrl, {
    method: 'DELETE',
    headers: githubHeaders(token),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Failed to delete existing asset ${assetId} (HTTP ${res.status})`);
  }
}

async function uploadReleaseAsset(
  token: string,
  owner: string,
  repo: string,
  release: GitHubReleaseInfo,
  assetName: string,
  content: Buffer,
  contentType: string,
  overwrite: boolean,
): Promise<void> {
  const existing = release.assets?.find((a) => a.name === assetName);
  if (existing) {
    if (!overwrite) {
      throw new Error(
        `Asset "${assetName}" already exists in release ${release.tag_name}. Pass --overwrite to replace it.`,
      );
    }
    await deleteExistingAsset(token, owner, repo, existing.id);
  }

  const uploadUrl = `https://uploads.github.com/repos/${owner}/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(assetName)}`;
  const res = await fetchWithRetry(uploadUrl, {
    method: 'POST',
    headers: githubHeaders(token, {
      'Content-Type': contentType,
      'Content-Length': content.length.toString(),
    }),
    body: new Uint8Array(content),
    timeoutMs: 120_000,
  });

  if (!res.ok) {
    throw new Error(
      `GitHub asset upload failed for "${assetName}" (HTTP ${res.status}): ${await res.text()}`,
    );
  }
}

/**
 * Register the `publish` command.
 */
export function publishCommand(program: Command): void {
  program
    .command('publish')
    .description('Validate and upload update-manifest.json (and optional artifacts) to a GitHub Release')
    .option('--manifest <path>', 'Path to manifest JSON', './update-manifest.json')
    .option('--token <token>', 'GitHub token (DEPRECATED for security: prefer GITHUB_TOKEN env var)')
    .option('--tag <tag>', 'Git tag for the release (defaults to v{version})')
    .option('--repo <owner/repo>', 'GitHub repository (owner/repo)')
    .option('--overwrite', 'Replace existing release assets with the same filename', false)
    .option('--create-release', 'Create the GitHub Release if the tag does not exist yet', false)
    .option('--draft', 'Create release as draft (when combined with --create-release)', false)
    .option('--prerelease', 'Mark created release as prerelease', false)
    .option('--upload-artifacts <dir>', 'Also upload all detected installer binaries from this directory')
    .option('--dry-run', 'Validate manifest and print actions without making network requests', false)
    .option('--allow-http', 'Allow http:// URLs during pre-publish validation', false)
    .action(async (opts: PublishOptions) => {
      const cwd = process.cwd();
      const manifestPath = path.isAbsolute(opts.manifest)
        ? opts.manifest
        : path.join(cwd, opts.manifest);

      const manifest = await readJson<ManifestDocument>(manifestPath);
      const issues = validateManifestStructure(manifest, { allowHttp: Boolean(opts.allowHttp) });
      const errors = issues.filter((i) => i.level === 'error');
      if (errors.length > 0) {
        for (const e of errors) {
          console.error(`❌ ${e.message}`);
        }
        throw new Error('Manifest failed pre-publish validation. Fix errors before publishing.');
      }

      const { owner, repo } = await resolveRepo(cwd, opts.repo);
      const tag = opts.tag ?? `v${manifest.version.replace(/^[vV]/, '')}`;
      const assetName = path.basename(manifestPath);

      const artifactsToUpload = opts.uploadArtifacts
        ? await detectArtifacts(
            path.isAbsolute(opts.uploadArtifacts)
              ? opts.uploadArtifacts
              : path.join(cwd, opts.uploadArtifacts),
          )
        : [];

      if (opts.dryRun) {
        console.log(`[dry-run] Target: ${owner}/${repo} @ tag ${tag}`);
        console.log(`[dry-run] Manifest validated: ${assetName} (v${manifest.version})`);
        console.log(`[dry-run] Overwrite existing assets: ${Boolean(opts.overwrite)}`);
        console.log(`[dry-run] Create release if missing: ${Boolean(opts.createRelease)}`);
        for (const art of artifactsToUpload) {
          console.log(`[dry-run] Would upload artifact: ${art.filename} (${art.platform})`);
        }
        return;
      }

      if (opts.token) {
        console.warn(
          '⚠️  Passing --token via CLI exposes secrets in process lists and shell history. Prefer the GITHUB_TOKEN environment variable.',
        );
      }

      const token = process.env.GITHUB_TOKEN || opts.token;
      if (!token) {
        throw new Error('GitHub token is required. Set the GITHUB_TOKEN environment variable.');
      }

      const release = await getOrCreateRelease(token, owner, repo, tag, manifest, opts);
      const manifestContent = await fs.readFile(manifestPath);

      await uploadReleaseAsset(
        token,
        owner,
        repo,
        release,
        assetName,
        manifestContent,
        'application/json',
        Boolean(opts.overwrite),
      );
      console.log(`✓ Uploaded ${assetName} to release ${tag} in ${owner}/${repo}`);

      for (const art of artifactsToUpload) {
        const bin = await fs.readFile(art.fullPath);
        await uploadReleaseAsset(
          token,
          owner,
          repo,
          release,
          art.filename,
          bin,
          'application/octet-stream',
          Boolean(opts.overwrite),
        );
        console.log(`✓ Uploaded ${art.filename} (${art.platform})`);
      }
    });
}
