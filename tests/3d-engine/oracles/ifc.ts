/**
 * IFC oracle — parses STEP text with web-ifc (independent of the exporter's
 * own `auditIfc4Export`) and measures tessellated geometry.
 */
import path from 'node:path';
import * as WebIFC from 'web-ifc';

export type Vec3 = [number, number, number];

export interface IfcMeshStats {
  expressID: number;
  /** Signed-volume sum of all placed triangles (m³, absolute). */
  volume: number;
  /** World AABB (metres, IFC Z-up — web-ifc's Y-up conversion is undone). */
  min: Vec3;
  max: Vec3;
  /** World-space triangles (metres, IFC Z-up). */
  triangles: Array<[Vec3, Vec3, Vec3]>;
}

export interface IfcModel {
  api: WebIFC.IfcAPI;
  modelID: number;
  idsOfType(typeName: string): number[];
  line(id: number, flatten?: boolean): any;
  mesh(expressID: number): IfcMeshStats | null;
  close(): void;
}

let apiPromise: Promise<WebIFC.IfcAPI> | null = null;

async function getApi(): Promise<WebIFC.IfcAPI> {
  if (!apiPromise) {
    apiPromise = (async () => {
      const api = new WebIFC.IfcAPI();
      const wasmDir = path.resolve(__dirname, '../../../node_modules/web-ifc') + path.sep;
      api.SetWasmPath(wasmDir, true);
      await api.Init();
      // Structural problems are asserted explicitly by tests; keep stdout quiet.
      api.SetLogLevel(6 as WebIFC.LogLevel);
      return api;
    })();
  }
  return apiPromise;
}

export function typeCode(typeName: string): number {
  const code = (WebIFC as unknown as Record<string, number>)[typeName.toUpperCase()];
  if (typeof code !== 'number') throw new Error(`Unknown IFC type ${typeName}`);
  return code;
}

function applyMat(m: ArrayLike<number>, x: number, y: number, z: number): Vec3 {
  return [
    m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!,
  ];
}

export async function openIfc(step: string): Promise<IfcModel> {
  const api = await getApi();
  const modelID = api.OpenModel(new TextEncoder().encode(step));
  if (modelID < 0) throw new Error('web-ifc failed to open model');
  return {
    api,
    modelID,
    idsOfType(typeName: string) {
      const v = api.GetLineIDsWithType(modelID, typeCode(typeName));
      const out: number[] = [];
      for (let i = 0; i < v.size(); i++) out.push(v.get(i));
      return out;
    },
    line(id: number, flatten = false) {
      return api.GetLine(modelID, id, flatten);
    },
    mesh(expressID: number): IfcMeshStats | null {
      const flat = api.GetFlatMesh(modelID, expressID);
      const geoms = flat.geometries;
      if (geoms.size() === 0) return null;
      const triangles: Array<[Vec3, Vec3, Vec3]> = [];
      const min: Vec3 = [Infinity, Infinity, Infinity];
      const max: Vec3 = [-Infinity, -Infinity, -Infinity];
      let vol = 0;
      for (let g = 0; g < geoms.size(); g++) {
        const placed = geoms.get(g);
        const geom = api.GetGeometry(modelID, placed.geometryExpressID);
        const verts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
        const idx = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
        const m = placed.flatTransformation;
        // web-ifc emits Y-up (x, z, -y); map back to IFC Z-up (x, y, z).
        const p = (i: number): Vec3 => {
          const [x, y, z] = applyMat(m, verts[i * 6]!, verts[i * 6 + 1]!, verts[i * 6 + 2]!);
          return [x, -z, y];
        };
        for (let t = 0; t + 2 < idx.length; t += 3) {
          const a = p(idx[t]!);
          const b = p(idx[t + 1]!);
          const c = p(idx[t + 2]!);
          triangles.push([a, b, c]);
          for (const v of [a, b, c]) {
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k]!, v[k]!);
              max[k] = Math.max(max[k]!, v[k]!);
            }
          }
          vol +=
            (a[0] * (b[1] * c[2] - b[2] * c[1]) -
              a[1] * (b[0] * c[2] - b[2] * c[0]) +
              a[2] * (b[0] * c[1] - b[1] * c[0])) /
            6;
        }
        geom.delete?.();
      }
      return { expressID, volume: Math.abs(vol), min, max, triangles };
    },
    close() {
      api.CloseModel(modelID);
    },
  };
}

/**
 * Triangles lying on the topmost Z plane, projected to plan (mm) — the top
 * face of an extruded prism. Winding-agnostic (side faces project to zero area).
 */
export function topFacePlanTriangles(s: IfcMeshStats): Array<[[number, number], [number, number], [number, number]]> {
  const out: Array<[[number, number], [number, number], [number, number]]> = [];
  for (const [a, b, c] of s.triangles) {
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(nz) <= 1e-12) continue;
    if (Math.abs(a[2] - s.max[2]) > 1e-4 || Math.abs(b[2] - s.max[2]) > 1e-4 || Math.abs(c[2] - s.max[2]) > 1e-4) continue;
    out.push([
      [a[0] * 1000, a[1] * 1000],
      [b[0] * 1000, b[1] * 1000],
      [c[0] * 1000, c[1] * 1000],
    ]);
  }
  return out;
}

/** Unwrap a web-ifc attribute (`{ value }`) or reference. */
export function val(x: any): any {
  return x && typeof x === 'object' && 'value' in x ? x.value : x;
}
