import { afterEach, expect, it, vi } from 'vitest';
import { listMaterialsForProject, readLaminateSwatch } from './lamnaplus-cutlist.service.js';

afterEach(() => vi.unstubAllGlobals());

it.each(['shared', '1'])('reads the pinned render rendition of a laminate in %s storage', async (scope) => {
  const imageUrl = '/uploads/' + scope + '/laminates/finish-14540-render.webp';
  const bytes = new Uint8Array([1, 2, 3, 4]);
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ imageUrl, catalogueListed: true, laminateStatus: 'active' }))
    .mockResolvedValueOnce(new Response(bytes, { headers: { 'content-type': 'image/webp' } }));
  vi.stubGlobal('fetch', fetchMock);

  await expect(readLaminateSwatch('test-token', 3, 'render')).resolves.toEqual({
    bytes: Buffer.from(bytes), type: 'image/webp',
  });
  expect(fetchMock.mock.calls[0]?.[0]).toMatch(/\/material-catalogue\/laminates\/3\?rendition=render$/);
  const [fileUrl, fileOptions] = fetchMock.mock.calls[1]!;
  expect(fileUrl.pathname).toBe(imageUrl);
  expect(fileOptions).toMatchObject({ headers: { Authorization: 'Bearer test-token' }, redirect: 'error' });
});

it('retries a LamnaPlus rate limit once when Retry-After is provided', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ message: 'Slow down' }, { status: 429, headers: { 'Retry-After': '0' } }))
    .mockResolvedValueOnce(Response.json([{ id: 1, name: 'Brown Oak' }]));
  vi.stubGlobal('fetch', fetchMock);
  await expect(listMaterialsForProject('test-token', 1)).resolves.toMatchObject([{ id: 1 }]);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('surfaces a persistent rate limit after the single retry', async () => {
  const fetchMock = vi.fn(async () => Response.json(
    { message: 'Slow down' }, { status: 429, headers: { 'Retry-After': '0' } },
  ));
  vi.stubGlobal('fetch', fetchMock);
  await expect(listMaterialsForProject('test-token', 1)).rejects.toMatchObject({ status: 429 });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('retains explicit finish suffixes and omits the LamnaPlus placeholder', async () => {
  const finish = { brand: 'Stylam', code: '7404' };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([
    { id: 1, laminate: { ...finish, subcode: '-' } },
    { id: 2, laminate: { ...finish, subcode: 'SD' } },
    { id: 3, laminate: { ...finish, code: '7404 SD', subcode: 'SD' } },
  ])));
  const materials = await listMaterialsForProject('test-token', 1);
  expect(materials.map(material => material.finishCode)).toEqual(['7404', '7404 SD', '7404 SD']);
});

it('keeps the exact outer finish separate from a composite stock-board name', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json([{
    id: 1,
    laminate: { id: 150, name: 'Fine Touch 701 SF', brand: 'Fine Touch', code: '701', subcode: 'SF' },
    innerLaminate: { id: 29, name: 'Alimo 8080 SF' },
  }])));
  await expect(listMaterialsForProject('test-token', 1)).resolves.toMatchObject([{
    laminateMasterId: 150,
    outerFinishName: 'Fine Touch 701 SF',
    finishName: 'Fine Touch 701 SF / Alimo 8080 SF',
  }]);
});
