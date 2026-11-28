import { describe, expect, it } from 'vitest';
import { createShareToken, verifyShareToken } from './share.service.js';

describe('share token expiry', () => {
  it('rejects a token whose lifetime has already passed', () => {
    const token = createShareToken({ orgId: 'org', designId: 'design', scope: 'preview', ttlSeconds: -10 });
    expect(verifyShareToken(token)).toBeNull();
  });
});
