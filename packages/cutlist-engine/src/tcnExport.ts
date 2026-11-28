/**
 * TpaCAD TCN export (PROD-1254) — Felder/Format4, Vitap and other TPA-controller CNCs.
 *
 * Structure per TPA "TpaCAD Program Editor" manual:
 *   TPA\ALBATROS\EDICAD\02.00           (fixed file header)
 *   ::UNm DL=<len> DH=<height> DS=<thk> (units + piece dims)
 *   SIDE#n{ ... }SIDE                   (one section per machined face)
 * Face numbering: 1=top, 2=bottom, 3=front(Y0), 4=right(Xmax), 5=back(Ymax), 6=left(X0).
 * Hole working:  W#81{ ::WTp #1002=<dia> #1=<x> #2=<y> #3=<-depth> }W
 * Groove: milling setup W#89{ ::WTs ... }W + relative line W#2201{ ::WTl #8015=1 ... }W.
 */
import {
  transformPanelForProfile,
  type MachiningExportPanel,
  type MachiningExportProfile,
  type MachiningGrooveOp,
  type MachiningHoleOp,
  DEFAULT_MACHINING_EXPORT_PROFILE,
} from './machiningFileExport.js';

const num = (n: number) => (Math.round(n * 1000) / 1000).toString();

function isHole(op: MachiningExportPanel['ops'][number]): op is MachiningHoleOp {
  return op.type === 'hole';
}

function isGroove(op: MachiningExportPanel['ops'][number]): op is MachiningGrooveOp {
  return op.type === 'groove';
}

/** TPA face number for an edge bore. */
function edgeFace(edge: NonNullable<MachiningHoleOp['edge']>): number {
  switch (edge) {
    case 'y0':
      return 3; // front
    case 'xmax':
      return 4; // right
    case 'ymax':
      return 5; // back
    case 'x0':
      return 6; // left
  }
}

/** Hole working W#81 ::WTp — #1002 diameter, #1/#2 XY on the face, #3 negative depth. */
function tcnHole(x: number, y: number, dia: number, depth: number): string {
  return `W#81{ ::WTp #1002=${num(dia)} #1=${num(x)} #2=${num(y)} #3=${num(-depth)} #8015=0 }W`;
}

/** Groove as milling setup + one relative line segment (per Felder TPAEDIT sample). */
function tcnGroove(g: MachiningGrooveOp, seq: number): string[] {
  return [
    `W#89{ ::WTs WS=${seq} WN=1 #1=${num(g.x1)} #2=${num(g.y1)} #3=${num(-g.depth)} #205=1001 #40=1 #36=${num(g.width / 2)} #9510=1 }W`,
    `W#2201{ ::WTl #8015=1 #1=${num(g.x2 - g.x1)} #2=${num(g.y2 - g.y1)} }W`,
  ];
}

export function buildPanelTcn(
  p: MachiningExportPanel,
  profile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE,
): string {
  const panel = transformPanelForProfile(p, profile);
  const faces = new Map<number, string[]>();
  const faceBlocks = (face: number): string[] => {
    let arr = faces.get(face);
    if (!arr) {
      arr = [];
      faces.set(face, arr);
    }
    return arr;
  };
  let grooveSeq = 1;

  for (const op of panel.ops) {
    if (isHole(op)) {
      if (op.edge) {
        // Edge-face coordinates: X runs along the edge, Y sits mid-thickness.
        const along = op.edge === 'y0' || op.edge === 'ymax' ? op.x : op.y;
        faceBlocks(edgeFace(op.edge)).push(
          tcnHole(along, panel.thickness / 2, op.dia, op.depth),
        );
      } else {
        const depth = op.through ? panel.thickness + 1 : op.depth;
        const face = op.face === 'B' ? 2 : 1;
        faceBlocks(face).push(tcnHole(op.x, op.y, op.dia, depth));
      }
    } else if (isGroove(op)) {
      const face = op.face === 'B' ? 2 : 1;
      faceBlocks(face).push(...tcnGroove(op, grooveSeq++));
    }
  }

  const lines: string[] = [
    'TPA\\ALBATROS\\EDICAD\\02.00',
    `$=lamnaplus ${panel.panel}`,
    `::UNm DL=${num(panel.width)} DH=${num(panel.length)} DS=${num(panel.thickness)}`,
  ];
  for (const face of [...faces.keys()].sort((a, b) => a - b)) {
    lines.push(`SIDE#${face}{`);
    for (const block of faces.get(face)!) lines.push(block);
    lines.push('}SIDE');
  }
  return `${lines.join('\r\n')}\r\n`;
}
