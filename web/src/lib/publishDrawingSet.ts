import { toast } from 'sonner';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { designApi } from './api';
import type { Space } from '@lamna/types';
import {
  ruledCutlistFromState,
  buildWorkingDrawingSheets,
  collectAllUniqueRooms,
  filterStateByWorkscope,
  resolveActiveWorkscope,
} from '@lamna/parametric';
import type { Sheet } from '@lamna/types';
import { useDesignStore } from '../stores/design.store';
import { buildSheetsPdfDocument, buildUnifiedBoqSchedulePdf, buildHardwareSchedulePdf, buildModuleSchedulePdf, buildPanelCutSchedulePdf, buildProductionHoldsPdf, exportSheetsToPdf } from './pdfExport';
import { drawingRevisionStamp, stampSheetsLinkedRevision } from './sheetViewportCache';
import { buildMaterialRequirementPdf } from '../services/materialRequirementSheet';
import { formatUserFacingError } from './apiErrors';
import { newId } from './ids';

async function resolveImageToDataUrl(url: string | undefined | null): Promise<string | undefined> {
  if (!url?.trim()) return undefined;
  if (url.startsWith('data:')) return url;
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'include' });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : undefined);
      fr.onerror = () => reject(new Error('read'));
      fr.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export interface PublishDrawingSetOptions {
  designName?: string;
  paper?: Sheet['paper'];
  orientation?: Sheet['orientation'];
  planScale?: number;
  currentRevision?: number;
  issuedSheets?: Sheet[];
  designId?: string;
  clientName?: string;
  drawnBy?: string;
  projectCode?: string;
  logoUrl?: string | null;
}

function addShopBookmarks(pdf: PDFDocument, sections: { name: string; page: number }[]) {
  const { context } = pdf;
  const pages = pdf.getPages();
  const tree = context.obj({ Type: 'Outlines', Count: sections.length });
  const treeRef = context.register(tree);
  const bookmarks = sections.map(({ name, page }) => context.obj({
    Title: PDFString.of(name), Parent: treeRef, Dest: [pages[page]!.ref, 'Fit'],
  }));
  const refs = bookmarks.map(bookmark => context.register(bookmark));
  bookmarks.forEach((bookmark, index) => {
    if (index > 0) bookmark.set(PDFName.of('Prev'), refs[index - 1]!);
    if (index + 1 < refs.length) bookmark.set(PDFName.of('Next'), refs[index + 1]!);
  });
  tree.set(PDFName.of('First'), refs[0]!);
  tree.set(PDFName.of('Last'), refs.at(-1)!);
  pdf.catalog.set(PDFName.of('Outlines'), treeRef);
}

export function cloneSheetsForDesignStore(built: Sheet[]): Sheet[] {
  return built.map((sh) => ({
    ...sh,
    id: newId('sheet'),
    viewports: sh.viewports.map((v) => ({ ...v, id: newId('vp') })),
  }));
}

/** Build auto sheet set + download merged PDF (R7-P2.1). */
export async function publishDrawingSetPdf(
  opts: PublishDrawingSetOptions = {}
): Promise<{ count: number; sheets: Sheet[] }> {
  const snapshot = useDesignStore.getState();
  const live = snapshot.state;
  const st = filterStateByWorkscope(live, resolveActiveWorkscope(live));
  const allRooms = collectAllUniqueRooms(st);
  const logoDataUrl = opts.logoUrl ? await resolveImageToDataUrl(opts.logoUrl) : undefined;
  const revision = snapshot.revision;
  const stamp = opts.currentRevision === undefined ? drawingRevisionStamp(snapshot) : `r${opts.currentRevision}`;
  const built: Sheet[] = stampSheetsLinkedRevision(
    buildWorkingDrawingSheets(st, {
      designName: opts.designName ?? (st.designName || 'Project'),
      paper: opts.paper ?? 'A3',
      orientation: opts.orientation ?? 'landscape',
      planScale: opts.planScale ?? 50,
      revisionStamp: stamp,
      clientName: opts.clientName,
      drawnBy: opts.drawnBy,
      projectCode: opts.projectCode,
    }).map((sh) => ({
      ...sh,
      titleBlock: {
        projectName: sh.titleBlock?.projectName ?? st.designName ?? 'Project',
        ...sh.titleBlock,
        ...(logoDataUrl ? { orgLogoUrl: logoDataUrl } : {}),
      },
    })),
    revision
  );

  if (built.length === 0) {
    throw new Error('Nothing to export — add rooms with walls first.');
  }

  exportSheetsToPdf(built, allRooms, 'drawing-set');
  return { count: built.length, sheets: built };
}

