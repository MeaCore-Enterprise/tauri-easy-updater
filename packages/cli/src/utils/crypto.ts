import crypto from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';

export const MANIFEST_DOMAIN_PREFIX = 'tauri-easy-updater:v1:manifest\n';
export const ARTIFACT_DOMAIN_PREFIX = 'tauri-easy-updater:v1:artifact\n';
export const PUBLIC_KEY_PREFIX = 'teu-pub-v1:';
export const PRIVATE_KEY_PREFIX = 'teu-sec-v1:';

// ASN.1 DER headers for raw 32-byte Ed25519 keys per RFC 8410.
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

export interface GeneratedKeyPair {
  publicKey: string;
  privateKey: string;
  publicKeyRaw: Buffer;
  privateKeySeed: Buffer;
}

/**
 * Generates an Ed25519 keypair encoded in the `teu-pub-v1:` / `teu-sec-v1:` format
 * compatible with the Rust `tauri-easy-updater` plugin.
 */
export function generateEd25519KeyPair(): GeneratedKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' });

  const publicKeyRaw = Buffer.from(spki.subarray(spki.length - 32));
  const privateKeySeed = Buffer.from(pkcs8.subarray(pkcs8.length - 32));

  return {
    publicKey: `${PUBLIC_KEY_PREFIX}${publicKeyRaw.toString('base64')}`,
    privateKey: `${PRIVATE_KEY_PREFIX}${privateKeySeed.toString('base64')}`,
    publicKeyRaw,
    privateKeySeed,
  };
}

/**
 * Parses a private key from either `teu-sec-v1:<base64-seed>` or PKCS#8 PEM format.
 */
export function parsePrivateKey(raw: string): crypto.KeyObject {
  const trimmed = raw.trim();
  if (trimmed.startsWith('-----BEGIN')) {
    return crypto.createPrivateKey(trimmed);
  }

  const b64 = trimmed.startsWith(PRIVATE_KEY_PREFIX)
    ? trimmed.slice(PRIVATE_KEY_PREFIX.length)
    : trimmed;
  const seed = Buffer.from(b64, 'base64');
  if (seed.length !== 32) {
    throw new Error(`Invalid Ed25519 private key: expected 32-byte seed, got ${seed.length} bytes`);
  }
  const der = Buffer.concat([ED25519_PKCS8_PREFIX, seed]);
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
}

/**
 * Parses a public key from either `teu-pub-v1:<base64-32B>`, raw base64, or SPKI PEM.
 */
export function parsePublicKey(raw: string): crypto.KeyObject {
  const trimmed = raw.trim();
  if (trimmed.startsWith('-----BEGIN')) {
    return crypto.createPublicKey(trimmed);
  }

  const b64 = trimmed.startsWith(PUBLIC_KEY_PREFIX)
    ? trimmed.slice(PUBLIC_KEY_PREFIX.length)
    : trimmed;
  const pubBytes = Buffer.from(b64, 'base64');
  if (pubBytes.length !== 32) {
    throw new Error(`Invalid Ed25519 public key: expected 32 bytes, got ${pubBytes.length} bytes`);
  }
  const der = Buffer.concat([ED25519_SPKI_PREFIX, pubBytes]);
  return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
}

/**
 * Derives the `teu-pub-v1:` public key string from a private key string.
 */
export function derivePublicKeyString(privateKeyRaw: string): string {
  const privKey = parsePrivateKey(privateKeyRaw);
  const pubKey = crypto.createPublicKey(privKey);
  const spki = pubKey.export({ type: 'spki', format: 'der' });
  const raw = Buffer.from(spki.subarray(spki.length - 32));
  return `${PUBLIC_KEY_PREFIX}${raw.toString('base64')}`;
}

