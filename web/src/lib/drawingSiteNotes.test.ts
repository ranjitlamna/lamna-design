import { describe, expect, it } from 'vitest';
import { elevationIntentLines, internalIntentLines, sectionSiteNotes, shutterIntentLines } from './drawingSiteNotes';
import type { Module, Wall } from '@lamna/types';

const wall: Wall = { id: 'A', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 150, height: 2700 };

function base(id: string): Module {
  return {
    id,
    type: 'base',
    x: 100,
    y: 80,
    width: 600,
    height: 720,
    depth: 580,
    thick: 18,
    shelves: 1,
    drawers: 0,
    material: 'White Laminate',
  };
}

describe('drawing site notes', () => {
  it('names the counter, sink, and datum on a section', () => {
    const notes = sectionSiteNotes({
      walls: [wall],
      modules: [base('mod-base')],
      worktops: [
        {
          id: 'wt',
          polygon: [
            { x: 0, y: 0 },
            { x: 600, y: 0 },
            { x: 600, y: 580 },
          ],
          topZ: 872,
          thickness: 40,
          overhang: 20,
          edgeProfile: 'eased',
          material: 'quartz-white',
          cutouts: [[{ x: 80, y: 80 }, { x: 400, y: 80 }, { x: 400, y: 400 }]],
        },
      ],
    });
    expect(notes.join(' ')).toMatch(/finished floor/);
    expect(notes.join(' ')).toMatch(/quartz-white/);
    expect(notes.join(' ')).toMatch(/40 mm/);
    expect(notes.join(' ')).toContain('Worktop opening, plan extents 320 × 320 mm. Confirm cutting template.');
    expect(notes.join(' ')).toMatch(/approved installation detail/);
    expect(notes.join(' ')).toMatch(/Services: none recorded/);
    expect(notes.join(' ')).toMatch(/Fitter sign-off: ________/);
  });

  it('puts the shoe, track, sink, and service point on the sheet and leaves the fitter line blank', () => {
    const shoe = {
      ...base('shoe'),
      mechanismNote: 'Flip shutter opens upward',
      shutterGapMm: 3,
      installationDetail: 'Ground kitchen, east of the column. Fitting Flip-shutter hinge. See A-501 shoe section.',
    };
    const track = {
      ...base('track'),
      width: 1800,
      height: 2100,
      installationDetail: 'First bedroom wardrobe head. Direction Track runs left to right. Fitting TRACK-SYN. See A-502 wardrobe section.',
    };
    const notes = sectionSiteNotes({
      walls: [wall],
      modules: [shoe, track],
      worktops: [{
        id: 'wt',
        polygon: [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 580 }],
        topZ: 872, thickness: 40, overhang: 20, edgeProfile: 'eased', material: 'Quartz',
        retainedSlabMm: 40,
        fixingInstruction: 'Inset bowl. Datum finished front edge. See A-503 sink section.',
      }],
      servicePoints: [{ id: 'sp-1', kind: 'socket', x: 400, y: 0, heightAboveFinishedFloorMm: 300, note: 'See A-504 service point' }],
    });
    const text = notes.join(' ');
    expect(text).toContain('Flip shutter opens upward');
    expect(text).toContain('TRACK-SYN');
    expect(text).toContain('Inset bowl');
    expect(text).toContain('socket sp-1 at 300 mm above finished floor');
    expect(text).toContain('Fitter sign-off: ________');
    expect(text).not.toMatch(/Fitter sign-off: [^_\s]/);
  });

  it('names the selected cut and a recorded light', () => {
    const notes = sectionSiteNotes(
      {
        walls: [wall],
        modules: [],
        lights: [{ id: 'L1', kind: 'spot', x: 100, y: 100, z: 2400 }],
      },
      'A-A',
    );
    expect(notes.join(' ')).toMatch(/Cut: A-A/);
    expect(notes.join(' ')).toMatch(/Services: spot L1/);
  });

  it('shows the end panel and omits shutter instructions when looking from the side', () => {
    const side = { ...wall, end: { x: 0, y: 4000 } };
    expect(shutterIntentLines({ modules: [base('unit')] }, side)[0]).toContain('side elevation');
    expect(internalIntentLines({ modules: [base('unit')] }, side)[0]).not.toContain('shelves');
  });

  it('tags the shutter and the internal separately', () => {
    const room = { modules: [base('mod-kitchen')] };
    expect(shutterIntentLines(room, wall)[0]).toMatch(/White Laminate/);
    expect(shutterIntentLines(room, wall)[0]).toMatch(/hinged shutter/);
    expect(internalIntentLines(room, wall)[0]).toMatch(/1 shelves/);
    expect(elevationIntentLines(room, wall).length).toBe(2);
  });
});
