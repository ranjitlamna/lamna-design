import { useMemo } from 'react';
import { drawingUnitNumbers, laminateSheetCoverageIssues } from '@lamna/parametric';
import type { Space } from '@lamna/types';
import { moduleDisplayName } from '../../lib/moduleDisplayName';

export function RenderLaminateCoverage({ room }: { room: Space }) {
  const rows = useMemo(() => laminateSheetCoverageIssues(room).map(issue => {
    const unit = room.modules.find(module => module.id === issue.moduleId)!;
    return { ...issue, unitName: moduleDisplayName(unit) };
  }), [room]);
  if (!rows.length) return null;
  const numbers = drawingUnitNumbers(room);
  return <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900"
    role="status" data-testid="render-laminate-coverage">
    <p className="font-medium">Some cabinet fronts exceed the listed sheet size</p>
    <ul className="my-1 list-disc space-y-1 pl-4">
      {rows.map(issue => <li key={issue.panelId}>
        Unit {numbers.get(issue.moduleId)} ({issue.unitName}), {issue.part}: {issue.width} x {issue.length} mm.{' '}
        <a className="underline" href={issue.source} target="_blank" rel="noreferrer">
          {issue.finish}: {issue.sheetWidth} x {issue.sheetLength} mm
        </a>.
      </li>)}
    </ul>
    <p>The render can show a continuous finish. Specify a joint or confirm larger stock before fabrication.</p>
  </div>;
}
