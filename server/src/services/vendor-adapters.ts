/**
 * WS-VENDOR — vendor catalog adapters.
 *
 * Each adapter fetches a vendor's public catalog feed and normalises it
 * to the shared {@link VendorPack} shape so the rest of Lamna (catalog
 * placement, BOM, quote) only ever deals with one schema. Adapters are
 * intentionally network-thin: they parse + normalise, nothing else.
 *
 * Currently implemented:
 *
 * - **Hettich** — `InfoSet` JSON export (the same payload Hettich's
 *   "Online Plus" catalog ships to integrators). Falls back to the
 *   bundled `integrations/vendor-hardware/hettich-runners.json`
 *   baseline when the feed URL is unset.
 *
 * - **Blum** — `EASYasm` JSON catalog feed. Falls back to the bundled
 *   `blum-hinges.json` baseline.
 *
 * Adding a new vendor = export a new function with the same signature
 * and register it in `vendor-pack-sync.service.ts`.
 */

export type VendorSku = {
  /** Stable vendor SKU code, e.g. "9259347" (Hettich) or "71B3550" (Blum). */
  sku: string;
  vendor: string;
  family: string;
  description: string;
  /** Free-form attributes; consumer copy whatever it understands. */
  attrs: Record<string, string | number | boolean>;
  /** List price per unit, vendor currency. Optional. */
  listPrice?: number;
  currency?: string;
  /** URL to the canonical product page on the vendor site. */
  productUrl?: string;
};

export interface VendorPack {
  vendor: string;
  packId: string;
  version: string;
  /** Optional ETag returned by the upstream so we can conditional-GET next time. */
  etag: string | null;
  fetchedAt: string;
  skus: VendorSku[];
}

interface FetchOpts {
  /** ETag from the previous successful fetch — adapter MAY honour it. */
  etag?: string | null;
  /** Override URL (defaults to env var per adapter). */
  url?: string;
  /** Bearer token / API key when the vendor requires one. */
  auth?: string;
}

export interface VendorAdapter {
  vendor: string;
  packId: string;
  /** Returns `null` when the upstream said 304 / unchanged. */
  fetch(opts?: FetchOpts): Promise<VendorPack | null>;
}

// ---------------------------------------------------------------------------
// Hettich — "Online Plus" / InfoSet JSON
// ---------------------------------------------------------------------------

interface HettichInfoSet {
  version?: string;
  generated?: string;
  articles?: Array<{
    articleNumber?: string | number;
    seriesName?: string;
    productGroup?: string;
    description?: string;
    descriptionLong?: string;
    properties?: Array<{ name: string; value: string | number | boolean }>;
    listPrice?: { amount?: number; currency?: string };
    productUrl?: string;
  }>;
}

export const hettichAdapter: VendorAdapter = {
  vendor: 'hettich',
  packId: 'hettich-runners',
  async fetch(opts = {}) {
    const url = opts.url ?? process.env.LAMNA_VENDOR_FEED_HETTICH;
    if (!url) return loadBaseline('hettich-runners', 'hettich');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.etag) headers['If-None-Match'] = opts.etag;
    if (opts.auth) headers.Authorization = `Bearer ${opts.auth}`;
    const res = await fetch(url, { headers });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`Hettich feed responded ${res.status}`);
    const body = (await res.json()) as HettichInfoSet;
    const version = body.version ?? body.generated ?? new Date().toISOString().slice(0, 10);
    const skus: VendorSku[] = (body.articles ?? []).map((a) => {
      const attrs: Record<string, string | number | boolean> = {};
      for (const p of a.properties ?? []) attrs[p.name] = p.value;
      return {
        sku: String(a.articleNumber ?? ''),
        vendor: 'hettich',
        family: a.seriesName ?? a.productGroup ?? 'unknown',
        description: a.descriptionLong ?? a.description ?? '',
        attrs,
        listPrice: a.listPrice?.amount,
        currency: a.listPrice?.currency,
        productUrl: a.productUrl,
      };
    });
    return {
      vendor: 'hettich',
      packId: 'hettich-runners',
      version,
      etag: res.headers.get('etag'),
      fetchedAt: new Date().toISOString(),
      skus,
    };
  },
};

// ---------------------------------------------------------------------------
// Blum — EASYasm JSON catalog
// ---------------------------------------------------------------------------

