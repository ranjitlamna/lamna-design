import { z } from 'zod';
import { verifyAsync } from '@noble/ed25519';

/** Inner manifest bytes are signed as UTF-8 JSON with a fixed key order (BI-C2). */
const ManifestBodySchema = z.object({
  schemaVersion: z.literal(1),
  vendor: z.string().min(1).max(120),
  packFile: z.string().min(1).max(240),
  version: z.string().min(1).max(120),
  updated: z.string().max(64).optional(),
  items: z.array(
    z
      .object({
        sku: z.union([z.string(), z.number()]).transform(String),
        name: z.string(),
      })
      .passthrough()
  ),
});

export type VendorPackManifestBody = z.infer<typeof ManifestBodySchema>;

const SignedEnvelopeSchema = z.object({
  manifest: ManifestBodySchema,
  /** Base64-encoded 64-byte Ed25519 signature over {@link canonicalManifestUtf8}. */
  signature: z.string().min(80).max(256),
});

export type SignedVendorRegistryEnvelope = z.infer<typeof SignedEnvelopeSchema>;

export function canonicalManifestUtf8(manifest: VendorPackManifestBody): string {
  const o: Record<string, unknown> = {
    schemaVersion: manifest.schemaVersion,
    vendor: manifest.vendor,
    packFile: manifest.packFile,
    version: manifest.version,
    items: manifest.items,
  };
  if (manifest.updated !== undefined) o.updated = manifest.updated;
  return JSON.stringify(o);
}

function decodeBase64Key(raw: string): Uint8Array {
  const t = raw.trim();
  const buf = Buffer.from(t, 'base64');
  if (buf.length === 32) return new Uint8Array(buf);
  if (buf.length === 0 && /^[0-9a-fA-F]{64}$/.test(t)) {
    return new Uint8Array(Buffer.from(t, 'hex'));
  }
  throw new Error('Ed25519 public key must be 32 bytes (base64 or 64-char hex)');
}

function decodeSignatureB64(raw: string): Uint8Array {
  const buf = Buffer.from(raw.trim(), 'base64');
  if (buf.length !== 64) throw new Error('Ed25519 signature must be 64 bytes (base64)');
  return new Uint8Array(buf);
}

/**
 * Verifies `signature` on the canonical UTF-8 manifest and checks `packFile`
 * matches the requested filename.
 */
export async function verifySignedRegistryEnvelope(
  body: unknown,
  expectedPackFile: string,
  publicKeyRaw: Uint8Array
): Promise<VendorPackManifestBody> {
  const parsed = SignedEnvelopeSchema.safeParse(body);
  if (!parsed.success) throw new Error('Invalid signed registry envelope');
  const { manifest, signature } = parsed.data;
  if (manifest.packFile !== expectedPackFile) {
    throw new Error(`Manifest packFile mismatch (expected ${expectedPackFile}, got ${manifest.packFile})`);
  }
  const msg = new TextEncoder().encode(canonicalManifestUtf8(manifest));
  const sig = decodeSignatureB64(signature);
  const ok = await verifyAsync(sig, msg, publicKeyRaw);
  if (!ok) throw new Error('Ed25519 signature verification failed');
  return manifest;
}

/** Disk-shaped pack JSON stored in `VendorRegistryManifestCache` / `VendorPackVersion.payload`. */
export function manifestToDiskPackJson(manifest: VendorPackManifestBody): string {
  return JSON.stringify({
    vendor: manifest.vendor,
    updated: manifest.updated ?? manifest.version,
    items: manifest.items,
  });
}

export function decodeRegistryPublicKey(raw: string): Uint8Array {
  return decodeBase64Key(raw);
}
