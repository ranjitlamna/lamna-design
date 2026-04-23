import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { toast } from 'sonner';
import { designApi } from '../../../lib/api';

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
    defaultWidth: Number(get('defaultWidth')) || 600,
    defaultHeight: Number(get('defaultHeight')) || 720,
    defaultDepth: Number(get('defaultDepth')) || 580,
    defaultThick: Number(get('defaultThick')) || 18,
    defaultShelves: Number(get('defaultShelves')) || 0,
    defaultDrawers: Number(get('defaultDrawers')) || 0,
  };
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

export function CatalogBulkImport({ catalogDomain }: { catalogDomain: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');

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
    const items: BulkRow[] = [];
    for (let r = 1; r < lines.length; r++) {
      const cells = parseCsvLine(lines[r]!);
      const row = rowFromCells(headers, cells, catalogDomain);
      if (row) items.push(row);
    }
    if (!items.length) {
      toast.error('No valid rows (need name + dimensions)');
      return;
    }
    bulk.mutate(items, {
      onSuccess: (d) => toast.success(`Imported ${d.created} SKU(s)`),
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

  return (
    <div className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--muted)]/10 px-3 py-1.5 space-y-1">
      <div className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
        Bulk CSV (no 3D file)
      </div>
      <p className="text-[9px] text-[color:var(--muted-foreground)] leading-snug">
        Header row required. Columns:{' '}
        <code className="text-[8px]">
          name,type,domain,defaultWidth,defaultHeight,defaultDepth,defaultThick,defaultShelves,defaultDrawers,category,skuCode,brandSlug,catalogGroupSlug,description,listPrice,sortOrder
        </code>
        . Aliases: width,height,depth,thick,Sh,Dr. Omitted domain defaults to the active tab (
        <span className="font-medium">{catalogDomain}</span>).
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
    </div>
  );
}
