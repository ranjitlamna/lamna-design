import { isAxiosError } from 'axios';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import type { DesignState, Sheet, Space } from '@lamna/types';
import { buildWorkingDrawingSheets, collectAllUniqueRooms, filterStateByWorkscope, resolveActiveWorkscope } from '@lamna/parametric';
import { designApi } from './api';
import { buildSheetsPdfDocument, exportSheetsToPdf } from './pdfExport';

export interface DrawingIssueRecord {
  id: string;
  revision: number;
  issuedAt: string;
  pageCount: number;
}

export async function listDrawingIssues(designId: string) {
  return (await designApi.get<DrawingIssueRecord[]>(`/designs/${designId}/drawing-issues`)).data;
}

async function originalPdf(designId: string, issueId: string) {
  try {
    return (await designApi.get<ArrayBuffer>(`/designs/${designId}/drawing-issues/${issueId}`, { responseType: 'arraybuffer' })).data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      throw new Error('The original PDF is unavailable in the archive. Use the downloaded original or issue a new set from the current design.');
    }
    throw error;
  }
}

function download(bytes: ArrayBuffer, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadOriginalIssue(designId: string, row: DrawingIssueRecord) {
  download(await originalPdf(designId, row.id), `drawing-issue-r${row.revision}-${row.id}.pdf`);
}

function factorySheets(state: DesignState, revision: number) {
  const scope = resolveActiveWorkscope(state);
  const model = filterStateByWorkscope(state, scope);
  const sheets = buildWorkingDrawingSheets(model, { designName: state.designName || 'Project',
    paper: 'A3', orientation: 'landscape', planScale: 50, revisionStamp: 'r' + revision });
  const keys: string[] = [];
  const pdf = buildSheetsPdfDocument(sheets, collectAllUniqueRooms(model), (sheet, first, last) => {
    for (let i = first; i <= last; i++) keys[i - 1] = sheet.id;
  });
  if (!pdf) throw new Error('The saved scope has no working drawings.');
  return { pdf, keys };
}

/** One immutable set of factory drawings per saved revision and scope. */
export async function archiveFactoryDrawings(designId: string, revision: number, handoffId: string) {
  const source = () => designApi.get<{ state: DesignState | null; designId: string; issueId: string }>(
    `/production-designs/${handoffId}/drawing-source`, { params: { revision } });
  const { data: { state, designId: sourceDesignId, issueId: id } } = await source();
  if (sourceDesignId !== designId) throw new Error('The production drawings belong to a different design.');
  if (!state) return id;
  const { pdf, keys } = factorySheets(state, revision);
  const doc = await PDFDocument.load(pdf.output('arraybuffer'));
  doc.setSubject(`Lamna drawing issue ${id} | ${designId} | r${revision}`);
  doc.getPages().forEach((page, index) => {
    page.node.set(PDFName.of('LamnaSheet'), PDFString.of(keys[index]!));
    page.drawText('Factory drawings | r' + revision + ' | ' + id, { x: 15, y: 7, size: 6 });
  });
  const bytes = await doc.save();
  try {
    await designApi.put(`/designs/${designId}/drawing-issues/${id}`, new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }),
      { params: { revision }, headers: { 'Content-Type': 'application/pdf' } });
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 409) throw error;
    const { data } = await source();
    if (data.issueId !== id || data.state !== null) throw error;
  }
  return id;
}

export async function downloadFactoryDrawings(orderId: string, designId: string, archiveId?: string) {
  if (archiveId) {
    download(await originalPdf(designId, archiveId), 'factory-drawings-' + orderId + '-' + archiveId + '.pdf');
    return;
  }
  const { data } = await designApi.get<{ state: DesignState; revision: number }>(`/work-orders/${orderId}/drawing-source`);
  const { pdf } = factorySheets(data.state, data.revision);
  pdf.save('work-order-' + orderId + '-r' + data.revision + '-drawings.pdf');
}

/** Match every requested sheet to the paper issued at the time, including continuation pages. */
export async function exportStoredSheets(designId: string | undefined, sheets: Sheet[], rooms: Space[], name: string) {
  if (!sheets.some(s => s.issueId)) return exportSheetsToPdf(sheets, rooms, name);
  if (!designId) throw new Error('Open the saved design to retrieve its original drawing issue.');
  const output = await PDFDocument.create();
  const originals = new Map<string, PDFDocument>();
  for (const sheet of sheets) {
    let source: PDFDocument;
    let indices: number[];
    if (sheet.issueId) {
      source = originals.get(sheet.issueId) ?? await PDFDocument.load(await originalPdf(designId, sheet.issueId));
      originals.set(sheet.issueId, source);
      indices = source.getPages().flatMap((page, index) => {
        const key = page.node.get(PDFName.of('LamnaSheet'));
        return key instanceof PDFString && key.decodeText() === sheet.issuedSheetId ? [index] : [];
      });
      if (!indices.length) throw new Error('This sheet could not be matched to the archived issue.');
    } else {
      const draft = buildSheetsPdfDocument([sheet], rooms);
      if (!draft) throw new Error('The working sheet could not be drawn.');
      source = await PDFDocument.load(draft.output('arraybuffer'));
      indices = source.getPageIndices();
    }
    for (const page of await output.copyPages(source, indices)) output.addPage(page);
  }
  download(Uint8Array.from(await output.save()).buffer, name + '.pdf');
}
