/**
 * SCM Xilog Plus XXL export (PROD-1253) — ASCII part program for SCM/Morbidelli/Routech.
 *
 * Syntax per SCM Xilog Plus editor manual:
 *   Header: H DX=<x> DY=<y> DZ=<z> -<area> C=0 T=0 R=1 *MM /<toolfile>
 *   Bores:  XBO X=.. Y=.. Z=<depth> D=<dia> N=P R=1 x=0 y=0 [F=<face>]
 *           (optimized boring — machine picks tools by diameter; Z is positive depth)
 *   Faces:  1=top, 2=right, 3=left, 4=front, 5=back (no bottom face on these machines).
 *   Groove: GIN entry → G0 start → G1 segment → GOUT exit (routed slot).
 */
import {
  transformPanelForProfile,
  type MachiningExportPanel,
  type MachiningExportProfile,
  type MachiningGrooveOp,
  type MachiningHoleOp,
  DEFAULT_MACHINING_EXPORT_PROFILE,
} from './machiningFileExport.js';

export interface XxlExportOptions {
  workArea?: 'AB' | 'AD' | 'DA' | 'EH' | 'HE';
  toolFile?: string;
  /** Router tool number (from the machine tool file) used for grooves. */
  grooveTool?: number;
}

const num = (n: number) => (Math.round(n * 1000) / 1000).toString();

function isHole(op: MachiningExportPanel['ops'][number]): op is MachiningHoleOp {
  return op.type === 'hole';
}

function isGroove(op: MachiningExportPanel['ops'][number]): op is MachiningGrooveOp {
  return op.type === 'groove';
}

/** Xilog side-face number for an edge bore. */
function edgeFace(edge: NonNullable<MachiningHoleOp['edge']>): number {
  switch (edge) {
    case 'y0':
      return 4; // front
    case 'ymax':
      return 5; // back
    case 'xmax':
      return 2; // right
    case 'x0':
      return 3; // left
  }
}

export function buildPanelXxl(
  p: MachiningExportPanel,
  profile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE,
  opts: XxlExportOptions = {},
): string {
  const panel = transformPanelForProfile(p, profile);
  const area = opts.workArea ?? 'AB';
  const toolFile = opts.toolFile ?? 'DEF';
  const grooveTool = opts.grooveTool ?? 101;

  const lines: string[] = [
    `H DX=${num(panel.width)} DY=${num(panel.length)} DZ=${num(panel.thickness)} -${area} C=0 T=0 R=1 *MM /${toolFile} BX=0 BY=0 BZ=0 V=0`,
    `; LAMNAPLUS ${panel.panel}`,
  ];

  for (const op of panel.ops) {
    if (isHole(op)) {
      if (op.edge) {
        // Side-face coordinates: X along the edge, Y mid-thickness; Z = bore depth.
        const along = op.edge === 'y0' || op.edge === 'ymax' ? op.x : op.y;
        lines.push(
          `XBO X=${num(along)} Y=${num(panel.thickness / 2)} Z=${num(op.depth)} D=${num(op.dia)} N=P R=1 x=0 y=0 F=${edgeFace(op.edge)}`,
        );
      } else if (op.face === 'B' && !op.through) {
        // Xilog has no bottom face — blind face-B bores need a flipped second program.
        // Through-holes fall through and are drilled from the top instead.
        lines.push(
          `; SKIPPED FACE-B HOLE D=${num(op.dia)} X=${num(op.x)} Y=${num(op.y)} (flip required)`,
        );
      } else {
        const depth = op.through ? panel.thickness + 1 : op.depth;
        lines.push(
          `XBO X=${num(op.x)} Y=${num(op.y)} Z=${num(depth)} D=${num(op.dia)} N=P R=1 x=0 y=0`,
        );
      }
    } else if (isGroove(op)) {
      if (op.face === 'B') {
        lines.push(
          `; SKIPPED FACE-B GROOVE X1=${num(op.x1)} Y1=${num(op.y1)} (flip required)`,
        );
        continue;
      }
      lines.push(
        `GIN Q=1 R=2 G=1 F=1 C=0`,
        `G0 X=${num(op.x1)} Y=${num(op.y1)} Z=${num(op.depth)} T=${grooveTool}`,
        `G1 X=${num(op.x2)} Y=${num(op.y2)}`,
        `GOUT Q=1 R=2 G=1`,
      );
    }
  }

  return `${lines.join('\r\n')}\r\n`;
}
