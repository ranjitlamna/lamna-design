/**
 * Unified Label/QR Payload v1 codec
 * (docs/CAPABILITIES.md — Cutlist engine).
 *
 * Pure encode/parse only — label *generation* and the *scan lifecycle* live
 * exclusively in the lamnaplus backend (ADR-0001). This codec is shared so
 * the Plus backend, Plus frontend and lamna-design all speak one dialect.
 */

export interface LabelQrPayloadV1 {
  /** Spec version. */
  v: 1;
  /** panelUuid — globally unique per physical panel; primary scan key. */
  u: string;
  /** Project / jobwork display name. */
  p: string;
  /** Panel name. */
  n: string;
  /** Copy index (1-based within batch). */
  i: number;
  /** Dimensions `length x width x thick` in mm, e.g. `720x560x18`. */
  d: string;
  /** Material name. */
  m: string;
  /** lamna-design designId (revision verification). */
  did?: string;
  /** Client revision number. */
  cr?: number;
  /** Design version id. */
  vid?: string;
  /** Nest sheet id (`A1`… / Plus persist boardCode). Additive — scanners ignore unknown keys. */
  bid?: string;
}

export interface BuildLabelQrPayloadInput {
  panelUuid: string;
  projectName: string;
  panelName: string;
  copyIndex: number;
  lengthMm: number;
  widthMm: number;
  thickMm: number;
  material: string;
  designId?: string;
  clientRevision?: number;
  versionId?: string;
  /** Nest sheet id (`A1`…). Omitted when the panel is not yet nested. */
  boardId?: string;
}

/** Serialise the unified v1 QR payload (single-line compact JSON). */
export function buildLabelQrPayloadV1(input: BuildLabelQrPayloadInput): string {
  const payload: LabelQrPayloadV1 = {
    v: 1,
    u: input.panelUuid,
    p: input.projectName,
    n: input.panelName,
    i: input.copyIndex,
    d: `${input.lengthMm}x${input.widthMm}x${input.thickMm}`,
    m: input.material,
    ...(input.designId ? { did: input.designId } : {}),
    ...(input.clientRevision != null ? { cr: input.clientRevision } : {}),
    ...(input.versionId ? { vid: input.versionId } : {}),
    ...(input.boardId && input.boardId.trim() ? { bid: input.boardId.trim() } : {}),
  };
  return JSON.stringify(payload);
}

export interface ParsedLabelQrInput {
  /** Primary scan key when resolvable. */
  panelUuid: string | null;
  /** Secondary identifier for legacy labels (panelIdentifier / scanId). */
  identifier: string | null;
  /** Full payload when the input was a valid v1 JSON QR. */
  payload: LabelQrPayloadV1 | null;
  /** Offcut inventory barcode when scanned from offcut label (PROD-1231). */
  offcutBarcode: string | null;
  /** Full offcut payload when valid. */
  offcutPayload: OffcutQrPayloadV1 | null;
  /** True when the input used a pre-v1 dialect. */
  legacy: boolean;
}

/** Offcut / remnant QR payload v1 (PROD-1231). */
export interface OffcutQrPayloadV1 {
  v: 1;
  /** Discriminator — panel labels omit this field. */
  t: 'offcut';
  /** Org-unique offcut barcode. */
  o: string;
  /** Dimensions length x width x thick (mm). */
  d: string;
  /** Material name. */
  m: string;
}

export interface BuildOffcutQrPayloadInput {
  barcode: string;
  lengthMm: number;
  widthMm: number;
  thickMm: number;
  material: string;
}

export function buildOffcutQrPayloadV1(input: BuildOffcutQrPayloadInput): string {
  const payload: OffcutQrPayloadV1 = {
    v: 1,
    t: 'offcut',
    o: input.barcode,
    d: `${input.lengthMm}x${input.widthMm}x${input.thickMm}`,
    m: input.material,
  };
  return JSON.stringify(payload);
}

export function isOffcutQrPayload(obj: unknown): obj is OffcutQrPayloadV1 {
  if (!obj || typeof obj !== 'object') return false;
  const o = obj as OffcutQrPayloadV1;
  return o.v === 1 && o.t === 'offcut' && typeof o.o === 'string' && o.o.trim().length > 0;
}

/**
 * Parse raw scanner input following the spec's scanner rules:
 *  1. JSON starting with `{` → require `v === 1` and non-empty `u`.
 *  2. Legacy lamnaplus text (`"<projectName>\n<identifier>"` or bare id) —
 *     last non-empty line is the identifier.
 *  3. Legacy lamna-design JSON (`{p,n,i,…}` without `v`/`u`) → no uuid;
 *     callers fall back to identifier-based matching.
 */
export function parseLabelQrInput(raw: string): ParsedLabelQrInput {
  const empty: ParsedLabelQrInput = {
    panelUuid: null,
    identifier: null,
    payload: null,
    offcutBarcode: null,
    offcutPayload: null,
    legacy: true,
  };
  const input = String(raw ?? '').trim();
  if (!input) return empty;

  if (input.startsWith('{')) {
    try {
      const obj = JSON.parse(input) as unknown;
      if (obj && typeof obj === 'object' && isOffcutQrPayload(obj)) {
        return {
          panelUuid: null,
          identifier: obj.o.trim(),
          payload: null,
          offcutBarcode: obj.o.trim(),
          offcutPayload: obj,
          legacy: false,
        };
      }
      const rec = obj as Record<string, unknown>;
      if (rec && rec['v'] === 1 && typeof rec['u'] === 'string' && rec['u'].trim()) {
        return {
          panelUuid: (rec['u'] as string).trim(),
          identifier: null,
          payload: rec as unknown as LabelQrPayloadV1,
          offcutBarcode: null,
          offcutPayload: null,
          legacy: false,
        };
      }
      // Legacy lamna-design JSON payload (no uuid): surface panel name + copy
      // index as a weak identifier for manual resolution.
      const n = typeof rec['n'] === 'string' ? rec['n'] : null;
      const i = typeof rec['i'] === 'number' ? rec['i'] : null;
      return {
        panelUuid: null,
        identifier: n != null && i != null ? `${n}#${i}` : null,
        payload: null,
        offcutBarcode: null,
        offcutPayload: null,
        legacy: true,
      };
    } catch {
      // fall through to plain-text handling
    }
  }

  const lines = input
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const last = lines[lines.length - 1] ?? null;
  return {
    panelUuid: last,
    identifier: last,
    payload: null,
    offcutBarcode: null,
    offcutPayload: null,
    legacy: true,
  };
}