/**
 * Deterministic RFC 8785-style canonical JSON serialization matching Rust `crypto::canonicalize_json`
 * byte-for-byte (recursive UTF-16 lexicographical key sort, zero insignificant whitespace).
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Cannot canonicalize non-finite JSON number');
    }
    return JSON.stringify(value);
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    const parts = keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(record[k])}`);
    return `{${parts.join(',')}}`;
  }
  throw new Error(`Unsupported JSON value type: ${typeof value}`);
}

/**
 * Builds the domain-separated signing payload for a manifest object (excluding top-level `signature`).
 */
export function canonicalManifestPayload(manifest: Record<string, unknown>): Buffer {
  const stripped: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(manifest)) {
    if (k !== 'signature' && v !== undefined) {
      stripped[k] = v;
    }
  }
  const canonical = canonicalizeJson(stripped);
  return Buffer.from(`${MANIFEST_DOMAIN_PREFIX}${canonical}`, 'utf8');
}

/**
 * Builds the domain-separated signing payload for an individual installer artifact.
 */
export function artifactSigningPayload(sha256Hex: string, version: string, platform: string): Buffer {
  return Buffer.from(
    `${ARTIFACT_DOMAIN_PREFIX}${sha256Hex.trim().toLowerCase()}\n${version.trim()}\n${platform.trim()}`,
    'utf8',
  );
}

/**
 * Signs a manifest JSON object with an Ed25519 private key and returns Base64 signature.
 */
export function signManifest(manifest: Record<string, unknown>, privateKeyRaw: string): string {
  const key = parsePrivateKey(privateKeyRaw);
  const payload = canonicalManifestPayload(manifest);
  return crypto.sign(null, payload, key).toString('base64');
}

/**
 * Verifies a manifest's Ed25519 signature against a public key.
 */
export function verifyManifestSignature(
  manifest: Record<string, unknown>,
  publicKeyRaw: string,
): boolean {
  const sig = manifest.signature;
  if (typeof sig !== 'string' || !sig.trim()) {
    return false;
  }
  const sigBuf = Buffer.from(sig.trim(), 'base64');
  if (sigBuf.length !== 64) {
    return false;
  }
  const key = parsePublicKey(publicKeyRaw);
  const payload = canonicalManifestPayload(manifest);
  return crypto.verify(null, payload, key, sigBuf);
}

/**
 * Signs a single artifact digest + version + platform with an Ed25519 private key.
 */
export function signArtifact(
  sha256Hex: string,
  version: string,
  platform: string,
  privateKeyRaw: string,
): string {
  const key = parsePrivateKey(privateKeyRaw);
  const payload = artifactSigningPayload(sha256Hex, version, platform);
  return crypto.sign(null, payload, key).toString('base64');
}

/**
 * Verifies an artifact's Ed25519 signature.
 */
export function verifyArtifactSignature(
  sha256Hex: string,
  version: string,
  platform: string,
  signatureB64: string,
  publicKeyRaw: string,
): boolean {
  const sigBuf = Buffer.from(signatureB64.trim(), 'base64');
  if (sigBuf.length !== 64) {
    return false;
  }
  const key = parsePublicKey(publicKeyRaw);
  const payload = artifactSigningPayload(sha256Hex, version, platform);
  return crypto.verify(null, payload, key, sigBuf);
}

/**
 * Computes lowercase hex SHA-256 digest and exact byte size of a file using streaming I/O.
 */
export async function computeFileSha256(filePath: string): Promise<{ sha256: string; size: number }> {
  const stat = await fs.stat(filePath);
  const hash = crypto.createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return {
    sha256: hash.digest('hex'),
    size: stat.size,
  };
}

/**
 * Loads an Ed25519 private key from either a file path (`--sign-key`) or `TAURI_EU_PRIVATE_KEY` env var.
 */
export async function loadPrivateKey(keyPath?: string): Promise<string | null> {
  if (keyPath) {
    return (await fs.readFile(keyPath, 'utf8')).trim();
  }
  const envKey = process.env.TAURI_EU_PRIVATE_KEY?.trim();
  return envKey || null;
}
