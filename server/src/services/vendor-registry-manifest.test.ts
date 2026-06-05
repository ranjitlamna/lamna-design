import { describe, it, expect } from 'vitest';
import { getPublicKeyAsync, signAsync, utils } from '@noble/ed25519';
import {
  canonicalManifestUtf8,
  manifestToDiskPackJson,
  verifySignedRegistryEnvelope,
} from './vendor-registry-manifest.service.js';

describe('vendor-registry-manifest (BI-C2)', () => {
  it('verifies a signed envelope and produces disk-shaped pack JSON', async () => {
    const priv = utils.randomPrivateKey();
    const pub = await getPublicKeyAsync(priv);
    const manifest = {
      schemaVersion: 1 as const,
      vendor: 'hettich',
      packFile: 'hettich.json',
      version: '2026.04.1',
      updated: '2026-04-24',
      items: [{ sku: '9259347', name: 'Quadro runner', depthMm: 450 }],
    };
    const msg = new TextEncoder().encode(canonicalManifestUtf8(manifest));
    const signature = await signAsync(msg, priv);
    const envelope = {
      manifest,
      signature: Buffer.from(signature).toString('base64'),
    };
    const verified = await verifySignedRegistryEnvelope(envelope, 'hettich.json', pub);
    expect(verified.version).toBe('2026.04.1');
    const disk = JSON.parse(manifestToDiskPackJson(verified)) as {
      vendor: string;
      updated: string;
      items: Array<{ sku: string; name: string; depthMm?: number }>;
    };
    expect(disk.vendor).toBe('hettich');
    expect(disk.updated).toBe('2026-04-24');
    expect(disk.items[0]?.sku).toBe('9259347');
    expect(disk.items[0]?.depthMm).toBe(450);
  });

  it('rejects wrong packFile', async () => {
    const priv = utils.randomPrivateKey();
    const pub = await getPublicKeyAsync(priv);
    const manifest = {
      schemaVersion: 1 as const,
      vendor: 'hettich',
      packFile: 'other.json',
      version: '1',
      items: [{ sku: '1', name: 'x' }],
    };
    const msg = new TextEncoder().encode(canonicalManifestUtf8(manifest));
    const sig = await signAsync(msg, priv);
    const envelope = { manifest, signature: Buffer.from(sig).toString('base64') };
    await expect(verifySignedRegistryEnvelope(envelope, 'hettich.json', pub)).rejects.toThrow(
      /packFile mismatch/
    );
  });
});
