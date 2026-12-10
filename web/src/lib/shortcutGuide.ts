/**
 * PDF keyboard reference for both keymap profiles.
 * Rows follow `useKeyboardShortcuts` (the live handler), not the shorter
 * in-dialog list. Keys are ignored while the cursor is in a text field.
 */
import { jsPDF } from 'jspdf';

export const SHORTCUT_GUIDE_FILENAME = 'lamna-keyboard-shortcuts.pdf';

type GuideRow = { keys: string; action: string };
type GuideSection = { title: string; note?: string; rows: GuideRow[] };

const BOTH: GuideSection = {
  title: 'Both profiles',
  rows: [
    { keys: 'Ctrl+Z or Cmd+Z', action: 'Undo' },
    { keys: 'Ctrl+C or Cmd+C', action: 'Copy selected cabinets' },
    { keys: 'Ctrl+V or Cmd+V', action: 'Paste cabinets into the active room' },
    { keys: 'Ctrl+Shift+Z or Cmd+Shift+Z, or Ctrl+Y', action: 'Redo' },
    {
      keys: 'Delete or Backspace',
      action: 'Delete the selection (wall, cabinet, door, window, column, beam, stair, dimension, floor tiling, sweep)',
    },
    { keys: 'Esc', action: 'Cancel the current tool, clear the selection, and return to Select' },
    { keys: 'Enter', action: 'Commit a typed measurement (see below)' },
    { keys: '?', action: 'Open the shortcut list in the app' },
    { keys: 'Ctrl+K or Cmd+K', action: 'Command palette' },
    { keys: '1', action: 'Plan' },
    { keys: '2', action: '3D' },
    { keys: '3', action: 'Split (plan and 3D)' },
    { keys: '0', action: 'Plan and elevation' },
    { keys: '4', action: 'Elevation' },
    { keys: '5', action: 'Section view' },
    { keys: '6', action: 'Quad view' },
    { keys: '7', action: 'Walk-through' },
    { keys: '8', action: 'Triple view (plan, 3D, and elevation)' },
    { keys: 'Shift+Right', action: 'Lock inference to the X axis (Select, Push/Pull, or Sketch on face)' },
    { keys: 'Shift+Up', action: 'Lock inference to the Y axis' },
    { keys: 'Shift+Left', action: 'Lock inference to the Z axis' },
    { keys: 'Shift+Down', action: 'Clear the axis lock' },
    { keys: 'Alt+H', action: 'Show every hidden wall and cabinet. Select must already be the active tool.' },
  ],
};

const LAMNA: GuideSection = {
  title: 'Lamna keys',
  note: 'H hides a selected wall or cabinet only in this profile, and only while Select is the active tool. Shift+H keeps the selection and hides the rest. Alt+H brings hidden objects back.',
  rows: [
    { keys: 'V', action: 'Select' },
    { keys: 'W', action: 'Wall' },
    { keys: 'D', action: 'Door' },
    { keys: 'N', action: 'Window' },
    { keys: 'T', action: 'Draw a tile boundary' },
    { keys: 'Z', action: 'Zoom extents' },
    { keys: 'Shift+Z', action: 'Zoom window' },
    { keys: 'Left or Right', action: 'While Move is active, lock the move to X' },
    { keys: 'Up or Down', action: 'While Move is active, lock the move to Y' },
    { keys: 'M', action: 'Tape measure. Move has no letter in this profile. Use the toolbar.' },
    { keys: 'K', action: 'Sketcher' },
    { keys: 'F', action: 'Components (furnish). Follow Me has no letter.' },
    { keys: 'C', action: 'Column' },
    { keys: 'Q', action: 'Beam. Rotate has no letter in this profile. Use the toolbar.' },
    { keys: 'B', action: 'Push/Pull' },
    { keys: 'E', action: 'Sketch on a 3D face' },
    { keys: 'S', action: 'Section plane. Scale has no letter in this profile. Use the toolbar.' },
    { keys: 'L', action: 'Filler strip' },
    { keys: 'G', action: 'Angular dimension' },
    { keys: 'O', action: 'Worktop' },
    { keys: 'Y', action: 'Comment' },
    { keys: 'I', action: 'CAD line' },
    { keys: 'P', action: 'CAD polyline' },
    { keys: 'U', action: 'CAD spline' },
    { keys: 'H', action: 'Hatch. If Select is active and something is selected, H hides it instead.' },
    { keys: 'Shift+H', action: 'Hide everything except the selection (Select tool, with a selection)' },
    { keys: 'J', action: 'Offset' },
    { keys: 'R', action: 'Fillet' },
    { keys: 'X', action: 'Trim' },
    { keys: 'A', action: 'CAD arc' },
    { keys: 'Space (hold)', action: 'Pan. Release Space to return to the previous tool.' },
    { keys: 'Shift+L', action: 'Floors panel' },
    { keys: 'Shift+I', action: 'Inspector' },
    { keys: 'Shift+C', action: 'Catalog panel' },
  ],
};

