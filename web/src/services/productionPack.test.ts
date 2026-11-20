import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { boardSpecsFromCutlist, downloadProductionPackZip } from './productionPack';

vi.mock('../lib/api', () => ({
  designApi: {
    post: vi.fn(),
  },
}));

vi.mock('./labels', () => ({
  generateLabelsPdf: vi.fn(async () => new Blob(['pdf'], { type: 'application/pdf' })),
  LabelsPlusRequiredError: class LabelsPlusRequiredError extends Error {
    name = 'LabelsPlusRequiredError';
  },
}));

const { designApi } = await import('../lib/api');
const { generateLabelsPdf } = await import('./labels');

const sampleRow: CutlistRow = {
  panel: 'Side-L',
  length: 720,
  width: 560,
  thick: 18,
  copies: 2,
  material: 'MDF',
  f: '1',
  b: '0',
  l: '1',
  r: '0',
  info: '',
};

describe('productionPack', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(designApi.post).mockResolvedValue({
      data: {
        boards: [
          {
            board: { material: 'MDF', thick: 18, width: 1220, length: 2440, kerf: 4 },
            placed: [{ panelId: 'MDF|720|560|18|MDF::0', panel: 'Side-L', x: 0, y: 0, w: 560, h: 720, rotated: false }],
            utilization: 0.85,
            cuts: [{ kind: 'rip', position: 560 }],
          },
        ],
        unplaced: [],
        summary: {
          overallUtilization: 0.85,
          placedRectCount: 2,
          totalBoardAreaMm2: 2_976_800,
          totalPlacedAreaMm2: 806_400,
        },
      },
    });
  });

  it('builds one board spec per material/thickness pair', () => {
    const specs = boardSpecsFromCutlist([
      sampleRow,
      { ...sampleRow, panel: 'Side-R', thick: 18 },
      { ...sampleRow, panel: 'Shelf', thick: 25, material: 'Ply' },
    ]);
    expect(specs).toHaveLength(2);
    expect(specs.map((s) => `${s.material}|${s.thick}`).sort()).toEqual(['MDF|18', 'Ply|25']);
  });

  it('expands catalog board sizes into boards[] (Plus has no sheets[])', () => {
    const specs = boardSpecsFromCutlist(
      [sampleRow],
      { width: 1220, length: 2440, kerf: 4 },
      [{ name: 'MDF', boardSizes: [{ length: 2440, width: 1220, qty: 3 }, { length: 2100, width: 900 }] }]
    );
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({ material: 'MDF', length: 2440, width: 1220 });
  });

  it('throws when cutlist is empty', async () => {
    await expect(
      downloadProductionPackZip({
        rows: [],
        designId: 'd1',
        designName: 'Test',
        clientRevision: 1,
      })
    ).rejects.toThrow(/no cutlist rows/i);
  });

  it('packages zip with nesting + labels', async () => {
    const click = vi.fn();
    const appendChild = vi.fn();
    const removeChild = vi.fn();
    const createElement = vi.spyOn(document, 'createElement').mockReturnValue({
      href: '',
      download: '',
      click,
    } as unknown as HTMLAnchorElement);
    vi.spyOn(document.body, 'appendChild').mockImplementation(appendChild);
    vi.spyOn(document.body, 'removeChild').mockImplementation(removeChild);
    URL.createObjectURL = vi.fn(() => 'blob:mock');
    URL.revokeObjectURL = vi.fn();

    const result = await downloadProductionPackZip({
      rows: [sampleRow],
      designId: 'd1',
      designName: 'Kitchen',
      clientRevision: 3,
      serverRevision: 2,
      machine: 'cnc-router',
    });

    expect(result.boardCount).toBe(1);
    expect(result.includedLabels).toBe(true);
    expect(result.utilizationPct).toBeCloseTo(85, 0);
    expect(designApi.post).toHaveBeenCalledWith('/nesting', expect.objectContaining({ machine: 'cnc-router' }));
    expect(generateLabelsPdf).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();

    createElement.mockRestore();
  });
});