export async function publishDrawingSetWithToast(opts: PublishDrawingSetOptions = {}) {
  try {
    const { count } = await publishDrawingSetPdf(opts);
    toast.success(`Drawing set published (${count} sheets)`);
    return count;
  } catch (e) {
    toast.error(formatUserFacingError(e, 'Drawing set export failed'));
    throw e;
  }
}

function downloadPdfBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Merged shop PDF: working drawing sheets + material requirement sheet (R7-P2). */
export async function publishShopPackagePdf(opts: PublishDrawingSetOptions = {}): Promise<number> {
  const snapshot = useDesignStore.getState();
  const live = snapshot.state;
  const st = filterStateByWorkscope(live, resolveActiveWorkscope(live));
  const allRooms = collectAllUniqueRooms(st);
  const logoDataUrl = opts.logoUrl ? await resolveImageToDataUrl(opts.logoUrl) : undefined;
  const revision = snapshot.revision;
  const stamp = opts.currentRevision === undefined ? drawingRevisionStamp(snapshot) : `r${opts.currentRevision}`;
  const built: Sheet[] = opts.issuedSheets ?? stampSheetsLinkedRevision(
    buildWorkingDrawingSheets(st, {
      designName: opts.designName ?? (st.designName || 'Project'),
      paper: opts.paper ?? 'A3',
      orientation: opts.orientation ?? 'landscape',
      planScale: opts.planScale ?? 50,
      revisionStamp: stamp,
      clientName: opts.clientName,
      drawnBy: opts.drawnBy,
      projectCode: opts.projectCode,
    }).map((sh) => ({
      ...sh,
      titleBlock: {
        projectName: sh.titleBlock?.projectName ?? st.designName ?? 'Project',
        ...sh.titleBlock,
        ...(logoDataUrl ? { orgLogoUrl: logoDataUrl } : {}),
      },
    })),
    revision
  );

  if (built.length === 0) {
    throw new Error('Nothing to export — add rooms with walls first.');
  }

  const rows = ruledCutlistFromState(live);

  const sheetKeys: string[] = [];
  const sheetsDoc = buildSheetsPdfDocument(built, allRooms, (sheet, first, last) => {
    for (let page = first; page <= last; page++) sheetKeys[page - 1] = sheet.issuedSheetId ?? sheet.id;
  });
  if (!sheetsDoc) throw new Error('Drawing set PDF could not be built.');

  const merged = await PDFDocument.create();
  const bookmarks = [{ name: 'Drawing register and working sheets', page: 0 }];
  const drawingPdf = await PDFDocument.load(sheetsDoc.output('arraybuffer'));
  const drawingPages = await merged.copyPages(drawingPdf, drawingPdf.getPageIndices());
  for (const p of drawingPages) merged.addPage(p);

  const panelRows = ruledCutlistFromState(live, undefined, true);
  if (panelRows.length) {
    bookmarks.push({ name: 'Panel cutting schedule', page: merged.getPageCount() });
    const panelSchedule = buildPanelCutSchedulePdf(panelRows, allRooms, 'Panel cutting schedule');
    const panelPdf = await PDFDocument.load(await panelSchedule.arrayBuffer());
    for (const page of await merged.copyPages(panelPdf, panelPdf.getPageIndices())) merged.addPage(page);
  }

  const holds = buildProductionHoldsPdf(allRooms);
  if (holds) {
    bookmarks.push({ name: 'Production holds', page: merged.getPageCount() });
    const holdsPdf = await PDFDocument.load(await holds.arrayBuffer());
    for (const page of await merged.copyPages(holdsPdf, holdsPdf.getPageIndices())) merged.addPage(page);
  }

  bookmarks.push({ name: 'Material requirements', page: merged.getPageCount() });
  const mrsBlob = await buildMaterialRequirementPdf(rows, {
    designName: opts.designName ?? st.designName ?? 'Project',
    revisionStamp: stamp,
  });
  const mrsPdf = await PDFDocument.load(await mrsBlob.arrayBuffer());
  const mrsPages = await merged.copyPages(mrsPdf, mrsPdf.getPageIndices());
  for (const p of mrsPages) merged.addPage(p);

  bookmarks.push({ name: 'Module schedule', page: merged.getPageCount() });
  const scheduleBlob = buildModuleSchedulePdf(allRooms, `${opts.designName ?? st.designName ?? 'Project'} — module schedule`);
  const schedulePdf = await PDFDocument.load(await scheduleBlob.arrayBuffer());
  const schedulePages = await merged.copyPages(schedulePdf, schedulePdf.getPageIndices());
  for (const p of schedulePages) merged.addPage(p);

  bookmarks.push({ name: 'Hardware schedule', page: merged.getPageCount() });
  const hwBlob = buildHardwareSchedulePdf(allRooms, `${opts.designName ?? st.designName ?? 'Project'} — hardware schedule`, st);
  const hwPdf = await PDFDocument.load(await hwBlob.arrayBuffer());
  const hwPages = await merged.copyPages(hwPdf, hwPdf.getPageIndices());
  for (const p of hwPages) merged.addPage(p);

  bookmarks.push({ name: 'Bill of quantities', page: merged.getPageCount() });
  const boqBlob = buildUnifiedBoqSchedulePdf(allRooms, `${opts.designName ?? st.designName ?? 'Project'} — unified BOQ`, st);
  const boqPdf = await PDFDocument.load(await boqBlob.arrayBuffer());
  const boqPages = await merged.copyPages(boqPdf, boqPdf.getPageIndices());
  for (const p of boqPages) merged.addPage(p);

  const issueId = built[0]?.issueId;
  if (issueId && (!opts.designId || !/^r[1-9]\d*$/.test(stamp))) throw new Error('Save the design before issuing drawings.');
  if (issueId) merged.setSubject(`Lamna drawing issue ${issueId} | ${opts.designId} | ${stamp}`);
  const pages = merged.getPages();
  pages.forEach((page, i) => {
    if (issueId && sheetKeys[i]) page.node.set(PDFName.of('LamnaSheet'), PDFString.of(sheetKeys[i]!));
    if (issueId || i >= drawingPages.length) {
      const identity = 'Revision ' + stamp + (issueId ? '  |  Issue ' + issueId
        : stamp === 'DRAFT' ? '  |  Draft' : '  |  Review copy');
      page.drawText(identity, { x: 15, y: 7, size: 6 });
    }
  });
  addShopBookmarks(merged, bookmarks);
  const bytes = await merged.save();
  if (issueId) {
    await designApi.put(`/designs/${opts.designId}/drawing-issues/${issueId}`, new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }), {
      params: { revision: snapshot.serverRevision }, headers: { 'Content-Type': 'application/pdf' },
    });
  }
  const safe = (opts.designName ?? 'shop-package').replace(/[^\w-]+/g, '_');
  downloadPdfBlob(new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' }), `${safe}-shop-package.pdf`);
  return merged.getPageCount();
}

export async function publishShopPackageWithToast(opts: PublishDrawingSetOptions = {}) {
  try {
    const pages = await publishShopPackagePdf(opts);
    toast.success(`Shop package PDF downloaded (${pages} pages)`);
    return pages;
  } catch (e) {
    toast.error(formatUserFacingError(e, 'Shop package export failed'));
    throw e;
  }
}
