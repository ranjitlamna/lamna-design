import { describe, expect, it } from 'vitest';
import { encodeOptimizerRowInfo, decodeOptimizerRowInfo } from './optimizerRowMeta.js';

describe('optimizerRowMeta', () => {
  it('round-trips grain match and component fields', () => {
    const encoded = encodeOptimizerRowInfo({
      component: 'Kitchen',
      subAssembly: 'Base',
      grainMatchGroup: 'fronts',
      grainMatchSeq: 2,
      description: 'Door',
      info: 'machining',
    });
    const decoded = decodeOptimizerRowInfo(encoded);
    expect(decoded.component).toBe('Kitchen');
    expect(decoded.subAssembly).toBe('Base');
    expect(decoded.grainMatchGroup).toBe('fronts');
    expect(decoded.grainMatchSeq).toBe(2);
    expect(decoded.description).toBe('Door');
    expect(decoded.info).toBe('machining');
  });

  it('returns plain info when no meta', () => {
    expect(decodeOptimizerRowInfo('plain note').description).toBe('plain note');
  });
});
