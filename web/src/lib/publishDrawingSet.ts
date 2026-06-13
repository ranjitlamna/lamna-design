import { toast } from 'sonner';
import type { Space } from '@lamna/types';
import { buildWorkingDrawingSheets, collectAllUniqueRooms } from '@lamna/parametric';
import type { Sheet } from '@lamna/types';
import { useDesignStore } from '../stores/design.store';
import { exportSheetsToPdf } from './pdfExport';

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
  clientName?: string;
  drawnBy?: string;
  projectCode?: string;
  logoUrl?: string | null;
}

/** Build auto sheet set + download merged PDF (R7-P2.1). */
export async function publishDrawingSetPdf(opts: PublishDrawingSetOptions = {}): Promise<number> {
  const st = useDesignStore.getState().state;
  const allRooms = collectAllUniqueRooms(st);
  const logoDataUrl = opts.logoUrl ? await resolveImageToDataUrl(opts.logoUrl) : undefined;
  const built: Sheet[] = buildWorkingDrawingSheets(st, {
    designName: opts.designName ?? (st.designName || 'Project'),
    paper: opts.paper ?? 'A3',
    orientation: opts.orientation ?? 'landscape',
    planScale: opts.planScale ?? 50,
    currentRevision: opts.currentRevision ?? useDesignStore.getState().revision,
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
  }));

  if (built.length === 0) {
    throw new Error('Nothing to export — add rooms with walls first.');
  }

  exportSheetsToPdf(built, allRooms, 'drawing-set');
  return built.length;
}

export async function publishDrawingSetWithToast(opts: PublishDrawingSetOptions = {}) {
  try {
    const count = await publishDrawingSetPdf(opts);
    toast.success(`Drawing set published (${count} sheets)`);
    return count;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : 'Drawing set export failed');
    throw e;
  }
}
