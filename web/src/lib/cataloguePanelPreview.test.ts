import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addCatalogueMetreUvs, estimatedCatalogueSpan, sampleFromCatalogueCrop, setCatalogueMetreTransform, setCatalogueMirrorSampling } from './cataloguePanelPreview';
import { laminateSampleUv, panelPhotoAnchor } from '@lamna/parametric';
import { parseSwatchSpanMm, wallLaminateSampleSize } from './swatchPhoto';

describe('catalogue preview scale', () => {
  it('fits unregistered wall photos without stretching and prioritizes registered spans', () => {
    expect(wallLaminateSampleSize(200, 200)).toEqual({ sampleWidthMm: 1219.2, sampleHeightMm: 1219.2 });
    expect(wallLaminateSampleSize(400, 100)).toEqual({ sampleWidthMm: 2438.4, sampleHeightMm: 609.6 });
    expect(wallLaminateSampleSize(100, 400)).toEqual({ sampleWidthMm: 609.6, sampleHeightMm: 2438.4 });
    expect(wallLaminateSampleSize(1, 10000)).toEqual({ sampleWidthMm: 1219.2, sampleHeightMm: 2438.4 });
    expect(wallLaminateSampleSize(0, 0, [1225, 2443])).toEqual({ sampleWidthMm: 1225, sampleHeightMm: 2443 });
  });
  it('accepts calibrated spans only when both dimensions are usable', () => {
    expect(parseSwatchSpanMm('1225,2443')).toEqual([1225,2443]);
    for (const value of [undefined, '', '0,2300', 'NaN,1', '1,Infinity', '1200,2400,1', '2,100001']) {
      expect(parseSwatchSpanMm(value)).toBeUndefined();
    }
    const tex = new THREE.Texture();
    setCatalogueMetreTransform(tex, 512, 1024, [1.225,2.443]);
    expect(tex.repeat.toArray()).toEqual([1/1.225,1/2.443]);
    tex.dispose();
  });
  it('uses the native long-door estimate for portrait, landscape and narrow strips', () => {
    for (const [width, height, u, v] of [[512, 1024, 1.155, 2.31], [1024, 512, 2.31, 1.155], [100, 1000, .66, 6.6]] as const) {
      const span = estimatedCatalogueSpan(width, height);
      expect(span[0]).toBeCloseTo(u, 8);
      expect(span[1]).toBeCloseTo(v, 8);
    }
  });

  it.each([[598, 2098, 18], [18, 720, 580], [600, 18, 580]] as const)(
    'preserves default broad-face UVs for a %s × %s × %s panel', (w, h, d) => {
      const span = [1225, 2443] as const;
      const geometry = new THREE.BoxGeometry(w / 1000, h / 1000, d / 1000);
      const anchor = panelPhotoAnchor('base-shutter-2');
      const size = [w, h, d] as const;
      const metres = [span[0] / 1000, span[1] / 1000] as const;
      const sample = sampleFromCatalogueCrop('base-shutter-2', size, span);
      const texture = new THREE.Texture();
      setCatalogueMetreTransform(texture, 512, 1024, metres);
      texture.updateMatrix();
      addCatalogueMetreUvs(geometry, { sizeMm: size, anchor, outer: metres });
      const base = geometry.getAttribute('uv'), auto = geometry.getAttribute('uv1');
      const thickness = Math.min(...size);
      const axis = w === thickness ? 0 : h === thickness ? 1 : 2;
      for (let i = axis * 8; i < axis * 8 + 8; i++) {
        const [u, v] = laminateSampleUv((base.getX(i) - .5) * (axis === 0 ? d : w),
          (base.getY(i) - .5) * (axis === 1 ? d : h), sample);
        const actual = new THREE.Vector2(auto.getX(i), auto.getY(i)).applyMatrix3(texture.matrix);
        expect(u).toBeCloseTo(actual.x, 6);
        expect(v).toBeCloseTo(actual.y, 6);
      }
      geometry.dispose();
      texture.dispose();
    });

  it('keeps authored UVs and projects metre coordinates in each face direction', () => {
    const box = new THREE.BoxGeometry(1.2, .8, .018);
    const uv = box.getAttribute('uv');
    uv.setXY(0, 1.7, -.22);
    const saved = Array.from(uv.array);
    addCatalogueMetreUvs(box);
    expect(Array.from(uv.array)).toEqual(saved);
    const metres = box.getAttribute('uv1');
    const pos = box.getAttribute('position');
    const norms = box.getAttribute('normal');
    for (let i = 0; i < metres.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const nx = norms.getX(i), ny = norms.getY(i), nz = norms.getZ(i);
      expect(metres.getX(i) - .5).toBeCloseTo(nx ? -nx*z : ny ? x : nz*x, 6);
      expect(metres.getY(i) - .5).toBeCloseTo(ny ? -ny*z : y, 6);
    }
    box.dispose();
  });

  it('runs the tape along vertical and horizontal stock edges without touching unbanded or authored faces', () => {
    const box = new THREE.BoxGeometry(.6, .8, .018);
    const uv = box.getAttribute('uv');
    uv.setXY(0, 1.7, -.22);
    const authored = Array.from(uv.array);
    const crop = { sizeMm: [600,800,18], anchor: [.25,.75], outer: [1.225,2.443] } as const;
    addCatalogueMetreUvs(box, crop);
    const normalMapping = Array.from(box.getAttribute('uv1').array);
    addCatalogueMetreUvs(box, { ...crop, tapeFaces: [0, 2] });
    const tape = box.getAttribute('uv1');
    const span = (first: number, axis: 0 | 1) => {
      const p = Array.from({ length: 4 }, (_, i) => axis ? tape.getY(i+first) : tape.getX(i+first));
      return Math.max(...p) - Math.min(...p);
    };
    for (const [first, length] of [[0, .8], [8, .6]] as const) {
      expect(span(first, 0)).toBeCloseTo(.018, 6);
      expect(span(first, 1)).toBeCloseTo(length, 6);
    }
    expect(Array.from(tape.array).slice(24)).toEqual(normalMapping.slice(24));
    expect(Array.from(uv.array)).toEqual(authored);
    box.dispose();
  });

  it('shares the source but not the sampler with a designer-sized face', () => {
    const authored = new THREE.Texture();
    const auto = authored.clone();
    setCatalogueMetreTransform(auto, 512, 1024);
    auto.updateMatrix();
    expect(auto.source).toBe(authored.source);
    expect(auto.channel).toBe(1);
    expect(auto.wrapT).toBe(THREE.MirroredRepeatWrapping);
    const uv = new THREE.Vector2(.5+1.155, .5-2.31).applyMatrix3(auto.matrix);
    expect(uv.x).toBeCloseTo(1.5);
    expect(uv.y).toBeCloseTo(-.5);
    expect(authored.channel).toBe(0);
    expect(authored.repeat.toArray()).toEqual([1,1]);
    expect(authored.wrapS).not.toBe(auto.wrapS);
    auto.dispose();
    authored.dispose();
  });

  it('continues across a photo edge without replacing the legacy repeat sampler', () => {
    const sample = sampleFromCatalogueCrop('tall-front', [620, 2100, 18], [450, 1200]);
    expect(sample.wrap).toBe('mirror');
    expect(laminateSampleUv(-310, -1050, sample)).toEqual([0, 0]);
    const source = new THREE.Texture();
    source.wrapS = source.wrapT = THREE.RepeatWrapping;
    const mirrored = source.clone();
    setCatalogueMirrorSampling(mirrored);
    expect(mirrored.source).toBe(source.source);
    expect(mirrored.channel).toBe(0);
    const wrapped = (texture: THREE.Texture, x: number) => texture.transformUv(new THREE.Vector2(x, .5)).x;
    expect(wrapped(source, 1.01)).toBeCloseTo(.01);
    expect(wrapped(mirrored, 1.01)).toBeCloseTo(.99);
    expect(wrapped(mirrored, .99)).toBeCloseTo(wrapped(mirrored, 1.01));
    source.dispose();
    mirrored.dispose();
  });
  it('uses spare photo space for each face and starts oversize cuts at zero', () => {
    const box = new THREE.BoxGeometry(.6, .8, .018);
    const crop = { sizeMm: [600,800,18], anchor: [.25,.75], outer: [1,2], innerFace: 5, inner: [.3,.4] } as const;
    for (let pass = 0; pass < 2; pass++) {
      addCatalogueMetreUvs(box, crop);
      const attr = box.getAttribute('uv1');
      for (const [i, span, expected] of [[16, crop.outer, [.1,.45]], [20,crop.inner,[0,0]]] as const) {
        for (const axis of [0,1] as const) {
          const low = Math.min(...Array.from({length:4}, (_,j) => axis ? attr.getY(i+j) : attr.getX(i+j)));
          expect(.5+(low-.5)/span[axis]).toBeCloseTo(expected[axis],6);
        }
      }
    }
    box.dispose();
  });
});
