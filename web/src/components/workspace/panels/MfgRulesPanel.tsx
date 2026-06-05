import { useEffect, useRef, useState } from 'react';
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  ChevronDoubleDownIcon,
  PlusIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { newId } from '../../../lib/ids';
import type { MfgEffect, MfgRule } from '@lamna/types';
import { PredicateEditor } from '../mfg/MfgPredicateEditor';

const EDGES: Array<'front' | 'back' | 'left' | 'right'> = ['front', 'back', 'left', 'right'];
const EMPTY_RULES: MfgRule[] = [];

/**
 * Manufacturing rules editor. Rules are evaluated top-down by
 * `applyMfgRules()` during cutlist generation, so reordering = priority.
 * Each rule pairs a recursive predicate (`when`) with a single set of
 * effects (`then`) that patch the matching cutlist row.
 */
export function MfgRulesPanel() {
  const rules = useDesignStore((s) => s.state.mfgRules) ?? EMPTY_RULES;
  const addRule = useDesignStore((s) => s.addMfgRule);
  const updateRule = useDesignStore((s) => s.updateMfgRule);
  const removeRule = useDesignStore((s) => s.removeMfgRule);
  const reorder = useDesignStore((s) => s.reorderMfgRule);
  const highlightRuleId = useWorkspaceStore((s) => s.mfgRulesHighlightRuleId);
  const setHighlightRuleId = useWorkspaceStore((s) => s.setMfgRulesHighlightRuleId);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const listRef = useRef<HTMLUListElement>(null);

  const ruleIdsKey = rules.map((r) => r.id).join('|');

  useEffect(() => {
    if (!highlightRuleId || !rules.some((r) => r.id === highlightRuleId)) return;
    setExpanded((s) => new Set(s).add(highlightRuleId));
    const t = window.setTimeout(() => {
      listRef.current?.querySelector(`[data-rule-id="${highlightRuleId}"]`)?.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }, 80);
    return () => window.clearTimeout(t);
  }, [highlightRuleId, ruleIdsKey, rules]);

  const onAdd = () => {
    const id = newId('mfgrule');
    addRule({
      id,
      name: `Rule ${rules.length + 1}`,
      enabled: true,
      when: { field: 'always', op: 'truthy' },
      then: {},
    });
    setExpanded((s) => new Set(s).add(id));
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <WrenchScrewdriverIcon className="size-3.5" />
        <span className="font-semibold">Mfg Rules</span>
        <span className="text-[10px] text-[color:var(--muted-foreground)]">
          {rules.length} rule{rules.length === 1 ? '' : 's'}
        </span>
        <button
          type="button"
          onClick={() => {
            const id = newId('mfgrule');
            addRule({
              id,
              name: 'Adjacent swing-door review',
              enabled: true,
              when: { field: 'placementWarnings', op: 'contains', value: 'adjacent-swing-door' },
              then: { flagReview: 'Adjacent swing door clearance — verify ~450 mm' },
            });
            setExpanded((s) => new Set(s).add(id));
          }}
          className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 px-1.5 py-0.5 text-[10px] text-amber-900 dark:text-amber-100 hover:bg-amber-500/10"
          title="T-W7a preset — flags cutlist rows when placementWarnings includes adjacent-swing-door"
        >
          + Swing clearance
        </button>
        <button
          type="button"
          onClick={onAdd}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)]"
        >
          <PlusIcon className="size-3" />
          Rule
        </button>
      </div>
      {rules.length === 0 && (
        <p className="px-3 py-4 text-[11px] text-[color:var(--muted-foreground)]">
          No manufacturing rules yet. Rules apply per cutlist row in declaration
          order — predicates can combine via AND / OR / NOT.
        </p>
      )}
      <ul ref={listRef} className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {rules.map((rule, idx) => {
          const isOpen = expanded.has(rule.id);
          const isHighlight = highlightRuleId === rule.id;
          return (
            <li
              key={rule.id}
              data-rule-id={rule.id}
              className={`px-2 py-1.5 ${isHighlight ? 'bg-amber-500/10 ring-1 ring-inset ring-amber-500/30' : ''}`}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setExpanded((s) => {
                      const next = new Set(s);
                      next.has(rule.id) ? next.delete(rule.id) : next.add(rule.id);
                      return next;
                    });
                    if (highlightRuleId === rule.id) setHighlightRuleId(null);
                  }}
                  className="text-[color:var(--muted-foreground)]"
                  title={isOpen ? 'Collapse' : 'Expand'}
                >
                  {isOpen ? (
                    <ChevronDownIcon className="size-3.5" />
                  ) : (
                    <ChevronRightIcon className="size-3.5" />
                  )}
                </button>
                <input
                  type="checkbox"
                  checked={rule.enabled !== false}
                  onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                  title="Enabled"
                />
                <input
                  defaultValue={rule.name}
                  onBlur={(e) => updateRule(rule.id, { name: e.currentTarget.value || rule.name })}
                  className="ws-input h-6 flex-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => reorder(rule.id, idx - 1)}
                  disabled={idx === 0}
                  className="text-[color:var(--muted-foreground)] disabled:opacity-30 hover:text-[color:var(--foreground)]"
                  title="Move up"
                >
                  <ChevronUpIcon className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => reorder(rule.id, idx + 1)}
                  disabled={idx === rules.length - 1}
                  className="text-[color:var(--muted-foreground)] disabled:opacity-30 hover:text-[color:var(--foreground)]"
                  title="Move down"
                >
                  <ChevronDoubleDownIcon className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Delete "${rule.name}"?`)) removeRule(rule.id);
                  }}
                  className="text-[color:var(--muted-foreground)] hover:text-red-600"
                >
                  <TrashIcon className="size-3.5" />
                </button>
              </div>
              {isOpen && (
                <div className="mt-2 pl-4 space-y-3 border-l border-[color:var(--border)]">
                  <textarea
                    placeholder="Description (why this rule exists)"
                    defaultValue={rule.description ?? ''}
                    onBlur={(e) => updateRule(rule.id, { description: e.currentTarget.value || undefined })}
                    rows={2}
                    className="ws-input text-[11px] w-full"
                  />
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)] mb-1">
                      When
                    </div>
                    <PredicateEditor
                      predicate={rule.when}
                      onChange={(p) => updateRule(rule.id, { when: p })}
                    />
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)] mb-1">
                      Then
                    </div>
                    <EffectEditor
                      effect={rule.then}
                      onChange={(e) => updateRule(rule.id, { then: e })}
                    />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function EffectEditor({
  effect,
  onChange,
}: {
  effect: MfgEffect;
  onChange: (e: MfgEffect) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Field label="Pre-mill (mm)">
        <input
          type="number"
          step={0.1}
          min={0}
          max={50}
          defaultValue={effect.premillMm ?? ''}
          onBlur={(e) => {
            const v = e.currentTarget.value;
            onChange({ ...effect, premillMm: v === '' ? undefined : Number(v) });
          }}
          className="ws-input h-6 text-[11px] w-full"
        />
      </Field>
      <Field label="Connector SKU">
        <input
          defaultValue={effect.connectorSku ?? ''}
          onBlur={(e) => onChange({ ...effect, connectorSku: e.currentTarget.value || undefined })}
          className="ws-input h-6 text-[11px] w-full"
        />
      </Field>
      <Field label="Hardware SKU">
        <input
          defaultValue={effect.hardwareSku ?? ''}
          onBlur={(e) => onChange({ ...effect, hardwareSku: e.currentTarget.value || undefined })}
          className="ws-input h-6 text-[11px] w-full"
        />
      </Field>
      <Field label="CNC tag">
        <input
          defaultValue={effect.cncTag ?? ''}
          onBlur={(e) => onChange({ ...effect, cncTag: e.currentTarget.value || undefined })}
          className="ws-input h-6 text-[11px] w-full"
        />
      </Field>
      <Field label="Flag for review">
        <input
          defaultValue={effect.flagReview ?? ''}
          onBlur={(e) => onChange({ ...effect, flagReview: e.currentTarget.value || undefined })}
          placeholder="reason"
          className="ws-input h-6 text-[11px] w-full"
        />
      </Field>
      <Field label="Block work order">
        <input
          defaultValue={effect.blockPublish ?? ''}
          onBlur={(e) => onChange({ ...effect, blockPublish: e.currentTarget.value || undefined })}
          placeholder="hard gate reason (cannot force)"
          className="ws-input h-6 text-[11px] w-full"
        />
      </Field>
      <Field label="Edge band">
        <div className="flex items-center gap-1">
          <input
            defaultValue={effect.edgeBand?.notation ?? ''}
            onBlur={(e) => {
              const notation = e.currentTarget.value;
              if (!notation) {
                onChange({ ...effect, edgeBand: undefined });
              } else {
                onChange({
                  ...effect,
                  edgeBand: {
                    notation,
                    edges: effect.edgeBand?.edges?.length ? effect.edgeBand.edges : ['front'],
                  },
                });
              }
            }}
            placeholder="2mm PVC"
            className="ws-input h-6 text-[11px] flex-1"
          />
        </div>
        <div className="flex flex-wrap gap-1 mt-1">
          {EDGES.map((edge) => {
            const on = effect.edgeBand?.edges?.includes(edge) ?? false;
            return (
              <button
                key={edge}
                type="button"
                onClick={() => {
                  if (!effect.edgeBand) return;
                  const next = on
                    ? effect.edgeBand.edges.filter((x) => x !== edge)
                    : [...effect.edgeBand.edges, edge];
                  if (next.length === 0) return;
                  onChange({ ...effect, edgeBand: { ...effect.edgeBand, edges: next } });
                }}
                disabled={!effect.edgeBand}
                className={`text-[9px] rounded border px-1 py-0.5 ${
                  on
                    ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] border-[color:var(--primary)]'
                    : 'border-[color:var(--border)]'
                }`}
              >
                {edge}
              </button>
            );
          })}
        </div>
      </Field>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
        {label}
      </span>
      {children}
    </label>
  );
}

export default MfgRulesPanel;
