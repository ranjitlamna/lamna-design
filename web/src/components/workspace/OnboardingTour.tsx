import { useEffect, useLayoutEffect, useState } from 'react';
import { useWorkspace } from '../../stores/workspace.store';
import { toolKeysForProfile } from '../../lib/keymaps';

interface Step {
  selector: string;
  title: string;
  body: string;
  placement?: 'right' | 'left' | 'bottom' | 'top';
}

const STORAGE_KEY = 'lamna.onboarding.v1.dismissed';

const STEPS: Step[] = [
  {
    selector: '[data-tour="tool-rail"]',
    title: 'Tools live here',
    body: '',
    placement: 'right',
  },
  {
    selector: '[data-tour="view-mode"]',
    title: 'Switch your view',
    body: 'Press a view shortcut (or click) to flip between Plan, 3D, Split, Elevation, Section, Quad and Walk-through. View changes never touch your design state.',
    placement: 'bottom',
  },
  {
    selector: '[data-tour="command-palette"]',
    title: 'Cmd / Ctrl + K',
    body: 'Open the command palette to jump to any tool, panel or layout preset without taking your hands off the keyboard.',
    placement: 'bottom',
  },
  {
    selector: '[data-tour="inspector"]',
    title: 'Selection-aware inspector',
    body: 'Use the Inspector tab on the right to open or close the tray. Selecting a cabinet in Plan opens it automatically.',
    placement: 'left',
  },
];

/**
 * Lightweight first-run onboarding popover. We deliberately don't pull in
 * driver.js / shepherd.js — the surface area we need (focus an element,
 * show a callout, advance / skip) is small enough to own.
 */
export function OnboardingTour() {
  const presentMode = useWorkspace((s) => s.presentMode);
  const keymap = useWorkspace((s) => s.keymap);
  const [active, setActive] = useState(false);
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (presentMode) return;
    if (localStorage.getItem(STORAGE_KEY)) return;
    const t = setTimeout(() => setActive(true), 800);
    return () => clearTimeout(t);
  }, [presentMode]);

  const current = STEPS[step];
  const toolExamples = Object.entries(toolKeysForProfile(keymap));
  const exampleKeys = (['wall', 'door', 'window', 'measure', 'furnish'] as const)
    .map(tool => {
      const key = tool === "furnish" && keymap === "sketchup" ? "Shift+R"
        : toolExamples.find(([, binding]) => binding === tool)?.[0]?.toUpperCase();
      return key && `${key} (${tool})`;
    })
    .filter(Boolean)
    .join(', ');

  useLayoutEffect(() => {
    if (!active || !current) return;
    const compute = () => {
      const el = document.querySelector(current.selector);
      if (el instanceof HTMLElement) {
        setRect(el.getBoundingClientRect());
      } else {
        setRect(null);
      }
    };
    compute();
    window.addEventListener('resize', compute);
    const obs = new MutationObserver(compute);
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
    return () => {
      window.removeEventListener('resize', compute);
      obs.disconnect();
    };
  }, [active, current]);

  if (!active || !current) return null;

  const dismiss = (remember: boolean) => {
    if (remember) localStorage.setItem(STORAGE_KEY, '1');
    setActive(false);
    setStep(0);
  };

  const next = () => {
    if (step >= STEPS.length - 1) {
      dismiss(true);
      return;
    }
    setStep((s) => s + 1);
  };

  const popoverPos = rect
    ? computePopoverPosition(rect, current.placement ?? 'right')
    : { top: window.innerHeight / 2 - 100, left: window.innerWidth / 2 - 180 };

  return (
    <>
      <div
        className="fixed inset-0 z-[180] pointer-events-auto"
        style={{
          background: 'rgba(15, 23, 42, 0.55)',
          clipPath: rect
            ? `polygon(
                0 0, 100% 0, 100% 100%, 0 100%, 0 0,
                ${rect.left - 8}px ${rect.top - 8}px,
                ${rect.left - 8}px ${rect.bottom + 8}px,
                ${rect.right + 8}px ${rect.bottom + 8}px,
                ${rect.right + 8}px ${rect.top - 8}px,
                ${rect.left - 8}px ${rect.top - 8}px
              )`
            : undefined,
        }}
        onClick={() => dismiss(false)}
      />
      {rect && (
        <div
          className="fixed z-[181] pointer-events-none border-2 border-[color:var(--accent)] rounded-md transition-all"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0)',
          }}
        />
      )}
      <div
        className="fixed z-[182] w-[360px] rounded-lg shadow-2xl ws-panel p-4 space-y-3"
        style={{ top: popoverPos.top, left: popoverPos.left }}
      >
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-semibold">{current.title}</h3>
          <span className="text-[10px] uppercase tracking-widest text-[color:var(--muted-foreground)]">
            {step + 1} / {STEPS.length}
          </span>
        </div>
        <p className="text-xs text-[color:var(--muted-foreground)] leading-relaxed">
          {step === 0
            ? `Click an icon or press its key to switch tools. Try ${exampleKeys}. Press ? for the full list.`
            : current.body}
        </p>
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            className="text-xs underline text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
            onClick={() => dismiss(true)}
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                className="ws-tool-btn px-3 py-1.5 text-xs"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                Back
              </button>
            )}
            <button
              type="button"
              className="ws-tool-btn px-3 py-1.5 text-xs bg-[color:var(--accent)] text-white border-transparent"
              onClick={next}
            >
              {step >= STEPS.length - 1 ? 'Got it' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function computePopoverPosition(
  rect: DOMRect,
  placement: 'right' | 'left' | 'bottom' | 'top'
): { top: number; left: number } {
  const W = 360;
  const H = 160;
  const margin = 16;
  const v = window.innerHeight;
  const w = window.innerWidth;
  let top = rect.top + rect.height / 2 - H / 2;
  let left = rect.right + margin;
  if (placement === 'left') {
    left = rect.left - margin - W;
  } else if (placement === 'bottom') {
    top = rect.bottom + margin;
    left = rect.left + rect.width / 2 - W / 2;
  } else if (placement === 'top') {
    top = rect.top - margin - H;
    left = rect.left + rect.width / 2 - W / 2;
  }
  top = Math.max(margin, Math.min(v - H - margin, top));
  left = Math.max(margin, Math.min(w - W - margin, left));
  return { top, left };
}

/** Manual reset, exposed for the help menu. */
export function resetOnboarding() {
  localStorage.removeItem(STORAGE_KEY);
  // Force a reload - simplest way to re-trigger the tour cleanly.
  window.location.reload();
}
