import { useState, useEffect, useMemo, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { ArrowDownTrayIcon, DocumentDuplicateIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { downloadOriginalIssue, exportStoredSheets, listDrawingIssues } from '../../../lib/issuedDrawingPdf';
import { SCRAPBOOK_SYMBOL_KINDS, SCRAPBOOK_SYMBOL_LABELS, importScrapbookLibrary } from '../../../lib/scrapbookSymbols';
import { drawingRevisionStamp, countStaleSheets, isSheetStale, stampSheetsLinkedRevision } from '../../../lib/sheetViewportCache';
import { mergeRegeneratedSheets, mergeSingleRegeneratedSheet, type SheetRegenDiff } from '../../../lib/regenerateStaleSheets';
import { formatSheetDimLabel, extendSheetDimension, trimSheetDimension, sheetDimLengthMm } from '../../../lib/sheetDimension';
import { pickElevationWall, projectElevationScene, wallLen } from '../../../lib/elevationProjection';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { newId } from '../../../lib/ids';
import {
  ruledCutlistFromState,
  buildApplianceSchedule,
  buildDoorSchedule,
  buildHardwareSchedule,
  buildSchedule,
  buildScheduleCsvContent,
  buildWindowSchedule,
  buildWorkingDrawingSheets,
  collectAllUniqueRooms,
  resolveWorkscopeRooms,
  schedulePageCapacity,
  type ScheduleRequest,
  type ScheduleRow,
} from '@lamna/parametric';
import type { Sheet, SheetViewport, Space } from '@lamna/types';
import { exportSheetToPdf, exportSheetsPdfZip, exportSheetsToPdf } from '../../../lib/pdfExport';
import { useBranding } from '../../../hooks/useBranding';
import { maybeResampleSignOffOnOpen, type SignOffOpenBanner } from '../../../lib/publishSignOffPack';
import { useOptionalDesignId } from '../dock/DesignContext';
import { downloadPresentationDeckPdf } from '../../../services/presentationDeck';
import { downloadFullDesignPhotometricReport } from '../../../services/photometric-report';
import { SaveViewButton } from '../SaveViewButton';
import {
  TITLE_BLOCK_TEMPLATES,
  titleBlockFieldsFromTemplate,
} from '../../../lib/titleBlockTemplates';

const EMPTY_SHEETS: Sheet[] = [];

const SCHEDULE_CSV_KINDS: ScheduleRequest['kind'][] = [
  'door',
  'window',
  'hardware',
  'appliance',
  'furniture-order',
  'light',
  'module',
  'filler',
  'board-stock',
  'worktop',
  'unified-boq',
];

function downloadScheduleCsv(
  kind: ScheduleRequest['kind'],
  rooms: Space[],
  baseName: string,
  extraHeader?: { designId: string; clientRev: number; serverRev: number },
  stockSelections?: ScheduleRequest['stockSelections'],
  methodSettings?: ScheduleRequest['methodSettings'],
) {
  const prefix = extraHeader
    ? [
        `designId=${extraHeader.designId}`,
        `clientRevision=${extraHeader.clientRev}`,
        `serverRevision=${extraHeader.serverRev}`,
      ]
        .map((l) => `# ${l}`)
        .join('\n') + '\n'
    : '';
  const csv = prefix + buildScheduleCsvContent({ kind, rooms, stockSelections, methodSettings });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${baseName}-${kind}-schedule.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

const PAPER_SIZES_MM: Record<Sheet['paper'], [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
  'ARCH-D': [914, 610],
  'ARCH-E': [1219, 914],
};

/**
 * Sheet manager. Each sheet carries a paper size, optional title block,
 * and an array of viewports (plan / section / elevation / schedule). The
 * panel renders a tiny preview of each sheet using the same paper-mm
 * scale that the future PDF exporter will use, so designers can see the
 * page composition before generating PDFs.
 */
export function SheetsPanel() {
  const sheetsRaw = useDesignStore((s) => s.state.sheets);
  const sheets = sheetsRaw ?? EMPTY_SHEETS;
  const revision = useDesignStore((s) => s.revision);
  const designState = useDesignStore(s => s.state);
  const rooms = useMemo(() => resolveWorkscopeRooms(designState), [designState]);
  const serverRevision = useDesignStore((s) => s.serverRevision);
  const addSheet = useDesignStore((s) => s.addSheet);
  const replaceAllSheets = useDesignStore((s) => s.replaceAllSheets);
  const designId = useOptionalDesignId();
  const [showIssues, setShowIssues] = useState(false);
  const issues = useQuery({
    queryKey: ['drawing-issues', designId, sheets.find(sheet => sheet.issueId)?.issueId],
    queryFn: () => listDrawingIssues(designId!),
    enabled: showIssues && !!designId,
  });
  const exportSaved = (selection: Sheet[], filename: string) =>
    void exportStoredSheets(designId ?? undefined, selection, rooms, filename).catch(error =>
      toast.error(error instanceof Error ? error.message : 'Drawing export failed.'));
  const updateSheet = useDesignStore((s) => s.updateSheet);
  const removeSheet = useDesignStore((s) => s.removeSheet);
  const branding = useBranding();
  const [genOpen, setGenOpen] = useState(false);
  const [genPaper, setGenPaper] = useState<Sheet['paper']>('A2');
  const [genOrient, setGenOrient] = useState<Sheet['orientation']>('landscape');
  const [genScale, setGenScale] = useState(50);
  const [appendGenerated, setAppendGenerated] = useState(false);
  const defaultTemplate = TITLE_BLOCK_TEMPLATES[0]!;
  const [genTitleTemplate, setGenTitleTemplate] = useState(defaultTemplate.id);
  const [genClientName, setGenClientName] = useState(defaultTemplate.fields.clientName ?? '');
  const [genDrawnBy, setGenDrawnBy] = useState(defaultTemplate.fields.drawnBy ?? '');
  const [genProjectCode, setGenProjectCode] = useState(defaultTemplate.fields.projectCode ?? '');
  const staleCount = countStaleSheets(sheets, revision);
  const [regenPreview, setRegenPreview] = useState<Array<{ name: string; diff: SheetRegenDiff }> | null>(null);
  const [regenPreviewLoading, setRegenPreviewLoading] = useState(false);
  const [openBanner, setOpenBanner] = useState<SignOffOpenBanner>('current');

  useEffect(() => {
    const live = useDesignStore.getState();
    const r = maybeResampleSignOffOnOpen(live.state, live.revision, live.state.sheets ?? [], drawingRevisionStamp(live));
    setOpenBanner((prev) => (prev === r.banner ? prev : r.banner));
    if (r.resampled) live.replaceAllSheets(r.sheets, { bumpRevision: false });
  }, [revision]);

  const applyTitleTemplate = (templateId: string) => {
    setGenTitleTemplate(templateId);
    const fields = titleBlockFieldsFromTemplate(templateId);
    setGenClientName(fields.clientName ?? '');
    setGenDrawnBy(fields.drawnBy ?? '');
    setGenProjectCode(fields.projectCode ?? '');
  };

  const onAdd = () => {
    const id = newId('sheet');
    const num = sheets.length + 1;
    addSheet({
      id,
      name: `Sheet ${num.toString().padStart(2, '0')}`,
      paper: 'A2',
      orientation: 'landscape',
      titleBlock: { projectName: 'Project', sheetNumber: `A-${num.toString().padStart(2, '0')}` },
      viewports: [],
    });
  };

  const buildAutoSheets = async (): Promise<{ sheets: Sheet[]; allRooms: Space[] }> => {
    const snapshot = useDesignStore.getState();
    const st = snapshot.state;
    const allRooms = collectAllUniqueRooms(st);
    const logoDataUrl = await resolveImageToDataUrl(branding.data?.logoUrl);
    const built: Sheet[] = buildWorkingDrawingSheets(st, {
      designName: st.designName || 'Project',
      paper: genPaper,
      orientation: genOrient,
      planScale: genScale,
      revisionStamp: drawingRevisionStamp(snapshot),
      clientName: genClientName || st.sheets?.[0]?.titleBlock?.clientName,
      drawnBy: genDrawnBy || st.sheets?.[0]?.titleBlock?.drawnBy,
      projectCode: genProjectCode || st.sheets?.[0]?.titleBlock?.projectCode,
    }).map((sh) => ({
      ...sh,
      titleBlock: {
        projectName: sh.titleBlock?.projectName ?? st.designName ?? 'Project',
        ...sh.titleBlock,
        ...(logoDataUrl ? { orgLogoUrl: logoDataUrl } : {}),
      },
    }));
    return { sheets: built, allRooms };
  };

  const onRegenerateSingleSheet = async (sheetId: string) => {
    try {
      const { sheets: built } = await buildAutoSheets();
      const stamped = stampSheetsLinkedRevision(built, revision);
      const { next, regenerated, diff } = mergeSingleRegeneratedSheet(sheets, sheetId, stamped, revision);
      if (!regenerated) {
        toast.message('Sheet is current or could not match template');
        return;
      }
      replaceAllSheets(next);
      const detail = diff
        ? `${diff.viewportCountBefore}→${diff.viewportCountAfter} viewports`
        : 'updated';
      toast.success(`Regenerated sheet at r${revision} · ${detail}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Regenerate failed');
    }
  };

  const onRegenerateStaleSheets = async () => {
    if (staleCount === 0) {
      toast.message('Sheets match current model revision');
      return;
    }
    try {
      const { sheets: built } = await buildAutoSheets();
      const stamped = stampSheetsLinkedRevision(built, revision);
      const { next, regenerated, diffs } = mergeRegeneratedSheets(sheets, stamped, revision);
      if (regenerated === 0) {
        toast.message('Could not match stale sheets — regenerate sheet set instead');
        return;
      }
      replaceAllSheets(next);
      setRegenPreview(null);
      const vpDelta = diffs.reduce((s, d) => s + Math.abs(d.viewportCountAfter - d.viewportCountBefore), 0);
      toast.success(`Regenerated ${regenerated} stale sheet(s) at r${revision}${vpDelta ? ` · ${vpDelta} viewport change(s)` : ''}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Regenerate failed');
    }
  };

  const onPreviewStaleRegen = async () => {
    if (staleCount === 0) return;
    setRegenPreviewLoading(true);
    try {
      const { sheets: built } = await buildAutoSheets();
      const stamped = stampSheetsLinkedRevision(built, revision);
      const preview = sheets
        .filter((sh) => isSheetStale(sh, revision))
        .map((sh) => {
          const key = sh.titleBlock?.sheetNumber ?? sh.name;
          const rebuilt = stamped.find((s) => (s.titleBlock?.sheetNumber ?? s.name) === key);
          if (!rebuilt) return null;
          return {
            name: sh.name,
            diff: {
              viewportCountBefore: sh.viewports.length,
              viewportCountAfter: rebuilt.viewports.length,
              titleChanged: sh.name !== rebuilt.name,
            },
          };
        })
        .filter((x): x is { name: string; diff: SheetRegenDiff } => x != null);
      setRegenPreview(preview);
      if (preview.length === 0) toast.message('No matching templates for stale sheets');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Preview failed');
    } finally {
      setRegenPreviewLoading(false);
    }
  };

  const cloneBuiltSheetsForStore = (built: Sheet[]): Sheet[] =>
    stampSheetsLinkedRevision(
      built.map((sh) => ({
        ...sh,
        id: newId('sheet'),
        viewports: sh.viewports.map((v) => ({ ...v, id: newId('vp') })),
      })),
      revision
    );

  const onLoadSheetSetIntoProject = async () => {
    try {
      const { sheets: built } = await buildAutoSheets();
      if (built.length === 0) {
        toast.message('Nothing to load', { description: 'Add rooms with walls first.' });
        return;
      }
      const stamped = cloneBuiltSheetsForStore(built);
      replaceAllSheets(stamped, { bumpRevision: false });
      toast.success(`Loaded ${stamped.length} sheet(s) linked to r${revision}`);
      setGenOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Load failed');
    }
  };

  const onImportScrapbookFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '[]')) as unknown;
        const symbols = importScrapbookLibrary(parsed);
        if (symbols.length === 0) {
          toast.error('No valid scrapbook symbols in file');
          return;
        }
        const target = sheets.find(sheet => !sheet.issueId);
        if (!target) {
          toast.error('Add a working sheet before importing symbols.');
          return;
        }
        updateSheet(target.id, {
          symbols: [
            ...(target.symbols ?? []),
            ...symbols.map((s) => ({ ...s, id: newId('sym') })),
          ],
        });
        toast.success(`Imported ${symbols.length} scrapbook symbol(s) onto “${target.name}”`);
      } catch {
        toast.error('Invalid scrapbook JSON');
      }
    };
    reader.readAsText(file);
  };

  const onGeneratePdf = async () => {
    try {
      const { sheets: built, allRooms } = await buildAutoSheets();
      if (built.length === 0) {
        toast.message('Nothing to export', { description: 'Add rooms with walls first.' });
        return;
      }
      exportSheetsToPdf(built, allRooms, 'working-drawings');
      if (appendGenerated) {
        const stamped = cloneBuiltSheetsForStore(built);
        replaceAllSheets([...sheets, ...stamped]);
        toast.success('Sheet set generated', { description: 'PDF downloaded; sheets appended to the list.' });
      } else {
        toast.success('Sheet set downloaded');
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    }
  };

  const onGenerateZip = async () => {
    try {
      const { sheets: built, allRooms } = await buildAutoSheets();
      if (built.length === 0) {
        toast.message('Nothing to export', { description: 'Add rooms with walls first.' });
        return;
      }
      await exportSheetsPdfZip(built, allRooms, 'working-drawings');
      toast.success('ZIP downloaded', { description: 'Contains full PDF plus one PDF per building/floor tag.' });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ZIP failed');
    }
  };

  const onPhotometricFullPdf = () => {
    void (async () => {
      try {
        await downloadFullDesignPhotometricReport(useDesignStore.getState().state, 'photometric-full.pdf');
        toast.success('Photometric report downloaded', { description: 'Cover + one page per room + fixture lists.' });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Photometric export failed');
      }
    })();
  };

  const onPresentation = () => {
    try {
      if (!designId) {
        toast.error('No design id — open a saved project design.');
        return;
      }
      const ds = useDesignStore.getState();
      const rows = ruledCutlistFromState(ds.state);
      downloadPresentationDeckPdf({
        state: ds.state,
        designId,
        clientRevision: ds.revision,
        serverRevision: ds.serverRevision,
        orgName: branding.data?.displayName ?? branding.data?.productName ?? 'Organization',
        accentColor: branding.data?.accentColor,
        tagline: branding.data?.tagline,
        cutlistRows: rows,
      });
      toast.success('Presentation pack downloaded (BI-Doc2)');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Presentation export failed');
    }
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <header className="border-b border-[color:var(--border)] px-3 py-2 flex flex-wrap items-center gap-2">
        <DocumentDuplicateIcon className="size-3.5" />
        <span className="font-semibold flex-1 min-w-[4rem]">Sheets</span>
        <button
          type="button"
          onClick={onPresentation}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[color:var(--primary)] px-2.5 py-1 text-[11px] font-semibold text-[color:var(--primary-foreground)] shadow-sm hover:bg-[color:var(--primary-dim)]"
          title="One PDF from saved views + design data (presentationDeck.ts — BI-Doc2)"
        >
          Generate deck
        </button>
        <SaveViewButton />
          <button
          type="button"
          data-testid="generate-sheet-set"
          onClick={() => setGenOpen((o) => !o)}
          className="inline-flex items-center gap-1 rounded-md border border-emerald-600/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-800 hover:bg-emerald-500/20"
          title="Generate plans, elevations, sections, schedules and cabinet assembly details"
        >
          Generate sheet set
        </button>
        {sheets.length > 0 && (
          <button
            type="button"
            onClick={() => exportSaved(sheets, 'sheet-set')}
            className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            title="Export the entire sheet set as one PDF"
          >
            <ArrowDownTrayIcon className="size-3" /> Export all
          </button>
        )}
        <button
          type="button"
          onClick={onPhotometricFullPdf}
          className="inline-flex items-center gap-1 rounded-md border border-amber-600/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-900 hover:bg-amber-500/20"
          title="Lux heatmap + CRI + fixture list for every room with lights"
        >
          Photometric PDF
        </button>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
        >
          <PlusIcon className="size-3" /> New sheet
        </button>
        <label
          className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)] cursor-pointer"
          title="Import scrapbook symbols onto the first working sheet"
        >
          Import scrapbook
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            data-testid="scrapbook-import-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportScrapbookFile(f);
              e.target.value = '';
            }}
          />
        </label>
      </header>
      {designId && (
        <div className="border-b px-3 py-2">
          <button type="button" aria-expanded={showIssues} onClick={() => setShowIssues(!showIssues)}>Drawing issue history</button>
          {showIssues && (
            <div className="mt-2 space-y-1" aria-live="polite">
              {issues.isLoading && <p>Loading issued PDFs…</p>}
              {issues.isError && <button type="button" onClick={() => void issues.refetch()}>Retry loading issued PDFs</button>}
              {issues.data?.length === 0 && <p>No archived issues.</p>}
              {issues.data?.map(row => (
                <button key={row.id} type="button" data-testid={'download-issue-' + row.id}
                  className="block text-left underline" onClick={() => void downloadOriginalIssue(designId, row).catch(() => toast.error('Could not download the archived PDF.'))}>
                  Original PDF · r{row.revision} · {row.pageCount} pages · {new Date(row.issuedAt).toLocaleString()} · {row.id.slice(0, 8)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {openBanner === 'updated-from-model' && (
        <div
          className="border-b border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-[10px] text-emerald-950 dark:text-emerald-100"
          data-testid="sheets-updated-from-model"
        >
          Sheets updated from model at r{revision}
        </div>
      )}
      {openBanner === 'issued-frozen' && staleCount > 0 && (
        <div
          className="border-b border-slate-400/40 bg-slate-500/10 px-3 py-2 text-[10px]"
          data-testid="sheets-issued-frozen"
        >
          Issued pack frozen — PDFs stay at their issue id. Publish a new pack to sample r{revision}.
        </div>
      )}
      {staleCount > 0 && openBanner !== 'issued-frozen' && openBanner !== 'updated-from-model' && (
        <div
          className="flex flex-col gap-2 border-b border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-950 dark:text-amber-100"
          data-testid="sheets-stale-banner"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span>
              {staleCount} sheet{staleCount === 1 ? '' : 's'} stale — model is r{revision}
            </span>
            <button
              type="button"
              onClick={() => void onPreviewStaleRegen()}
              disabled={regenPreviewLoading}
              className="rounded border border-amber-700/40 bg-amber-500/20 px-2 py-0.5 font-medium hover:bg-amber-500/30 disabled:opacity-50"
              data-testid="preview-stale-regen"
            >
              {regenPreviewLoading ? 'Previewing…' : 'Preview changes'}
            </button>
            <button
              type="button"
              onClick={() => void onRegenerateStaleSheets()}
              className="rounded border border-amber-700/40 bg-amber-500/20 px-2 py-0.5 font-medium hover:bg-amber-500/30"
              data-testid="regenerate-stale-sheets"
            >
              Regenerate stale
            </button>
          </div>
          <p className="text-[10px] leading-snug opacity-90" data-testid="sheet-viewport-semantics">
            Sheet viewports are pinned snapshots — they do not live-link to the 3D model (unlike SketchUp LayOut).
            Regenerate after design edits so shop PDFs match r{revision}. Use &quot;Preview changes&quot; before bulk
            regen to review viewport count deltas.
          </p>
          <p
            className="text-[10px] leading-snug opacity-80 border-l-2 border-amber-600/50 pl-2"
            data-testid="sheet-live-link-callout"
          >
            Live-link guardrail: stale sheets never auto-update. Batch regen is intentional — factory PDFs stay pinned
            until you confirm.
          </p>
          {regenPreview && regenPreview.length > 0 ? (
            <ul className="list-disc pl-4 space-y-0.5" data-testid="regen-diff-preview">
              {regenPreview.map(({ name, diff }) => (
                <li key={name}>
                  {name}: {diff.viewportCountBefore}→{diff.viewportCountAfter} viewports
                  {diff.titleChanged ? ' · title may change' : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1 px-3 py-1.5 border-b border-[color:var(--border)] bg-[color:var(--muted)]/25">
        <span className="text-[10px] font-medium text-[color:var(--muted-foreground)] shrink-0">Schedules · CSV</span>
        {SCHEDULE_CSV_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() =>
              downloadScheduleCsv(k, rooms, 'design', designId ? { designId, clientRev: revision, serverRev: serverRevision } : undefined, designState.stockSelections, designState)
            }
            className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)] capitalize"
            title={`Download ${k} schedule as CSV`}
          >
            {k}
          </button>
        ))}
      </div>
      {genOpen && (
        <div className="border-b border-[color:var(--border)] px-3 py-2 space-y-2 bg-[color:var(--muted)]/30">
          <div className="text-[10px] text-[color:var(--muted-foreground)]">
            Plans, elevations, sections, schedules and cabinet assembly details are included. The title block uses the logo
            from Share branding when available.
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <label className="flex items-center gap-1 text-[10px]">
              Template
              <select
                value={genTitleTemplate}
                onChange={(e) => applyTitleTemplate(e.target.value)}
                className="ws-input h-6 text-[10px]"
                data-testid="sheet-title-template"
              >
                {TITLE_BLOCK_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <input
              value={genClientName}
              onChange={(e) => setGenClientName(e.target.value)}
              placeholder="Client"
              className="ws-input h-6 text-[10px] w-28"
            />
            <input
              value={genDrawnBy}
              onChange={(e) => setGenDrawnBy(e.target.value)}
              placeholder="Drawn by"
              className="ws-input h-6 text-[10px] w-28"
            />
            <input
              value={genProjectCode}
              onChange={(e) => setGenProjectCode(e.target.value)}
              placeholder="Project code"
              className="ws-input h-6 text-[10px] w-24 font-mono"
            />
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={genPaper}
              onChange={(e) => setGenPaper(e.target.value as Sheet['paper'])}
              className="ws-input h-6 text-[10px]"
            >
              {Object.keys(PAPER_SIZES_MM).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={genOrient}
              onChange={(e) => setGenOrient(e.target.value as Sheet['orientation'])}
              className="ws-input h-6 text-[10px]"
            >
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
            <label className="flex items-center gap-1 text-[10px]">
              Scale 1:
              <input
                type="number"
                min={1}
                max={5000}
                value={genScale}
                onChange={(e) => setGenScale(Number(e.target.value) || 50)}
                className="ws-input h-6 w-14 text-[10px]"
              />
            </label>
            <label className="flex items-center gap-1 text-[10px] cursor-pointer">
              <input
                type="checkbox"
                checked={appendGenerated}
                onChange={(e) => setAppendGenerated(e.target.checked)}
              />
              Append sheets to list
            </label>
          </div>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => void onLoadSheetSetIntoProject()}
              className="rounded-md border border-emerald-700/40 bg-emerald-600/10 px-2 py-1 text-[10px] font-medium text-emerald-900 hover:bg-emerald-600/20 dark:text-emerald-100"
              data-testid="load-sheet-set-into-project"
            >
              Load into project
            </button>
            <button
              type="button"
              onClick={() => void onGeneratePdf()}
              className="rounded-md bg-emerald-600 text-white px-2 py-1 text-[10px] hover:bg-emerald-700"
            >
              Download combined PDF
            </button>
            <button
              type="button"
              onClick={() => void onGenerateZip()}
              className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
            >
              Download ZIP (all + per floor)
            </button>
          </div>
        </div>
      )}
      {sheets.length === 0 ? (
        <p className="p-3 text-[10px] text-[color:var(--muted-foreground)]">
          No sheets yet. Sheets compose plans, sections and schedules into
          PDF-ready pages with a title block.
        </p>
      ) : (
        <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
          {sheets.map((sh) => sh.issueId ? (
            <li key={sh.id} className="flex items-center justify-between gap-2 p-3">
              <span>{sh.titleBlock?.sheetNumber} · {sh.name} · {sh.titleBlock?.revisionStamp}</span>
              <button title="Export this sheet as PDF" type="button" onClick={() => exportSaved([sh], sh.name)}>
                <ArrowDownTrayIcon className="size-3.5" />
              </button>
            </li>
          ) : (
            <SheetRow
              key={sh.id}
              sheet={sh}
              rooms={rooms}
              currentRevision={revision}
              onUpdate={(patch) => updateSheet(sh.id, patch)}
              onRemove={() => removeSheet(sh.id)}
              onRegenerateSingle={() => onRegenerateSingleSheet(sh.id)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function SheetRow({
  sheet,
  rooms,
  currentRevision,
  onUpdate,
  onRemove,
  onRegenerateSingle,
}: {
  sheet: Sheet;
  rooms: import('@lamna/types').Space[];
  currentRevision: number;
  onUpdate: (patch: Partial<Sheet>) => void;
  onRemove: () => void;
  onRegenerateSingle: () => void;
}) {
  const [w, h] = PAPER_SIZES_MM[sheet.paper];
  const [pw, ph] = sheet.orientation === 'landscape' ? [w, h] : [h, w];
  const previewScale = 0.18;
  const [dimAnchor, setDimAnchor] = useState<{ x: number; y: number } | null>(null);
  const [dimPlaceActive, setDimPlaceActive] = useState(false);
  const [selectedDimId, setSelectedDimId] = useState<string | null>(null);
  const dimSymbols = (sheet.symbols ?? []).filter((s) => s.kind === 'dim-leader');
  const addViewport = (vp: SheetViewport) =>
    onUpdate({ viewports: [...sheet.viewports, vp] });
  const addSymbol = (kind: NonNullable<Sheet['symbols']>[number]['kind']) =>
    onUpdate({
      symbols: [
        ...(sheet.symbols ?? []),
        { id: newId('sym'), kind, x: pw * 0.08, y: ph * 0.12, rotationDeg: 0, scale: 1 },
      ],
    });
  const placeSheetDimension = (sheetX: number, sheetY: number) => {
    if (!dimAnchor) {
      setDimAnchor({ x: sheetX, y: sheetY });
      return;
    }
    const len = sheetDimLengthMm(dimAnchor.x, dimAnchor.y, sheetX, sheetY);
    if (len < 20) {
      setDimAnchor(null);
      return;
    }
    onUpdate({
      symbols: [
        ...(sheet.symbols ?? []),
        {
          id: newId('sym'),
          kind: 'dim-leader',
          x: dimAnchor.x,
          y: dimAnchor.y,
          endX: sheetX,
          endY: sheetY,
          labelMm: Math.round(len),
          rotationDeg: 0,
          scale: 1,
        },
      ],
    });
    setDimAnchor(null);
    setDimPlaceActive(false);
    toast.success(`Dimension ${formatSheetDimLabel(len)} placed`);
  };
  const patchDimSymbol = (id: string, patch: Partial<NonNullable<Sheet['symbols']>[number]>) => {
    onUpdate({
      symbols: (sheet.symbols ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };
  return (
    <li className="p-3 space-y-2">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={sheet.name}
          onChange={(e) => onUpdate({ name: e.target.value })}
          className="ws-input h-6 text-[11px] flex-1"
        />
        <RevisionBadge sheet={sheet} />
        {isSheetStale(sheet, currentRevision) ? (
          <>
            <span
              className="inline-flex items-center rounded border border-amber-600/50 bg-amber-500/15 px-1.5 h-5 text-[9px] font-medium text-amber-900 dark:text-amber-100"
              data-testid="sheet-stale-badge"
              title={`Linked r${sheet.linkedModelRevision ?? '?'} · model r${currentRevision}`}
            >
              Stale
            </span>
            <button
              type="button"
              onClick={onRegenerateSingle}
              className="rounded border border-amber-600/40 px-1.5 h-5 text-[9px] font-medium text-amber-900 hover:bg-amber-50 dark:text-amber-100"
              data-testid="regenerate-single-sheet"
            >
              Regen
            </button>
          </>
        ) : null}
        <select
          value={sheet.paper}
          onChange={(e) => onUpdate({ paper: e.target.value as Sheet['paper'] })}
          className="ws-input h-6 text-[10px]"
        >
          {Object.keys(PAPER_SIZES_MM).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={sheet.orientation}
          onChange={(e) => onUpdate({ orientation: e.target.value as Sheet['orientation'] })}
          className="ws-input h-6 text-[10px]"
        >
          <option value="landscape">L</option>
          <option value="portrait">P</option>
        </select>
        <button
          type="button"
          onClick={() => exportSheetToPdf(sheet, rooms)}
          className="text-[color:var(--muted-foreground)] hover:text-emerald-600"
          title="Export this sheet as PDF"
        >
          <ArrowDownTrayIcon className="size-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="text-[color:var(--muted-foreground)] hover:text-red-600"
        >
          <TrashIcon className="size-3.5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1" data-testid="sheet-symbol-palette">
        {SCRAPBOOK_SYMBOL_KINDS.map((kind) => (
          <button
            key={kind}
            type="button"
            title={SCRAPBOOK_SYMBOL_LABELS[kind]}
            onClick={() => addSymbol(kind)}
            className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[9px] hover:bg-[color:var(--muted)]"
          >
            + {kind.replace('-', ' ')}
          </button>
        ))}
        {(sheet.symbols?.length ?? 0) > 0 ? (
          <span className="text-[9px] text-[color:var(--muted-foreground)] self-center">
            {sheet.symbols!.length} symbol(s)
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1 items-center">
        <button
          type="button"
          data-testid="sheet-add-dimension"
          onClick={() => {
            if (dimPlaceActive) {
              setDimPlaceActive(false);
              setDimAnchor(null);
            } else {
              setDimPlaceActive(true);
              setDimAnchor(null);
            }
          }}
          className={`rounded border px-1.5 py-0.5 text-[9px] hover:bg-[color:var(--muted)] ${
            dimPlaceActive ? 'border-blue-600 bg-blue-50 text-blue-900' : 'border-[color:var(--border)]'
          }`}
          title="Click two points on the sheet preview to place a dimension line"
        >
          {dimAnchor ? 'Click end point…' : dimPlaceActive ? 'Placing dimension…' : '+ dimension line'}
        </button>
        {dimPlaceActive ? (
          <button
            type="button"
            onClick={() => {
              setDimPlaceActive(false);
              setDimAnchor(null);
            }}
            className="text-[9px] text-[color:var(--muted-foreground)] underline"
          >
            Cancel
          </button>
        ) : null}
        {dimSymbols.length > 0 ? (
          <div className="flex flex-wrap gap-1 items-center w-full" data-testid="sheet-dim-tools">
            <select
              value={selectedDimId ?? ''}
              onChange={(e) => setSelectedDimId(e.target.value || null)}
              className="ws-input h-6 text-[9px] max-w-[120px]"
            >
              <option value="">Select dim…</option>
              {dimSymbols.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatSheetDimLabel(s.labelMm ?? sheetDimLengthMm(s.x, s.y, s.endX, s.endY))}
                </option>
              ))}
            </select>
            {selectedDimId ? (
              <>
                <button
                  type="button"
                  data-testid="sheet-dim-extend"
                  onClick={() => {
                    const sym = dimSymbols.find((s) => s.id === selectedDimId);
                    if (!sym) return;
                    patchDimSymbol(selectedDimId, extendSheetDimension(sym, 100));
                  }}
                  className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[9px] hover:bg-[color:var(--muted)]"
                  title="Extend dimension by 100 mm"
                >
                  Extend +100
                </button>
                <button
                  type="button"
                  data-testid="sheet-dim-trim"
                  onClick={() => {
                    const sym = dimSymbols.find((s) => s.id === selectedDimId);
                    if (!sym) return;
                    const len = sym.labelMm ?? sheetDimLengthMm(sym.x, sym.y, sym.endX, sym.endY);
                    patchDimSymbol(selectedDimId, trimSheetDimension(sym, Math.max(20, len - 100)));
                  }}
                  className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[9px] hover:bg-[color:var(--muted)]"
                  title="Trim dimension by 100 mm"
                >
                  Trim −100
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="flex items-start gap-2">
        <div
          className={`relative border border-[color:var(--border)] bg-white shrink-0 ${dimPlaceActive ? 'cursor-crosshair ring-1 ring-blue-400' : ''}`}
          style={{ width: pw * previewScale, height: ph * previewScale }}
          data-testid="sheet-preview-canvas"
          onClick={(e) => {
            if (!dimPlaceActive) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const sheetX = (e.clientX - rect.left) / previewScale;
            const sheetY = (e.clientY - rect.top) / previewScale;
            placeSheetDimension(sheetX, sheetY);
          }}
        >
          {sheet.viewports.map((v) => {
            const room =
              (v.kind === 'plan' || v.kind === 'elevation' || v.kind === 'section') && v.sourceId
                ? rooms.find((r) => r.id === v.sourceId)
                : undefined;
            return (
              <div
                key={v.id}
                className="absolute border border-emerald-500/60 bg-emerald-50/40 text-[8px] flex items-center justify-center text-emerald-800 overflow-hidden"
                style={{
                  left: v.position.x * previewScale,
                  top: v.position.y * previewScale,
                  width: v.width * previewScale,
                  height: v.height * previewScale,
                }}
              >
                {room && v.kind === 'plan' ? (
                  <PlanThumb room={room} />
                ) : room && v.kind === 'elevation' ? (
                  <ElevationThumb room={room} wallId={v.wallId} />
                ) : room && v.kind === 'section' ? (
                  <SectionThumb room={room} sectionPlaneId={v.sectionPlaneId} />
                ) : (
                  <span className="px-0.5 truncate">{v.title ?? v.kind}</span>
                )}
              </div>
            );
          })}
          {(sheet.symbols ?? []).map((sym) => (
            <DraggableSheetSymbol
              key={sym.id}
              symbol={sym}
              previewScale={previewScale}
              onMove={(x, y) =>
                onUpdate({
                  symbols: (sheet.symbols ?? []).map((s) =>
                    s.id === sym.id
                      ? {
                          ...s,
                          x,
                          y,
                          ...(s.endX != null && s.endY != null
                            ? {
                                endX: x + (s.endX - s.x),
                                endY: y + (s.endY - s.y),
                                labelMm: Math.round(
                                  sheetDimLengthMm(x, y, x + (s.endX - s.x), y + (s.endY - s.y))
                                ),
                              }
                            : {}),
                        }
                      : s
                  ),
                })
              }
            />
          ))}
          {dimAnchor ? (
            <div
              className="absolute z-20 size-2 rounded-full bg-blue-600 border border-white pointer-events-none"
              style={{ left: dimAnchor.x * previewScale - 4, top: dimAnchor.y * previewScale - 4 }}
            />
          ) : null}
          <svg
            className="absolute inset-0 pointer-events-none z-[5]"
            width={pw * previewScale}
            height={ph * previewScale}
            viewBox={`0 0 ${pw} ${ph}`}
          >
            {(sheet.symbols ?? [])
              .filter((s) => s.kind === 'dim-leader' && s.endX != null && s.endY != null)
              .map((s) => (
                <g key={`dim-${s.id}`}>
                  <line x1={s.x} y1={s.y} x2={s.endX!} y2={s.endY!} stroke="#2563eb" strokeWidth={1.2} />
                  <text
                    x={(s.x + s.endX!) / 2}
                    y={(s.y + s.endY!) / 2 - 4}
                    fontSize={8}
                    fill="#1e3a8a"
                    textAnchor="middle"
                  >
                    {formatSheetDimLabel(s.labelMm ?? sheetDimLengthMm(s.x, s.y, s.endX, s.endY))}
                  </text>
                </g>
              ))}
          </svg>
          <div className="absolute right-0 bottom-0 left-0 border-t border-[color:var(--border)] bg-[color:var(--muted)]/60 px-1 text-[8px] flex items-center justify-between" style={{ height: 14 }}>
            <span className="truncate">{sheet.titleBlock?.projectName ?? '—'}</span>
            <span className="font-mono">{sheet.titleBlock?.sheetNumber ?? ''}</span>
          </div>
        </div>
        <div className="flex-1 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
            Add viewport
          </div>
          <div className="flex flex-wrap gap-1">
            {(['plan', 'section', 'elevation', 'perspective'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() =>
                  addViewport({
                    id: newId('vp'),
                    kind: k,
                    sourceId: rooms[0]?.id,
                    position: { x: 20, y: 20 },
                    width: pw / 2 - 30,
                    height: ph / 2 - 30,
                    scale: 50,
                    title: `${k.toUpperCase()} 1:50`,
                  })
                }
                className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
              >
                + {k}
              </button>
            ))}
            {(
              [
                'door',
                'window',
                'opening-setout',
                'light',
                'module',
                'finish',
                'filler',
                'worktop',
                'hardware',
                'appliance',
                'furniture-order',
                'boq',
                'unified-boq',
              ] as const
            ).map((k) => (
              <button
                key={`sched-${k}`}
                type="button"
                onClick={() =>
                  addViewport({
                    id: newId('vp'),
                    kind: 'schedule',
                    scheduleKind: k,
                    position: { x: pw / 2, y: 20 },
                    width: pw / 2 - 30,
                    height: ph / 2 - 30,
                    scale: 1,
                    title: `${k} schedule`,
                  })
                }
                className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
                data-testid={`add-${k}-schedule`}
              >
                + {k} schedule
              </button>
            ))}
          </div>
          {sheet.viewports.length > 0 && (
            <div className="text-[10px] text-[color:var(--muted-foreground)]">
              {sheet.viewports.length} viewport{sheet.viewports.length === 1 ? '' : 's'}
            </div>
          )}
          {sheet.viewports.some((v) => v.kind === 'schedule') && (
            <SchedulePreview rooms={rooms} sheet={sheet} />
          )}
          <ViewportEditor sheet={sheet} rooms={rooms} onUpdate={onUpdate} />
          <TitleBlockEditor sheet={sheet} onUpdate={onUpdate} />
          <RevisionsEditor sheet={sheet} onUpdate={onUpdate} />
        </div>
      </div>
    </li>
  );
}

/**
 * Tiny SVG thumbnail of a plan-view viewport. Traces walls + module
 * footprints fitted to the available box. Mirrors what
 * `pdfExport.drawPlanViewport` paints so the on-screen preview matches
 * the exported PDF.
 */
function PlanThumb({ room }: { room: Space }) {
  if (room.walls.length === 0) {
    return <span className="px-0.5 truncate">plan: empty</span>;
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const wall of room.walls) {
    for (const p of [wall.start, wall.end]) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  for (const m of room.modules) {
    if (m.x < minX) minX = m.x;
    if (m.y < minY) minY = m.y;
    if (m.x + m.width > maxX) maxX = m.x + m.width;
    if (m.y + m.depth > maxY) maxY = m.y + m.depth;
  }
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  return (
    <svg
      viewBox={`${minX} ${minY} ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      className="w-full h-full"
    >
      {room.modules.map((m) => (
        <rect
          key={m.id}
          x={m.x}
          y={m.y}
          width={m.width}
          height={m.depth}
          fill="rgba(16,185,129,0.08)"
          stroke="rgba(16,185,129,0.45)"
          strokeWidth={Math.max(w, h) / 200}
        />
      ))}
      {room.walls.map((wall, i) => (
        <line
          key={`w${i}`}
          x1={wall.start.x}
          y1={wall.start.y}
          x2={wall.end.x}
          y2={wall.end.y}
          stroke="#1f2937"
          strokeWidth={Math.max(w, h) / 80}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

/** SVG elevation: solids + openings + jaali + auto-dim chains (matches PDF). */
function ElevationThumb({ room, wallId }: { room: Space; wallId?: string }) {
  if (room.walls.length === 0) return <span className="px-0.5 truncate">elev: empty</span>;
  const wall = pickElevationWall(room, wallId);
  if (!wall) return <span className="px-0.5 truncate">Elevation wall missing</span>;
  const wallL = wallLen(wall);
  const wallH = wall.height || 2700;
  const { features, dims } = projectElevationScene(room, wall);
  const stroke = Math.max(wallL, wallH) / 200;
  const padL = 480;
  const padB = 480;
  const padR = 160;
  const padT = 40;
  return (
    <svg
      viewBox={`${-padL} ${-padT} ${wallL + padL + padR} ${wallH + padT + padB}`}
      preserveAspectRatio="xMidYMid meet"
      className="w-full h-full"
      data-testid="elevation-thumb"
    >
      <rect x={0} y={0} width={wallL} height={wallH} fill="rgba(255,255,255,0.6)" stroke="#1f2937" strokeWidth={Math.max(wallL, wallH) / 80} />
       {features.map((f, i) => f.path ? (
        <path key={i} data-kind={f.kind} fill="none"
          stroke={f.kind === 'inlay' ? '#005a57' : '#414141'} strokeWidth={f.strokeMm ?? stroke}
          d={f.path.map(([u,z], j) => (j ? 'L' : 'M') + u + ' ' + (wallH - z)).join(' ') + (f.kind === 'inlay' ? ' Z' : '')} />
      ) : (
        <rect
          key={`${f.kind}-${f.moduleId ?? f.name}-${i}`}
          data-kind={f.kind}
          data-role={f.role}
          x={f.x}
          y={wallH - (f.z + f.h)}
          width={Math.max(f.w, 1)}
          height={Math.max(f.h, 1)}
          fill={f.fill ?? 'rgba(226,232,240,0.9)'}
          stroke="#1f2937"
          strokeWidth={stroke}
        />
      ))}
      {dims.map((d, i) =>
        d.axis === 'x' ? (
          <g key={`dx-${i}`} data-elev-dim={d.kind}>
            <line x1={d.start} y1={wallH - d.at} x2={d.end} y2={wallH - d.at} stroke="#4b5563" strokeWidth={stroke} />
          </g>
        ) : (
          <g key={`dz-${i}`} data-elev-dim={d.kind}>
            <line x1={d.at} y1={wallH - d.start} x2={d.at} y2={wallH - d.end} stroke="#4b5563" strokeWidth={stroke} />
          </g>
        )
      )}
    </svg>
  );
}

function DraggableSheetSymbol({
  symbol,
  previewScale,
  onMove,
}: {
  symbol: NonNullable<Sheet['symbols']>[number];
  previewScale: number;
  onMove: (x: number, y: number) => void;
}) {
  const step = 5;
  const onPointerDown = (e: ReactPointerEvent) => {
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    target.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = symbol.x;
    const origY = symbol.y;
    const onMoveEvt = (ev: PointerEvent) => {
      onMove(origX + (ev.clientX - startX) / previewScale, origY + (ev.clientY - startY) / previewScale);
    };
    const onUp = (ev: PointerEvent) => {
      target.releasePointerCapture(ev.pointerId);
      window.removeEventListener('pointermove', onMoveEvt);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMoveEvt);
    window.addEventListener('pointerup', onUp);
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    onMove(symbol.x + d[0]!, symbol.y + d[1]!);
  };
  return (
    <div
      role="img"
      tabIndex={0}
      aria-label={`${symbol.kind} annotation — drag or arrow keys to move`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="absolute z-10 cursor-move rounded border border-blue-500/60 bg-blue-50/80 text-[7px] px-0.5 select-none touch-none focus:outline focus:outline-2 focus:outline-blue-500"
      style={{
        left: symbol.x * previewScale,
        top: symbol.y * previewScale,
        transform: `rotate(${symbol.rotationDeg ?? 0}deg) scale(${symbol.scale ?? 1})`,
      }}
      data-testid={`sheet-symbol-${symbol.kind}`}
      data-sheet-symbol
    >
      {symbol.kind.replace('-', ' ')}
    </div>
  );
}

/** SVG section: schematic floor + ceiling + wall slices. */
function SectionThumb({ room, sectionPlaneId }: { room: Space; sectionPlaneId?: string }) {
  if (room.walls.length === 0) return <span className="px-0.5 truncate">sec: empty</span>;
  const plane = sectionPlaneId ? room.sectionPlanes?.find((sp) => sp.id === sectionPlaneId) : undefined;
  let minX = Infinity, maxX = -Infinity;
  if (plane) {
    minX = Math.min(plane.start.x, plane.end.x);
    maxX = Math.max(plane.start.x, plane.end.x);
  } else {
    for (const wall of room.walls) for (const p of [wall.start, wall.end]) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
    }
  }
  const span = Math.max(1, maxX - minX);
  const wallH = Math.max(...room.walls.map((w) => w.height), 2700);
  return (
    <svg viewBox={`0 0 ${span} ${wallH}`} preserveAspectRatio="xMidYMid meet" className="w-full h-full">
      <line x1={0} y1={wallH} x2={span} y2={wallH} stroke="#1f2937" strokeWidth={Math.max(span, wallH) / 100} />
      <line x1={0} y1={0} x2={span} y2={0} stroke="#1f2937" strokeWidth={Math.max(span, wallH) / 100} />
      {room.walls.map((w, i) => {
        const wxs = Math.min(w.start.x, w.end.x);
        const wxe = Math.max(w.start.x, w.end.x);
        const widthMm = Math.max(w.thickness, wxe - wxs);
        return <rect key={i} x={wxs - minX} y={wallH - w.height} width={widthMm} height={w.height} fill="#dcdcdc" stroke="#1f2937" strokeWidth={Math.max(span, wallH) / 200} />;
      })}
    </svg>
  );
}

/**
 * Compact title-block editor surfaced inline with each sheet row. The
 * project name + sheet number land in the bottom strip preview as soon
 * as the user types, so designers can iterate the cover sheet without
 * leaving the panel. We persist via the sheet's `titleBlock` patch and
 * default missing fields to empty strings to keep zod happy.
 */
/**
 * Compact revision badge for a sheet header. Shows the latest revision
 * number and a colour-coded pill describing how fresh the revision is:
 *  - emerald: revised in the last 7 days
 *  - amber: 7–30 days old
 *  - slate: older than 30 days
 *  - hidden: sheet has no revisions yet
 *
 * The first revision shows a dotted "new" border so reviewers can see
 * which sheets have been issued at least once.
 */
function RevisionBadge({ sheet }: { sheet: Sheet }) {
  const revisions = sheet.revisions ?? [];
  if (revisions.length === 0) return null;
  const latest = revisions[revisions.length - 1]!;
  const ageDays = (() => {
    const t = Date.parse(latest.date);
    if (Number.isNaN(t)) return Infinity;
    return (Date.now() - t) / 86_400_000;
  })();
  const tone =
    ageDays <= 7
      ? 'border-emerald-500 text-emerald-700 bg-emerald-50'
      : ageDays <= 30
        ? 'border-amber-500 text-amber-700 bg-amber-50'
        : 'border-slate-400 text-slate-600 bg-slate-50';
  const dotted = revisions.length === 1 ? 'border-dashed' : '';
  return (
    <span
      title={`Rev ${latest.number} · ${latest.date}\n${latest.description}`}
      className={`inline-flex items-center gap-0.5 rounded border px-1.5 h-5 text-[10px] font-mono ${tone} ${dotted}`}
    >
      Δ Rev {latest.number}
    </span>
  );
}

/**
 * Per-viewport editor row. For elevation viewports we expose a wall
 * picker so the designer can pin the cut to a specific wall id; for
 * section viewports we expose the room's section planes. The exporter
 * (and the SVG thumbnail) reads these ids to drive the projection.
 */
function ViewportEditor({
  sheet,
  rooms,
  onUpdate,
}: {
  sheet: Sheet;
  rooms: Space[];
  onUpdate: (patch: Partial<Sheet>) => void;
}) {
  const [open, setOpen] = useState(false);
  const targets = sheet.viewports.filter((v) => v.kind === 'elevation' || v.kind === 'section');
  if (targets.length === 0) return null;
  const updateVp = (id: string, patch: Partial<SheetViewport>) =>
    onUpdate({ viewports: sheet.viewports.map((v) => (v.id === id ? { ...v, ...patch } : v)) });
  return (
    <div className="border-t border-[color:var(--border)] pt-1 mt-1">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="w-full text-left text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]"
      >
        Viewports {open ? '−' : '+'}
      </button>
      {open && (
        <div className="space-y-1 mt-1">
          {targets.map((v) => {
            const room = rooms.find((r) => r.id === v.sourceId);
            return (
              <div key={v.id} className="grid grid-cols-[44px_1fr_1fr] items-center gap-1 text-[10px]">
                <span className="uppercase tracking-wider text-[color:var(--muted-foreground)]">{v.kind.slice(0, 4)}</span>
                <select
                  value={v.sourceId ?? ''}
                  onChange={(e) => updateVp(v.id, { sourceId: e.target.value || undefined })}
                  className="ws-input h-6 text-[10px]"
                >
                  <option value="">— room —</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                {v.kind === 'elevation' ? (
                  <select
                    value={v.wallId ?? ''}
                    onChange={(e) => updateVp(v.id, { wallId: e.target.value || undefined })}
                    className="ws-input h-6 text-[10px]"
                    disabled={!room}
                  >
                    <option value="">longest wall</option>
                    {(room?.walls ?? []).map((w, i) => (
                      <option key={w.id} value={w.id}>
                        Wall {i + 1} ({Math.round(Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y))}mm)
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={v.sectionPlaneId ?? ''}
                    onChange={(e) => updateVp(v.id, { sectionPlaneId: e.target.value || undefined })}
                    className="ws-input h-6 text-[10px]"
                    disabled={!room}
                  >
                    <option value="">room AABB</option>
                    {(room?.sectionPlanes ?? []).map((sp, i) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.label ?? `Section ${i + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Revision history editor. Shows the chronological list of revisions and
 * lets the user push a new one (number/date/description). Revisions
 * surface in the title block of every printed sheet so reviewers can
 * trace what changed between issues.
 */
function RevisionsEditor({
  sheet,
  onUpdate,
}: {
  sheet: Sheet;
  onUpdate: (patch: Partial<Sheet>) => void;
}) {
  const [open, setOpen] = useState(false);
  const revisions = sheet.revisions ?? [];
  const setRevisions = (next: NonNullable<Sheet['revisions']>) => onUpdate({ revisions: next });
  const today = () => new Date().toISOString().slice(0, 10);
  const addRevision = () => {
    const number = String(revisions.length + 1).padStart(2, '0');
    setRevisions([
      ...revisions,
      { id: newId('rev'), number, date: today(), description: 'Issued for review' },
    ]);
  };
  return (
    <div className="border-t border-[color:var(--border)] pt-1 mt-1">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="w-full text-left text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] flex items-center justify-between"
      >
        <span>Revisions ({revisions.length}) {open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="space-y-1 mt-1">
          {revisions.map((r, i) => (
            <div key={r.id} className="grid grid-cols-[40px_70px_1fr_24px] gap-1 items-center">
              <input
                value={r.number}
                onChange={(e) =>
                  setRevisions(revisions.map((x, j) => (j === i ? { ...x, number: e.target.value } : x)))
                }
                className="ws-input h-6 text-[10px] font-mono"
              />
              <input
                value={r.date}
                onChange={(e) =>
                  setRevisions(revisions.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))
                }
                className="ws-input h-6 text-[10px] font-mono"
              />
              <input
                value={r.description}
                onChange={(e) =>
                  setRevisions(revisions.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))
                }
                className="ws-input h-6 text-[10px]"
              />
              <button
                type="button"
                onClick={() => setRevisions(revisions.filter((_, j) => j !== i))}
                className="text-red-600 hover:bg-red-500/10 rounded p-0.5"
                title="Remove revision"
              >
                <TrashIcon className="size-3" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={addRevision}
            className="w-full rounded border border-dashed border-[color:var(--border)] py-1 text-[10px] hover:bg-[color:var(--muted)] flex items-center justify-center gap-1"
          >
            <PlusIcon className="size-3" /> Add revision
          </button>
        </div>
      )}
    </div>
  );
}

function TitleBlockEditor({
  sheet,
  onUpdate,
}: {
  sheet: Sheet;
  onUpdate: (patch: Partial<Sheet>) => void;
}) {
  const tb = sheet.titleBlock ?? { projectName: 'Project', sheetNumber: 'A-01' };
  const set = (patch: Partial<NonNullable<Sheet['titleBlock']>>) =>
    onUpdate({ titleBlock: { ...tb, ...patch } });
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-[color:var(--border)] pt-1 mt-1">
      <button
        type="button"
        onClick={() => setOpen((x) => !x)}
        className="w-full text-left text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]"
      >
        Title block {open ? '−' : '+'}
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-1 mt-1">
          <input
            value={tb.projectName ?? ''}
            placeholder="Project"
            onChange={(e) => set({ projectName: e.target.value })}
            className="ws-input h-6 text-[10px] col-span-2"
          />
          <input
            value={tb.sheetNumber ?? ''}
            placeholder="Sheet #"
            onChange={(e) => set({ sheetNumber: e.target.value })}
            className="ws-input h-6 text-[10px] font-mono"
          />
          <input
            value={tb.projectCode ?? ''}
            placeholder="Project code"
            onChange={(e) => set({ projectCode: e.target.value })}
            className="ws-input h-6 text-[10px] font-mono"
          />
          <input
            value={tb.scale ?? ''}
            placeholder="Scale"
            onChange={(e) => set({ scale: e.target.value })}
            className="ws-input h-6 text-[10px] font-mono"
          />
          <input
            value={tb.drawnBy ?? ''}
            placeholder="Drawn by"
            onChange={(e) => set({ drawnBy: e.target.value })}
            className="ws-input h-6 text-[10px]"
          />
          <input
            value={tb.approvedBy ?? ''}
            placeholder="Approved by"
            onChange={(e) => set({ approvedBy: e.target.value })}
            className="ws-input h-6 text-[10px]"
          />
          <input
            value={tb.clientName ?? ''}
            placeholder="Client"
            onChange={(e) => set({ clientName: e.target.value })}
            className="ws-input h-6 text-[10px] col-span-2"
          />
          <input
            value={tb.date ?? ''}
            placeholder="YYYY-MM-DD"
            onChange={(e) => set({ date: e.target.value })}
            className="ws-input h-6 text-[10px] font-mono col-span-2"
          />
          <textarea
            value={tb.notes ?? ''}
            placeholder="Notes"
            rows={2}
            onChange={(e) => set({ notes: e.target.value })}
            className="ws-input text-[10px] col-span-2"
          />
        </div>
      )}
    </div>
  );
}

function SchedulePreview({
  rooms,
  sheet,
}: {
  rooms: import('@lamna/types').Space[];
  sheet: Sheet;
}) {
  const select = useWorkspaceStore((s) => s.select);
  const selectRoom = useDesignStore((s) => s.selectRoom);
  const scheduleVps = sheet.viewports.filter((v) => v.kind === 'schedule');
  return (
    <div className="space-y-1">
      {scheduleVps.map((vp) => {
        const sk = vp.scheduleKind;
        if (!sk) {
          return (
            <div key={vp.id} className="rounded border border-[color:var(--border)] p-1 text-[10px] text-[color:var(--muted-foreground)]">
              {vp.title ?? 'Schedule'}
            </div>
          );
        }
        const selectedRooms = vp.scheduleRoomIds ? rooms.filter(room => vp.scheduleRoomIds!.includes(room.id)) : rooms;
        const start = vp.scheduleRowOffset ?? 0;
        const end = vp.scheduleRowOffset === undefined ? undefined : start + schedulePageCapacity(vp.height);
        const rows: ScheduleRow[] = buildSchedule({
          kind: sk as ScheduleRequest['kind'],
          rooms: selectedRooms,
          stockSelections: vp.scheduleStockSelections, methodSettings: vp.scheduleMethodSettings,
        }).slice(start, end);
        const tagCell = (tag: string, onClick?: () => void) =>
          onClick ? (
            <button
              type="button"
              className="text-left text-emerald-700 hover:underline font-mono"
              onClick={onClick}
              title="Reveal in inspector"
            >
              {tag}
            </button>
          ) : (
            <span className="font-mono">{tag}</span>
          );
        if (sk === 'hardware') {
          const hwRows = buildHardwareSchedule(selectedRooms, vp.scheduleMethodSettings, 'assembly').slice(start, end);
          return (
            <div key={vp.id} className="rounded border border-[color:var(--border)] p-1">
              <div className="text-[10px] font-semibold mb-0.5">{vp.title}</div>
              <div data-testid="sheet-hardware-schedule">
                {hwRows.length === 0 ? (
                  <div className="text-[10px] text-[color:var(--muted-foreground)]">
                    No hardware rows — attach seeds in Hardware panel or set kitchen hinge SKU in K&amp;W prefs.
                  </div>
                ) : (
                  <ScheduleTypedTable
                    headers={['Tag', 'Qty', 'SKU', 'Role', 'Rooms', 'Assembly', 'Units', 'Qty/unit', 'Drilling reference']}
                    slice={hwRows.slice(0, 6)}
                    renderRow={(row) => (
                      <tr key={row.tag}>
                        <td className="align-top">
                          {tagCell(row.tag, () => {
                            const mid = row.sourceModuleIds[0];
                            if (mid) select({ kind: 'module', id: mid, parentId: row.sourceRoomId });
                          })}
                        </td>
                        <td>{row.qty}</td>
                        <td className="max-w-[3rem] truncate" title={row.sku}>
                          {row.sku}
                        </td>
                        <td>{row.role}</td>
                        <td className="max-w-[3rem] truncate" title={row.roomNames}>
                          {row.roomNames}
                        </td>
                        <td>{row.assembly}</td>
                        <td>{row.orderedUnits}</td>
                        <td>{row.qty / (row.orderedUnits ?? 1)}</td>
                        <td>{row.sheetBinding}</td>
                      </tr>
                    )}
                    moreCount={Math.max(0, hwRows.length - 6)}
                  />
                )}
              </div>
            </div>
          );
        }
        return (
          <div key={vp.id} className="rounded border border-[color:var(--border)] p-1">
            <div className="text-[10px] font-semibold mb-0.5">{vp.title}</div>
            {rows.length === 0 ? (
              <div className="text-[10px] text-[color:var(--muted-foreground)]">No rows</div>
            ) : sk === 'door' ? (
              <ScheduleTypedTable
                headers={['Tag', ...rows[0]!.cells.map((c) => c.key)]}
                slice={buildDoorSchedule(selectedRooms).slice(start, end).slice(0, 6)}
                renderRow={(row) => (
                  <tr key={row.tag}>
                    <td className="align-top">
                      {tagCell(row.tag, () =>
                        select({ kind: 'door', id: row.sourceDoorId, parentId: row.sourceRoomId })
                      )}
                    </td>
                    <td>{row.qty}</td>
                    <td className="max-w-[4rem] truncate" title={row.roomNames}>
                      {row.roomNames}
                    </td>
                    <td>{row.widthMm}</td>
                    <td>{row.heightMm}</td>
                    <td>{row.thicknessMm ?? ''}</td>
                    <td>{row.swing}</td>
                    <td>{row.frameThicknessMm ?? ''}</td>
                    <td>{row.headerMm}</td>
                    <td>{row.jambDepthMm == null ? '' : Number(row.jambDepthMm.toFixed(3))}</td>
                  </tr>
                )}
                moreCount={Math.max(0, buildDoorSchedule(selectedRooms).slice(start, end).length - 6)}
              />
            ) : sk === 'window' ? (
              <ScheduleTypedTable
                headers={['Tag', ...rows[0]!.cells.map((c) => c.key)]}
                slice={buildWindowSchedule(selectedRooms).slice(start, end).slice(0, 6)}
                renderRow={(row) => (
                  <tr key={row.tag}>
                    <td className="align-top">
                      {tagCell(row.tag, () =>
                        select({ kind: 'window', id: row.sourceWindowId, parentId: row.sourceRoomId })
                      )}
                    </td>
                    <td>{row.qty}</td>
                    <td className="max-w-[4rem] truncate" title={row.roomNames}>
                      {row.roomNames}
                    </td>
                    <td>{row.widthMm}</td>
                    <td>{row.heightMm}</td>
                    <td>{row.sillMm}</td>
                    <td>{row.headerMm}</td>
                    <td>{row.frameMm}</td>
                    <td>{row.jambDepthMm == null ? '' : Number(row.jambDepthMm.toFixed(3))}</td>
                    <td>{row.sillProjectionMm}</td>
                  </tr>
                )}
                moreCount={Math.max(0, buildWindowSchedule(selectedRooms).slice(start, end).length - 6)}
              />
            ) : sk === 'appliance' ? (
              <ScheduleTypedTable
                headers={['Tag', ...rows[0]!.cells.map((c) => c.key)]}
                slice={buildApplianceSchedule(selectedRooms, rooms).slice(start, end).slice(0, 6)}
                renderRow={(row) => (
                  <tr key={row.tag}>
                    <td className="align-top">
                      {tagCell(row.tag, () => {
                        select({ kind: 'room', id: row.roomId });
                        selectRoom(row.roomId);
                      })}
                    </td>
                    <td className="max-w-[4rem] truncate" title={row.catalogItemId}>
                      {row.description}
                    </td>
                    <td className="max-w-[4rem] truncate" title={row.catalogItemId}>{row.catalogItemId}</td>
                    <td>{row.roomName}</td>
                    <td>{row.datumName}</td>
                    <td>{row.dx}</td>
                    <td>{row.dy}</td>
                    <td>{row.zMm}</td>
                    <td>{row.orientationDeg}</td>
                    <td>{row.cutoutNote}</td>
                    <td>{row.finishReference}</td>
                    <td>{row.upholstery}</td>
                    <td>{row.finishColour}</td>
                    <td>{row.modelSize}</td>
                    <td>{row.supplierSku}</td><td>{row.nominalSize}</td><td>{row.sizeCheck}</td>
                  </tr>
                )}
                moreCount={Math.max(0, buildApplianceSchedule(selectedRooms).slice(start, end).length - 6)}
              />
            ) : (
              <table className="w-full text-[9px]">
                <thead className="text-[color:var(--muted-foreground)]">
                  <tr>
                    {sk !== 'board-stock' && <th className="text-left">Tag</th>}
                    {rows[0]!.cells.map((c) => (
                      <th key={c.key} className="text-left">
                        {c.key}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {rows.slice(0, 6).map((r, i) => (
                    <tr key={r.tag + '-' + i}>
                      {sk !== 'board-stock' && <td>{r.tag}</td>}
                      {r.cells.map((c) => (
                        <td key={c.key}>{String(c.value)}</td>
                      ))}
                    </tr>
                  ))}
                  {rows.length > 6 && (
                    <tr>
                      <td colSpan={rows[0]!.cells.length + 1} className="text-[color:var(--muted-foreground)]">
                        +{rows.length - 6} more
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ScheduleTypedTable<T>({
  headers,
  slice,
  renderRow,
  moreCount,
}: {
  headers: string[];
  slice: T[];
  renderRow: (row: T) => ReactNode;
  moreCount: number;
}) {
  return (
    <table className="w-full text-[9px]">
      <thead className="text-[color:var(--muted-foreground)]">
        <tr>
          {headers.map((h) => (
            <th key={h} className="text-left">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{slice.map((row) => renderRow(row))}</tbody>
      {moreCount > 0 && (
        <tfoot>
          <tr>
            <td colSpan={headers.length} className="text-[color:var(--muted-foreground)] pt-0.5">
              +{moreCount} more
            </td>
          </tr>
        </tfoot>
      )}
    </table>
  );
}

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
