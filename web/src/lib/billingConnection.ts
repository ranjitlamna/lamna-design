export const BILLING_NOT_CONNECTED =
  'Subscription billing has not been connected for this organization. Plan changes and cancellation stay unavailable until a billing provider is connected.';

export function billingStatusMessage(provider: 'unconfigured' | 'stripe'): string | undefined {
  return provider === 'unconfigured' ? BILLING_NOT_CONNECTED : undefined;
}
