import type {
  InstallerFormat,
  UpdateChannel,
  UpdateManifest,
  UpdateProvider,
} from '../types';
import { assertSafeRemoteUrl } from '../utils/security';
import { createHttpProvider } from './http';

export interface S3ProviderConfig {
  bucketUrl: string;
  /**
   * Path to the manifest inside the bucket.
   * Defaults to `"latest/update-manifest.json"` for `stable` or `"<channel>/update-manifest.json"`.
   */
  manifestPath?: string;
  channel?: UpdateChannel;
  preferredFormat?: InstallerFormat;
  headers?: Record<string, string>;
  allowInsecureHttp?: boolean;
  timeoutMs?: number;
}

/**
 * Creates a provider for update manifests hosted on S3, Cloudflare R2, or CloudFront.
 */
export function createS3Provider(config: S3ProviderConfig): UpdateProvider {
  const {
    bucketUrl,
    manifestPath,
    channel = 'stable',
    preferredFormat,
    headers,
    allowInsecureHttp = false,
    timeoutMs = 15_000,
  } = config;

  assertSafeRemoteUrl(bucketUrl, allowInsecureHttp);

  const resolvedPath =
    manifestPath?.replace(/^\/+/, '') ||
    (channel === 'stable' ? 'latest/update-manifest.json' : `${channel}/update-manifest.json`);

  const manifestUrl = `${bucketUrl.replace(/\/+$/, '')}/${resolvedPath}`;
  const httpProvider = createHttpProvider({
    manifestUrl,
    headers,
    channel,
    preferredFormat,
    allowInsecureHttp,
    timeoutMs,
  });

  const fingerprint = JSON.stringify([
    's3',
    bucketUrl.replace(/\/+$/, ''),
    resolvedPath,
    channel,
    preferredFormat ?? null,
    allowInsecureHttp,
  ]);

  return {
    type: 's3',
    fingerprint,
    tauriParams: {
      s3BucketUrl: bucketUrl,
      s3ManifestPath: resolvedPath,
      headers,
      channel,
      preferredFormat,
    },
    fetchManifest(): Promise<UpdateManifest> {
      return httpProvider.fetchManifest();
    },
  };
}
