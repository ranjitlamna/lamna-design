import { useState } from 'react';
import { useRenderJob, type RenderJob } from '../../hooks/useRender';
import { stillAspect } from '../../lib/viewportBlenderCamera';
import { stillLightingDifferences } from '../../lib/renderStillComparison';
import { useDesignStore } from '../../stores/design.store';
import { Dialog } from '../ui/Dialog';

function renderImage(job: RenderJob) {
  return job.payload?.aiEnhance?.originalOutputUrl ?? job.payload?.aiRefine?.sourceOutputUrl ?? job.outputUrl;
}

function revisionLabel(job: RenderJob) {
  const revision = job.payload?.designRevision;
  return revision != null ? `Revision ${revision}` : new Date(job.createdAt).toLocaleString();
}

function engineLabel(job: RenderJob) {
  const engine = job.payload?.renderCompute ?? job.payload?.engine ?? 'eevee';
  return engine === 'eevee' ? 'EEVEE' : engine === 'cycles-gpu' ? 'Cycles GPU' : 'Cycles CPU';
}

function lightingLabel(job: RenderJob) {
  const lighting = job.payload?.lighting;
  const name = lighting?.timeOfDay ? lighting.timeOfDay[0]!.toUpperCase() + lighting.timeOfDay.slice(1) : 'Still';
  const adjusted = Object.keys(lighting?.fixtureOutputOverrides ?? {}).length;
  return `${name}${adjusted ? ` · ${adjusted} fixture adjustments` : ''} · ${new Date(job.createdAt).toLocaleString()}`;
}

export function RenderRevisionCompare({ revised, alternatives, onClose }: {
  revised: RenderJob;
  alternatives?: RenderJob[];
  onClose: () => void;
}) {
  const originalQuery = useRenderJob(alternatives ? undefined : revised.payload?.sourceStillId);
  const [originalId, setOriginalId] = useState(alternatives?.[0]?.id ?? '');
  const original = alternatives ? alternatives.find(job => job.id === originalId) : originalQuery.data;
  const originalUrl = original && original.designId === revised.designId ? renderImage(original) : null;
  const revisedUrl = renderImage(revised);
  const [split, setSplit] = useState(50);
  const aspect = stillAspect(revised.payload?.stillFormat);
  const fixtures = useDesignStore(s => s.state.rooms.find(room => room.id === revised.payload?.roomId)?.lights);
  const differences = alternatives && original ? stillLightingDifferences(original.payload?.lighting, revised.payload?.lighting, fixtures,
    { before: original.payload?.meteredExposure, after: revised.payload?.meteredExposure }) : [];
  const engineComparison = !alternatives && original?.payload?.designVersionId &&
    original.payload.designVersionId === revised.payload?.designVersionId && engineLabel(original) !== engineLabel(revised);
  const referenceLabel = alternatives ? 'Reference lighting' : 'Original';
  const revisedLabel = alternatives ? 'Selected lighting' : 'Revised';

  return (
    <Dialog open onClose={onClose} title={alternatives ? 'Compare lighting' : engineComparison ? 'Compare render engines' : 'Compare render revisions'}
      description={revised.payload?.cameraBookmarkName} size="xl" fitViewport>
      {!alternatives && originalQuery.isPending ? <p className="text-sm">Loading the original render…</p>
        : !original || !originalUrl || !revisedUrl ? <p role="status" className="text-sm">The render pair is unavailable.</p>
        : (
          <div className="space-y-3">
            {alternatives && <label className="block text-sm">
              Reference still
              <select className="ws-input" value={originalId} onChange={event => setOriginalId(event.target.value)}>
                {alternatives.map(job => <option value={job.id} key={job.id}>{lightingLabel(job)}</option>)}
              </select>
            </label>}
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <a href={originalUrl} target="_blank" rel="noopener noreferrer" className="underline">
                {referenceLabel} · {alternatives ? lightingLabel(original) : engineComparison ? engineLabel(original) : revisionLabel(original)}
              </a>
              <a href={revisedUrl} target="_blank" rel="noopener noreferrer" className="underline">
                {revisedLabel} · {alternatives ? lightingLabel(revised) : engineComparison ? engineLabel(revised) : revisionLabel(revised)}
              </a>
            </div>
            <div className="relative mx-auto w-full overflow-hidden rounded-md bg-black"
              style={{ aspectRatio: aspect, maxWidth: `min(100%, ${aspect * 55}vh)` }}>
              <img src={revisedUrl} alt={`${revisedLabel} render`} draggable={false}
                className="absolute inset-0 size-full select-none object-contain" />
              <img src={originalUrl} alt={`${referenceLabel} render`} draggable={false}
                className="absolute inset-0 size-full select-none object-contain"
                style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
              {split > 0 && split < 100 && (
                <div aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-white shadow-sm" style={{ left: `${split}%` }} />
              )}
            </div>
            <label className="block text-sm">
              Show {referenceLabel.toLowerCase()} · {split}%
              <input type="range" min={0} max={100} value={split}
                onChange={event => setSplit(Number(event.target.value))} className="block w-full" />
            </label>
            {differences.length > 0 && <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200">
                <th scope="col" className="py-1 pr-2">Setting</th>
                <th scope="col" className="py-1 pr-2">Reference</th>
                <th scope="col" className="py-1">Selected</th>
              </tr></thead>
              <tbody>{differences.map(row => <tr key={row.label} className="border-b border-slate-100">
                <th scope="row" className="py-1 pr-2 font-medium">{row.label}</th>
                <td className="py-1 pr-2">{row.before}</td>
                <td className="py-1">{row.after}</td>
              </tr>)}</tbody>
            </table>}
          </div>
        )}
    </Dialog>
  );
}
