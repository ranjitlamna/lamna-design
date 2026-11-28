import { describe, expect, it, vi } from 'vitest';
import { archiveLocalDraft, archivedDraft, clearArchivedDraft, draftMatchesServer, readLocalDraft, writeLocalDraft, clearLocalDraft } from './localDesignDraft';

describe('local design draft', () => {
  it('round-trips a draft and only restores it onto the same server revision', () => {
    const designId = 'draft-test';
    clearLocalDraft(designId);
    writeLocalDraft({
      designId,
      serverRevision: 4,
      clientRevision: 9,
      state: { designName: 'Kitchen', rooms: [] },
      savedAt: '2026-11-20T00:00:00.000Z',
    });
    const draft = readLocalDraft(designId);
    expect(draft?.clientRevision).toBe(9);
    expect(draft?.state.designName).toBe('Kitchen');
    expect(draftMatchesServer(draft!, 4)).toBe(true);
    expect(draftMatchesServer(draft!, 5)).toBe(false);
    clearLocalDraft(designId);
    expect(readLocalDraft(designId)).toBeNull();
  });
  it('retains conflicting revisions independently from later autosaves', () => {
    const draft = { designId: 'divergent', state: { designName: 'Local', rooms: [] }, savedAt: '2026-11-24T00:00:00Z',
      serverRevision: 2, clientRevision: 1 };
    expect(writeLocalDraft(draft)).toBe(true);
    expect(archiveLocalDraft(draft)).toBe(true);
    writeLocalDraft({ ...draft, serverRevision: 3, state: { ...draft.state, designName: 'New' } });
    expect(archivedDraft(draft.designId)).toEqual(draft);
    clearArchivedDraft(draft);
    expect(readLocalDraft(draft.designId)?.state.designName).toBe('New');
    clearLocalDraft(draft.designId);
  });

  it('reports a quota failure to the editor', () => {
    const fail = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    try {
      expect(writeLocalDraft({ designId: 'full', serverRevision: 2, clientRevision: 3, savedAt: 'now',
        state: { designName: 'Unsaved', rooms: [] } })).toBe(false);
    } finally { fail.mockRestore(); }
  });
});
