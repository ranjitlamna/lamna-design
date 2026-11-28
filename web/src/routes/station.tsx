import { factoryCopies, packingKey } from '@lamna/parametric';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  DocumentArrowDownIcon,
  QrCodeIcon,
  ArrowUturnLeftIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import {
  parseArtifacts,
  TRANSITIONS,
  useMarkPanelCut,
  useMarkPanelStage,
  useTransitionWorkOrder,
  useWorkOrder,
  useWorkOrderCoverage,
  WORK_ORDER_STATES,
  type WorkOrderState,
} from '../hooks/useWorkOrders';
import { PortalSwitcher } from '../components/layout/PortalSwitcher';
import { useComments } from '../hooks/useComments';
import { designApi } from '../lib/api';
import { FactoryDrawingButton } from '../components/workspace/FactoryDrawingButton';

interface ScanResult {
  workOrderId?: string;
  reason?: string;
  panel?: { copyId: string; batchKey: string; name: string; copy: number; cabinet?: string; unit?: string; location?: string; dimensions: string; board?: string };
  candidates?: { id: string; scope: string }[];
}

async function resolveQrToWorkOrderId(qrRaw: string): Promise<ScanResult> {
  try {
    const res = await designApi.post<ScanResult>('/lamnaplus/labels/resolve-station', { qrRaw });
    return res.data;
  } catch {
    return { reason: 'Label lookup failed. Retry or enter the work-order ID from the job card.' };
  }
}

/**
 * Shop-floor MES station. Operators open a work order (`/station/<id>`) to see
 * state transitions and attached artifacts. Panel-label QR codes (Plus v1 spec)
 * encode `did` + client revision — resolved via `POST /lamnaplus/labels/resolve-station`.
 * Factory panel scans are recorded in LamnaPlus (`label.scan` → Design webhook).
 *
 * The route is intentionally low-chrome: large hit targets, monospaced ids,
 * single-column layout — designed to be usable on a tablet bolted to a CNC.
 */
function markKindFor(state: WorkOrderState): 'panel.cut' | 'panel.drill' | 'panel.qc' | 'panel.pack' {
  if (state === 'drilling') return 'panel.drill';
  if (state === 'qc' || state === 'assembly') return 'panel.qc';
  if (state === 'dispatch') return 'panel.pack';
  return 'panel.cut';
}

export default function StationRoute() {
  const params = useParams<{ id?: string }>();
  if (!params.id) return <ScannerLanding />;
  return <StationView id={params.id} />;
}

