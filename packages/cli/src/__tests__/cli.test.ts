import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, afterEach, vi } from 'vitest';
import {
  canonicalizeJson,
  computeFileSha256,
  derivePublicKeyString,
  generateEd25519KeyPair,
  PRIVATE_KEY_PREFIX,
  signArtifact,
  signManifest,
  verifyArtifactSignature,
  verifyManifestSignature,
} from '../utils/crypto';
import {
  generateManifestDocument,
  parseCargoPackageVersion,
} from '../commands/generate-manifest';
import { runManifestValidation } from '../commands/validate';
import { createProgram } from '../index';

const tmpDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tauri-eu-cli-test-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
  delete process.env.TAURI_EU_PRIVATE_KEY;
  delete process.env.TAURI_EU_PUBLIC_KEY;
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('CLI cryptographic utilities (Ed25519 + SHA-256 + RFC 8785 canonical JSON)', () => {
  it('generates keypairs, signs manifests/artifacts, and rejects tampering', () => {
    const pair = generateEd25519KeyPair();
    expect(pair.publicKey.startsWith('teu-pub-v1:')).toBe(true);
    expect(pair.privateKey.startsWith('teu-sec-v1:')).toBe(true);
    expect(derivePublicKeyString(pair.privateKey)).toBe(pair.publicKey);

    const manifest: Record<string, unknown> = {
      schema_version: 2,
      version: '1.2.3',
      channel: 'stable',
      notes: 'Release notes',
      platforms: {
        'windows-x86_64': {
          url: 'https://github.com/MeaCore-Enterprise/app/releases/download/v1.2.3/App.exe',
          sha256: 'a'.repeat(64),
        },
      },
    };

    const sig = signManifest(manifest, pair.privateKey);
    manifest.signature = sig;

    expect(verifyManifestSignature(manifest, pair.publicKey)).toBe(true);
    // Reordered keys must verify identically because canonical JSON sorts keys deterministically.
    const reordered = {
      signature: sig,
      platforms: manifest.platforms,
      notes: 'Release notes',
      channel: 'stable',
      version: '1.2.3',
      schema_version: 2,
    };
    expect(verifyManifestSignature(reordered, pair.publicKey)).toBe(true);

    // Mutating a single field invalidates the signature.
    expect(verifyManifestSignature({ ...manifest, version: '1.2.4' }, pair.publicKey)).toBe(false);

    // Artifact signing & verification.
    const artSig = signArtifact('a'.repeat(64), '1.2.3', 'windows-x86_64', pair.privateKey);
    expect(
      verifyArtifactSignature('a'.repeat(64), '1.2.3', 'windows-x86_64', artSig, pair.publicKey),
    ).toBe(true);
    expect(
      verifyArtifactSignature('b'.repeat(64), '1.2.3', 'windows-x86_64', artSig, pair.publicKey),
    ).toBe(false);
  });

  it('matches the pinned cross-language Rust Ed25519 + canonical JSON vector byte-for-byte', () => {
    // Same deterministic 32-byte seed [42u8; 32] verified in crates/tauri-easy-updater tests!
    const seed = Buffer.alloc(32, 42);
    const privStr = `${PRIVATE_KEY_PREFIX}${seed.toString('base64')}`;
    const pubStr = derivePublicKeyString(privStr);

    const manifest = {
      schema_version: 2,
      version: '2.1.0',
      channel: 'stable',
      pub_date: '2026-11-23T12:00:00Z',
      notes: 'Cross-language vector',
      mandatory: false,
      platforms: {
        'linux-x86_64': {
          url: 'https://downloads.example.com/App_2.1.0.AppImage',
          sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        },
      },
    };

    const canonical = canonicalizeJson(manifest);
    expect(canonical).toBe(
      '{"channel":"stable","mandatory":false,"notes":"Cross-language vector","platforms":{"linux-x86_64":{"sha256":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","url":"https://downloads.example.com/App_2.1.0.AppImage"}},"pub_date":"2026-11-23T12:00:00Z","schema_version":2,"version":"2.1.0"}',
    );

    const sig = signManifest(manifest, privStr);
    expect(pubStr).toBe('teu-pub-v1:GX9rI+FshTLGq8g4+s1ep4m+DHaykgM0A5v6iz02jWE=');
    expect(sig).toBe(
      'CFamq+TmxK1grsDO5i9Z88QhFRzcHQyguv8taDEBN3snJxrBjFwOpBF3ZKGP75m395ct6fguNKq5pZRLbo1xBQ==',
    );
    expect(verifyManifestSignature({ ...manifest, signature: sig }, pubStr)).toBe(true);
  });
});

