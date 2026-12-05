import express from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { errorHandler } from '../../middleware/error-handler.js';
import { personalModelFile, personalModelPrefix } from '../../lib/personal-model.js';
import catalog from './catalog.js';

const db = vi.hoisted(() => ({asset:vi.fn(), design:vi.fn()}));
vi.mock('../../db.js', () => ({prisma:{catalogItem:{findFirst:db.asset}, design:{findFirst:db.design}}}));
const filename = randomUUID() + '.glb';
const url = personalModelPrefix + filename;
const bytes = Buffer.from('static model fixture');
const state = {rooms:[{decor:[{catalogItemId:'console',catalogModel:{modelUrl:url}}]}]};
const app = express();
// The catalogue router normally receives this identity from the authentication middleware.
app.use((req,_res,next) => {
  req.user = {id:req.get('X-Fixture-User')!, orgId:req.get('X-Fixture-Org')!,roles:['designer']};
  next();
});
app.use('/api/v1/catalog', catalog);
app.use(errorHandler);
beforeAll(async () => {
  await fs.mkdir(path.dirname(personalModelFile(filename)), {recursive:true});
  await fs.writeFile(personalModelFile(filename), bytes, {flag:'wx'});
  db.asset.mockImplementation(async ({where}) => where.orgId === 'studio' && where.modelUrl === url
    ? {id:'console', ownerUserId:'author', promotedToOrgCatalog:false} : null);
  db.design.mockImplementation(async ({where}) => where.orgId === 'studio' && where.id === 'shared-room'
    ? {currentVersion:{state:JSON.stringify(state)}} : null);
});
afterAll(() => fs.unlink(personalModelFile(filename)));
const get = (user:string, org:string, designId?:string) => request(app).get(url)
  .set('X-Fixture-User',user).set('X-Fixture-Org',org).query(designId ? {designId} : {});
it('serves the author and a design collaborator, scoped to the placed design and organization', async () => {
  await get('author','studio').expect(200).expect('Cache-Control', 'private, no-store');
  await get('collaborator','studio','shared-room').expect(200).expect('Content-Length', String(bytes.length));
  await get('collaborator','studio').expect(404);
  await get('collaborator','studio','different-room').expect(404);
  await get('visitor','other-studio','shared-room').expect(404);
});
