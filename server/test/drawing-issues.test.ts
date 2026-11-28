import { randomUUID } from 'node:crypto';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ensureUser } from './helpers.js';

it('keeps one original PDF when two issue uploads arrive together and a later retry changes the file', async () => {
  const app = createApp();
  const owner = await ensureUser({ id: 'archive-designer', orgId: 'archive-studio', roles: ['designer'] });
  const auth = 'Bearer ' + owner.token;
  const design = await request(app).post('/api/v1/designs').set('Authorization', auth)
    .send({ name: 'Measured corner', state: { designName: 'Measured corner', rooms: [] } }).expect(201);
  const id = design.body.id, issueId = randomUUID();
  const url = `/api/v1/designs/${id}/drawing-issues/${issueId}`;
  const doc = await PDFDocument.create();
  doc.setSubject(`Lamna drawing issue ${issueId} | ${id} | r1`);
  doc.addPage().node.set(PDFName.of('LamnaSheet'), PDFString.of('assembly'));
  const original = Buffer.from(await doc.save());
  const put = (pdf: Buffer) => request(app).put(url + '?revision=1').set('Authorization', auth).type('application/pdf').send(pdf);
  const responses = await Promise.all([put(original), put(original)]);
  expect(responses.map(r => r.status).sort()).toEqual([200, 201]);
  doc.setTitle('Replacement');
  await put(Buffer.from(await doc.save())).expect(409);
  const history = await request(app).get(`/api/v1/designs/${id}/drawing-issues`).set('Authorization', auth).expect(200);
  expect(history.body).toEqual([expect.objectContaining({ id: issueId, revision: 1, pageCount: 1 })]);
  const file = await request(app).get(url).set('Authorization', auth).expect(200);
  expect(Buffer.compare(file.body, original)).toBe(0);
});
