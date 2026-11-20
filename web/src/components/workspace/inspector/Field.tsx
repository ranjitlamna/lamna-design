import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { COMMIT_DRAFTS_EVENT } from '../../../lib/commitDrafts';

function roundToPrecision(n: number, precision: number): number {
  const factor = 10 ** precision;
  return Math.round(n * factor) / factor;
}

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Sensitivity in px-per-step for drag-to-scrub. Defaults to step / 2. */
  scrubSensitivity?: number;
  unit?: string;
  disabled?: boolean;
  /**
   * Decimal places for the idle display and for commit.
   * Omit to keep the raw value (fractional fields such as IBL intensity).
   * Does not snap to `step`.
   */
  precision?: number;
}

/**
 * Dense numeric form row with drag-to-scrub on the label. Click + drag the
 * label horizontally to nudge the value (industry-standard pattern from
 * Figma / Blender / Infurnia).
 */
export function NumberField({
  label,
  value,
  onChange,
  min = -100000,
  max = 100000,
  step = 1,
  scrubSensitivity,
  unit = 'mm',
  disabled = false,
  precision,
}: NumberFieldProps) {
  const format = useCallback(
    (n: number) => (precision == null ? String(n) : String(roundToPrecision(n, precision))),
    [precision]
  );
  const [draft, setDraft] = useState<string>(() => format(value));
  const focused = useRef(false);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (!focused.current) setDraft(format(value));
  }, [format, value]);

  const commit = useCallback(
    (v: string) => {
      const n = Number(v);
      if (!Number.isFinite(n)) {
        setDraft(format(value));
        return;
      }
      const clamped = Math.min(max, Math.max(min, n));
      const next = precision == null ? clamped : roundToPrecision(clamped, precision);
      onChange(next);
      setDraft(format(next));
    },
    [format, max, min, onChange, precision, value]
  );
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    const onCommit = () => {
      if (!focused.current) return;
      commitRef.current(draftRef.current);
      focused.current = false;
    };
    window.addEventListener(COMMIT_DRAFTS_EVENT, onCommit);
    return () => window.removeEventListener(COMMIT_DRAFTS_EVENT, onCommit);
  }, []);

  const onScrubStart = useCallback(
    (e: React.PointerEvent) => {
      if (disabled) return;
      e.preventDefault();
      const startX = e.clientX;
      const startValue = value;
      const sens = scrubSensitivity ?? Math.max(1, step) / 2;
      const handleMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const next = startValue + dx * sens;
        const clamped = Math.min(max, Math.max(min, next));
        const snapped = Math.round(clamped / step) * step;
        onChange(snapped);
      };
      const handleUp = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
      };
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
    },
    [disabled, max, min, onChange, scrubSensitivity, step, value]
  );

  return (
    <Field label={label} unit={unit} onScrubStart={onScrubStart}>
      <input
        type="number"
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => {
          focused.current = true;
          e.target.select();
        }}
        onBlur={(e) => {
          focused.current = false;
          commit(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setDraft(format(value));
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className="ws-input text-right tabular-nums"
      />
    </Field>
  );
}

interface FieldProps {
  label: string;
  unit?: string;
  children: ReactNode;
  onScrubStart?: (e: React.PointerEvent) => void;
}

export function Field({ label, unit, children, onScrubStart }: FieldProps) {
  return (
    <label className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5">
      <span
        className={`text-[11px] text-[color:var(--muted-foreground)] truncate ${
          onScrubStart ? 'cursor-ew-resize select-none' : ''
        }`}
        onPointerDown={onScrubStart}
        title={onScrubStart ? 'Drag to scrub' : undefined}
      >
        {label}
      </span>
      <span className="flex items-center gap-1 w-[112px]">
        {children}
        {unit && (
          <span className="text-[10px] text-[color:var(--muted-foreground)] w-6">{unit}</span>
        )}
      </span>
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  testId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  testId?: string;
}) {
  return (
    <Field label={label}>
      <input
        type="text"
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="ws-input"
      />
    </Field>
  );
}

export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-7 rounded border border-[color:var(--border)] bg-transparent cursor-pointer"
      />
    </Field>
  );
}

export function ToggleField({
  label,
  value,
  onChange,
  testId,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  testId?: string;
}) {
  return (
    <Field label={label}>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        data-testid={testId}
        onClick={() => onChange(!value)}
        className={`inline-flex h-5 w-9 items-center rounded-full transition ${
          value ? 'bg-[color:var(--primary)]' : 'bg-[color:var(--border)]'
        }`}
      >
        <span
          className={`inline-block size-4 rounded-full bg-white shadow transition ${
            value ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>
    </Field>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mt-3 mb-1.5">
      <h4 className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--muted-foreground)]">
        {title}
      </h4>
      {action}
    </div>
  );
}
