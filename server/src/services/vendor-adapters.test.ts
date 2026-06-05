import { describe, it, expect } from 'vitest';
import { hettichAdapter, blumAdapter } from './vendor-adapters.js';

describe('vendor-adapters baseline fallback', () => {
  it('hettichAdapter returns normalised SKUs from bundled baseline when env unset', async () => {
    delete process.env.LAMNA_VENDOR_FEED_HETTICH;
    const pack = await hettichAdapter.fetch();
    expect(pack).not.toBeNull();
    expect(pack!.vendor).toBe('hettich');
    expect(pack!.packId).toBe('hettich-runners');
    // Bundled hettich.json has 20+ items.
    expect(pack!.skus.length).toBeGreaterThan(5);
    const sample = pack!.skus[0]!;
    expect(sample.sku).toBeTruthy();
    expect(sample.vendor).toBe('hettich');
    expect(typeof sample.description).toBe('string');
  });

  it('blumAdapter returns normalised SKUs from bundled baseline when env unset', async () => {
    delete process.env.LAMNA_VENDOR_FEED_BLUM;
    const pack = await blumAdapter.fetch();
    expect(pack).not.toBeNull();
    expect(pack!.vendor).toBe('blum');
    expect(pack!.skus.length).toBeGreaterThan(0);
  });

  it('hettichAdapter parses InfoSet JSON when feed URL is set (mocked)', async () => {
    const realFetch = global.fetch;
    global.fetch = (async () =>
      new Response(
        JSON.stringify({
          version: '2026.04',
          articles: [
            {
              articleNumber: 9259347,
              seriesName: 'Quadro V6+',
              descriptionLong: 'Runner 450mm soft-close',
              properties: [
                { name: 'lengthMm', value: 450 },
                { name: 'softClose', value: true },
              ],
              listPrice: { amount: 940, currency: 'EUR' },
              productUrl: 'https://hettich.example/9259347',
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json', etag: 'W/"abc"' } }
      )) as typeof fetch;
    try {
      const pack = await hettichAdapter.fetch({ url: 'https://example.test/hettich.json' });
      expect(pack).not.toBeNull();
      expect(pack!.version).toBe('2026.04');
      expect(pack!.etag).toBe('W/"abc"');
      const first = pack!.skus[0]!;
      expect(first).toMatchObject({
        sku: '9259347',
        vendor: 'hettich',
        family: 'Quadro V6+',
        listPrice: 940,
        currency: 'EUR',
      });
      expect(first.attrs.lengthMm).toBe(450);
    } finally {
      global.fetch = realFetch;
    }
  });
});
