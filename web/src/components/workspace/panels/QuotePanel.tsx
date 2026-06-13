import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { contextFor, evaluatePredicate, generateCutlist } from '@lamna/parametric';
import type { MfgPredicate, MfgRule } from '@lamna/types';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesign } from '../../../hooks/useDesigns';
import { useSalesChannels } from '../../../hooks/useCatalog';
import {
  useQuote,
  useQuoteRevisions,
  useSaveQuoteRevision,
  useCreatePaymentLink,
  usePaymentSession,
  useQuoteDiff,
  usePublishQuoteToPlus,
  usePlusPaymentLinks,
  useCreatePlusPaymentLink,
  quotePdfUrl,
  type QuoteParams,
  type QuoteAddon,
} from '../../../hooks/useQuote';
import { newId } from '../../../lib/ids';
import { useDesignStore, moduleSignature } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { PredicateEditor } from '../mfg/MfgPredicateEditor';
import { QuoteRuleNodesPanel } from './QuoteRuleNodesPanel';
import type { QuoteRuleNode } from '@lamna/parametric';

const PRESETS: Array<{ id: string; label: string; overhead: number; margin: number; tax: number }> = [
  { id: 'standard', label: 'Standard (10/20/18)', overhead: 0.1, margin: 0.2, tax: 0.18 },
  { id: 'premium', label: 'Premium (15/35/18)', overhead: 0.15, margin: 0.35, tax: 0.18 },
  { id: 'cost', label: 'Cost only', overhead: 0, margin: 0, tax: 0 },
];

const REGIONS: Array<{ code: string; label: string }> = [
  { code: '', label: 'Default tax %' },
  { code: 'IN', label: 'India · GST 18%' },
  { code: 'IN-MH', label: 'India · MH GST' },
  { code: 'IN-DL', label: 'India · DL GST' },
  { code: 'AE', label: 'UAE · VAT 5%' },
  { code: 'GB', label: 'UK · VAT 20%' },
  { code: 'US', label: 'US · No federal' },
  { code: 'NONE', label: 'Tax-free' },
];

