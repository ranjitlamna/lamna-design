import { afterEach, expect, it, vi } from 'vitest';
import { listMaterialsForProject } from './lamnaplus-cutlist.service.js';

afterEach(() => vi.unstubAllGlobals());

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