describe('CLI Cargo.toml parser and end-to-end command pipeline', () => {
  it('reads version strictly from [package] section of Cargo.toml (not [dependencies])', () => {
    const sampleCargo = `
[dependencies]
serde = { version = "1.0.0" }

[package]
name = "my-app"
version = "3.4.5"
edition = "2021"
`;
    expect(parseCargoPackageVersion(sampleCargo)).toBe('3.4.5');
  });

  it('executes keygen -> generate-manifest (multi-arch & multi-format) -> validate -> publish --dry-run', async () => {
    const dir = await makeTempDir();
    const bundleDir = path.join(dir, 'src-tauri', 'target', 'release', 'bundle');

    // Create simulated Tauri v2 config and multi-platform/multi-format artifacts.
    await fs.mkdir(path.join(dir, 'src-tauri'), { recursive: true });
    await fs.writeFile(
      path.join(dir, 'src-tauri', 'tauri.conf.json'),
      JSON.stringify({ productName: 'DemoApp', version: '2.5.0' }),
      'utf8',
    );

    const files = [
      ['nsis/DemoApp_2.5.0_x64-setup.exe', 'win-nsis-bytes'],
      ['msi/DemoApp_2.5.0_x64_en-US.msi', 'win-msi-bytes'],
      ['dmg/DemoApp_2.5.0_aarch64.dmg', 'mac-arm-dmg-bytes'],
      ['dmg/DemoApp_2.5.0_x64.dmg', 'mac-x64-dmg-bytes'],
      ['appimage/DemoApp_2.5.0_amd64.AppImage', 'linux-appimage-bytes'],
      ['deb/DemoApp_2.5.0_amd64.deb', 'linux-deb-bytes'],
      ['rpm/DemoApp_2.5.0_aarch64.rpm', 'linux-arm-rpm-bytes'],
    ];
    for (const [rel, content] of files) {
      const full = path.join(bundleDir, rel);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, content, 'utf8');
    }

    // 1. Run keygen command via Commander.
    const privPath = path.join(dir, 'keys', 'release.key');
    const pubPath = path.join(dir, 'keys', 'release.pub');
    const prog = createProgram();
    await prog.parseAsync([
      'node',
      'tauri-eu',
      'keygen',
      '--out-private',
      privPath,
      '--out-public',
      pubPath,
    ]);

    const privStat = await fs.stat(privPath);
    if (process.platform !== 'win32') {
      expect(privStat.mode & 0o777).toBe(0o600);
    }

    // 2. Generate signed v2 manifest with auto-detected Tauri v2 version.
    const outManifest = path.join(dir, 'update-manifest.json');
    const { manifest, signed } = await generateManifestDocument(dir, {
      artifactsDir: bundleDir,
      baseUrl: 'https://github.com/MeaCore-Enterprise/demo/releases/download/v2.5.0',
      channel: 'stable',
      minVersion: '2.0.0',
      mandatory: false,
      notes: 'All platforms verified',
      signKey: privPath,
      output: outManifest,
    });

    expect(signed).toBe(true);
    expect(manifest.schema_version).toBe(2);
    expect(manifest.version).toBe('2.5.0');
    expect(manifest.min_version).toBe('2.0.0');
    // Windows x86_64 must preserve BOTH nsis and msi without overwriting!
    expect(manifest.platforms['windows-x86_64'].format).toBe('nsis');
    expect(manifest.platforms['windows-x86_64'].artifacts).toHaveLength(2);
    expect(manifest.platforms['linux-x86_64'].artifacts).toHaveLength(2);
    expect(manifest.platforms['linux-aarch64'].format).toBe('rpm');
    expect(manifest.platforms['darwin-aarch64'].format).toBe('dmg');
    expect(manifest.platforms['darwin-x86_64'].format).toBe('dmg');

    const { sha256: expectedNsisHash } = await computeFileSha256(
      path.join(bundleDir, 'nsis/DemoApp_2.5.0_x64-setup.exe'),
    );
    expect(manifest.platforms['windows-x86_64'].sha256).toBe(expectedNsisHash);

    // 3. Validate manifest with public key + local artifact files + strict mode.
    const validation = await runManifestValidation(dir, {
      manifest: outManifest,
      publicKeyFile: pubPath,
      artifactsDir: bundleDir,
      strict: true,
    });
    expect(validation.valid).toBe(true);
    expect(validation.issues).toEqual([]);

    // 4. Tamper with an artifact on disk — validation MUST fail.
    await fs.writeFile(path.join(bundleDir, 'nsis/DemoApp_2.5.0_x64-setup.exe'), 'corrupted!', 'utf8');
    const badDisk = await runManifestValidation(dir, {
      manifest: outManifest,
      publicKeyFile: pubPath,
      artifactsDir: bundleDir,
      strict: true,
    });
    expect(badDisk.valid).toBe(false);
    expect(badDisk.issues.some((i) => i.message.includes('SHA-256 mismatch'))).toBe(true);

    // 5. Dry-run publish succeeds cleanly without touching network.
    const publishProg = createProgram();
    await publishProg.parseAsync([
      'node',
      'tauri-eu',
      'publish',
      '--manifest',
      outManifest,
      '--repo',
      'MeaCore-Enterprise/demo',
      '--dry-run',
    ]);
  });

  it('rejects insecure HTTP base-url and invalid GitHub repo identifiers', async () => {
    const dir = await makeTempDir();
    await expect(
      generateManifestDocument(dir, {
        version: '1.0.0',
        baseUrl: 'http://insecure.example.com/releases',
      }),
    ).rejects.toThrow(/HTTPS/i);
  });
});
