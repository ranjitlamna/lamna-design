import { useCallback, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { toast } from 'sonner';
import { designApi } from '../../../lib/api';
import { useCatalog, useUploadCatalogItem } from '../../../hooks/useCatalog';
import { CATALOG_MODEL_ACCEPT } from '../../../lib/catalogModelUpload';

/** Minimal CSV line split (supports quoted fields). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') {
      inQ = !inQ;
      continue;
    }
    if (!inQ && c === ',') {
      out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += c;
  }
  out.push(cur.trim());
  return out;
}

function normHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, '');
}

/** Map spreadsheet header → API field name. */
const HEADER_MAP: Record<string, string> = {
  name: 'name',
  decorkind: 'decorKind',
  type: 'type',
  domain: 'domain',
  defaultwidth: 'defaultWidth',
  width: 'defaultWidth',
  w: 'defaultWidth',
  defaultheight: 'defaultHeight',
  height: 'defaultHeight',
  h: 'defaultHeight',
  defaultdepth: 'defaultDepth',
  depth: 'defaultDepth',
  d: 'defaultDepth',
  defaultthick: 'defaultThick',
  thick: 'defaultThick',
  t: 'defaultThick',
  defaultshelves: 'defaultShelves',
  shelves: 'defaultShelves',
  sh: 'defaultShelves',
  defaultdrawers: 'defaultDrawers',
  drawers: 'defaultDrawers',
  dr: 'defaultDrawers',
  category: 'category',
  skucode: 'skuCode',
  sku: 'skuCode',
  brandslug: 'brandSlug',
  brand: 'brandSlug',
  cataloggroupslug: 'catalogGroupSlug',
  group: 'catalogGroupSlug',
  description: 'description',
  listprice: 'listPrice',
  price: 'listPrice',
  sortorder: 'sortOrder',
};

type BulkRow = Record<string, unknown>;

function rowFromCells(
  headers: string[],
  cells: string[],
  defaultDomain: string
): BulkRow | null {
  const idx: Record<string, number> = {};
  headers.forEach((h, i) => {
    const mapped = HEADER_MAP[normHeader(h)];
    if (mapped) idx[mapped] = i;
  });
  const get = (apiKey: string): string => {
    const j = idx[apiKey];
    if (j === undefined) return '';
    return (cells[j] ?? '').trim();
  };
  const name = get('name');
  if (!name) return null;

  const row: BulkRow = {
    name,
    type: get('type') || 'custom',
    domain: get('domain') || defaultDomain,
    defaultWidth: get('defaultWidth') === '' ? 600 : get('defaultWidth'),
    defaultHeight: get('defaultHeight') === '' ? 720 : get('defaultHeight'),
    defaultDepth: get('defaultDepth') === '' ? 580 : get('defaultDepth'),
    defaultThick: get('defaultThick') === '' ? 18 : get('defaultThick'),
    defaultShelves: Number(get('defaultShelves')) || 0,
    defaultDrawers: Number(get('defaultDrawers')) || 0,
  };
  const kind = get('decorKind');
  if (kind) row.placementDefaults = JSON.stringify({ decorKind: kind.toLowerCase() });
  const cat = get('category');
  if (cat) row.category = cat;
  const sku = get('skuCode');
  if (sku) row.skuCode = sku;
  const bslug = get('brandSlug');
  if (bslug) row.brandSlug = bslug;
  const g = get('catalogGroupSlug');
  if (g) row.catalogGroupSlug = g;
  const desc = get('description');
  if (desc) row.description = desc;
  const lp = get('listPrice');
  if (lp !== '' && Number.isFinite(Number(lp))) row.listPrice = Number(lp);
  const so = get('sortOrder');
  if (so !== '' && Number.isFinite(Number(so))) row.sortOrder = Number(so);
  return row;
}

function normName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function stemFromPath(path: string): string {
  const base = path.split(/[/\\]/).pop() ?? path;
  return base.replace(/\.(glb|gltf|obj)$/i, '');
}

type ZipImportResult = { ok: string[]; skipped: string[]; failed: { file: string; reason: string }[] };

export function CatalogBulkImport({ catalogDomain }: { catalogDomain: string }) {
  const qc = useQueryClient();
  const catalogQ = useCatalog();
  const upload = useUploadCatalogItem();
  const [text, setText] = useState('');
  const [zipBusy, setZipBusy] = useState(false);
  const zipRef = useRef<HTMLInputElement>(null);
  const [lastZipResult, setLastZipResult] = useState<ZipImportResult | null>(null);

  const existingKeys = useCallback(() => {
    const names = new Set<string>();
    const skus = new Set<string>();
    for (const it of catalogQ.data ?? []) {
      names.add(normName(it.name));
      if (it.skuCode) skus.add(it.skuCode.trim().toLowerCase());
    }
    return { names, skus };
  }, [catalogQ.data]);

  const bulk = useMutation({
    mutationFn: async (items: BulkRow[]) => {
      const res = await designApi.post<{ created: number; ids: string[] }>('/catalog/bulk', { items });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });

  const onImport = () => {
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      toast.error('Paste a header row plus at least one data row');
      return;
    }
    const headers = parseCsvLine(lines[0]!);
    const { names, skus } = existingKeys();
    const items: BulkRow[] = [];
    const skipped: string[] = [];
    for (let r = 1; r < lines.length; r++) {
      const cells = parseCsvLine(lines[r]!);
      const row = rowFromCells(headers, cells, catalogDomain);
      if (!row) continue;
      const sku = typeof row.skuCode === 'string' ? row.skuCode.trim().toLowerCase() : '';
      const nm = normName(String(row.name));
      if ((sku && skus.has(sku)) || names.has(nm)) {
        skipped.push(String(row.name));
        continue;
      }
      items.push(row);
      names.add(nm);
      if (sku) skus.add(sku);
    }
    if (!items.length) {
      toast.error(skipped.length ? `All ${skipped.length} row(s) already in catalog` : 'No valid rows');
      return;
    }
    bulk.mutate(items, {
      onSuccess: (d) => {
        const msg =
          skipped.length > 0
            ? `Imported ${d.created} SKU(s); skipped ${skipped.length} duplicate(s)`
            : `Imported ${d.created} SKU(s)`;
        toast.success(msg);
      },
      onError: (e) => {
        if (axios.isAxiosError(e) && e.response?.status === 422) {
          const det = (e.response.data as { error?: { details?: { row: number; message: string }[] } })?.error
            ?.details;
          const msg = det?.map((x) => `Row ${x.row}: ${x.message}`).join(' · ') ?? 'Validation failed';
          toast.error(msg);
        } else {
          toast.error('Import failed');
        }
      },
    });
  };

  const onZipSelected = async (file: File | null) => {
    if (!file) return;
    setZipBusy(true);
    setLastZipResult(null);
    const result: ZipImportResult = { ok: [], skipped: [], failed: [] };
    try {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(file);
      const paths = Object.keys(zip.files).filter(
        (p) => !zip.files[p]!.dir && /\.(glb|gltf|obj)$/i.test(p)
      );
      if (!paths.length) {
        toast.error('Zip contains no .glb / .gltf / .obj files');
        return;
      }
      const { names, skus } = existingKeys();
      for (const path of paths) {
        const stem = stemFromPath(path);
        const skuKey = stem.toLowerCase();
        const nameKey = normName(stem);
        if (names.has(nameKey) || skus.has(skuKey)) {
          result.skipped.push(stem);
          continue;
        }
        try {
          const blob = await zip.files[path]!.async('blob');
          const ext = path.match(/\.(glb|gltf|obj)$/i)?.[1]?.toLowerCase() ?? 'glb';
          const modelFile = new File([blob], `${stem}.${ext}`, { type: 'application/octet-stream' });
          await upload.mutateAsync({
            name: stem,
            type: 'custom',
            defaultWidth: 600,
            defaultHeight: 720,
            defaultDepth: 580,
            defaultThick: 18,
            file: modelFile,
            domain: catalogDomain,
            skuCode: skuKey,
          });
          result.ok.push(stem);
          names.add(nameKey);
          skus.add(skuKey);
        } catch (e) {
          result.failed.push({
            file: stem,
            reason: e instanceof Error ? e.message : 'Upload failed',
          });
        }
      }
      setLastZipResult(result);
      if (result.ok.length) {
        toast.success(`Imported ${result.ok.length} model(s) from zip`);
      }
      if (result.failed.length) {
        toast.error(`${result.failed.length} file(s) failed — see report below`);
      }
      if (!result.ok.length && !result.failed.length && result.skipped.length) {
        toast.message('All models already in catalog');
      }
    } catch {
      toast.error('Could not read zip file');
    } finally {
      setZipBusy(false);
      if (zipRef.current) zipRef.current.value = '';
    }
  };

  return (
    <div className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--muted)]/10 px-3 py-1.5 space-y-2">
      <div className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
        Bulk CSV (no 3D file)
      </div>
      <p className="text-[9px] text-[color:var(--muted-foreground)] leading-snug">
        Header row required. Columns:{' '}
        <code className="text-[8px]">
          name,type,domain,defaultWidth,defaultHeight,defaultDepth,defaultThick,defaultShelves,defaultDrawers,category,decorKind,skuCode,brandSlug,catalogGroupSlug,description,listPrice,sortOrder
        </code>
        . Aliases: width,height,depth,thick,Sh,Dr. Omitted domain defaults to the active tab (
        <span className="font-medium">{catalogDomain}</span>). Duplicate name/sku rows are skipped.
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder={`name,type,defaultWidth,defaultHeight,defaultDepth,defaultThick,category,brandSlug\n"Hettich hinge 110","custom",1,1,1,18,hw-hinge,hettich"`}
        className="ws-input w-full text-[10px] font-mono min-h-[72px] resize-y"
      />
      <button
        type="button"
        onClick={() => void onImport()}
        disabled={bulk.isPending || !text.trim()}
        className="rounded bg-[color:var(--primary)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--primary-foreground)] disabled:opacity-50"
      >
        {bulk.isPending ? 'Importing…' : 'Import rows'}
      </button>

      <div className="border-t border-[color:var(--border)] pt-2 space-y-1">
        <div className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Bulk GLTF zip
        </div>
        <p className="text-[9px] text-[color:var(--muted-foreground)] leading-snug">
          Upload a zip of {CATALOG_MODEL_ACCEPT} files. Each file becomes a catalog item (name from
          filename, sku = filename stem). Thumbnails use the procedural{' '}
          <span className="font-medium">CatalogThumb</span> until a render pass is configured.
          Duplicates skipped; failures reported per file.
        </p>
        <input
          ref={zipRef}
          type="file"
          accept=".zip,application/zip"
          disabled={zipBusy || upload.isPending}
          className="block w-full text-[10px] file:mr-2 file:rounded file:border-0 file:bg-[color:var(--primary)] file:px-2 file:py-0.5 file:text-[10px] file:text-[color:var(--primary-foreground)]"
          onChange={(e) => void onZipSelected(e.target.files?.[0] ?? null)}
        />
        {zipBusy ? (
          <p className="text-[9px] text-[color:var(--muted-foreground)]">Importing models…</p>
        ) : null}
        {lastZipResult ? (
          <div className="text-[9px] text-[color:var(--muted-foreground)] space-y-0.5">
            {lastZipResult.ok.length > 0 && (
              <p className="text-emerald-600">OK ({lastZipResult.ok.length}): {lastZipResult.ok.slice(0, 8).join(', ')}{lastZipResult.ok.length > 8 ? '…' : ''}</p>
            )}
            {lastZipResult.skipped.length > 0 && (
              <p>Skipped ({lastZipResult.skipped.length}): {lastZipResult.skipped.slice(0, 6).join(', ')}{lastZipResult.skipped.length > 6 ? '…' : ''}</p>
            )}
            {lastZipResult.failed.map((f) => (
              <p key={f.file} className="text-red-600">
                {f.file}: {f.reason}
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
