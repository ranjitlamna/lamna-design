import { useUpdateDesign } from './useDesigns';
import { isAxiosError } from 'axios';
import { commitActiveDrafts } from '../lib/commitDrafts';
import { useDesignStore } from '../stores/design.store';

/** Capture the model for a render or factory issue, including uncommitted inspector fields. */
export function useSavedDesignSnapshot() {
  const { mutateAsync: save } = useUpdateDesign();
  return async (designId: string) => {
    commitActiveDrafts();
    const snapshot = useDesignStore.getState();
    let designRevision = snapshot.serverRevision;
    if (snapshot.revision !== snapshot.lastSavedRevision || designRevision <= 0) {
      const saved = await save({ id: designId, state: snapshot.state, expectedRevision: designRevision }).catch(error => {
        if (isAxiosError(error) && error.response?.status === 412) {
          throw new Error('Another designer saved changes. Resolve the save conflict and try again.');
        }
        throw error;
      });
      designRevision = saved.currentRevision;
      const current = useDesignStore.getState();
      if (current.state === snapshot.state && current.serverRevision <= designRevision) {
        current.markSaved(designRevision, snapshot.revision);
      }
    }
    return { designRevision, state: snapshot.state, selectedRoomId: snapshot.selectedRoomId };
  };
}
