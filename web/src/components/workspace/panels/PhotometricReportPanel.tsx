import { useMemo, useState } from 'react';
import {
  catalogCandelaRatio,
  computeLuxGrid,
  generatePhotometricReport,
  PHOTOMETRIC_TARGETS,
  wardrobeLedStripsAsLightFixtures,
} from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import {
  downloadFullDesignPhotometricReport,
  downloadPhotometricReportPdf,
} from '../../../services/photometric-report';
import { toast } from 'sonner';

const USE_CASES = Object.keys(PHOTOMETRIC_TARGETS);

export function PhotometricReportPanel() {
  const room = useDesignStore(
    (s) => s.state.rooms.find((r) => r.id === s.selectedRoomId) ?? s.state.rooms[0]
  );
  const [useCase, setUseCase] = useState('living-general');

  const report = useMemo(() => {
    if (!room) return null;
    const fixtures = room.lights ?? [];
    const wardrobeLeds = wardrobeLedStripsAsLightFixtures(room.modules ?? [], room.wardrobeInternals ?? [], {
      assumeDoorsOpen: true,
    });
    const merged = [...fixtures, ...wardrobeLeds];
    if (merged.length === 0) return null;
    const useCandela = merged.some((f) => f.iesPreset || f.iesUrl);
    const grid = computeLuxGrid(merged, {
      cell: 200,
      planeZ: 800,
      candelaAt: useCandela ? catalogCandelaRatio : undefined,
    });
    return generatePhotometricReport(grid, { useCase });
  }, [room, useCase]);

  const designName = useDesignStore((s) => s.state.designName);

  if (!room) {
    return <div className="p-3 text-xs text-[color:var(--muted-foreground)]">Select a room to compute lux.</div>;
  }
  if (!report) {
    return (
      <div className="p-3 text-xs text-[color:var(--muted-foreground)]">
        No fixtures or wardrobe LED strips in this room. Add lights or LED wardrobe inserts.
      </div>
    );
  }

  const stat = (label: string, value: string | number, unit = '') => (
    <div className="flex justify-between text-xs">
      <span className="text-[color:var(--muted-foreground)]">{label}</span>
      <span className="font-mono">
        {typeof value === 'number' ? value.toFixed(1) : value}
        {unit ? ` ${unit}` : ''}
      </span>
    </div>
  );

  return (
    <div className="p-3 space-y-3">
      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Use case (target lux)
        </label>
        <select
          value={useCase}
          onChange={(e) => setUseCase(e.target.value)}
          className="w-full px-2 py-1 text-xs rounded border border-[color:var(--border)] bg-[color:var(--background)]"
        >
          {USE_CASES.map((k) => (
            <option key={k} value={k}>
              {k} ({PHOTOMETRIC_TARGETS[k]} lx)
            </option>
          ))}
        </select>
      </div>

      <div
        className={`text-xs px-2 py-1 rounded ${
          report.meetsTarget
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
        }`}
      >
        {report.meetsTarget
          ? `Meets ${report.targetLux} lx target with uniformity ${report.uniformityRatio.toFixed(1)}.`
          : `Below target — average ${report.avgLux.toFixed(0)} lx vs ${report.targetLux} lx required.`}
      </div>

      <div className="space-y-1 rounded border border-[color:var(--border)] p-2">
        {stat('Average', report.avgLux, 'lx')}
        {stat('Median', report.medianLux, 'lx')}
        {stat('Min', report.minLux, 'lx')}
        {stat('Max', report.maxLux, 'lx')}
        {stat('Uniformity (avg/min)', report.uniformityRatio === Infinity ? '∞' : report.uniformityRatio.toFixed(2))}
        {stat('Below target', `${(report.fractionBelowTarget * 100).toFixed(0)}%`)}
        {stat('Over-lit (>1.5×)', `${(report.fractionOverlit * 100).toFixed(0)}%`)}
        {stat('Cells (lit / total)', `${report.litCellCount} / ${report.cellCount}`)}
      </div>

      <button
        type="button"
        className="w-full text-xs px-2 py-1.5 rounded border border-[color:var(--border)] bg-[color:var(--background)] hover:bg-[color:var(--muted)]"
        onClick={() =>
          void downloadPhotometricReportPdf(report, {
            designName,
            roomName: room.name ?? room.id,
          })
        }
      >
        Download PDF (this room)
      </button>
      <button
        type="button"
        className="w-full text-xs px-2 py-1.5 rounded border border-[color:var(--border)] bg-[color:var(--card)] hover:bg-[color:var(--muted)]"
        onClick={() => {
          void (async () => {
            try {
              await downloadFullDesignPhotometricReport(useDesignStore.getState().state);
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Failed to build PDF');
            }
          })();
        }}
      >
        Generate full photometric PDF (all rooms)
      </button>
    </div>
  );
}
