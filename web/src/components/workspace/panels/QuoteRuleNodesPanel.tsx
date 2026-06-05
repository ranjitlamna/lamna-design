import {
  isRuleGroup,
  type QuoteRule,
  type QuoteRuleGroup,
  type QuoteRuleNode,
} from '@lamna/parametric';
import type { MfgPredicate } from '@lamna/types';
import { newId } from '../../../lib/ids';
import { PredicateEditor } from '../mfg/MfgPredicateEditor';

const defaultWhen = (): QuoteRule['when'] => ({ kind: 'always' });
const defaultMfgWhen = (): MfgPredicate => ({ field: 'always', op: 'truthy' });

function whenEditor(
  w: QuoteRule['when'],
  onChange: (w: QuoteRule['when']) => void
) {
  return (
    <select
      className="w-full text-[10px] rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1"
      value={w.kind}
      onChange={(e) => {
        const k = e.target.value;
        if (k === 'always') onChange({ kind: 'always' });
        else if (k === 'materialPresent') onChange({ kind: 'materialPresent', material: 'White Laminate' });
        else if (k === 'materialAreaAbove') onChange({ kind: 'materialAreaAbove', material: 'White Laminate', sqm: 1 });
        else if (k === 'totalAreaAbove') onChange({ kind: 'totalAreaAbove', sqm: 1 });
        else if (k === 'totalAreaBelow') onChange({ kind: 'totalAreaBelow', sqm: 100 });
        else if (k === 'rowCountAbove') onChange({ kind: 'rowCountAbove', count: 5 });
      }}
    >
      <option value="always">when: always</option>
      <option value="materialPresent">when: material present</option>
      <option value="materialAreaAbove">when: material area {">"} N m²</option>
      <option value="totalAreaAbove">when: total area {">"} N m²</option>
      <option value="totalAreaBelow">when: total area {"<"} N m²</option>
      <option value="rowCountAbove">when: row count {">"} N</option>
    </select>
  );
}

function patchWhen(
  w: QuoteRule['when'],
  field: 'material' | 'sqm' | 'count',
  raw: string
): QuoteRule['when'] {
  if (w.kind === 'materialPresent' && field === 'material') return { ...w, material: raw };
  if (w.kind === 'materialAreaAbove' && field === 'material') return { ...w, material: raw };
  if (w.kind === 'materialAreaAbove' && field === 'sqm') {
    const sqm = Number(raw);
    return { ...w, sqm: Number.isFinite(sqm) ? sqm : w.sqm };
  }
  if ((w.kind === 'totalAreaAbove' || w.kind === 'totalAreaBelow') && field === 'sqm') {
    const sqm = Number(raw);
    return { ...w, sqm: Number.isFinite(sqm) ? sqm : w.sqm };
  }
  if (w.kind === 'rowCountAbove' && field === 'count') {
    const count = Math.floor(Number(raw));
    return { ...w, count: Number.isFinite(count) ? count : w.count };
  }
  return w;
}

function WhenExtras({ rule, onChange }: { rule: QuoteRule; onChange: (r: QuoteRule) => void }) {
  const w = rule.when;
  if (w.kind === 'materialPresent') {
    return (
      <input
        className="w-full text-[10px] rounded border border-[color:var(--border)] px-1"
        value={w.material}
        onChange={(e) => onChange({ ...rule, when: patchWhen(w, 'material', e.target.value) })}
        placeholder="material name"
      />
    );
  }
  if (w.kind === 'materialAreaAbove') {
    return (
      <div className="grid grid-cols-2 gap-1">
        <input
          className="w-full text-[10px] rounded border border-[color:var(--border)] px-1"
          value={w.material}
          onChange={(e) => onChange({ ...rule, when: patchWhen(w, 'material', e.target.value) })}
          placeholder="material"
        />
        <input
          type="number"
          className="w-full text-[10px] rounded border border-[color:var(--border)] px-1"
          value={w.sqm}
          onChange={(e) => onChange({ ...rule, when: patchWhen(w, 'sqm', e.target.value) })}
          step={0.1}
          placeholder="m²"
        />
      </div>
    );
  }
  if (w.kind === 'totalAreaAbove' || w.kind === 'totalAreaBelow') {
    return (
      <input
        type="number"
        className="w-full text-[10px] rounded border border-[color:var(--border)] px-1"
        value={w.sqm}
        onChange={(e) => onChange({ ...rule, when: patchWhen(w, 'sqm', e.target.value) })}
        step={0.1}
        placeholder="m²"
      />
    );
  }
  if (w.kind === 'rowCountAbove') {
    return (
      <input
        type="number"
        className="w-full text-[10px] rounded border border-[color:var(--border)] px-1"
        value={w.count}
        onChange={(e) => onChange({ ...rule, when: patchWhen(w, 'count', e.target.value) })}
        placeholder="count"
      />
    );
  }
  return null;
}

