import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import type { MfgPredicate, MfgPredicateAtom } from '@lamna/types';

export const FIELDS = [
  'componentType',
  'subUnit',
  'materialTag',
  'width',
  'height',
  'depth',
  'thickness',
  'shelves',
  'drawers',
  'edgeFront',
  'edgeBack',
  'edgeLeft',
  'edgeRight',
  'always',
] as const;

export const OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'truthy'] as const;

export function isAtom(p: MfgPredicate): p is MfgPredicateAtom {
  return 'field' in p;
}
export function isAll(p: MfgPredicate): p is { all: MfgPredicate[] } {
  return 'all' in p;
}
export function isAny(p: MfgPredicate): p is { any: MfgPredicate[] } {
  return 'any' in p;
}
export function isNot(p: MfgPredicate): p is { not: MfgPredicate } {
  return 'not' in p;
}

/**
 * Recursive AND / OR / NOT editor bound to {@link MfgPredicate} (shared by
 * Mfg Rules dock panel and Quote panel scratch rule).
 */
export function PredicateEditor({
  predicate,
  onChange,
  onDelete,
}: {
  predicate: MfgPredicate;
  onChange: (p: MfgPredicate) => void;
  onDelete?: () => void;
}) {
  if (isAtom(predicate)) {
    return (
      <AtomEditor atom={predicate} onChange={onChange} onDelete={onDelete} onWrap={onChange} />
    );
  }
  const childKey: 'all' | 'any' | 'not' = isAll(predicate) ? 'all' : isAny(predicate) ? 'any' : 'not';
  const children: MfgPredicate[] = isNot(predicate)
    ? [predicate.not]
    : (predicate as { all?: MfgPredicate[]; any?: MfgPredicate[] })[childKey === 'all' ? 'all' : 'any'] ?? [];
  const label = childKey.toUpperCase();
  return (
    <div className="rounded border border-[color:var(--border)] p-1.5 space-y-1.5 bg-[color:var(--muted)]/30">
      <div className="flex items-center gap-1">
        <span className="text-[10px] font-semibold text-[color:var(--primary)]">{label}</span>
        {childKey !== 'not' && (
          <button
            type="button"
            onClick={() =>
              onChange({
                [childKey]: [
                  ...children,
                  { field: 'componentType', op: 'eq', value: '' } as MfgPredicateAtom,
                ],
              } as MfgPredicate)
            }
            className="ml-auto text-[10px] inline-flex items-center gap-0.5 hover:text-[color:var(--primary)]"
            title="Add child predicate"
          >
            <PlusIcon className="size-3" />
            atom
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="text-[color:var(--muted-foreground)] hover:text-red-600"
            title="Remove this group"
          >
            <TrashIcon className="size-3" />
          </button>
        )}
      </div>
      <div className="space-y-1">
        {children.map((c, i) => (
          <PredicateEditor
            key={i}
            predicate={c}
            onChange={(np) => {
              if (childKey === 'not') {
                onChange({ not: np });
              } else {
                const next = [...children];
                next[i] = np;
                onChange({ [childKey]: next } as MfgPredicate);
              }
            }}
            onDelete={
              childKey === 'not'
                ? undefined
                : () => {
                    const next = children.filter((_, j) => j !== i);
                    if (next.length === 0) onChange({ field: 'always', op: 'truthy' });
                    else onChange({ [childKey]: next } as MfgPredicate);
                  }
            }
          />
        ))}
      </div>
    </div>
  );
}

function AtomEditor({
  atom,
  onChange,
  onDelete,
  onWrap,
}: {
  atom: MfgPredicateAtom;
  onChange: (p: MfgPredicateAtom) => void;
  onDelete?: () => void;
  onWrap: (p: MfgPredicate) => void;
}) {
  const wantsValue = atom.op !== 'truthy';
  return (
    <div className="flex flex-wrap items-center gap-1 rounded border border-[color:var(--border)] p-1.5">
      <select
        value={atom.field}
        onChange={(e) => onChange({ ...atom, field: e.target.value as MfgPredicateAtom['field'] })}
        className="ws-input h-6 text-[11px]"
      >
        {FIELDS.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
      <select
        value={atom.op}
        onChange={(e) => onChange({ ...atom, op: e.target.value as MfgPredicateAtom['op'] })}
        className="ws-input h-6 text-[11px]"
      >
        {OPS.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      {wantsValue && (
        <input
          defaultValue={Array.isArray(atom.value) ? atom.value.join(',') : (atom.value ?? '').toString()}
          onBlur={(e) => {
            const raw = e.currentTarget.value;
            const parsed: MfgPredicateAtom['value'] =
              atom.op === 'in'
                ? raw
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean)
                : Number.isFinite(Number(raw)) && raw.trim() !== '' && !isNaN(Number(raw))
                  ? Number(raw)
                  : raw;
            onChange({ ...atom, value: parsed });
          }}
          placeholder={atom.op === 'in' ? 'a, b, c' : 'value'}
          className="ws-input h-6 text-[11px] flex-1 min-w-[80px]"
        />
      )}
      <div className="ml-auto flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => onWrap({ all: [atom, { field: 'componentType', op: 'eq', value: '' }] })}
          className="text-[9px] rounded border border-[color:var(--border)] px-1 py-0.5 hover:bg-[color:var(--muted)]"
          title="Wrap in AND"
        >
          AND
        </button>
        <button
          type="button"
          onClick={() => onWrap({ any: [atom, { field: 'componentType', op: 'eq', value: '' }] })}
          className="text-[9px] rounded border border-[color:var(--border)] px-1 py-0.5 hover:bg-[color:var(--muted)]"
          title="Wrap in OR"
        >
          OR
        </button>
        <button
          type="button"
          onClick={() => onWrap({ not: atom })}
          className="text-[9px] rounded border border-[color:var(--border)] px-1 py-0.5 hover:bg-[color:var(--muted)]"
          title="Wrap in NOT"
        >
          NOT
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className="text-[color:var(--muted-foreground)] hover:text-red-600 ml-1"
          >
            <TrashIcon className="size-3" />
          </button>
        )}
      </div>
    </div>
  );
}
