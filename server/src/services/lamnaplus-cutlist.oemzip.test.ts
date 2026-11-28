import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchOemMachiningZip, LamnaPlusError } from './lamnaplus-cutlist.service.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchOemMachiningZip', () => {
  it('downloads the Plus ban zip and does not build a local program', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain('/cutlists/machining/export-zip/project/24?format=ban');
      return new Response(Buffer.from('PK-ban'), {
        status: 200,
        headers: { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="job.ban.zip"' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const zip = await fetchOemMachiningZip('token', 24, 'ban');
    expect(zip.filename).toBe('job.ban.zip');
    expect(zip.bytes.subarray(0, 2).toString()).toBe('PK');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses a Plus 500 without writing a substitute file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 500 })),
    );
    await expect(fetchOemMachiningZip('token', 24, 'xxl')).rejects.toBeInstanceOf(LamnaPlusError);
  });
});