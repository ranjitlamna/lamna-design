import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { LabelsPlusRequiredError, generateLabelsPdf } from './labels';

vi.mock('pdf-lib', () => ({
  PDFDocument: {
    create: vi.fn(async () => ({
      embedFont: vi.fn(async () => ({})),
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
  default: { toBuffer: vi.fn(async () => Buffer.from('png')) },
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
});