const fmt = (cur: string, n: number) =>
  `${cur === 'INR' ? '\u20B9' : cur + ' '}${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function QuotePanel() {
  const designId = useOptionalDesignId();
  const [presetId, setPresetId] = useState('standard');
  const [region, setRegion] = useState('');
  const [addons, setAddons] = useState<QuoteAddon[]>([]);
  const [displayCurrencies, setDisplayCurrencies] = useState<string[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [revisionLabel, setRevisionLabel] = useState('');
  const [diffFrom, setDiffFrom] = useState<number | undefined>();
  const [diffTo, setDiffTo] = useState<number | undefined>();
  const [paymentSessionId, setPaymentSessionId] = useState<string | null>(null);
  const [scratchOpen, setScratchOpen] = useState(false);
  const [scratchWhen, setScratchWhen] = useState<MfgPredicate>({ field: 'always', op: 'truthy' });
  const [quoteSubtab, setQuoteSubtab] = useState<'pricing' | 'rules' | 'revisions'>('pricing');
  const [ruleNodes, setRuleNodes] = useState<QuoteRuleNode[] | undefined>(undefined);
  const [salesChannelId, setSalesChannelId] = useState<string | undefined>(undefined);
  const [currencyOverride, setCurrencyOverride] = useState('');
  const createPayment = useCreatePaymentLink(designId);
  const designDetail = useDesign(designId ?? null);
  const salesChannelsQ = useSalesChannels();
  // Phase 0.7 — one customer-facing LamnaPlus quotation per design.
  const publishToPlus = usePublishQuoteToPlus(designId);
  const plusLinks = usePlusPaymentLinks(designId, quoteSubtab === 'revisions');
  const createPlusLink = useCreatePlusPaymentLink(designId);

  useEffect(() => {
    const d = designDetail.data?.salesChannelId;
    if (d) setSalesChannelId(d);
  }, [designId, designDetail.data?.salesChannelId]);
  const paymentSession = usePaymentSession(designId, paymentSessionId);

  const signature = useDesignStore((s) => moduleSignature(s.state));
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const mfgRules = useDesignStore((s) => s.state.mfgRules);
  const addMfgRule = useDesignStore((s) => s.addMfgRule);
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const setPanelCollapsed = useWorkspaceStore((s) => s.setPanelCollapsed);
  const catalogChannel = useWorkspaceStore((s) => s.catalogChannel);
  const catalogRegion = useWorkspaceStore((s) => s.catalogRegion);

  const preset = PRESETS.find((p) => p.id === presetId)!;
  const params: QuoteParams = useMemo(
    () => ({
      overheadPct: preset.overhead,
      marginPct: preset.margin,
      ...(region ? { region } : { taxPct: preset.tax }),
      ...(addons.length ? { addons } : {}),
      ...(displayCurrencies.length ? { displayCurrencies } : {}),
      ...(catalogChannel.trim() ? { catalogChannel: catalogChannel.trim() } : {}),
      ...(catalogRegion.trim() ? { catalogRegion: catalogRegion.trim() } : {}),
      ...(ruleNodes !== undefined && ruleNodes.length > 0 ? { ruleNodes } : {}),
      ...(salesChannelId ? { salesChannelId } : {}),
      ...(currencyOverride.trim().length >= 3
        ? { currency: currencyOverride.trim().toUpperCase().slice(0, 8) }
        : {}),
    }),
    [
      preset,
      region,
      addons,
      displayCurrencies,
      catalogChannel,
      catalogRegion,
      ruleNodes,
      salesChannelId,
      currencyOverride,
    ]
  );
  const q = useQuote(designId, params);
  const revisions = useQuoteRevisions(designId);
  const saveRev = useSaveQuoteRevision(designId);
  const diff = useQuoteDiff(designId, diffFrom, diffTo);

  const selectedMod = useMemo(() => {
    void signature;
    if (!designId || !selectedModuleId || !selectedRoomId) return null;
    const room = useDesignStore.getState().state.rooms.find((r) => r.id === selectedRoomId);
    return room?.modules.find((m) => m.id === selectedModuleId) ?? null;
  }, [designId, signature, selectedModuleId, selectedRoomId]);

  const rulePreview = useMemo(() => {
    void signature;
    const list = (mfgRules ?? []) as MfgRule[];
    if (!selectedMod) return [];
    const rows = generateCutlist([selectedMod]);
    const row = rows[0];
    if (!row) return [];
    const ctx = contextFor(row, selectedMod);
    return list
      .filter((r) => r.enabled !== false)
      .map((r) => ({ id: r.id, name: r.name, hit: evaluatePredicate(r.when, ctx) }));
  }, [selectedMod, mfgRules, signature]);

  if (!designId) {
    return <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Open a design to build a quote.</p>;
  }

  const addAddon = () => {
    const amt = Number(newAmount);
    if (!newLabel.trim() || !Number.isFinite(amt)) return;
    setAddons((xs) => [...xs, { label: newLabel.trim(), amount: amt }]);
    setNewLabel('');
    setNewAmount('');
  };

  const handleSave = async () => {
    try {
      await saveRev.mutateAsync({ label: revisionLabel.trim() || undefined, inputs: params });
      toast.success('Quote revision saved');
      setRevisionLabel('');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save revision');
    }
  };

  return (
    <div className="p-3 space-y-3">
      <div className="flex gap-1 text-[10px]">
        {(
          [
            ['pricing', 'Pricing'],
            ['rules', 'Rule tree'],
            ['revisions', 'Revisions'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setQuoteSubtab(id)}
            className={`flex-1 rounded border px-2 py-0.5 ${
              quoteSubtab === id
                ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/15 text-[color:var(--foreground)]'
                : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {quoteSubtab === 'rules' && (
        <QuoteRuleNodesPanel value={ruleNodes} onChange={setRuleNodes} />
      )}

      <div
        className={`rounded border border-[color:var(--border)] bg-[color:var(--card)] p-2 space-y-2${
          quoteSubtab !== 'pricing' ? ' hidden' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold">Manufacturing rules</span>
          <button
            type="button"
            className="text-[10px] rounded border border-[color:var(--border)] px-1.5 py-0.5 hover:bg-[color:var(--muted)]"
            onClick={() => {
              setPanelVisible('mfg-rules', true);
              setPanelCollapsed('mfg-rules', false);
            }}
          >
            Open Mfg Rules
          </button>
        </div>
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          Predicates use the same AND / OR / NOT tree as the dock panel. Build a draft here, then add it to the design
          or tune effects in <strong>Mfg Rules</strong>.
        </p>
        {!selectedMod ? (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Select a cabinet/module on the plan to preview which rules match its first cutlist row.
          </p>
        ) : (
          <div className="space-y-1">
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              Preview for <span className="font-mono text-[color:var(--foreground)]">{selectedMod.id.slice(-8)}</span>{' '}
              ({rulePreview.filter((x) => x.hit).length}/{rulePreview.length} rules match)
            </p>
            <ul className="max-h-24 overflow-y-auto text-[10px] space-y-0.5 font-mono">
              {rulePreview.map((r) => (
                <li key={r.id} className={r.hit ? 'text-emerald-700' : 'text-[color:var(--muted-foreground)]'}>
                  {r.hit ? '●' : '○'} {r.name}
                </li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="button"
          className="text-[10px] w-full rounded border border-[color:var(--border)] py-1 hover:bg-[color:var(--muted)]"
          onClick={() => setScratchOpen((o) => !o)}
        >
          {scratchOpen ? 'Hide' : 'Show'} scratch rule (when…)
        </button>
        {scratchOpen && (
          <div className="space-y-2 pt-1 border-t border-[color:var(--border)]">
            <PredicateEditor predicate={scratchWhen} onChange={setScratchWhen} />
            <button
              type="button"
              className="w-full text-[11px] rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] py-1.5 font-medium"
              onClick={() => {
                addMfgRule({
                  id: newId('mfgrule'),
                  name: `From quote ${new Date().toLocaleDateString()}`,
                  enabled: true,
                  when: scratchWhen,
                  then: {},
                });
                toast.success('Rule added — open Mfg Rules to set effects (premill, flags, …).');
                setScratchWhen({ field: 'always', op: 'truthy' });
              }}
            >
              Add rule to design
            </button>
          </div>
        )}
      </div>

      <div className={quoteSubtab !== 'pricing' ? 'hidden' : 'space-y-3'}>
      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Pricing preset
        </label>
        <div className="flex gap-1">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={`flex-1 text-[11px] py-1 rounded border ${
                p.id === presetId
                  ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] border-[color:var(--primary)]'
                  : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
              }`}
              title={`Overhead ${p.overhead * 100}% · Margin ${p.margin * 100}% · GST ${p.tax * 100}%`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Region
        </label>
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
        >
          {REGIONS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Sales channel (list pricing + default currency)
        </label>
        <select
          value={salesChannelId ?? ''}
          onChange={(e) => setSalesChannelId(e.target.value || undefined)}
          className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
        >
          <option value="">(Design / project default)</option>
          {(salesChannelsQ.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} — {c.currencyCode}
            </option>
          ))}
        </select>
        <p className="text-[9px] text-[color:var(--muted-foreground)] mt-0.5">
          Set on the design in the catalog bar; override here for quote-only pricing.
        </p>
      </div>

      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Quote currency override
        </label>
        <input
          value={currencyOverride}
          onChange={(e) => setCurrencyOverride(e.target.value.toUpperCase())}
          maxLength={8}
          placeholder="e.g. USD (optional)"
          className="w-full text-[11px] font-mono px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
        />
        <p className="text-[9px] text-[color:var(--muted-foreground)] mt-0.5">Leave empty to use the channel or INR.</p>
      </div>

      <div>
        <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-1">
          Add-ons
        </label>
        <div className="space-y-1">
          {addons.map((a, i) => (
            <div
              key={`${a.label}-${i}`}
              className="flex items-center justify-between text-[11px] px-2 py-1 rounded border border-[color:var(--border)]"
            >
              <span>{a.label}</span>
              <span className="flex items-center gap-2">
                <span className="font-mono">{(a.amount ?? 0).toFixed(2)}</span>
                <button
                  type="button"
                  className="text-[color:var(--muted-foreground)] hover:text-red-600"
                  onClick={() => setAddons((xs) => xs.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </span>
            </div>
          ))}
          <div className="flex gap-1">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Site delivery"
              className="flex-1 text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
            />
            <input
              type="number"
              value={newAmount}
              onChange={(e) => setNewAmount(e.target.value)}
              placeholder="Amount"
              className="w-20 text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] font-mono"
            />
            <button
              type="button"
              onClick={addAddon}
              className="text-[11px] px-2 py-1 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)]"
            >
              Add
            </button>
          </div>
        </div>
      </div>

      {q.isLoading && <p className="text-xs text-[color:var(--muted-foreground)]">Pricing…</p>}
      {q.error && <p className="text-xs text-red-600">Failed to build quote.</p>}

      {q.data && (
        <>
          <div className="rounded border border-[color:var(--border)]">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="bg-[color:var(--muted)] text-left">
                  <th className="px-2 py-1">Material</th>
                  <th className="px-2 py-1 text-right">m²</th>
                  <th className="px-2 py-1 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {q.data.summary.lines.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-2 py-3 text-center text-[color:var(--muted-foreground)]">
                      No priceable panels yet.
                    </td>
                  </tr>
                )}
                {q.data.summary.lines.map((l) => (
                  <tr key={`${l.material}-${l.thickness}`} className="border-t border-[color:var(--border)]">
                    <td className="px-2 py-1">{l.label}</td>
                    <td className="px-2 py-1 text-right font-mono">{l.areaSqm.toFixed(2)}</td>
                    <td className="px-2 py-1 text-right font-mono">{fmt(q.data.summary.currency, l.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-[11px] space-y-0.5">
            <Row label="Subtotal" v={fmt(q.data.summary.currency, q.data.summary.rawSubtotal)} />
            {q.data.summary.overheadPct > 0 && (
              <Row
                label={`Overhead (${(q.data.summary.overheadPct * 100).toFixed(0)}%)`}
                v={fmt(q.data.summary.currency, q.data.summary.overheadAmount)}
              />
            )}
            {q.data.summary.marginPct > 0 && (
              <Row
                label={`Margin (${(q.data.summary.marginPct * 100).toFixed(0)}%)`}
                v={fmt(q.data.summary.currency, q.data.summary.marginAmount)}
              />
            )}
            {q.data.summary.addons.map((a) => (
              <Row
                key={`${a.source}-${a.label}`}
                label={a.category ? `${a.category} · ${a.label}` : a.label}
                v={fmt(q.data.summary.currency, a.amount)}
              />
            ))}
            {q.data.summary.taxPct > 0 && (
              <Row
                label={`${q.data.summary.taxLabel} (${(q.data.summary.taxPct * 100).toFixed(0)}%)`}
                v={fmt(q.data.summary.currency, q.data.summary.taxAmount)}
              />
            )}
            <div className="flex justify-between items-baseline pt-2 mt-1 border-t border-[color:var(--border)]">
              <span className="font-medium">Total</span>
              <span className="text-base font-semibold font-mono">
                {fmt(q.data.summary.currency, q.data.summary.total)}
              </span>
            </div>
          </div>

          <CurrencyChips
            base={q.data.summary.currency}
            selected={displayCurrencies}
            onToggle={(c) =>
              setDisplayCurrencies((prev) =>
                prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
              )
            }
            conversions={q.data.summary.conversions ?? []}
          />

          <div className="flex gap-2">
            <a
              href={quotePdfUrl(designId, params)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 block text-center text-xs px-3 py-2 rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] hover:opacity-90"
            >
              Download PDF
            </a>
          </div>

          <div className="space-y-1 pt-2 border-t border-[color:var(--border)]">
            <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
              Save revision
            </label>
            <div className="flex gap-1">
              <input
                type="text"
                value={revisionLabel}
                onChange={(e) => setRevisionLabel(e.target.value)}
                placeholder="Customer accepted v2"
                className="flex-1 text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
              />
              <button
                type="button"
                onClick={handleSave}
                disabled={saveRev.isPending}
                className="text-[11px] px-3 py-1 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                {saveRev.isPending ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </>
      )}

      </div>

      {quoteSubtab === 'revisions' && revisions.data && revisions.data.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-[color:var(--border)]">
          <label className="block text-[11px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
            Revisions
          </label>
          <ul className="text-[11px] space-y-0.5 max-h-32 overflow-auto">
            {revisions.data.map((r) => (
              <li key={r.id} className="flex justify-between gap-2 items-center">
                <span>
                  v{r.revision} {r.label ? <span className="text-[color:var(--muted-foreground)]">· {r.label}</span> : null}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[color:var(--muted-foreground)]">
                    {r.total !== null ? fmt(r.currency, r.total) : '—'}
                  </span>
                  {r.total && r.total > 0 ? (
                    <button
                      type="button"
                      className="text-[10px] px-1.5 py-0.5 rounded border border-[color:var(--border)] hover:bg-[color:var(--accent)]"
                      disabled={createPayment.isPending}
                      onClick={async () => {
                        try {
                          const s = await createPayment.mutateAsync(r.revision);
                          setPaymentSessionId(s.sessionId);
                          toast.success(`Payment link minted for v${r.revision}`);
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : 'Failed to mint link');
                        }
                      }}
                    >
                      Pay link
                    </button>
                  ) : null}
                  {r.total && r.total > 0 ? (
                    <button
                      type="button"
                      className="text-[10px] px-1.5 py-0.5 rounded border border-[color:var(--border)] hover:bg-[color:var(--accent)]"
                      disabled={publishToPlus.isPending}
                      title="Publish this revision as the customer-facing LamnaPlus quotation"
                      onClick={async () => {
                        try {
                          const out = await publishToPlus.mutateAsync(r.revision);
                          toast.success(
                            `Quotation #${out.quotationId} ${out.action} in LamnaPlus (v${r.revision})`
                          );
                        } catch (e) {
                          toast.error(e instanceof Error ? e.message : 'Failed to publish to LamnaPlus');
                        }
                      }}
                    >
                      → Plus
                    </button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          {paymentSession.data && (
            <div className="text-[11px] mt-2 rounded border border-[color:var(--border)] p-2 space-y-1">
              {(paymentSession.data.provider === 'mock' ||
                paymentSession.data.checkoutUrl.includes('lamna.test')) && (
                <p className="text-[10px] rounded bg-amber-500/10 px-2 py-1 text-amber-800 dark:text-amber-200">
                  Demo checkout — no real charge. Replace the server payment adapter before customer use.
                </p>
              )}
              <div className="flex justify-between">
                <span className="font-medium">Payment v{paymentSession.data.revision}</span>
                <span
                  className={`font-mono uppercase tracking-wider text-[10px] px-1.5 py-0.5 rounded ${
                    paymentSession.data.status === 'paid'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : paymentSession.data.status === 'cancelled'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {paymentSession.data.status}
                </span>
              </div>
              <div className="flex justify-between text-[color:var(--muted-foreground)]">
                <span>Amount</span>
                <span className="font-mono">
                  {fmt(paymentSession.data.currency, paymentSession.data.amount)}
                </span>
              </div>
              <a
                href={paymentSession.data.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-[color:var(--primary)] underline"
              >
                {paymentSession.data.checkoutUrl}
              </a>
            </div>
          )}
          {plusLinks.data && (
            <div className="text-[11px] mt-2 rounded border border-[color:var(--border)] p-2 space-y-1">
              <div className="flex justify-between items-center">
                <span className="font-medium">
                  LamnaPlus quotation #{plusLinks.data.quotationId} · Razorpay links
                </span>
                <button
                  type="button"
                  className="text-[10px] px-1.5 py-0.5 rounded border border-[color:var(--border)] hover:bg-[color:var(--accent)]"
                  disabled={createPlusLink.isPending}
                  title="Mint a Razorpay payment link in LamnaPlus for the quotation grand total"
                  onClick={async () => {
                    try {
                      const link = await createPlusLink.mutateAsync({});
                      toast.success(`Payment link created: ${link.shortUrl}`);
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'Failed to create payment link');
                    }
                  }}
                >
                  New link
                </button>
              </div>
              {plusLinks.data.items.length === 0 ? (
                <p className="text-[color:var(--muted-foreground)]">No payment links yet.</p>
              ) : (
                plusLinks.data.items.slice(0, 5).map((l) => (
                  <div key={l.id} className="flex justify-between items-center gap-2">
                    <a
                      href={l.shortUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate text-[color:var(--primary)] underline"
                    >
                      {l.shortUrl}
                    </a>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[color:var(--muted-foreground)]">
                        {fmt(l.currency, Number(l.amount))}
                      </span>
                      <span
                        className={`font-mono uppercase tracking-wider text-[9px] px-1 py-0.5 rounded ${
                          l.status === 'paid'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : l.status === 'cancelled' || l.status === 'expired'
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {l.status}
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
          {revisions.data.length >= 2 && (
            <div className="flex items-center gap-1 text-[11px]">
              <span className="text-[color:var(--muted-foreground)]">Diff</span>
              <select
                value={diffFrom ?? ''}
                onChange={(e) => setDiffFrom(e.target.value ? Number(e.target.value) : undefined)}
                className="px-1 py-0.5 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
              >
                <option value="">from…</option>
                {revisions.data.map((r) => (
                  <option key={r.id} value={r.revision}>
                    v{r.revision}
                  </option>
                ))}
              </select>
              <span>→</span>
              <select
                value={diffTo ?? ''}
                onChange={(e) => setDiffTo(e.target.value ? Number(e.target.value) : undefined)}
                className="px-1 py-0.5 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
              >
                <option value="">to…</option>
                {revisions.data.map((r) => (
                  <option key={r.id} value={r.revision}>
                    v{r.revision}
                  </option>
                ))}
              </select>
            </div>
          )}
          {diff.data && (
            <div className="text-[11px] mt-2 rounded border border-[color:var(--border)] p-2 space-y-1">
              <div className="flex justify-between font-medium">
                <span>
                  v{diff.data.from.revision} → v{diff.data.to.revision}
                </span>
                <span className={diff.data.delta.total >= 0 ? 'text-emerald-600' : 'text-red-600'}>
                  {diff.data.delta.total >= 0 ? '+' : ''}
                  {fmt(diff.data.to.summary.currency, diff.data.delta.total)}
                </span>
              </div>
              {diff.data.lineDeltas.slice(0, 6).map((d) => (
                <div key={d.label} className="flex justify-between text-[color:var(--muted-foreground)]">
                  <span className="truncate">{d.label}</span>
                  <span
                    className={`font-mono ${d.delta > 0 ? 'text-emerald-600' : d.delta < 0 ? 'text-red-600' : ''}`}
                  >
                    {d.delta >= 0 ? '+' : ''}
                    {fmt(diff.data.to.summary.currency, d.delta)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Phase 11 — r6 — currency picker + readout. Lists the currencies present on
// the current quote's `conversions`; a chip becomes "selected" when it has
// been opted-in via the multi-currency display URL param. Selecting a chip
// re-fetches with that subset; deselecting all returns the full set.
const CURRENCY_CHOICES = ['USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD'];

function CurrencyChips({
  base,
  selected,
  onToggle,
  conversions,
}: {
  base: string;
  selected: string[];
  onToggle: (code: string) => void;
  conversions: Array<{ currency: string; fxRate: number; total: number; asOf?: string }>;
}) {
  const choices = CURRENCY_CHOICES.filter((c) => c !== base.toUpperCase());
  return (
    <div className="space-y-1.5 pt-2 border-t border-[color:var(--border)]">
      <div className="flex items-baseline justify-between">
        <span className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Show in other currencies
        </span>
        {conversions[0]?.asOf && (
          <span className="text-[10px] text-[color:var(--muted-foreground)]">
            FX {conversions[0].asOf}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {choices.map((c) => {
          const isOn = selected.includes(c);
          return (
            <button
              key={c}
              type="button"
              onClick={() => onToggle(c)}
              className={`text-[10px] px-1.5 py-0.5 rounded border ${
                isOn
                  ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)] border-[color:var(--primary)]'
                  : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
              }`}
            >
              {c}
            </button>
          );
        })}
      </div>
      {conversions.length > 0 && (
        <div className="space-y-0.5 text-[10px] font-mono">
          {conversions.map((c) => (
            <div key={c.currency} className="flex justify-between text-[color:var(--muted-foreground)]">
              <span>
                {c.currency}{' '}
                <span className="opacity-60">
                  (1 {base} ≈ {c.fxRate.toFixed(4)})
                </span>
              </span>
              <span>
                {c.currency} {c.total.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ label, v }: { label: string; v: string }) {
  return (
    <div className="flex justify-between text-[color:var(--muted-foreground)]">
      <span>{label}</span>
      <span className="font-mono">{v}</span>
    </div>
  );
}