interface BlumCatalog {
  catalogVersion?: string;
  exportedOn?: string;
  products?: Array<{
    productNo?: string;
    productGroup?: string;
    productLine?: string;
    name?: string;
    longDescription?: string;
    technicalData?: Record<string, string | number | boolean>;
    price?: { net?: number; currencyCode?: string };
    deeplink?: string;
  }>;
}

export const blumAdapter: VendorAdapter = {
  vendor: 'blum',
  packId: 'blum-hinges',
  async fetch(opts = {}) {
    const url = opts.url ?? process.env.LAMNA_VENDOR_FEED_BLUM;
    if (!url) return loadBaseline('blum-hinges', 'blum');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.etag) headers['If-None-Match'] = opts.etag;
    if (opts.auth) headers['X-API-Key'] = opts.auth;
    const res = await fetch(url, { headers });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`Blum feed responded ${res.status}`);
    const body = (await res.json()) as BlumCatalog;
    const version = body.catalogVersion ?? body.exportedOn ?? new Date().toISOString().slice(0, 10);
    const skus: VendorSku[] = (body.products ?? []).map((p) => ({
      sku: p.productNo ?? '',
      vendor: 'blum',
      family: p.productLine ?? p.productGroup ?? 'unknown',
      description: p.longDescription ?? p.name ?? '',
      attrs: { ...(p.technicalData ?? {}) },
      listPrice: p.price?.net,
      currency: p.price?.currencyCode,
      productUrl: p.deeplink,
    }));
    return {
      vendor: 'blum',
      packId: 'blum-hinges',
      version,
      etag: res.headers.get('etag'),
      fetchedAt: new Date().toISOString(),
      skus,
    };
  },
};

// ---------------------------------------------------------------------------
// Baseline loader (bundled JSON for offline / unit tests)
// ---------------------------------------------------------------------------

interface LegacyBaseline {
  vendor?: string;
  updated?: string;
  items?: Array<{
    sku: string;
    name: string;
    category?: string;
    subCategory?: string;
    priceInr?: number;
    [k: string]: unknown;
  }>;
  /** Newer normalised shape (preferred). */
  skus?: VendorSku[];
  version?: string;
}

async function loadBaseline(packId: string, vendor: string): Promise<VendorPack | null> {
  try {
    const path = await import('node:path');
    const fs = await import('node:fs/promises');
    const cwd = process.cwd();
    // Two filename conventions exist: the new `<packId>.json` (e.g.
    // `hettich-runners.json`) and the legacy bundled `<vendor>.json`
    // (e.g. `hettich.json` shipping all categories together). Try the
    // specific one first, then fall back to the vendor-wide baseline.
    const candidates = [
      path.resolve(cwd, 'integrations/vendor-hardware', `${packId}.json`),
      path.resolve(cwd, '../integrations/vendor-hardware', `${packId}.json`),
      path.resolve(cwd, 'integrations/vendor-hardware', `${vendor}.json`),
      path.resolve(cwd, '../integrations/vendor-hardware', `${vendor}.json`),
    ];
    for (const c of candidates) {
      try {
        const raw = await fs.readFile(c, 'utf8');
        const parsed = JSON.parse(raw) as LegacyBaseline;
        const skus: VendorSku[] = parsed.skus ?? (parsed.items ?? []).map((it) => {
          const { sku, name, category, subCategory, priceInr, ...rest } = it;
          const attrs: Record<string, string | number | boolean> = {};
          for (const [k, v] of Object.entries(rest)) {
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              attrs[k] = v;
            }
          }
          return {
            sku,
            vendor,
            family: subCategory ?? category ?? 'unknown',
            description: name,
            attrs,
            listPrice: priceInr,
            currency: priceInr != null ? 'INR' : undefined,
          };
        });
        return {
          vendor,
          packId,
          version: parsed.version ?? parsed.updated ?? 'baseline',
          etag: null,
          fetchedAt: new Date().toISOString(),
          skus,
        };
      } catch {
        /* try next */
      }
    }
  } catch {
    /* fall through */
  }
  return {
    vendor,
    packId,
    version: 'baseline-empty',
    etag: null,
    fetchedAt: new Date().toISOString(),
    skus: [],
  };
}

