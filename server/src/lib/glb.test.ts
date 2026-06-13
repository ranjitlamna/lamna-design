import { describe, expect, it } from 'vitest';
import { boxMesh, buildGlb, latheMesh, turnedLegProfile } from './glb.js';
import { renderPropThumbnail } from './propThumbnail.js';
import { PNG } from 'pngjs';

describe('buildGlb', () => {
  it('emits a spec-compliant GLB container for a box', () => {
    const glb = buildGlb(boxMesh(0.5, 0.8, 0.5), { name: 'box', baseColor: [0.6, 0.4, 0.2] });

    expect(glb.toString('ascii', 0, 4)).toBe('glTF');
    expect(glb.readUInt32LE(4)).toBe(2); // version
    expect(glb.readUInt32LE(8)).toBe(glb.length); // total length

    const jsonLen = glb.readUInt32LE(12);
    expect(glb.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
    expect(jsonLen % 4).toBe(0);

    const json = JSON.parse(glb.toString('utf8', 20, 20 + jsonLen));
    expect(json.asset.version).toBe('2.0');
    expect(json.meshes[0].primitives[0].attributes.POSITION).toBe(0);
    expect(json.accessors[0].min).toHaveLength(3);
    expect(json.accessors[0].max).toHaveLength(3);

    const binOff = 20 + jsonLen;
    const binLen = glb.readUInt32LE(binOff);
    expect(glb.readUInt32LE(binOff + 4)).toBe(0x004e4942); // 'BIN\0'
    expect(json.buffers[0].byteLength).toBe(binLen);
    expect(binOff + 8 + binLen).toBe(glb.length);
  });
});

describe('boxMesh', () => {
  it('is watertight: 24 verts, 12 triangles, every edge shared by 2 tris', () => {
    const m = boxMesh(1, 1, 1);
    expect(m.positions.length / 3).toBe(24);
    expect(m.indices.length / 3).toBe(12);

    // Count undirected positional edges; cube has 12 unique edges + 6 face
    // diagonals, each shared by exactly 2 triangles in a closed mesh.
    const key = (i: number) =>
      `${m.positions[i * 3]!.toFixed(4)},${m.positions[i * 3 + 1]!.toFixed(4)},${m.positions[i * 3 + 2]!.toFixed(4)}`;
    const edges = new Map<string, number>();
    for (let t = 0; t < m.indices.length; t += 3) {
      const tri = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
      for (let e = 0; e < 3; e++) {
        const a = key(tri[e]!);
        const b = key(tri[(e + 1) % 3]!);
        const k = a < b ? `${a}|${b}` : `${b}|${a}`;
        edges.set(k, (edges.get(k) ?? 0) + 1);
      }
    }
    const boundary = [...edges.values()].filter((c) => c !== 2);
    expect(boundary).toHaveLength(0);
  });
});

describe('latheMesh', () => {
  it('revolves a rectangle into a closed cylinder-like solid', () => {
    const m = latheMesh(
      [
        [0.05, 0],
        [0.05, 0.45],
      ],
      24
    );
    expect(m.positions.length).toBeGreaterThan(0);
    expect(m.indices.length % 3).toBe(0);
    // All radial vertices lie on the cylinder radius within tolerance.
    for (let i = 0; i < m.positions.length; i += 3) {
      const x = m.positions[i]!;
      const z = m.positions[i + 2]!;
      const r = Math.hypot(x, z);
      expect(r === 0 || Math.abs(r - 0.05) < 1e-6).toBe(true);
    }
  });

  it('turned leg profile produces a valid mesh', () => {
    const m = latheMesh(turnedLegProfile(0.72, 0.035), 32);
    expect(m.positions.length / 3).toBeGreaterThan(100);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < m.positions.length; i += 3) {
      minY = Math.min(minY, m.positions[i]!);
      maxY = Math.max(maxY, m.positions[i]!);
    }
    expect(minY).toBeCloseTo(0, 6);
    expect(maxY).toBeCloseTo(0.72, 6);
  });
});

describe('renderPropThumbnail', () => {
  it('renders a non-empty shaded PNG', () => {
    const png = renderPropThumbnail(boxMesh(0.5, 0.8, 0.5), { size: 64 });
    const img = PNG.sync.read(png);
    expect(img.width).toBe(64);
    expect(img.height).toBe(64);
    // Some pixels must differ from background (mesh actually drawn).
    let drawn = 0;
    const bg = [Math.round(0.97 * 255), Math.round(0.98 * 255), Math.round(0.99 * 255)];
    for (let i = 0; i < img.width * img.height; i++) {
      if (
        img.data[i * 4] !== bg[0] ||
        img.data[i * 4 + 1] !== bg[1] ||
        img.data[i * 4 + 2] !== bg[2]
      ) {
        drawn++;
      }
    }
    expect(drawn).toBeGreaterThan(200);
  });
});
