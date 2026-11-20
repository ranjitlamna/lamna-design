import type { DesignDetail } from '@lamna/types';
import { toast } from 'sonner';
import { designApi } from './api';
import { useDesignStore } from '../stores/design.store';

/** Server rejected a content write. Freeze the canvas and snap back to the saved file. */
export async function applyWorkflowLockBlock(designId: string) {
  useDesignStore.getState().setWorkflowLocked(true);
  toast.warning('Design is locked for review or print. Edits were not saved.', { id: 'workflow-lock' });
  try {
    const res = await designApi.get<DesignDetail>(`/designs/${designId}`);
    useDesignStore.getState().hydrateFromServer(res.data.state, res.data.currentRevision);
  } catch {
    // The ribbon banner stays up even if the reload fails.
  }
}