// ---------------------------------------------------------------------------
// Häfele — "Häfele Functionality Online" CSV/JSON exports.
//
// Häfele's integrator endpoint returns either CSV or a wrapped JSON envelope
// depending on the integrator preference. We accept the JSON shape because
// the CSV variant requires a separate dictionary call to resolve attribute
// codes. Falls back to the bundled `hafele.json` baseline.
// ---------------------------------------------------------------------------

interface HafeleEnvelope {
  release?: string;
  exportTimestamp?: string;
  articles?: Array<{
    code?: string;
    productGroup?: string;
    productSubGroup?: string;
    description?: string;
    longText?: string;
    features?: Array<{ code: string; value: string | number | boolean }>;
    listPrice?: { value?: number; currency?: string };
    url?: string;
  }>;
}

export const hafeleAdapter: VendorAdapter = {
  vendor: 'hafele',
  packId: 'hafele-fittings',
  async fetch(opts = {}) {
    const url = opts.url ?? process.env.LAMNA_VENDOR_FEED_HAFELE;
    if (!url) return loadBaseline('hafele-fittings', 'hafele');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.etag) headers['If-None-Match'] = opts.etag;
    if (opts.auth) headers.Authorization = `Bearer ${opts.auth}`;
    const res = await fetch(url, { headers });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`Häfele feed responded ${res.status}`);
    const body = (await res.json()) as HafeleEnvelope;
    const version = body.release ?? body.exportTimestamp ?? new Date().toISOString().slice(0, 10);
    const skus: VendorSku[] = (body.articles ?? []).map((a) => {
      const attrs: Record<string, string | number | boolean> = {};
      for (const f of a.features ?? []) attrs[f.code] = f.value;
      return {
        sku: a.code ?? '',
        vendor: 'hafele',
        family: a.productSubGroup ?? a.productGroup ?? 'unknown',
        description: a.longText ?? a.description ?? '',
        attrs,
        listPrice: a.listPrice?.value,
        currency: a.listPrice?.currency,
        productUrl: a.url,
      };
    });
    return {
      vendor: 'hafele',
      packId: 'hafele-fittings',
      version,
      etag: res.headers.get('etag'),
      fetchedAt: new Date().toISOString(),
      skus,
    };
  },
};

// ---------------------------------------------------------------------------
// Kessebohmer — "K-Connect" REST API.
// Returns `{ items: [...] }` with each item carrying `articleNumber`,
// `productSeries`, `attributes` (object of name→value), `listPrices` (array
// keyed by currency). We collapse to the EUR price by default.
// ---------------------------------------------------------------------------

interface KessebohmerEnvelope {
  feedVersion?: string;
  generatedAt?: string;
  items?: Array<{
    articleNumber?: string;
    productSeries?: string;
    productGroup?: string;
    name?: string;
    description?: string;
    attributes?: Record<string, string | number | boolean>;
    listPrices?: Array<{ currency: string; value: number }>;
    pdpUrl?: string;
  }>;
}

export const kessebohmerAdapter: VendorAdapter = {
  vendor: 'kessebohmer',
  packId: 'kessebohmer-pullouts',
  async fetch(opts = {}) {
    const url = opts.url ?? process.env.LAMNA_VENDOR_FEED_KESSEBOHMER;
    if (!url) return loadBaseline('kessebohmer-pullouts', 'kessebohmer');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.etag) headers['If-None-Match'] = opts.etag;
    if (opts.auth) headers['X-Api-Key'] = opts.auth;
    const res = await fetch(url, { headers });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`Kessebohmer feed responded ${res.status}`);
    const body = (await res.json()) as KessebohmerEnvelope;
    const version = body.feedVersion ?? body.generatedAt ?? new Date().toISOString().slice(0, 10);
    const skus: VendorSku[] = (body.items ?? []).map((it) => {
      const eur = (it.listPrices ?? []).find((p) => p.currency === 'EUR') ?? it.listPrices?.[0];
      return {
        sku: it.articleNumber ?? '',
        vendor: 'kessebohmer',
        family: it.productSeries ?? it.productGroup ?? 'unknown',
        description: it.description ?? it.name ?? '',
        attrs: { ...(it.attributes ?? {}) },
        listPrice: eur?.value,
        currency: eur?.currency,
        productUrl: it.pdpUrl,
      };
    });
    return {
      vendor: 'kessebohmer',
      packId: 'kessebohmer-pullouts',
      version,
      etag: res.headers.get('etag'),
      fetchedAt: new Date().toISOString(),
      skus,
    };
  },
};