function InnerList({
  value,
  onChange,
  depth = 0,
}: {
  value: QuoteRuleNode[];
  onChange: (next: QuoteRuleNode[]) => void;
  depth?: number;
}) {
  if (depth > 5) {
    return <p className="text-[9px] text-amber-700">Max nesting depth reached.</p>;
  }
  const nodes = value ?? [];
  const up = (i: number) => {
    if (i <= 0) return;
    const next = nodes.slice();
    [next[i - 1]!, next[i]!] = [next[i]!, next[i - 1]!];
    onChange(next);
  };
  const down = (i: number) => {
    if (i >= nodes.length - 1) return;
    const next = nodes.slice();
    [next[i]!, next[i + 1]!] = [next[i + 1]!, next[i]!];
    onChange(next);
  };

  return (
    <ul className="space-y-2 max-h-64 overflow-y-auto pl-0">
      {nodes.map((n, i) => (
        <li key={n.id} className="rounded border border-[color:var(--border)] p-1.5 space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] font-medium">
              {isRuleGroup(n) ? 'Group' : 'Rule'} · {n.label || n.id.slice(0, 6)}
            </span>
            <div className="flex items-center gap-0.5">
              <button type="button" className="text-[10px] px-0.5" onClick={() => up(i)} title="Up">
                ↑
              </button>
              <button type="button" className="text-[10px] px-0.5" onClick={() => down(i)} title="Down">
                ↓
              </button>
              <button
                type="button"
                className="text-[10px] text-red-600 px-0.5"
                onClick={() => onChange(nodes.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </div>
          </div>
          <input
            className="w-full text-[10px] rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1 py-0.5"
            value={n.label}
            onChange={(e) => {
              const label = e.target.value;
              onChange(nodes.map((x, j) => (j === i ? { ...x, label } : x)));
            }}
            placeholder="label"
          />
          {isRuleGroup(n) && (
            <>
              <div className="text-[9px] text-[color:var(--muted-foreground)]">Simple gate (cutlist-based)</div>
              {whenEditor(n.when, (w) => {
                onChange(nodes.map((x, j) => (j === i && isRuleGroup(x) ? { ...x, when: w } : x)) as QuoteRuleNode[]);
              })}
              <label className="flex items-center gap-1 text-[10px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={n.mfgWhen != null}
                  onChange={(e) => {
                    onChange(
                      nodes.map((x, j) =>
                        j === i && isRuleGroup(x)
                          ? { ...x, mfgWhen: e.target.checked ? defaultMfgWhen() : undefined }
                          : x
                      ) as QuoteRuleNode[]
                    );
                  }}
                />
                Mfg-style AND/OR gate (same editor as mfg rules)
              </label>
              {n.mfgWhen && (
                <div className="pt-1 border-t border-[color:var(--border)]">
                  <PredicateEditor
                    predicate={n.mfgWhen}
                    onChange={(pred) => {
                      onChange(
                        nodes.map((x, j) =>
                          j === i && isRuleGroup(x) ? { ...x, mfgWhen: pred } : x
                        ) as QuoteRuleNode[]
                      );
                    }}
                  />
                </div>
              )}
              <div className="text-[9px] text-[color:var(--muted-foreground)] pt-1">Children (nested rules)</div>
              <InnerList
                depth={depth + 1}
                value={n.rules}
                onChange={(child) => {
                  onChange(
                    nodes.map((x, j) => (j === i && isRuleGroup(x) ? { ...x, rules: child } : x)) as QuoteRuleNode[]
                  );
                }}
              />
              <div className="flex gap-1 pt-1">
                <button
                  type="button"
                  className="text-[9px] rounded border border-[color:var(--border)] px-1"
                  onClick={() =>
                    onChange(
                      nodes.map((x, j) =>
                        j === i && isRuleGroup(x)
                          ? {
                              ...x,
                              rules: [
                                ...x.rules,
                                { id: newId('qrt'), label: 'Rule', when: defaultWhen() } satisfies QuoteRule,
                              ],
                            }
                          : x
                      ) as QuoteRuleNode[]
                    )
                  }
                >
                  + rule
                </button>
                <button
                  type="button"
                  className="text-[9px] rounded border border-[color:var(--border)] px-1"
                  onClick={() =>
                    onChange(
                      nodes.map((x, j) =>
                        j === i && isRuleGroup(x)
                          ? {
                              ...x,
                              rules: [
                                ...x.rules,
                                {
                                  id: newId('qrg'),
                                  label: 'Group',
                                  when: defaultWhen(),
                                  rules: [],
                                } satisfies QuoteRuleGroup,
                              ],
                            }
                          : x
                      ) as QuoteRuleNode[]
                    )
                  }
                >
                  + sub-group
                </button>
              </div>
            </>
          )}
          {!isRuleGroup(n) && (
            <>
              {whenEditor(n.when, (w) => {
                onChange(nodes.map((x, j) => (j === i && !isRuleGroup(x) ? { ...x, when: w } : x)) as QuoteRuleNode[]);
              })}
              <WhenExtras
                rule={n}
                onChange={(r) => onChange(nodes.map((x, j) => (j === i ? r : x)) as QuoteRuleNode[])}
              />
              <div className="grid grid-cols-2 gap-1">
                <input
                  type="number"
                  className="text-[10px] rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1"
                  placeholder="flat amount"
                  value={n.amount ?? ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? undefined : Number(e.target.value);
                    onChange(
                      nodes.map((x, j) =>
                        j === i && !isRuleGroup(x) ? { ...x, amount: v } : x
                      ) as QuoteRuleNode[]
                    );
                  }}
                />
                <input
                  type="number"
                  className="text-[10px] rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1"
                  placeholder="% of subtotal (e.g. 5)"
                  value={n.pctOfSubtotal !== undefined ? n.pctOfSubtotal * 100 : ''}
                  onChange={(e) => {
                    const v = e.target.value === '' ? undefined : Number(e.target.value) / 100;
                    onChange(
                      nodes.map((x, j) =>
                        j === i && !isRuleGroup(x) ? { ...x, pctOfSubtotal: v } : x
                      ) as QuoteRuleNode[]
                    );
                  }}
                />
              </div>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function QuoteRuleNodesPanel({
  value,
  onChange,
}: {
  value: QuoteRuleNode[] | undefined;
  onChange: (next: QuoteRuleNode[]) => void;
}) {
  const nodes = value ?? [];

  return (
    <div className="space-y-2 rounded border border-[color:var(--border)] p-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold">Nested quote rules</span>
        <div className="flex gap-1">
          <button
            type="button"
            className="text-[10px] rounded border border-[color:var(--border)] px-1.5 py-0.5 hover:bg-[color:var(--muted)]"
            onClick={() =>
              onChange([
                ...nodes,
                {
                  id: newId('qrt'),
                  label: 'Surcharge',
                  when: defaultWhen(),
                } satisfies QuoteRule,
              ])
            }
          >
            + rule
          </button>
          <button
            type="button"
            className="text-[10px] rounded border border-[color:var(--border)] px-1.5 py-0.5 hover:bg-[color:var(--muted)]"
            onClick={() =>
              onChange([
                ...nodes,
                {
                  id: newId('qrg'),
                  label: 'Gated group',
                  when: defaultWhen(),
                  rules: [],
                } satisfies QuoteRuleGroup,
              ])
            }
          >
            + group
          </button>
        </div>
      </div>
      {nodes.length === 0 ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Add rules or AND/OR groups; groups can nest rules and use the mfg-style predicate tree as an extra gate.
        </p>
      ) : null}
      <InnerList value={nodes} onChange={onChange} />
    </div>
  );
}
