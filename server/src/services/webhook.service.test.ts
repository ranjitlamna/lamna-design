import { describe, expect, it } from 'vitest';
import { WEBHOOK_EVENT_IDS, signWebhookPayload } from './webhook.service.js';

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

describe('WEBHOOK_EVENT_IDS', () => {
  it('lists only producible public webhook events', () => {
    expect(WEBHOOK_EVENT_IDS).toContain('render.done');
    expect(WEBHOOK_EVENT_IDS).toContain('render.failed');
    expect(WEBHOOK_EVENT_IDS).toContain('mes.usage.recorded');
    expect(WEBHOOK_EVENT_IDS).not.toContain('share.accepted');
  });
});
