import type { RenderJob } from '../hooks/useRender';
import { runAiViewportRenderFlow } from './aiViewportRender';

export interface ClientRenderFlowInput {
  designId: string;
  requestZoomExtents: () => void;
  setViewMode: (mode: 'plan' | '3d' | 'split' | 'elevation' | 'walkthrough') => void;
  stylePrompt?: string;
  referenceImageDataUrl?: string | null;
  useProjectMaterials?: boolean;
  intent?: 'preview' | 'enhance';
}

export interface ClientRenderFlowResult {
  job: RenderJob;
  /** User-facing status line for toast / render panel. */
  statusLine: string;
}

/** Viewport presentation. Preview is the default. Enhance is explicit. */
export async function runClientRenderFlow(input: ClientRenderFlowInput): Promise<ClientRenderFlowResult> {
  input.setViewMode('3d');
  input.requestZoomExtents();
  const intent = input.intent === 'enhance' ? 'enhance' : 'preview';
  const job = await runAiViewportRenderFlow({
    designId: input.designId,
    requestZoomExtents: input.requestZoomExtents,
    setViewMode: input.setViewMode,
    stylePrompt: input.stylePrompt,
    referenceImageDataUrl: input.referenceImageDataUrl,
    useProjectMaterials: input.useProjectMaterials,
    intent,
  });
  const label = intent === 'enhance' ? 'AI enhance' : 'Preview';
  const statusLine =
    job.status === 'done'
      ? `${label} ready — job ${job.id.slice(-8)}`
      : `${label} queued — job ${job.id.slice(-8)}. Open Render panel for progress.`;
  return { job, statusLine };
}
