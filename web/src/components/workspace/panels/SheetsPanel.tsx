import { useState } from 'react';
import { ArrowDownTrayIcon, DocumentDuplicateIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { newId } from '../../../lib/ids';
import {
  buildSchedule,
  type ScheduleRow,
} from '@lamna/parametric';
import type { Sheet, SheetViewport, Space } from '@lamna/types';
import { exportSheetToPdf, exportSheetsToPdf } from '../../../lib/pdfExport';

const EMPTY_SHEETS: Sheet[] = [];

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
  const rooms = useDesignStore((s) => s.state.rooms);
  const addSheet = useDesignStore((s) => s.addSheet);
  const updateSheet = useDesignStore((s) => s.updateSheet);
  const removeSheet = useDesignStore((s) => s.removeSheet);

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

  return (
    <div className="h-full flex flex-col text-xs">
      <header className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <DocumentDuplicateIcon className="size-3.5" />
        <span className="font-semibold flex-1">Sheets</span>
        {sheets.length > 0 && (
          <button
            type="button"
            onClick={() => exportSheetsToPdf(sheets, rooms, 'sheet-set')}
            className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            title="Export the entire sheet set as one PDF"
          >
            <ArrowDownTrayIcon className="size-3" /> Export all
          </button>
        )}
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
        >
          <PlusIcon className="size-3" /> New sheet
        </button>
      </header>
      {sheets.length === 0 ? (
        <p className="p-3 text-[10px] text-[color:var(--muted-foreground)]">
          No sheets yet. Sheets compose plans, sections and schedules into
          PDF-ready pages with a title block.
        </p>
      ) : (
        <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
          {sheets.map((sh) => (
            <SheetRow
              key={sh.id}
              sheet={sh}
              rooms={rooms}
              onUpdate={(patch) => updateSheet(sh.id, patch)}
              onRemove={() => removeSheet(sh.id)}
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
  onUpdate,
  onRemove,
}: {
  sheet: Sheet;
  rooms: import('@lamna/types').Space[];
  onUpdate: (patch: Partial<Sheet>) => void;
  onRemove: () => void;
}) {
  const [w, h] = PAPER_SIZES_MM[sheet.paper];
  const [pw, ph] = sheet.orientation === 'landscape' ? [w, h] : [h, w];
  const previewScale = 0.18;
  const addViewport = (vp: SheetViewport) =>
    onUpdate({ viewports: [...sheet.viewports, vp] });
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
      <div className="flex items-start gap-2">
        <div
          className="relative border border-[color:var(--border)] bg-white shrink-0"
          style={{ width: pw * previewScale, height: ph * previewScale }}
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
            {(['door', 'window', 'light', 'module', 'filler', 'worktop'] as const).map((k) => (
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

/** SVG elevation: longest wall as backdrop with door/window cutouts. */
function ElevationThumb({ room, wallId }: { room: Space; wallId?: string }) {
  if (room.walls.length === 0) return <span className="px-0.5 truncate">elev: empty</span>;
  const wall = (wallId && room.walls.find((w) => w.id === wallId)) ||
    [...room.walls].sort((a, b) => wallLen(b) - wallLen(a))[0]!;
  const wallL = wallLen(wall);
  const wallH = wall.height || 2700;
  const doors = (room.doors ?? []).filter((d) => d.wallId === wall.id);
  const wins = (room.windows ?? []).filter((w) => w.wallId === wall.id);
  return (
    <svg viewBox={`0 0 ${wallL} ${wallH}`} preserveAspectRatio="xMidYMid meet" className="w-full h-full">
      <rect x={0} y={0} width={wallL} height={wallH} fill="rgba(255,255,255,0.6)" stroke="#1f2937" strokeWidth={Math.max(wallL, wallH) / 80} />
      {doors.map((d) => (
        <rect key={d.id} x={d.position} y={wallH - d.height} width={d.width} height={d.height} fill="#f5deb3" stroke="#1f2937" strokeWidth={Math.max(wallL, wallH) / 200} />
      ))}
      {wins.map((w) => {
        const sill = w.sillHeight ?? 900;
        return <rect key={w.id} x={w.position} y={wallH - (sill + w.height)} width={w.width} height={w.height} fill="#bae6fd" stroke="#1f2937" strokeWidth={Math.max(wallL, wallH) / 200} />;
      })}
    </svg>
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

function wallLen(w: { start: { x: number; y: number }; end: { x: number; y: number } }) {
  return Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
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
  const scheduleVps = sheet.viewports.filter((v) => v.kind === 'schedule');
  return (
    <div className="space-y-1">
      {scheduleVps.map((vp) => {
        const rows: ScheduleRow[] = vp.scheduleKind
          ? buildSchedule({ kind: vp.scheduleKind as 'door' | 'window' | 'light' | 'module' | 'filler' | 'worktop', rooms })
          : [];
        return (
          <div key={vp.id} className="rounded border border-[color:var(--border)] p-1">
            <div className="text-[10px] font-semibold mb-0.5">{vp.title}</div>
            {rows.length === 0 ? (
              <div className="text-[10px] text-[color:var(--muted-foreground)]">No rows</div>
            ) : (
              <table className="w-full text-[9px]">
                <thead className="text-[color:var(--muted-foreground)]">
                  <tr>
                    <th className="text-left">Tag</th>
                    {rows[0]!.cells.map((c) => (
                      <th key={c.key} className="text-left">
                        {c.key}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {rows.slice(0, 6).map((r) => (
                    <tr key={r.tag}>
                      <td>{r.tag}</td>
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
