import { describe, expect, it } from 'vitest';
import { billingStatusMessage } from './billingConnection';

describe('billing connection', () => {
  it('keeps the page on the not-connected message when no provider is configured', () => {
    expect(billingStatusMessage('unconfigured')).toContain('has not been connected');
    expect(billingStatusMessage('stripe')).toBeUndefined();
  });
});
