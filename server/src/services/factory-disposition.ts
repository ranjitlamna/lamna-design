export type FactoryDisposition = 'keep-issued' | 'accept-live';

/** Pin and note written when the factory chooses what happens to an issued revision. */
export function dispositionUpdate(input: {
  disposition: FactoryDisposition;
  pinnedRevision: number | null;
  liveRevision: number;
  notes: string | null;
}): { pinnedDesignRevision: number | null; notes: string } {
  const line =
    input.disposition === 'keep-issued'
      ? `Disposition: keep issued r${input.pinnedRevision ?? '—'}. Live r${input.liveRevision} stays beside it. Issued panels are not deleted.`
      : `Disposition: accept live r${input.liveRevision} as the new pin. Issued r${input.pinnedRevision ?? '—'} panels stay in Plus.`;
  const prev = (input.notes ?? '').replace(/\n?Disposition:[\s\S]*$/, '').trim();
  const notes = `${prev}${prev ? '\n' : ''}${line}`.slice(0, 2000);
  return {
    pinnedDesignRevision: input.disposition === 'keep-issued' ? input.pinnedRevision : input.liveRevision,
    notes,
  };
}