const SKETCHUP: GuideSection = {
  title: 'SketchUp keys',
  note: 'H pans the view. It does not hide a wall. To hide one object, switch to Lamna keys, choose Select, click the object, and press H.',
  rows: [
    { keys: 'Space', action: 'Select' },
    { keys: 'M', action: 'Move' },
    { keys: 'Q', action: 'Rotate' },
    { keys: 'S', action: 'Scale' },
    { keys: 'P', action: 'Push/Pull' },
    { keys: 'L', action: 'Line (wall)' },
    { keys: 'R or C', action: 'Sketch a rectangle or circle on a 3D face' },
    { keys: 'Shift+R', action: 'Place a catalogue component' },
    { keys: 'F', action: 'Offset' },
    { keys: 'Ctrl during Move', action: 'Toggle cabinet copy after picking the reference point' },
    { keys: 'Shift+S', action: 'Search commands' },
    { keys: 'Shift+Z', action: 'Zoom extents' },
    { keys: 'Z', action: 'Drag up or down to zoom' },
    { keys: 'Right / Left', action: 'Lock X / Y during a Plan Move' },
    { keys: 'Shift (hold)', action: 'Hold the current direction during a Plan Move' },
    { keys: '[x, y] / <dx, dy>', action: 'Move to a Plan point or by a Plan offset' },
    { keys: 'Distance after clicking', action: 'Correct the last single-cabinet Move' },
    { keys: 'T', action: 'Tape measure' },
    { keys: 'H', action: 'Pan' },
    { keys: 'O', action: 'Orbit. Switches the view to 3D.' },
    { keys: 'B', action: 'Open the Materials panel.' },
    { keys: 'W', action: 'Window' },
    { keys: 'N', action: 'Window' },
    { keys: 'D', action: 'Door' },
    { keys: 'K', action: 'Sketcher' },
    { keys: 'Y', action: 'Comment' },
    { keys: 'I', action: 'CAD line' },
    { keys: 'A', action: 'Draft arc' },
    { keys: 'U', action: 'CAD spline' },
    { keys: 'J', action: 'Offset' },
    { keys: 'X', action: 'Trim' },
  ],
};

const MEASUREMENTS: GuideSection = {
  title: 'Typed measurements',
  note: 'After starting a supported tool, aim from the canvas and type a value, then press Enter. Move accepts signed distances and explicit units. If you click the Length box, aim again from the plan before committing.',
  rows: [
    {
      keys: 'number, then Enter',
      action: 'Wall length (mm), arc-wall radius (mm), move distance (mm), or rotate angle (degrees)',
    },
    { keys: 'x,y then Enter', action: 'Next spline point, in millimetres' },
  ],
};

