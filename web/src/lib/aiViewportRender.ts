import { designApi } from './api';
import { prepareAndCaptureViewportForAiRender } from './presentationViewportCapture';
import type { RenderJob } from '../hooks/useRender';
import { useDesignStore } from '../stores/design.store';

export interface AiViewportRenderInput {
  designId: string;
  /** @deprecated framing handled by prepareAndCaptureViewportForAiRender */
  requestZoomExtents?: () => void;
  /** @deprecated framing handled by prepareAndCaptureViewportForAiRender */
  setViewMode?: (mode: 'plan' | '3d' | 'split' | 'elevation' | 'walkthrough') => void;
  stylePrompt?: string;
  referenceImageDataUrl?: string | null;
  useProjectMaterials?: boolean;
  /** Default preview. `enhance` is rejected by the API unless a real provider is configured. */
  intent?: 'preview' | 'enhance';
}

/** Viewport grab. Preview is free and is not an AI render. */
export async function runAiViewportRenderFlow(input: AiViewportRenderInput): Promise<RenderJob> {
  const source = useDesignStore.getState();
  const { dataUrl: viewportImageDataUrl, roomName } = await prepareAndCaptureViewportForAiRender();
  const captured = useDesignStore.getState();
  const pinMaterials = input.intent === 'enhance' && input.useProjectMaterials !== false;
  if (pinMaterials && (captured.state !== source.state || captured.selectedRoomId !== source.selectedRoomId ||
    captured.revision !== captured.lastSavedRevision || captured.serverRevision <= 0)) {
    throw new Error('Save the current design and capture the view again to enhance it with these materials.');
  }

  const res = await designApi.post<RenderJob>('/render/ai-viewport', {
    designId: input.designId,
    ...(pinMaterials ? { designRevision: captured.serverRevision } : {}),
    viewportImageDataUrl,
    intent: input.intent === 'enhance' ? 'enhance' : 'preview',
    useProjectMaterials: input.useProjectMaterials ?? true,
    ...(roomName ? { sceneLabel: roomName } : {}),
    ...(input.stylePrompt?.trim() ? { stylePrompt: input.stylePrompt.trim() } : {}),
    ...(input.referenceImageDataUrl ? { referenceImageDataUrl: input.referenceImageDataUrl } : {}),
  });
  return res.data;
}
