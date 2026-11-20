import { describe, expect, it } from 'vitest';
import { resolveKwWizardDialog } from './kwWizardPrompt';

describe('kwWizardPrompt', () => {
  it('opens defaults wizard on first kitchen module drop', () => {
    expect(resolveKwWizardDialog('first-kitchen-module')).toBe('defaults');
    expect(resolveKwWizardDialog(undefined)).toBe('defaults');
  });

  it('opens apply-to-run dialog for kitchen run and catalog apply', () => {
    expect(resolveKwWizardDialog('kitchen-run')).toBe('apply-run');
    expect(resolveKwWizardDialog('catalog-apply-to-run')).toBe('apply-run');
  });
});
