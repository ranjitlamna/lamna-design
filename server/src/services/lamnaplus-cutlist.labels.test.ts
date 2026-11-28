import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildLabelQrPayloadV1 } from '@lamna/parametric';
import { LamnaPlusError, mintDesignLabelBatch } from './lamnaplus-cutlist.service.js';

const panel = {
  panel: 'Top',
  copyIndex: 1,
  module: 'mod-ld05-proof',
  lengthMm: 614,
  widthMm: 560,
  thickMm: 18,
  material: 'mdf-18',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('mintDesignLabelBatch lookup', () => {
  it('rejects a stored label assigned to a different board on the same revision', async () => {
    const input = { ...panel, boardId: 'A2' };
    const qr = buildLabelQrPayloadV1({ ...input, panelUuid: 'u1', panelName: panel.panel, projectName: 'Home',
      designId: 'design', clientRevision: 3, boardId: 'A1' });
    const fetchMock = vi.fn(async () => json(200, { panels: [
      { panelIdentifier: panel.module + '|Top#1', panelUuid: 'u1', qrPayload: qr },
    ] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(mintDesignLabelBatch('token', {
      lamnaPlusProjectId: 24, designId: 'design', clientRevision: 3, panels: [input],
    })).rejects.toMatchObject({ status: 409 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('avoids minting a second physical identity over an older unowned label', async () => {
    const fetchMock = vi.fn(async () => json(200, { panels: [
      { panelIdentifier: 'Top#6', panelUuid: 'original', qrPayload: 'first QR' },
    ] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(mintDesignLabelBatch('token', {
      lamnaPlusProjectId: 24, designId: 'design', clientRevision: 7, panels: [panel],
    })).rejects.toMatchObject({ status: 409 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses a receipt assigning one UUID to two shelves', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { panels: [1, 2].map(copyIndex => ({
      panelIdentifier: panel.module + '|Top#' + copyIndex, panelUuid: 'one-id', qrPayload: 'qr-' + copyIndex,
    })) })));
    await expect(mintDesignLabelBatch('token', {
      lamnaPlusProjectId: 24, panels: [panel, { ...panel, copyIndex: 2 }],
    })).rejects.toMatchObject({ status: 502 });
  });
  it('does not mint when the label lookup returns 500', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'GET') return json(500, { error: 'lookup down' });
      return json(200, { panels: [{ panelUuid: 'new', panelIdentifier: 'should-not-mint' }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mintDesignLabelBatch('token', {
        lamnaPlusProjectId: 24,
        designId: 'design-1',
        clientRevision: 8101,
        panels: [panel],
      }),
    ).rejects.toBeInstanceOf(LamnaPlusError);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('GET');
  });

  it('does not mint when the label lookup returns 404', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'GET') return json(404, { error: 'missing' });
      return json(200, { panels: [] });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      mintDesignLabelBatch('token', {
        lamnaPlusProjectId: 24,
        designId: 'design-1',
        clientRevision: 8101,
        panels: [panel],
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns the stored QR when every requested key is already present', async () => {
    const qrPayload = buildLabelQrPayloadV1({ ...panel, panelUuid: 'u1', panelName: panel.panel,
      projectName: 'Home', designId: 'design-1', clientRevision: 8101 });
    const stored = [{ panelUuid: 'u1', qrPayload, panelIdentifier: 'mod-ld05-proof|Top#1' }];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'GET') return json(200, { panels: stored });
      return json(200, { panels: [{ panelUuid: 'new' }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const rows = await mintDesignLabelBatch('token', {
      lamnaPlusProjectId: 24,
      designId: 'design-1',
      clientRevision: 8101,
      panels: [panel],
    });
    expect(rows).toEqual(stored);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses an unreadable registered QR for a pinned order without minting a duplicate', async () => {
    const fetchMock = vi.fn(async () => json(200, { panels: [
      { panelUuid: 'u1', qrPayload: 'unreadable', panelIdentifier: panel.module + '|Top#1' },
    ] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(mintDesignLabelBatch('token', {
      lamnaPlusProjectId: 24, designId: 'design', clientRevision: 3, panels: [panel],
    })).rejects.toMatchObject({ status: 409 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
