import { expect, it, vi } from 'vitest';
import { designApi } from './api';
import { enqueueClientRender } from './clientRenderOneClick';

vi.mock('./api', () => ({ designApi: { post: vi.fn().mockResolvedValue({ data: {} }) } }));
vi.mock('../stores/workspace.store', () => ({ useWorkspaceStore: { getState: () => ({ viewMode: '3d' }) } }));
vi.mock('./previewCameraBookmark', () => ({
  getPreviewCameraPoseOrNull: () => ({ position: [2, 1.6, 3], target: [1, 1, 0], fov: 51 }),
}));

it('queues the selected lighting and camera together on the saved HD revision', async () => {
  const settings = { lighting: { timeOfDay: 'dusk' as const, exposure: -1 }, engine: 'cycles-cpu' as const,
    useProjectMaterials: false };
  await enqueueClientRender({ designId: 'kitchen', settings, setViewMode: vi.fn(),
    captureSnapshot: async () => ({ designRevision: 9, state: { designName: 'Kitchen', rooms: [] }, selectedRoomId: null }) });
  expect(designApi.post).toHaveBeenCalledWith('/render', expect.objectContaining({
    ...settings, designRevision: 9, kind: 'still_hd', camera: { pos: [2, 3, 1.6], target: [1, 0, 1], fovDeg: 51 },
  }));
});
