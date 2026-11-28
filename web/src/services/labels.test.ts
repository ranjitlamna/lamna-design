import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { CutlistRow, DesignState } from '@lamna/types';
import { LabelsPlusRequiredError, generateLabelsPdf, labelsCutlistFromState } from './labels';

vi.mock('pdf-lib', () => ({
  PDFDocument: {
    create: vi.fn(async () => ({
      embedFont: vi.fn(async () => ({ widthOfTextAtSize: (text: string, size: number) => text.length * size / 2 })),
      addPage: vi.fn(() => ({
        drawRectangle: vi.fn(),
        drawImage: vi.fn(),
        drawText: vi.fn(),
      })),
      embedPng: vi.fn(async () => ({})),
      save: vi.fn(async () => new Uint8Array([1, 2, 3])),
      setTitle: vi.fn(),
      setProducer: vi.fn(),
      setCreator: vi.fn(),
    })),
  },
  StandardFonts: { Helvetica: 'Helvetica', HelveticaBold: 'HelveticaBold' },
  rgb: vi.fn(() => ({})),
}));

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn(async () => 'data:image/png;base64,cG5n') },
}));

vi.mock('../env', () => ({ env: { designApiUrl: 'http://localhost:3001/v1' } }));

const designApi = vi.hoisted(() => ({
  post: vi.fn(),
}));
vi.mock('../lib/api', () => ({ designApi }));

const row: CutlistRow = {
  panel: 'Left',
  copies: 1,
  thick: 18,
  width: 580,
  length: 720,
  material: 'BWR Ply',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
};

describe('labels Plus-only', () => {
  beforeEach(() => {
    designApi.post.mockReset();
  });

  it('throws LabelsPlusRequiredError when designId is missing', async () => {
    await expect(generateLabelsPdf([row], { project: 'p1' })).rejects.toBeInstanceOf(
      LabelsPlusRequiredError
    );
    expect(designApi.post).not.toHaveBeenCalled();
  });

  it('mints QR payloads from LamnaPlus before PDF render', async () => {
    designApi.post.mockResolvedValue({
      data: {
        panels: [
          {
            panelUuid: 'uuid-1',
            qrPayload: '{"v":1}',
            panelIdentifier: 'P-1',
          },
        ],
      },
    });
    const blob = await generateLabelsPdf([row], { designId: 'design-1', project: 'p1' });
    expect(blob.type).toBe('application/pdf');
    expect(designApi.post).toHaveBeenCalledWith('/lamnaplus/labels/design-batch', expect.any(Object));
  });

  it('forwards nest boardId on mint so QR v1 can carry bid', async () => {
    designApi.post.mockResolvedValue({
      data: {
        panels: [{ panelUuid: 'uuid-1', qrPayload: '{"v":1}', panelIdentifier: 'P-1' }],
      },
    });
    await generateLabelsPdf([row], {
      designId: 'design-1',
      project: 'p1',
      panelBoardIds: ['A2'],
    });
    const body = designApi.post.mock.calls[0]![1] as { panels: Array<{ boardId?: string }> };
    expect(body.panels[0]!.boardId).toBe('A2');
  });
});

describe('labelsCutlistFromState (E6)', () => {
  it('honours activeWorkscopeId so kitchen scope hides bedroom panels', () => {
    const state: DesignState = {
      designName: 'scope-labels',
      rooms: [
        {
          id: 'kitchen',
          name: 'Kitchen',
          walls: [],
          modules: [
            {
              id: 'm1',
              type: 'base',
              x: 0,
              y: 0,
              width: 600,
              height: 720,
              depth: 580,
              thick: 18,
              shelves: 0,
              drawers: 0,
              material: 'Ply',
            },
          ],
        },
        {
          id: 'bedroom',
          name: 'Bedroom',
          walls: [],
          modules: [
            {
              id: 'm2',
              type: 'base',
              x: 0,
              y: 0,
              width: 800,
              height: 720,
              depth: 580,
              thick: 18,
              shelves: 0,
              drawers: 0,
              material: 'MDF',
            },
          ],
        },
      ],
      workscopes: [{ id: 'ws-k', name: 'Kitchen', roomIds: ['kitchen'] }],
      activeWorkscopeId: 'ws-k',
    };
    const rows = labelsCutlistFromState(state);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.material !== 'MDF')).toBe(true);
  });
});
