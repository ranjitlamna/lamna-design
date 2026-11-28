import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Module, Space } from '@lamna/types';
import { hardwareSheetByteProblems, hardwareSheetDigest, writeHardwareQualification } from './hardware-sheet-bytes.js';

const url = '/uploads/1/hardware-specs/synthetic.pdf';
const original = Buffer.from('synthetic-sheet-v1');
const digest = hardwareSheetDigest(original);

const holes = [{ xMm: 32, yMm: 100, diameterMm: 35, depthMm: 13 }];

function room(sheetUrls: string[] = [url], liveHoles = holes): Space {
  const mod: Module = {
    id: 'm', type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 560, thick: 18,
    shelves: 0, drawers: 0, material: 'White',
    catalogAccessoryRefs: [{
      catalogItemId: 'SYN-HINGE', role: 'hinge', hardwareSku: 'SYN-HINGE', qualification: 'qualified',
      hardwareVariant: {
        typeId: 1, sizeId: 1, name: 'Synthetic cup hinge', sizeLabel: '110', revision: 'SYN-1',
        datum: 'front-bottom-left', documentDigest: digest, handedness: 'either', targetPart: 'Shutter', face: 'F',
        holes: liveHoles,
        sheets: sheetUrls.map((sheetUrl, index) => ({ fileName: `synthetic-${index}.pdf`, url: sheetUrl })),
      },
    }],
  };
  return { id: 'k', name: 'Kitchen', walls: [], modules: [mod] } as Space;
}

function qualify(root: string, liveHoles = holes) {
  writeHardwareQualification(root, {
    sku: 'SYN-HINGE',
    revision: 'SYN-1',
    datum: 'front-bottom-left',
    face: 'F',
    targetPart: 'Shutter',
    handedness: 'either',
    documentDigest: digest,
    holes: liveHoles,
  });
}

describe('hardware sheet bytes', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
    dirs.length = 0;
  });

  it('accepts the stored bytes and stops a replaced or deleted sheet', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'lamna-sheet-'));
    dirs.push(root);
    const file = path.join(root, '1', 'hardware-specs', 'synthetic.pdf');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, original);
    qualify(root);
    const state = { rooms: [room()] };
    expect(hardwareSheetByteProblems(state, root)).toEqual([]);
    writeFileSync(file, Buffer.from('replaced'));
    expect(hardwareSheetByteProblems(state, root).join(' ')).toContain('do not match');
    rmSync(file);
    expect(hardwareSheetByteProblems(state, root).join(' ')).toContain('missing');
  });

  it('keeps both handed tables qualified when they share the same source PDF', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'lamna-sheet-'));
    dirs.push(root);
    mkdirSync(path.join(root, '1', 'hardware-specs'), { recursive: true });
    writeFileSync(path.join(root, '1', 'hardware-specs', 'synthetic.pdf'), original);
    const r = room();
    const left = r.modules[0]!.catalogAccessoryRefs![0]!;
    left.hardwareVariant!.handedness = 'left';
    const right = structuredClone(left);
    right.hardwareVariant!.handedness = 'right';
    right.hardwareVariant!.holes![0]!.xMm = 64;
    r.modules[0]!.catalogAccessoryRefs!.push(right);
    for (const ref of [left, right]) {
      const v = ref.hardwareVariant!;
      writeHardwareQualification(root, { sku: ref.hardwareSku!, revision: v.revision!, datum: v.datum!, face: v.face!,
        targetPart: v.targetPart!, handedness: v.handedness!, documentDigest: digest, holes: v.holes! });
    }
    expect(hardwareSheetByteProblems({ rooms: [r] }, root)).toEqual([]);
    left.hardwareVariant!.holes = right.hardwareVariant!.holes;
    expect(hardwareSheetByteProblems({ rooms: [r] }, root)).toHaveLength(1);
  });

  it('resolves a swapped attachment and blocks an edited hole when the bytes are unchanged', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'lamna-sheet-'));
    dirs.push(root);
    const approved = path.join(root, '1', 'hardware-specs', 'synthetic.pdf');
    const decoy = path.join(root, '1', 'hardware-specs', 'decoy.pdf');
    mkdirSync(path.dirname(approved), { recursive: true });
    writeFileSync(approved, original);
    writeFileSync(decoy, Buffer.from('other-sheet'));
    qualify(root);
    const swapped = {
      rooms: [room(['/uploads/1/hardware-specs/decoy.pdf', url])],
    };
    expect(hardwareSheetByteProblems(swapped, root)).toEqual([]);
    const edited = {
      rooms: [room([url], [{ xMm: 32, yMm: 101, diameterMm: 35, depthMm: 13 }])],
    };
    expect(hardwareSheetByteProblems(edited, root).join(' ')).toContain('hole table');
  });
});
