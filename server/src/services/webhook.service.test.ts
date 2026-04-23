import { describe, expect, it } from 'vitest';
import { signWebhookPayload } from './webhook.service.js';

describe('signWebhookPayload', () => {
  it('matches deterministic HMAC for fixture', () => {
    const secret = 'abc';
    const t = '1700000000000';
    const body = '{"event":"design.updated"}';
    const sig = signWebhookPayload(secret, t, body);
    expect(sig).toHaveLength(64);
    expect(sig).toMatch(/^[0-9a-f]+$/);
    expect(signWebhookPayload(secret, t, body)).toBe(sig);
  });
});
