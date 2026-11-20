export const KW_WIZARD_OPEN_EVENT = 'lamna:open-kw-wizard';

export type KwWizardDialog = 'defaults' | 'apply-run';

/** Pure routing for design.tsx listener (rev 10 P1 tests). */
export function resolveKwWizardDialog(reason?: string): KwWizardDialog {
  if (reason === 'catalog-apply-to-run' || reason === 'kitchen-run') return 'apply-run';
  return 'defaults';
}

export function dispatchOpenKwWizard(detail?: { reason?: string }) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(KW_WIZARD_OPEN_EVENT, { detail: detail ?? {} }));
}