const MOUSE: GuideSection = {
  title: 'Mouse',
  rows: [
    { keys: 'Scroll wheel', action: 'Zoom the plan' },
    { keys: 'Middle-drag', action: 'Pan the plan' },
    { keys: 'Middle-drag in 3D', action: 'Orbit, when SketchUp keys are on' },
  ],
};

const PALETTE: GuideSection = {
  title: 'Toolbar only',
  rows: [
    { keys: 'No letter', action: 'Arc wall, Follow Me, Extend, Leader, and Area tag. Pick them from the toolbar.' },
    { keys: 'Lamna keys, no letter', action: 'Move, Rotate, and Scale. Pick them from the toolbar.' },
    {
      keys: 'SketchUp keys, no letter',
      action: 'Angular dimension, Column, Hatch, Fillet, Worktop, Filler, Beam, and Section plane. Pick them from the toolbar.',
    },
  ],
};

const SECTIONS: GuideSection[] = [BOTH, LAMNA, SKETCHUP, MEASUREMENTS, MOUSE, PALETTE];

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 14;
const KEY_COL = 62;

/** A4 PDF of Lamna keys and SketchUp keys. */
export function buildShortcutGuidePdf(): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: false });
  let y = MARGIN;
  const bottom = PAGE_H - 16;
  const actionWidth = PAGE_W - 2 * MARGIN - KEY_COL - 4;

  const ensure = (need: number) => {
    if (y + need <= bottom) return;
    doc.addPage();
    y = MARGIN;
  };

  const writeLines = (lines: string[], x: number, size: number, style: 'normal' | 'bold', color: [number, number, number]) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(lines, x, y);
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(17, 24, 39);
  doc.text('Lamna Design keyboard shortcuts', MARGIN, y);
  y += 8;

  const intro = doc.splitTextToSize(
    'Two profiles. Switch them with the SketchUp keys / Lamna keys menu on the design toolbar. Shortcuts on that toolbar, or Download shortcuts in the ? dialog, save this PDF. Letters do nothing while the cursor is in a text field. On macOS, Command replaces Ctrl.',
    PAGE_W - 2 * MARGIN
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  doc.text(intro, MARGIN, y);
  y += intro.length * 4.2 + 4;

  for (const section of SECTIONS) {
    ensure(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(31, 41, 55);
    doc.text(section.title, MARGIN, y);
    y += 1.5;
    doc.setDrawColor(229, 231, 235);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y, PAGE_W - MARGIN, y);
    y += 5;

    if (section.note) {
      const note = doc.splitTextToSize(section.note, PAGE_W - 2 * MARGIN);
      ensure(note.length * 4.2 + 2);
      writeLines(note, MARGIN, 9, 'normal', [75, 85, 99]);
      y += note.length * 4.2 + 2;
    }

    for (const row of section.rows) {
      doc.setFontSize(9);
      const keyLines = doc.splitTextToSize(row.keys, KEY_COL);
      const actionLines = doc.splitTextToSize(row.action, actionWidth);
      const h = Math.max(keyLines.length, actionLines.length) * 4.1 + 1.4;
      ensure(h);
      writeLines(keyLines, MARGIN, 9, 'bold', [17, 24, 39]);
      const keyBottom = y;
      writeLines(actionLines, MARGIN + KEY_COL + 4, 9, 'normal', [31, 41, 55]);
      y = keyBottom + h;
    }
    y += 3;
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(156, 163, 175);
    doc.text(`Lamna Design  ·  ${i} / ${pages}`, MARGIN, PAGE_H - 8);
  }
  return doc;
}

export function shortcutGuidePdfBytes(): ArrayBuffer {
  return buildShortcutGuidePdf().output('arraybuffer');
}

/** Save the shortcut reference as a PDF. The browser names the file. */
export function downloadShortcutGuide(): void {
  const blob = new Blob([shortcutGuidePdfBytes()], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = SHORTCUT_GUIDE_FILENAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
