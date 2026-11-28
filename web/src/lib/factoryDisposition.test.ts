import { describe, expect, it } from 'vitest';
import { pairSizeShifts } from './factoryDisposition';

describe('pairSizeShifts', () => {
  it('pairs an issued 614 mm top with a live 624 mm top', () => {
    const shifts = pairSizeShifts(
      [{ panel: 'Top', length: 614 }],
      [{ panel: 'Top', length: 624 }],
    );
    expect(shifts).toEqual([{ panel: 'Top', issuedLength: 614, liveLength: 624 }]);
  });

  it('leaves an unmatched added panel out of the shift list', () => {
    const shifts = pairSizeShifts([], [{ panel: 'Shelf', length: 560 }]);
    expect(shifts).toEqual([]);
  });
});
