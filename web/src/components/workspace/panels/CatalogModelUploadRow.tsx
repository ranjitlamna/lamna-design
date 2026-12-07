import { useId, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import type { CatalogItem } from '@lamna/types';
import type { CatalogGroup } from '@lamna/parametric';
import { BUILTIN_CATALOG_TAXONOMY } from '@lamna/parametric';
import { useCatalogBrands, useUploadCatalogItem } from '../../../hooks/useCatalog';
import {
  CATALOG_MODEL_ACCEPT,
  CATALOG_MODEL_MAX_MB,
  CATALOG_MODEL_MAX_TRIANGLES,
  isGltfBinaryFileName,
  isObjFileName,
  isSketchupOrBlendFileName,
} from '../../../lib/catalogModelUpload';

const MODULE_TYPES: CatalogItem['type'][] = ['base', 'wall', 'corner', 'open', 'custom', 'massing'];

export function CatalogModelUploadRow({
  taxonomyLeaves = BUILTIN_CATALOG_TAXONOMY,
  categoryLabels = {},
  catalogDomain = 'module',
}: {
  taxonomyLeaves?: CatalogGroup[];
  categoryLabels?: Record<string, string>;
  /** Infurnia-style domain for the active catalog tab (drives server `domain`). */
  catalogDomain?: string;
}) {
  const upload = useUploadCatalogItem();
  const brandsQ = useCatalogBrands();
  const fileRef = useRef<HTMLInputElement>(null);
  const [decorKind, setDecorKind] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<CatalogItem['type']>('base');
  const [width, setWidth] = useState(600);
  const [height, setHeight] = useState(720);
  const [depth, setDepth] = useState(580);
  const [thick, setThick] = useState(18);
  const [shelves, setShelves] = useState(0);
  const [drawers, setDrawers] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [companionFiles, setCompanionFiles] = useState<File[]>([]);
  const [categorySlug, setCategorySlug] = useState('');
  const [validateCategory, setValidateCategory] = useState(false);
  const categoryErrorId = useId();
  const [brandId, setBrandId] = useState('');
  const [skuCode, setSkuCode] = useState('');
  const [catalogGroupSlug, setCatalogGroupSlug] = useState('');

  const leafOptions = useMemo(() => {
    const rows: { slug: string; label: string }[] = [];
    for (const g of taxonomyLeaves) {
      for (const s of g.sections) {
        for (const c of s.categories) {
          rows.push({
            slug: c.slug,
            label: `${g.label} › ${s.label} › ${categoryLabels[c.slug] ?? c.label}`,
          });
        }
      }
    }
    rows.sort((a, b) => a.label.localeCompare(b.label));
    return rows;
  }, [taxonomyLeaves, categoryLabels]);

  const selectedLeaf = useMemo(() => {
    if (!categorySlug.trim()) return null;
    for (const g of taxonomyLeaves) {
      for (const s of g.sections) {
        const c = s.categories.find((x) => x.slug === categorySlug);
        if (c) return c;
      }
    }
    return null;
  }, [taxonomyLeaves, categorySlug]);
  const categoryRequired = Boolean(decorKind) && catalogDomain === 'module';
  const categoryError = validateCategory && categoryRequired && !selectedLeaf;

  const onSubmit = async () => {
    if (!name.trim()) {
      toast.error('Enter a catalog name');
      return;
    }
    if (!file) {
      toast.error(`Choose a model file (${CATALOG_MODEL_ACCEPT})`);
      return;
    }
    if (categoryRequired && !selectedLeaf) {
      setValidateCategory(true);
      return;
    }
    try {
      await upload.mutateAsync({
        name: name.trim(),
        type,
        defaultWidth: width,
        defaultHeight: height,
        defaultDepth: depth,
        defaultThick: thick,
        defaultShelves: shelves,
        defaultDrawers: drawers,
        file,
        companionFiles,
        domain: catalogDomain,
        ...(decorKind && catalogDomain === 'module' && { placementDefaults: JSON.stringify({ decorKind }) }),
        ...(categorySlug.trim() ? { category: categorySlug.trim() } : {}),
        ...(brandId.trim() ? { brandId: brandId.trim() } : {}),
        ...(skuCode.trim() ? { skuCode: skuCode.trim() } : {}),
        ...(catalogGroupSlug.trim() ? { catalogGroupSlug: catalogGroupSlug.trim() } : {}),
      });
      toast.success('Catalog item created');
      setName('');
      setFile(null);
      setCompanionFiles([]);
      setBrandId('');
      setSkuCode('');
      setCatalogGroupSlug('');
      setValidateCategory(false);
      if (fileRef.current) fileRef.current.value = '';
    } catch (e: unknown) {
      let msg = 'Upload failed';
      if (axios.isAxiosError(e)) {
        const data = e.response?.data as { message?: string; error?: string } | undefined;
        msg = data?.message ?? data?.error ?? e.message ?? msg;
      } else if (e instanceof Error) {
        msg = e.message;
      } else if (e instanceof Error) {
        msg = e.message;
      }
      toast.error(msg);
    }
  };

  return (
    <div
      className="shrink-0 border-b border-[color:var(--border)] bg-[color:var(--muted)]/20 px-3 py-1.5"
      title={`.glb / .gltf upload as-is. .obj is converted to .glb in your browser. .skp / .blend are converted on the server with Blender when configured (max ${CATALOG_MODEL_MAX_MB} MB, ≈${CATALOG_MODEL_MAX_TRIANGLES.toLocaleString()} triangles for OBJ). Dimensions in mm.`}
    >
      <div className="flex flex-wrap items-end gap-1.5">
        <label className="flex flex-col gap-0.5 min-w-[120px] flex-1">
          <span className="text-[9px] text-[color:var(--muted-foreground)]">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="ws-input h-7 text-[11px]"
            placeholder="e.g. SketchUp base 600"
          />
        </label>
        {catalogDomain === 'module' && <label className="flex flex-col gap-0.5">Placement
          <select className="ws-input h-7 text-[11px]" value={decorKind} onChange={e => setDecorKind(e.target.value)}>
            <option value="">Cabinet module</option>
            {['sofa','bed','dining','chair','rug','plant','art','appliance'].map(kind => <option key={kind} value={kind}>{kind}</option>)}
          </select>
        </label>}
        <label className="flex flex-col gap-0.5 w-28">
          <span className="text-[9px] text-[color:var(--muted-foreground)]">Type</span>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as CatalogItem['type'])}
            className="ws-input h-7 text-[11px]"
          >
            {MODULE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-0.5 min-w-[160px] flex-1 max-w-[280px]">
          <span className="text-[9px] text-[color:var(--muted-foreground)]">Category (filter)</span>
          <select
            value={categorySlug}
            aria-required={categoryRequired}
            aria-invalid={categoryError}
            aria-describedby={categoryError ? categoryErrorId : undefined}
            onChange={(e) => {
              setCategorySlug(e.target.value);
              setCatalogGroupSlug('');
            }}
            className="ws-input h-7 text-[11px] w-full"
            title="Leaf category slug — add custom types under Custom catalog structure if missing"
          >
            <option value="">{categoryRequired ? 'Choose a category' : '— Optional —'}</option>
            {leafOptions.map((o) => (
              <option key={o.slug} value={o.slug}>
                {o.label}
              </option>
            ))}
          </select>
          {categoryError && <span id={categoryErrorId} role="alert" className="text-xs text-[color:var(--destructive)]">
            Choose a category so designers can find this model in the catalogue.
          </span>}
        </label>
        {(brandsQ.data?.length ?? 0) > 0 && (
          <label className="flex flex-col gap-0.5 min-w-[100px] max-w-[160px]">
            <span className="text-[9px] text-[color:var(--muted-foreground)]">Brand</span>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="ws-input h-7 text-[11px] w-full"
            >
              <option value="">—</option>
              {(brandsQ.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-0.5 w-24 min-w-0">
          <span className="text-[9px] text-[color:var(--muted-foreground)]">SKU</span>
          <input
            value={skuCode}
            onChange={(e) => setSkuCode(e.target.value)}
            className="ws-input h-7 text-[11px]"
            placeholder="Art. no."
          />
        </label>
        {selectedLeaf?.groups && selectedLeaf.groups.length > 0 && (
          <label className="flex flex-col gap-0.5 min-w-[120px] max-w-[200px]">
            <span className="text-[9px] text-[color:var(--muted-foreground)]">Group</span>
            <select
              value={catalogGroupSlug}
              onChange={(e) => setCatalogGroupSlug(e.target.value)}
              className="ws-input h-7 text-[11px] w-full"
              title="5th-level SKU group (Infurnia-style)"
            >
              <option value="">— Any —</option>
              {[...selectedLeaf.groups]
                .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
                .map((g) => (
                  <option key={g.slug} value={g.slug}>
                    {g.label}
                  </option>
                ))}
            </select>
          </label>
        )}
        <div className="grid grid-cols-4 gap-1 min-w-0">
          <Dim label="W" value={width} onChange={setWidth} />
          <Dim label="H" value={height} onChange={setHeight} />
          <Dim label="D" value={depth} onChange={setDepth} />
          <Dim label="T" value={thick} onChange={setThick} />
        </div>
        <div className="flex gap-1">
          <MiniNum label="Sh" value={shelves} onChange={setShelves} />
          <MiniNum label="Dr" value={drawers} onChange={setDrawers} />
        </div>
        <label className="flex flex-col gap-0.5 min-w-[140px]">
          <span className="text-[9px] text-[color:var(--muted-foreground)]">File</span>
          <input
            ref={fileRef}
            type="file"
            accept={`${CATALOG_MODEL_ACCEPT},.png,.jpg,.jpeg,.webp`}
            multiple
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []);
              const main = list.find(f => isObjFileName(f.name) || isGltfBinaryFileName(f.name) || isSketchupOrBlendFileName(f.name))
                ?? list[0] ?? null;
              setFile(main);
              setCompanionFiles(list.filter(f => f !== main));
            }}
            className="text-[10px] max-w-[200px]"
          />
          <span className="text-[10px] text-[color:var(--muted-foreground)]">For textured OBJ, select the OBJ, MTL and image files together.</span>
        </label>
        <button
          type="button"
          onClick={() => void onSubmit()}
          disabled={upload.isPending}
          className="h-7 px-2 rounded-md text-[11px] font-medium bg-[color:var(--primary)] text-[color:var(--primary-foreground)] hover:opacity-90 disabled:opacity-50"
        >
          {upload.isPending ? '…' : 'Upload'}
        </button>
      </div>
    </div>
  );
}

function Dim({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[9px] text-[color:var(--muted-foreground)]">{label}</span>
      <input
        type="number"
        min={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="ws-input h-7 text-[11px] w-full min-w-0"
      />
    </label>
  );
}

function MiniNum({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-0.5 w-14">
      <span className="text-[9px] text-[color:var(--muted-foreground)]">{label}</span>
      <input
        type="number"
        min={0}
        max={50}
        value={value}
        onChange={(e) => onChange(Math.min(50, Math.max(0, Math.floor(Number(e.target.value)) || 0)))}
        className="ws-input h-7 text-[11px]"
      />
    </label>
  );
}
