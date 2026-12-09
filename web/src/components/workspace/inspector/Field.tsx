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
  validate?: (v: number) => string | undefined;
  compact?: boolean;
  reviewSharedChanges?: boolean;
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
  validate,
  compact = false,
  reviewSharedChanges = false,
}: NumberFieldProps) {
  const format = useCallback(
    (n: number) => (precision == null ? String(n) : String(roundToPrecision(n, precision))),
    [precision]
  );
  const [draft, setDraft] = useState<string>(() => format(value));
  const [error, setError] = useState('');
  const [draftBase, setDraftBase] = useState<number | null>(null);
  const needsReview = reviewSharedChanges && draftBase !== null && draftBase !== value
    && draft.trim() !== '' && Number.isFinite(Number(draft)) && Number(draft) !== value;
  const focused = useRef(false);
  const scrubCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => scrubCleanup.current?.(), []);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (draftBase === null) setDraft(format(value));
  }, [format, value, draftBase]);
  useEffect(() => { setError(''); }, [value]);

  const commit = useCallback(
    (v: string) => {
      setDraftBase(null);
      const n = Number(v);
      if (!v.trim() || !Number.isFinite(n) || v === format(value)) {
        setDraft(format(value));
        return;
      }
      const message = validate?.(n);
      setError(message ?? '');
      if (message) {
        setDraft(format(value));
        return;
      }
      const clamped = Math.min(max, Math.max(min, n));
      const next = precision == null ? clamped : roundToPrecision(clamped, precision);
      onChange(next);
      setDraft(format(next));
    },
    [format, max, min, onChange, precision, validate, value]
  );
  const finish = (v: string) => {
    if (draftBase !== null && !needsReview) commit(v);
  };
  const commitRef = useRef(finish);
  commitRef.current = finish;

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
      if (disabled || e.button !== 0) return;
      e.preventDefault();
      scrubCleanup.current?.();
      const startX = e.clientX;
      const startValue = value;
      const sens = scrubSensitivity ?? Math.max(1, step) / 2;
      let pendingValue: number | undefined;
      const pointerId = e.pointerId;
      const handleMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dx = ev.clientX - startX;
        const next = startValue + dx * sens;
        const clamped = Math.min(max, Math.max(min, next));
        const snapped = Math.round(clamped / step) * step;
        const result = Math.min(max, Math.max(min, snapped));
        const message = validate?.(result);
        setError(message ?? '');
        pendingValue = message ? undefined : result;
        if (!message) setDraft(format(result));
      };
      const cleanup = () => {
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('blur', cancel);
        scrubCleanup.current = null;
      };
      const cancel = () => {
        cleanup();
        setDraft(format(startValue));
      };
      const handleUp = (event: PointerEvent) => {
        if (event.pointerId !== pointerId) return;
        cleanup();
        if (pendingValue !== undefined && pendingValue !== startValue) onChange(pendingValue);
        setDraft(format(pendingValue ?? startValue));
      };
      scrubCleanup.current = cleanup;
      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('blur', cancel);
    },
    [disabled, format, max, min, onChange, scrubSensitivity, step, validate, value]
  );

  const input = (
      <input
        aria-label={compact ? label : undefined}
        type="number"
        value={draft}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          focused.current = true;
          setDraftBase(base => base ?? value);
          setError('');
          setDraft(e.target.value);
        }}
        onFocus={(e) => {
          focused.current = true;
          e.target.select();
        }}
        onBlur={(e) => {
          if (!focused.current) return;
          focused.current = false;
          finish(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            focused.current = false;
            setDraftBase(null);
            setDraft(format(value));
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className={compact
          ? 'w-full min-w-0 rounded bg-transparent px-0.5 py-1 text-center text-xs tabular-nums outline-cyan-600 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none'
          : 'ws-input text-right tabular-nums'}
      />
  );
  return <>
    {compact ? <label title={label} className="flex items-center gap-1">
      {input}<span className="text-[10px]">{unit}</span>
    </label> : <Field label={label} unit={unit} onScrubStart={onScrubStart}>{input}</Field>}
    {error && <p role="alert" className={compact ? 'absolute mt-1 w-40 rounded bg-white p-1 text-xs text-red-700 shadow' : 'text-xs text-red-600'}>{error}</p>}
    {needsReview && <div role="group" aria-label={`Review ${label.toLowerCase()} change`} className="my-1 space-y-1 rounded border p-2 text-xs">
      <p aria-live="polite">{label} changed while you were editing. Shared value: {format(value)} {unit}. Your entry: {draft} {unit}.</p>
      <button type="button" className="mr-3 underline" onClick={() => { setDraftBase(null); setDraft(format(value)); }}>Keep shared value</button>
      <button type="button" className="underline" onClick={() => commit(draft)}>Use my value</button>
    </div>}
  </>;
}

interface FieldProps {
  label: string;
  unit?: string;
  children: ReactNode;
  onScrubStart?: (e: React.PointerEvent) => void;
}

export function Field({ label, unit, children, onScrubStart }: FieldProps) {
  return (
    <label className="inspector-field grid grid-cols-[minmax(0,1fr)_minmax(0,min(50%,112px))] items-center gap-2 py-1"
      onClick={onScrubStart ? event => {
        if (!(event.target instanceof Element) || !event.target.closest('input, select, textarea, button')) {
          event.preventDefault();
        }
      } : undefined}>
      <span
        className={`text-[11px] text-[color:var(--muted-foreground)] break-words leading-snug ${
          onScrubStart ? 'cursor-ew-resize select-none' : ''
        }`}
        onPointerDown={onScrubStart}
        title={onScrubStart ? 'Drag to scrub' : undefined}
      >
        {label}
      </span>
      <span className="flex min-w-0 items-center gap-1 [&>input]:min-w-0">
        {children}
        {unit && (
          <span className="text-[10px] text-[color:var(--muted-foreground)] w-5 shrink-0">{unit}</span>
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
  onBlur,
  testId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  onBlur?: () => void;
  testId?: string;
}) {
  return (
    <Field label={label}>
      <input
        type="text"
        data-testid={testId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        className="ws-input"
      />
    </Field>
  );
}

/** Keep a written site instruction together as one edit, including spaces and line breaks. */
export function DrawingNoteField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const write = useRef(onChange);
  write.current = onChange;
  const commit = useCallback(() => {
    if (pending.current === null) return;
    const text = pending.current.trim();
    pending.current = null;
    write.current(text);
    setDraft(null);
  }, []);
  useEffect(() => {
    // Autosave can fire between words. Flush to the model without replacing the
    // focused textarea or moving its caret. Blur finalises the edit.
    const flush = () => {
      if (pending.current !== null) write.current(pending.current.trim());
    };
    window.addEventListener(COMMIT_DRAFTS_EVENT, flush);
    return () => {
      window.removeEventListener(COMMIT_DRAFTS_EVENT, flush);
      if (pending.current !== null) write.current(pending.current.trim());
    };
  }, [commit]);
  return <label className="mb-2 block text-xs">
    Installation detail / drawing reference
    <textarea rows={4} maxLength={2000} className="ws-input mt-1 block w-full resize-y" value={draft ?? value}
      onChange={e => { pending.current = e.target.value; setDraft(e.target.value); }}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          pending.current = null;
          setDraft(null);
          e.currentTarget.blur();
        }
      }} />
    <span className="text-[color:var(--muted-foreground)]" aria-hidden="true">{(draft ?? value).length} / 2000</span>
  </label>;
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
