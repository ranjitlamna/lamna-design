import { afterEach, describe, expect, it, vi } from 'vitest';
import { estimatorTemplateRows, listEstimatorTemplates } from './lamnaplus-cutlist.service.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('estimator templates', () => {
  it('keeps room type and line counts from Plus', () => {
    expect(
      estimatorTemplateRows({
        items: [
          { roomType: 'kitchen', lines: [{ moduleName: 'Base 600', quantity: 2 }] },
          { roomType: '  ', lines: [] },
          { roomType: 'wardrobe', lines: null },
        ],
      }),
    ).toEqual([
      { roomType: 'kitchen', lines: [{ moduleName: 'Base 600', quantity: 2 }] },
      { roomType: 'wardrobe', lines: [] },
    ]);
  });

  it('reads GET /estimator/templates', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain('/estimator/templates');
      return new Response(JSON.stringify({ items: [{ roomType: 'kitchen', lines: [{ quantity: 1 }] }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const rows = await listEstimatorTemplates('token');
    expect(rows[0]?.roomType).toBe('kitchen');
    expect(rows[0]?.lines).toHaveLength(1);
  });
});
