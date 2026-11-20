import { describe, expect, it } from 'vitest';
import { parseLamnaDeepLink } from '@lamna/api-client';

describe('TASK-MOBILE-LINKS', () => {
  it('parses lamna://design/:id and preview', () => {
    expect(parseLamnaDeepLink('lamna://design/abc')).toEqual({ designId: 'abc', view: 'detail' });
    expect(parseLamnaDeepLink('lamna://design/abc/preview')).toEqual({
      designId: 'abc',
      view: 'preview',
    });
    expect(parseLamnaDeepLink('https://example.com/design/abc')).toBeNull();
  });
});