// ---------------------------------------------------------------------------
// Salice — "MySalice" SOAP-bridged JSON. Per-SKU `code`, `family`, `props`
// (string array of `KEY=VALUE`), and `priceEur`.
// ---------------------------------------------------------------------------

interface SaliceEnvelope {
  catalog?: string;
  releaseDate?: string;
  articles?: Array<{
    code?: string;
    family?: string;
    description?: string;
    props?: string[];
    priceEur?: number;
    url?: string;
  }>;
}

export const saliceAdapter: VendorAdapter = {
  vendor: 'salice',
  packId: 'salice-hinges',
  async fetch(opts = {}) {
    const url = opts.url ?? process.env.LAMNA_VENDOR_FEED_SALICE;
    if (!url) return loadBaseline('salice-hinges', 'salice');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.etag) headers['If-None-Match'] = opts.etag;
    if (opts.auth) headers.Authorization = `Basic ${opts.auth}`;
    const res = await fetch(url, { headers });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`Salice feed responded ${res.status}`);
    const body = (await res.json()) as SaliceEnvelope;
    const version = body.catalog ?? body.releaseDate ?? new Date().toISOString().slice(0, 10);
    const skus: VendorSku[] = (body.articles ?? []).map((a) => {
      const attrs: Record<string, string | number | boolean> = {};
      for (const kv of a.props ?? []) {
        const idx = kv.indexOf('=');
        if (idx > 0) {
          const k = kv.slice(0, idx).trim();
          const v = kv.slice(idx + 1).trim();
          const n = Number(v);
          attrs[k] = Number.isFinite(n) && v !== '' ? n : v;
        }
      }
      return {
        sku: a.code ?? '',
        vendor: 'salice',
        family: a.family ?? 'unknown',
        description: a.description ?? '',
        attrs,
        listPrice: a.priceEur,
        currency: a.priceEur != null ? 'EUR' : undefined,
        productUrl: a.url,
      };
    });
    return {
      vendor: 'salice',
      packId: 'salice-hinges',
      version,
      etag: res.headers.get('etag'),
      fetchedAt: new Date().toISOString(),
      skus,
    };
  },
};

// ---------------------------------------------------------------------------
// Grass — "Grass Connect" JSON catalog. Per-SKU `articleNo`, `productGroup`,
// `data` (key→value), `prices.net`, `prices.currency`.
// ---------------------------------------------------------------------------

interface GrassEnvelope {
  version?: string;
  validFrom?: string;
  articles?: Array<{
    articleNo?: string;
    productGroup?: string;
    productSeries?: string;
    descriptionShort?: string;
    descriptionLong?: string;
    data?: Record<string, string | number | boolean>;
    prices?: { net?: number; currency?: string };
    productPage?: string;
  }>;
}

export const grassAdapter: VendorAdapter = {
  vendor: 'grass',
  packId: 'grass-runners',
  async fetch(opts = {}) {
    const url = opts.url ?? process.env.LAMNA_VENDOR_FEED_GRASS;
    if (!url) return loadBaseline('grass-runners', 'grass');
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.etag) headers['If-None-Match'] = opts.etag;
    if (opts.auth) headers.Authorization = `Bearer ${opts.auth}`;
    const res = await fetch(url, { headers });
    if (res.status === 304) return null;
    if (!res.ok) throw new Error(`Grass feed responded ${res.status}`);
    const body = (await res.json()) as GrassEnvelope;
    const version = body.version ?? body.validFrom ?? new Date().toISOString().slice(0, 10);
    const skus: VendorSku[] = (body.articles ?? []).map((a) => ({
      sku: a.articleNo ?? '',
      vendor: 'grass',
      family: a.productSeries ?? a.productGroup ?? 'unknown',
      description: a.descriptionLong ?? a.descriptionShort ?? '',
      attrs: { ...(a.data ?? {}) },
      listPrice: a.prices?.net,
      currency: a.prices?.currency,
      productUrl: a.productPage,
    }));
    return {
      vendor: 'grass',
      packId: 'grass-runners',
      version,
      etag: res.headers.get('etag'),
      fetchedAt: new Date().toISOString(),
      skus,
    };
  },
};

export const VENDOR_ADAPTERS: VendorAdapter[] = [
  hettichAdapter,
  blumAdapter,
  hafeleAdapter,
  kessebohmerAdapter,
  saliceAdapter,
  grassAdapter,
];
