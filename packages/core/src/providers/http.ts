import type {
  InstallerFormat,
  UpdateChannel,
  UpdateManifest,
  UpdateProvider,
} from '../types';
import { UpdaterError } from '../types';
import {
  assertSafeRemoteUrl,
  fetchWithTimeout,
  validateManifest,
} from '../utils/security';

export interface HttpProviderConfig {
  manifestUrl: string;
  headers?: Record<string, string>;
  channel?: UpdateChannel;
  preferredFormat?: InstallerFormat;
  /**
   * Allow plain `http://` URLs for local development only.
   * @default false
   */
  allowInsecureHttp?: boolean;
  /**
   * Timeout in milliseconds for pure-JS fallback fetches.
   * @default 15000
   */
  timeoutMs?: number;
}

/**
 * Creates a generic HTTPS update provider backed by a direct JSON manifest URL.
 * Forwards `headers`, `channel`, and `preferredFormat` to the Rust plugin.
 */
export function createHttpProvider(config: HttpProviderConfig): UpdateProvider {
  const {
    manifestUrl,
    headers,
    channel,
    preferredFormat,
    allowInsecureHttp = false,
    timeoutMs = 15_000,
  } = config;

  assertSafeRemoteUrl(manifestUrl, allowInsecureHttp);

  const sortedHeaders = headers
    ? Object.keys(headers)
        .sort()
        .map((k) => [k, headers[k]])
    : [];

  const fingerprint = JSON.stringify([
    'http',
    manifestUrl,
    sortedHeaders,
    channel ?? null,
    preferredFormat ?? null,
    allowInsecureHttp,
  ]);

  return {
    type: 'http',
    fingerprint,
    tauriParams: {
      manifestUrl,
      headers,
      channel,
      preferredFormat,
    },
    async fetchManifest(): Promise<UpdateManifest> {
      const res = await fetchWithTimeout(
        manifestUrl,
        {
          method: 'GET',
          headers,
        },
        timeoutMs,
      );

      if (!res.ok) {
        throw new UpdaterError('NETWORK_ERROR', `Manifest endpoint returned HTTP ${res.status}`);
      }

      const json: unknown = await res.json();
      return validateManifest(json, allowInsecureHttp);
    },
  };
}
