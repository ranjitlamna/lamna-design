import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { nestPanelsGuillotine, type GuillotineBoardLayout } from '@lamna/parametric';
import { buildBoardLayoutPdf } from './boardLayoutPdf';

describe('buildBoardLayoutPdf', () => {
  let layouts: GuillotineBoardLayout[];

  beforeEach(() => {
    const rows = [
      {
        panel: 'Side-L',
        length: 720,
        width: 560,
        thick: 18,
        material: 'bwr-ply',
        copies: 1,
        grain: 'length' as const,
        f: '0',
        b: '0',
        l: '0',
        r: '0',
        info: '',
      },
    ];
    const boards = [{ material: 'bwr-ply', thick: 18, width: 1220, length: 2440, kerf: 4 }];
    layouts = nestPanelsGuillotine(rows, boards).boards;

    vi.stubGlobal(
      'URL',
      Object.assign(globalThis.URL ?? {}, {
        createObjectURL: vi.fn(() => 'blob:mock-svg'),
        revokeObjectURL: vi.fn(),
      })
    );

    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage as unknown as typeof Image);

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      ((_contextId: string) =>
        ({
          fillStyle: '',
          fillRect: vi.fn(),
          drawImage: vi.fn(),
        }) as unknown as CanvasRenderingContext2D) as typeof HTMLCanvasElement.prototype.getContext
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns a PDF blob with at least one page', async () => {
    const blob = await buildBoardLayoutPdf(layouts, { title: 'Test pack', designName: 'Kitchen' });
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);
  });

  it('throws when no cuts exist', async () => {
    const empty = [{ ...layouts[0]!, cuts: [] }];
    await expect(buildBoardLayoutPdf(empty)).rejects.toThrow(/No guillotine cuts/);
  });
});
