import { filterStateByWorkscope, resolveActiveWorkscope, buildWorkingDrawingSheets } from '@lamna/parametric';
import type { DesignState, Sheet } from '@lamna/types';
import { stampSheetsLinkedRevision, countStaleSheets } from './sheetViewportCache';
import { newId } from './ids';

/** Org / branding tokens applied onto existing sheets without rebuilding viewports (C1). */
export interface SignOffOrgTemplate {
  coverTitle?: string;
  footer?: string;
  brandName?: string;
  orgLogoUrl?: string;
  clientName?: string;
  drawnBy?: string;
  projectCode?: string;
  approvedBy?: string;
}

export function brandingToSignOffTemplate(branding: {
  displayName?: string;
  tagline?: string;
  expiryNotice?: string;
  logoUrl?: string;
}): SignOffOrgTemplate {
  const name = branding.displayName?.trim();
  const footer = (branding.tagline ?? branding.expiryNotice)?.trim();
  return {
    brandName: name,
    coverTitle: name,
    footer: footer || undefined,
    orgLogoUrl: branding.logoUrl,
  };
}

/** Patch title-block / cover / footer. Viewports and linkedModelRevision stay. */
export function applySignOffOrgTemplate(sheets: Sheet[], template: SignOffOrgTemplate): Sheet[] {
  const projectName = template.coverTitle?.trim() || template.brandName?.trim();
  return sheets.map((s) => ({
    ...s,
    viewports: s.viewports,
    titleBlock: {
      ...s.titleBlock,
      projectName: projectName || s.titleBlock?.projectName || 'Project',
      ...(template.clientName ? { clientName: template.clientName } : {}),
      ...(template.drawnBy ? { drawnBy: template.drawnBy } : {}),
      ...(template.projectCode ? { projectCode: template.projectCode } : {}),
      ...(template.approvedBy ? { approvedBy: template.approvedBy } : {}),
      ...(template.orgLogoUrl ? { orgLogoUrl: template.orgLogoUrl } : {}),
      ...(template.footer ? { notes: template.footer } : {}),
    },
  }));
}

export function issueSignOffPackIdentity(
  sheets: Sheet[],
  revision: number,
  issueId = newId(),
  stamp = `r${revision}`
): { sheets: Sheet[]; issueId: string } {
  return {
    issueId,
    sheets: sheets.map((s) => ({
      ...s,
      issueId,
      issuedSheetId: s.id,
      linkedModelRevision: revision,
      titleBlock: {
        projectName: s.titleBlock?.projectName ?? 'Project',
        ...s.titleBlock,
        revisionStamp: stamp,
      },
    })),
  };
}

/** Pure planner for C1 — no PDF I/O. Sheets sample current DesignState and share one revision + issueId. */
export function planSignOffPack(
  state: DesignState,
  revision: number,
  existingSheets: Sheet[] = [],
  revisionStamp = `r${revision}`
): { sheets: Sheet[]; staleCount: number; revision: number; issueId: string } {
  const st = filterStateByWorkscope(state, resolveActiveWorkscope(state));
  const built = stampSheetsLinkedRevision(
    buildWorkingDrawingSheets(st, {
      designName: st.designName ?? 'Project',
      paper: 'A3',
      orientation: 'landscape',
      planScale: 50,
      revisionStamp,
    }),
    revision
  );
  const issued = issueSignOffPackIdentity(built, revision, undefined, revisionStamp);
  return {
    sheets: issued.sheets,
    staleCount: countStaleSheets(existingSheets, revision),
    revision,
    issueId: issued.issueId,
  };
}

/** Rebuild sheets from the live model without minting a new issueId (draft pack). */
export function rebuildSignOffSheets(state: DesignState, revision: number, revisionStamp = `r${revision}`): Sheet[] {
  const st = filterStateByWorkscope(state, resolveActiveWorkscope(state));
  return stampSheetsLinkedRevision(
    buildWorkingDrawingSheets(st, {
      designName: st.designName ?? 'Project',
      paper: 'A3',
      orientation: 'landscape',
      planScale: 50,
      revisionStamp,
    }),
    revision
  ).map(({ issueId: _drop, ...rest }) => rest);
}

export type SignOffOpenBanner = 'updated-from-model' | 'issued-frozen' | 'current';

/** Survives React Strict remount after a resample writes current `linkedModelRevision`. */
let stickyUpdatedFromModelRevision: number | null = null;

export function resetSignOffResampleSticky() {
  stickyUpdatedFromModelRevision = null;
}

/**
 * E5 — auto re-sample unissued packs when `linkedModelRevision` lags.
 * Sheets with `issueId` stay frozen (issued PDFs immutable).
 */
export function maybeResampleSignOffOnOpen(
  state: DesignState,
  revision: number,
  existingSheets: Sheet[] = [],
  revisionStamp = `r${revision}`
): { sheets: Sheet[]; resampled: boolean; banner: SignOffOpenBanner } {
  if (existingSheets.length === 0) {
    return { sheets: existingSheets, resampled: false, banner: 'current' };
  }
  const issued = existingSheets.some((s) => Boolean(s.issueId));
  const stale = countStaleSheets(existingSheets, revision);
  if (issued) {
    stickyUpdatedFromModelRevision = null;
    return {
      sheets: existingSheets,
      resampled: false,
      banner: stale > 0 ? 'issued-frozen' : 'current',
    };
  }
  if (stale === 0) {
    return {
      sheets: existingSheets,
      resampled: false,
      banner: stickyUpdatedFromModelRevision === revision ? 'updated-from-model' : 'current',
    };
  }
  stickyUpdatedFromModelRevision = revision;
  return {
    sheets: rebuildSignOffSheets(state, revision, revisionStamp),
    resampled: true,
    banner: 'updated-from-model',
  };
}
