import { createHash } from 'node:crypto';
import { buildZipBytes } from '@lamna/cutlist-engine';
import { emitWorktopDxf } from '@lamna/dwg';
import { resolveWorkscopeRooms, worktopIssueConflicts } from '@lamna/parametric';
import type { DesignState } from '@lamna/types';
import { Conflict } from '../errors.js';

export function buildWorktopArchive(state: DesignState, designId: string, revision: number, workOrderId: string) {
  const entries: Array<{ name: string; data: string }> = [];
  const rooms = resolveWorkscopeRooms(state);
  const conflicts = rooms.flatMap(worktopIssueConflicts);
  if (conflicts.length) throw Conflict(conflicts.join('; '));
  const slabs = rooms.flatMap(room => (room.worktops ?? []).flatMap(top => {
    if (top.hidden) return [];
    const file = 'slab-' + String(entries.length + 1).padStart(3, '0') + '.dxf';
    const data = emitWorktopDxf(room, top, workOrderId + '-r' + revision + '-' + file);
    entries.push({ name: file, data });
    const templates = room.modules.flatMap(module => top.sourceModuleIds?.includes(module.id) && module.worktopCutout
      ? [{ moduleId: module.id, ...module.worktopCutout }] : []);
    return [{ file, sha256: createHash('sha256').update(data).digest('hex'), roomId: room.id, roomName: room.name,
      worktopId: top.id, material: top.material, thicknessMm: top.thickness, edgeProfile: top.edgeProfile,
      finishRotationClockwiseDeg: top.finishRotationDeg ?? 0,
      finishRepeat: top.finishRepeat,
      seamsAlongPerimeterMm: top.seams ?? [], openingCount: top.cutouts?.length ?? 0, templates }];
  }));
  if (!slabs.length) return null;
  entries.push({ name: 'manifest.json', data: JSON.stringify({ designId, workOrderId, revision,
    scopeId: state.activeWorkscopeId ?? null, units: 'mm', slabs }, null, 2) });
  const bytes = buildZipBytes(entries);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const roomsIncluded = [...new Set(slabs.map(slab => slab.roomName))].join(', ');
  const description = [state.designName, roomsIncluded, slabs.length + (slabs.length === 1 ? ' slab' : ' slabs'),
    ...new Set(slabs.map(slab => slab.material + ' ' + slab.thicknessMm + ' mm'))].filter(Boolean).join(' · ');
  return { name: 'Worktops-' + workOrderId + '-r' + revision + '-' + digest + '.zip', bytes, description: description.slice(0, 1200) };
}
