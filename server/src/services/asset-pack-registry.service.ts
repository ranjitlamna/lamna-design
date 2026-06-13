import { z } from 'zod';
import { ASSET_PACKS, findAssetPack, type AssetPack } from '@lamna/parametric';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import {
  decodeRegistryPublicKey,
} from './vendor-registry-manifest.service.js';

export interface RemoteAssetPackManifest {
  schemaVersion?: number;
  packs?: Array<{
    id: string;
    name: string;
    vendor: string;
    description?: string;
    category?: AssetPack['category'];
    itemCount?: number;
    approxSizeMb?: number;
    manifestUrl?: string;
    /** Ed25519-signed manifest envelope URL (preferred over unsigned manifestUrl). */
    signedManifestUrl?: string;
  }>;
}

export interface AssetPackItemManifest {
  schemaVersion: number;
  packId: string;
  name: string;
  vendor: string;
  updatedAt?: string;
  items: Array<Record<string, unknown>>;
}

const SignedAssetPackEnvelopeSchema = z.object({
  manifest: z.object({
    schemaVersion: z.literal(1),
    packId: z.string().min(1),
    name: z.string().min(1),
    vendor: z.string().min(1),
    updatedAt: z.string().optional(),
    items: z.array(z.record(z.unknown())),
  }),
  signature: z.string().min(80).max(256),
});

let remoteCache: { at: number; packs: AssetPack[]; entries: RemoteAssetPackManifest['packs'] } | null = null;
const REMOTE_TTL_MS = 300_000;

function assetPackPublicKey(): Uint8Array | null {
  const raw = env.ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY?.trim();
  if (!raw) return null;
  try {
    return decodeRegistryPublicKey(raw);
  } catch {
    return null;
  }
}

async function fetchRemoteRegistry(): Promise<NonNullable<RemoteAssetPackManifest['packs']>> {
  const url = env.ASSET_PACK_REGISTRY_URL?.trim();
  if (!url) return [];
  const now = Date.now();
  if (remoteCache && now - remoteCache.at < REMOTE_TTL_MS) return remoteCache.entries ?? [];
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as RemoteAssetPackManifest;
    const entries = json.packs ?? [];
    const packs: AssetPack[] = entries.map((p) => ({
      id: p.id,
      name: p.name,
      vendor: p.vendor,
      description: p.description ?? '',
      category: p.category ?? 'misc',
      items: [],
      approxSizeMb: p.approxSizeMb,
    }));
    remoteCache = { at: now, packs, entries };
    return entries;
  } catch (err) {
    logger.warn({ err, url }, 'asset-pack registry fetch failed');
    return remoteCache?.entries ?? [];
  }
}

async function fetchRemotePacks(): Promise<AssetPack[]> {
  const entries = await fetchRemoteRegistry();
  return entries.map((p) => ({
    id: p.id,
    name: p.name,
    vendor: p.vendor,
    description: p.description ?? '',
    category: p.category ?? 'misc',
    items: [],
    approxSizeMb: p.approxSizeMb,
  }));
}

export async function resolveRemotePackEntry(packId: string) {
  const entries = await fetchRemoteRegistry();
  return entries.find((p) => p.id === packId);
}

/** Fetch + verify signed remote asset-pack manifest (Ed25519). */
export async function fetchSignedAssetPackManifest(packId: string): Promise<AssetPackItemManifest> {
  const entry = await resolveRemotePackEntry(packId);
  if (!entry) throw new Error('Remote pack not found in registry');
  const url = entry.signedManifestUrl?.trim() || entry.manifestUrl?.trim();
  if (!url) throw new Error('Pack has no manifestUrl configured');

  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Manifest fetch failed: HTTP ${res.status}`);
  const body = await res.json();

  const key = assetPackPublicKey();
  if (key && typeof body === 'object' && body && 'signature' in body) {
    const parsed = SignedAssetPackEnvelopeSchema.safeParse(body);
    if (!parsed.success) throw new Error('Invalid signed asset-pack envelope');
    if (parsed.data.manifest.packId !== packId) {
      throw new Error(`Manifest packId mismatch (expected ${packId})`);
    }
    const msg = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: parsed.data.manifest.schemaVersion,
        packId: parsed.data.manifest.packId,
        name: parsed.data.manifest.name,
        vendor: parsed.data.manifest.vendor,
        ...(parsed.data.manifest.updatedAt ? { updatedAt: parsed.data.manifest.updatedAt } : {}),
        items: parsed.data.manifest.items,
      })
    );
    const { verifyAsync } = await import('@noble/ed25519');
    const sig = Buffer.from(parsed.data.signature.trim(), 'base64');
    const ok = await verifyAsync(new Uint8Array(sig), msg, key);
    if (!ok) throw new Error('Ed25519 signature verification failed');
    return parsed.data.manifest;
  }

  if (!key) {
    const loose = body as AssetPackItemManifest;
    if (loose?.packId === packId && Array.isArray(loose.items)) return loose;
    throw new Error('Unsigned manifest rejected — configure ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY');
  }
  throw new Error('Signed manifest required when ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY is set');
}

/** Built-in + optional remote registry packs (deduped by id). */
export async function listAllAssetPacks(): Promise<AssetPack[]> {
  const remote = await fetchRemotePacks();
  const seen = new Set<string>();
  const out: AssetPack[] = [];
  for (const p of [...ASSET_PACKS, ...remote]) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

export function findListedAssetPack(id: string, all: AssetPack[]): AssetPack | undefined {
  return all.find((p) => p.id === id) ?? findAssetPack(id);
}

export async function remoteManifestPackIds(): Promise<Set<string>> {
  const entries = await fetchRemoteRegistry();
  return new Set(
    entries.filter((e) => e.manifestUrl?.trim() || e.signedManifestUrl?.trim()).map((e) => e.id)
  );
}
