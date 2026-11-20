import { describe, expect, it } from 'vitest';
import { hashApiKey, mintApiKey, prefixFromRawKey } from './apiKeyCrypto.js';

describe('apiKeyCrypto (X1)', () => {
  it('mints lmk_ keys and hashes stably', () => {
    const { raw, prefix } = mintApiKey();
    expect(raw.startsWith('lmk_')).toBe(true);
    expect(prefix.startsWith('lmk_')).toBe(true);
    expect(prefix.length).toBeLessThan(raw.length);
    expect(hashApiKey(raw)).toHaveLength(64);
    expect(hashApiKey(raw)).toBe(hashApiKey(raw));
    expect(hashApiKey(raw)).not.toBe(hashApiKey(raw + 'x'));
    expect(prefixFromRawKey(raw)).toBe(prefix);
  });
});