function StationView({ id }: { id: string }) {
  const scanned = useLocation().state as { orderId?: string; panel?: ScanResult['panel'] } | null;
  const panel = scanned?.orderId === id ? scanned.panel : undefined;
  const woQ = useWorkOrder(id);
  const coverageQ = useWorkOrderCoverage(id);
  const commentsQ = useComments(woQ.data?.designId ?? null);
  const transition = useTransitionWorkOrder(id);
  const markCut = useMarkPanelCut(id);
  const markStage = useMarkPanelStage(id);
  const navigate = useNavigate();
  const [showDrift, setShowDrift] = useState(false);

  const [piecePage, setPiecePage] = useState(0);
  const pieces = useMemo(() => Array.from(factoryCopies(coverageQ.data?.labelRows ?? [])), [coverageQ.data?.labelRows]);
  const pages = Math.ceil(pieces.length / 50);
  const page = Math.min(piecePage, Math.max(0, pages - 1));
  const wo = woQ.data;
  const artifacts = useMemo(() => parseArtifacts(wo?.artifacts), [wo?.artifacts]);
  const next = wo ? TRANSITIONS[wo.state] : [];
  const driftActive = !!coverageQ.data?.drift;
  const cutKeys = new Set(coverageQ.data?.cutPanelKeys ?? []);
  const drillKeys = new Set(coverageQ.data?.drillPanelKeys ?? []);
  const qcKeys = new Set(coverageQ.data?.qcPanelKeys ?? []);
  const packedKeys = new Set(coverageQ.data?.packedPanelKeys ?? []);
  const stage = markKindFor(wo?.state ?? 'draft');
  const stageKeys = { 'panel.cut': cutKeys, 'panel.drill': drillKeys, 'panel.qc': qcKeys, 'panel.pack': packedKeys }[stage];
  const scannedDone = panel && (stageKeys.has(panel.copyId) || stageKeys.has(panel.batchKey));
  const missingCut = new Set(coverageQ.data?.missingCutKeys ?? []);
  const designCommentByPanel = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of commentsQ.data ?? []) {
      const key = c.anchorCutlistPanel?.trim();
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [commentsQ.data]);

  const onMarkStage = async (
    panelKey: string,
    panel: string,
    kind: 'panel.cut' | 'panel.drill' | 'panel.qc' | 'panel.pack'
  ) => {
    try {
      if (kind === 'panel.cut') {
        const r = await markCut.mutateAsync(panelKey);
        toast.success(r.alreadyCut ? `${panel} already marked cut` : `Marked ${panel} cut`);
        return;
      }
      const r = await markStage.mutateAsync({ panelKey, kind });
      const label = kind.replace('panel.', '');
      toast.success(r.already ? `${panel} already ${label}` : `Marked ${panel} ${label}`);
    } catch {
      toast.error('Could not mark panel');
    }
  };

  const onTransition = async (state: WorkOrderState) => {
    try {
      await transition.mutateAsync(state);
      toast.success(`Moved to ${state}`);
    } catch (err) {
       
      const code = (err as { response?: { data?: { error?: { code?: string; message?: string } } } })?.response?.data
        ?.error;
      toast.error(
        code?.code === 'MISSING_PANELS'
          ? code.message ?? 'Missing panels — cannot ship'
          : code?.code === 'INVALID_TRANSITION'
            ? 'Transition not allowed'
            : 'Update failed'
      );
    }
  };

  if (woQ.isLoading) return <Centered>Loading work order…</Centered>;
  if (woQ.error || !wo) {
    return (
      <Centered>
        <ExclamationTriangleIcon className="size-10 text-amber-500 mb-2" />
        <p className="text-lg font-semibold">Work order not found</p>
        <p className="text-sm text-slate-500 mt-1">id: <span className="font-mono">{id}</span></p>
        <button
          type="button"
          onClick={() => navigate('/station')}
          className="mt-6 inline-flex items-center gap-2 rounded-md bg-slate-900 text-white px-4 py-2 text-sm"
        >
          <QrCodeIcon className="size-4" /> Scan another
        </button>
      </Centered>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/station')}
            className="inline-flex items-center gap-1 text-sm text-slate-600 hover:text-slate-900"
          >
            <ArrowLeftIcon className="size-4" />
            Scan
          </button>
          <PortalSwitcher tone="slate" compact />
          <div className="flex-1 min-w-0">
            <h1 className="text-base font-semibold leading-tight">
              {wo.design?.name ?? 'Work order'}
            </h1>
            <p className="font-mono text-[11px] text-slate-500">{wo.id}</p>
            {wo.pinnedDesignRevision != null && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pinned at design revision{' '}
                <span className="font-mono text-slate-800">{wo.pinnedDesignRevision}</span>
                {wo.design?.currentVersion?.revision != null && (
                  <>
                    {' '}
                    · live head{' '}
                    <span className="font-mono text-slate-800">{wo.design.currentVersion.revision}</span>
                    {wo.design.currentVersion.revision !== wo.pinnedDesignRevision && (
                      <span className="text-amber-800 font-medium"> (drift)</span>
                    )}
                  </>
                )}
              </p>
            )}
          </div>
          {driftActive && (
            <button
              type="button"
              onClick={() => setShowDrift(true)}
              className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-200"
              title="Live design has changed since this WO was pinned"
            >
              <ExclamationTriangleIcon className="size-3.5" /> Drift
            </button>
          )}
          <StateBadge state={wo.state} />
        </div>
      </header>

      {showDrift && (
        <DriftDiffModal
          coverage={coverageQ.data}
          onClose={() => setShowDrift(false)}
          designName={wo.design?.name ?? 'design'}
        />
      )}

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {panel && <section data-testid="scanned-panel" className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-xs font-semibold uppercase text-slate-500">Scanned panel</h2>
          <p className="text-lg font-semibold">{panel.name} · Copy {panel.copy}</p>
          <p>{[panel.location, panel.unit, panel.cabinet].filter(Boolean).join(' · ')}</p>
          <p className="text-sm">{panel.dimensions.split('x').join(' × ')} mm{panel.board && ' · Board ' + panel.board}</p>
          {scannedDone ? <p role="status">Recorded {stage.slice(6)}</p> : <button type="button"
            className="mt-3 rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
            disabled={!coverageQ.data || markCut.isPending || markStage.isPending || wo.state === 'shipped'}
            onClick={() => void onMarkStage(panel.copyId, panel.name, stage)}>
            Mark this copy {stage.slice(6)}
          </button>}
        </section>}
        <FactoryDrawingButton key={wo.id} order={wo} />
        <Section title="Stage">
          <div className="flex items-center justify-between gap-2 overflow-x-auto">
            {WORK_ORDER_STATES.map((s, i) => (
              <Stage
                key={s}
                state={s}
                current={wo.state}
                index={i}
                total={WORK_ORDER_STATES.length}
              />
            ))}
          </div>
        </Section>

        <Section title="Move to">
          {next.length === 0 ? (
            <p className="text-sm text-slate-500 italic">
              <CheckCircleIcon className="size-4 inline mr-1 text-emerald-600" />
              Final state — nothing further to do.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {next.map((s) => {
                const isRollback = WORK_ORDER_STATES.indexOf(s) < WORK_ORDER_STATES.indexOf(wo.state);
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={transition.isPending}
                    onClick={() => onTransition(s)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-4 text-base font-semibold transition disabled:opacity-50 ${
                      isRollback
                        ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {isRollback ? (
                      <ArrowUturnLeftIcon className="size-5" />
                    ) : (
                      <ArrowRightIcon className="size-5" />
                    )}
                    {s}
                  </button>
                );
              })}
            </div>
          )}
        </Section>

        <Section title={`Artifacts (${artifacts.length})`}>
          {artifacts.length === 0 ? (
            <p className="text-sm text-slate-500">
              No CNC programs or labels attached. Use Production to attach a server CNC bundle, or POST{' '}
              <code className="font-mono">/work-orders/{wo.id}/artifacts</code> from the design workspace.
            </p>
          ) : (
            <>
            {artifacts.length > 1 && (
              <div className="mb-3">
                <button
                  type="button"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                  onClick={() => {
                    for (const a of artifacts) {
                      window.open(a.url, '_blank', 'noopener,noreferrer');
                    }
                    toast.info(
                      'Opened each artifact in a new tab. Allow pop-ups if the browser blocked some downloads.',
                      { duration: 5000 }
                    );
                  }}
                >
                  <DocumentArrowDownIcon className="size-4" />
                  Open all (new tabs)
                </button>
              </div>
            )}
            <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 overflow-hidden bg-white">
              {artifacts.map((a, i) => (
                <li key={i} className="flex items-center gap-3 px-3 py-2">
                  <DocumentArrowDownIcon className="size-5 text-slate-500" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">
                      {a.filename ?? a.url.split('/').pop()}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {a.kind}
                      {a.createdAt ? ` · ${new Date(a.createdAt).toLocaleString()}` : ''}
                    </div>
                  </div>
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    download={a.filename}
                    className="text-sm font-semibold text-blue-600 hover:underline"
                  >
                    Open
                  </a>
                </li>
              ))}
            </ul>
            </>
          )}
        </Section>

            {coverageQ.data && pieces.length > 0 && (
          <Section
            title={`Panels (${coverageQ.data.pieceCutCount ?? coverageQ.data.cutCount ?? 0}/${coverageQ.data.pieceCount ?? coverageQ.data.rowCount} cut)`}
          >
            <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 overflow-hidden bg-white max-h-80 overflow-y-auto">
              {pieces.slice(page * 50, page * 50 + 50).map(({ row: r, copyId: key, copyIndex }) => {
                const batchKey = packingKey(r);
                const kind = stage;
                const done = stageKeys.has(key) || stageKeys.has(batchKey);
                const neverCut = !cutKeys.has(key) && !cutKeys.has(batchKey);
                return (
                  <li
                    key={key}
                    className={`flex items-center gap-3 px-3 py-2 ${neverCut && wo.state === 'dispatch' ? 'bg-rose-50' : ''}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate flex items-center gap-2">
                        {r.panel} · Copy {copyIndex}
                        {neverCut && (wo.state === 'dispatch' || wo.state === 'qc') ? (
                          <span className="shrink-0 rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-semibold">
                            Missing cut
                          </span>
                        ) : null}
                        {(designCommentByPanel.get(r.panel) ?? 0) > 0 ? (
                          <span
                            className="shrink-0 rounded-full bg-violet-100 text-violet-800 px-2 py-0.5 text-[10px] font-semibold"
                            data-testid="station-design-comment-chip"
                            title="Design comment anchored on this panel"
                          >
                            Design note ×{designCommentByPanel.get(r.panel)}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate">
                        {r.length}×{r.width}×{r.thick} · {r.material} · {[r.roomId && coverageQ.data?.labelRoomLocations?.[r.roomId], r.moduleId].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    {done ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircleIcon className="size-4" /> {kind.replace('panel.', '')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={markCut.isPending || markStage.isPending || wo.state === 'shipped'}
                        onClick={() => void onMarkStage(key, r.panel, kind)}
                        className="rounded-md bg-slate-900 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
                      >
                        Mark {kind.replace('panel.', '')}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {pages > 1 && <nav aria-label="Panel pages" className="flex items-center justify-between py-2">
              <button disabled={page === 0} onClick={() => setPiecePage(page - 1)}>Previous</button>
              <span>Page {page + 1} of {pages}</span>
              <button disabled={page + 1 === pages} onClick={() => setPiecePage(page + 1)}>Next</button>
            </nav>}
          </Section>
        )}

        {coverageQ.data?.pack && coverageQ.data.pack.exploded.length > 0 && (
          <Section title="Exploded assembly">
            <StationExplodeSvg boxes={coverageQ.data.pack.exploded} missing={missingCut} />
          </Section>
        )}

        {coverageQ.data?.pack && coverageQ.data.pack.cartons.length > 0 && (
          <Section title={`Packing list · ${coverageQ.data.pack.metrics.panelCount} panels · ${coverageQ.data.pack.metrics.volumeM3} m³`}>
            <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 overflow-hidden bg-white">
              {coverageQ.data.pack.cartons.map((c) => (
                <li key={c.index} className="px-3 py-2 text-sm">
                  <div className="font-semibold">Carton {c.index}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {c.panelCount} pcs · {c.volumeM3} m³ · {c.panelKeys.length} keys
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {coverageQ.data?.timeline && coverageQ.data.timeline.length > 0 && (
          <Section title="Station timeline">
            <ol className="space-y-1 text-sm">
              {coverageQ.data.timeline.map((ev, i) => (
                <li key={`${ev.at}-${i}`} className="font-mono text-[11px] text-slate-600">
                  {new Date(ev.at).toLocaleString()} · {ev.from ?? '?'} → {ev.to ?? '?'}
                  {ev.trigger !== 'operator' ? ` · ${ev.trigger}` : ''}
                </li>
              ))}
            </ol>
          </Section>
        )}

        {wo.notes && (
          <Section title="Notes">
            <p className="whitespace-pre-wrap text-sm text-slate-700">{wo.notes}</p>
          </Section>
        )}
      </main>
    </div>
  );
}

function ScannerLanding() {
  const navigate = useNavigate();
  const [manualId, setManualId] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [choices, setChoices] = useState<ScanResult | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);

  // Use the browser-native BarcodeDetector when available (Chrome / Edge on
  // Android / ChromeOS). No third-party scanner library, no paid service.
  // Falls back to manual entry on Safari / Firefox where the API is missing.
   
  const Detector: any = (globalThis as any).BarcodeDetector;
  const supported = !!Detector;

  useEffect(() => {
    if (!scanning || !supported) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const detector = new Detector({ formats: ['qr_code'] });

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const v = videoRef.current;
        if (!v) return;
        v.srcObject = stream;
        await v.play();
        const tick = async () => {
          if (cancelled) return;
          try {
            const codes = await detector.detect(v);
            if (codes && codes[0]?.rawValue) {
              const result = await resolveQrToWorkOrderId(codes[0].rawValue);
              if (cancelled) return;
              setScanning(false);
              if (result.workOrderId) {
                navigate('/station/' + result.workOrderId, { state: { orderId: result.workOrderId, panel: result.panel } });
              } else {
                setChoices(result);
                setScanError(result.reason ?? 'Could not resolve the scanned label.');
              }
              return;
            }
          } catch {
            /* swallow per-frame errors */
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } catch (err) {
        setScanError((err as Error).message || 'Camera access denied');
        setScanning(false);
      }
    })();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [scanning, supported, navigate, Detector]);

  const onManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = manualId.trim();
    if (!raw) return;
    const result = await resolveQrToWorkOrderId(raw);
    if (result.workOrderId) {
      navigate('/station/' + result.workOrderId, { state: { orderId: result.workOrderId, panel: result.panel } });
      return;
    }
    setChoices(result);
    setScanError(result.reason ?? 'Enter a work-order id or scan a released panel label.');
  };

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center">
      <div className="w-full flex justify-end border-b border-slate-700 px-3 py-2">
        <PortalSwitcher tone="dark" />
      </div>
      <div className="max-w-md w-full p-4 mt-6 space-y-6">
        <div className="text-center">
          <QrCodeIcon className="size-12 mx-auto mb-2 text-slate-400" />
          <h1 className="text-xl font-semibold">Shop-floor station</h1>
          <p className="text-sm text-slate-400 mt-1">
            Scan a panel label QR or paste a work-order id below.
          </p>
        </div>

        {supported ? (
          scanning ? (
            <div className="rounded-lg overflow-hidden border border-slate-700 aspect-square bg-black relative">
              <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setScanning(false)}
                className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-white/90 text-slate-900 px-4 py-1.5 text-sm font-medium"
              >
                Stop scanning
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setScanError(null);
                setScanning(true);
              }}
              className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 px-4 py-4 text-base font-semibold inline-flex items-center justify-center gap-2"
            >
              <QrCodeIcon className="size-5" /> Start QR scan
            </button>
          )
        ) : (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            QR scanning isn't supported on this browser. Use Chrome / Edge or
            paste the id manually below.
          </div>
        )}

        {scanError && (
          <div className="rounded-md bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-sm text-rose-200">
            {scanError}
          </div>
        )}

        {choices?.candidates?.map(order => <button key={order.id} type="button"
          className="block w-full rounded-md bg-slate-800 px-4 py-3 text-left"
          onClick={() => navigate('/station/' + order.id, { state: { orderId: order.id, panel: choices.panel } })}>
          {order.scope} · {order.id}
        </button>)}
        <form onSubmit={onManualSubmit} className="space-y-2">
          <label className="block text-xs uppercase tracking-wider text-slate-400">
            Manual entry
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualId}
              onChange={(e) => { setManualId(e.target.value); setChoices(null); setScanError(null); }}
              placeholder="Work order id or QR payload"
              className="flex-1 rounded-md bg-slate-800 border border-slate-700 px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={!manualId.trim()}
              className="rounded-md bg-white/10 hover:bg-white/20 px-3 py-2 text-sm font-medium disabled:opacity-40"
            >
              Open
            </button>
          </div>
        </form>

        <div className="border-t border-slate-700 pt-4 space-y-2">
          <p className="text-xs uppercase tracking-wider text-slate-400">Station job queue</p>
          <div className="grid grid-cols-2 gap-2">
            {(['beam-saw', 'panel-saw', 'cnc', 'edgeband', 'drilling', 'qc', 'packing'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => navigate(`/station/queue/${kind}`)}
                className="rounded-md bg-slate-800 border border-slate-700 px-3 py-2 text-sm hover:bg-slate-700 capitalize"
              >
                {kind.replace('-', ' ')}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Legacy helper — prefer `resolveQrToWorkOrderId` (Plus v1 + server lookup).
 */
function extractIdFromQr(raw: string): string | null {
  if (!raw) return null;
  // URL form: /station/<id> or any URL ending in the id
  try {
    const u = new URL(raw);
    const last = u.pathname.split('/').filter(Boolean).pop();
    if (last) return last;
  } catch {
    /* not a URL */
  }
  // Plain id
  if (/^[a-z0-9_-]{6,}$/i.test(raw)) return raw;
  // JSON payload — look for `wo` or `id` key
  try {
    const j = JSON.parse(raw);
    if (typeof j.wo === 'string') return j.wo;
    if (typeof j.id === 'string') return j.id;
  } catch {
    /* not JSON */
  }
  return null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
        {title}
      </h2>
      {children}
    </section>
  );
}

function StationExplodeSvg({
  boxes,
  missing,
}: {
  boxes: Array<{ panel: string; key: string; x: number; y: number; width: number; height: number }>;
  missing: Set<string>;
}) {
  const xs = boxes.flatMap((b) => [b.x, b.x + b.width]);
  const ys = boxes.flatMap((b) => [b.y, b.y + b.height]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs);
  const maxY = Math.max(...ys);
  const pad = 40;
  const vb = `${minX - pad} ${minY - pad} ${Math.max(1, maxX - minX + pad * 2)} ${Math.max(1, maxY - minY + pad * 2)}`;
  return (
    <svg viewBox={vb} className="w-full h-56 rounded-md border border-slate-200 bg-white" data-testid="station-exploded">
      {boxes.map((b) => (
        <g key={b.key}>
          <rect
            x={b.x}
            y={b.y}
            width={Math.max(8, b.width * 0.08)}
            height={Math.max(8, b.height * 0.08)}
            fill={missing.has(b.key) ? '#fecaca' : '#e0e7ff'}
            stroke={missing.has(b.key) ? '#e11d48' : '#4338ca'}
            strokeWidth={2}
          />
          <text x={b.x + 4} y={b.y - 4} fontSize={18} fill="#334155">
            {b.panel}
          </text>
        </g>
      ))}
    </svg>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 text-slate-700 p-6 text-center">
      {children}
    </div>
  );
}

function StateBadge({ state }: { state: WorkOrderState }) {
  const cls =
    state === 'shipped'
      ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
      : state === 'draft'
        ? 'bg-slate-100 text-slate-700 border-slate-300'
        : 'bg-blue-100 text-blue-700 border-blue-300';
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      {state}
    </span>
  );
}

/**
 * WS-P0-04 — drift diff modal. Shown when the coverage endpoint reports
 * `drift = true` (live design revision != WO pinned revision). Lists the
 * pinned vs live revision numbers and the per-row diff so the operator
 * knows whether to ask design to resync the WO before they start cutting.
 */
function DriftDiffModal({
  coverage,
  onClose,
  designName,
}: {
  coverage: ReturnType<typeof useWorkOrderCoverage>['data'];
  onClose: () => void;
  designName: string;
}) {
  if (!coverage) return null;
  const diff = coverage.rowDiff;
  const has = diff && (diff.added.length || diff.removed.length || diff.changed.length);
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">
              <ExclamationTriangleIcon className="mr-1 inline size-4 text-amber-600" />
              Design drift on {designName}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Pinned revision <span className="font-mono">{coverage.pinnedRevision ?? '—'}</span> · live head{' '}
              <span className="font-mono">{coverage.liveRevision ?? '—'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-200 px-2 py-0.5 text-xs hover:bg-slate-100"
          >
            Close
          </button>
        </div>
        {!has ? (
          <p className="text-sm text-slate-700">
            Header revisions differ but no panels changed in the cutlist. Safe to keep cutting against
            the pinned revision.
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            {diff!.added.length > 0 && (
              <section>
                <h4 className="font-semibold text-emerald-900">+ Added on live ({diff!.added.length})</h4>
                <ul className="ml-4 list-disc">
                  {diff!.added.slice(0, 50).map((r) => (
                    <li key={r.panelId ?? r.panel} className="font-mono">
                      {r.panel} ({r.length}×{r.width}×{r.thick} {r.material})
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {diff!.removed.length > 0 && (
              <section>
                <h4 className="font-semibold text-rose-900">– Removed vs live ({diff!.removed.length})</h4>
                <ul className="ml-4 list-disc">
                  {diff!.removed.slice(0, 50).map((r) => (
                    <li key={r.panelId ?? r.panel} className="font-mono">
                      {r.panel}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {diff!.changed.length > 0 && (
              <section>
                <h4 className="font-semibold text-amber-900">~ Changed ({diff!.changed.length})</h4>
                <ul className="ml-4 list-disc">
                  {diff!.changed.slice(0, 50).map((c) => (
                    <li key={c.key}>
                      <span className="font-mono">{c.panel}</span>
                      <span className="text-slate-600"> — {c.fields.join('; ')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        <p className="mt-4 text-[11px] text-slate-500">
          Ask the design team to resync this work order from <code>/projects → Production</code> before cutting,
          or continue with the pinned snapshot if the change is cosmetic.
        </p>
      </div>
    </div>
  );
}

function Stage({
  state,
  current,
  index,
  total,
}: {
  state: WorkOrderState;
  current: WorkOrderState;
  index: number;
  total: number;
}) {
  const currentIdx = WORK_ORDER_STATES.indexOf(current);
  const done = index < currentIdx;
  const active = index === currentIdx;
  return (
    <div className="flex-1 flex flex-col items-center min-w-[60px]">
      <div
        className={`size-7 rounded-full grid place-items-center text-xs font-bold ${
          active
            ? 'bg-emerald-600 text-white ring-4 ring-emerald-200'
            : done
              ? 'bg-emerald-100 text-emerald-700'
              : 'bg-slate-200 text-slate-500'
        }`}
      >
        {done ? <CheckCircleIcon className="size-4" /> : index + 1}
      </div>
      <div className={`mt-1 text-[10px] uppercase tracking-wider ${active ? 'text-emerald-700 font-semibold' : 'text-slate-500'}`}>
        {state}
      </div>
      {index < total - 1 && (
        <div className={`absolute h-px ${done ? 'bg-emerald-300' : 'bg-slate-300'}`} />
      )}
    </div>
  );
}
