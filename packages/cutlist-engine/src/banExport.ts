/**
 * MicroDraw BAN XML export (PROD-1251) — Chinese 5/6-side drill interchange.
 * Open spec: MicroDrawBan_XML v2.0 (outline, vertical/horizontal holes, grooves).
 */
import {
  transformPanelForProfile,
  type MachiningExportPanel,
  type MachiningExportProfile,
  type MachiningGrooveOp,
  type MachiningHoleOp,
  DEFAULT_MACHINING_EXPORT_PROFILE,
} from './machiningFileExport.js';

export interface BanExportOptions {
  code?: string;
  material?: string;
  grain?: 'none' | 'length' | 'width';
  source?: string;
}

const num = (n: number) => (Math.round(n * 1000) / 1000).toString();
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function isHole(op: MachiningExportPanel['ops'][number]): op is MachiningHoleOp {
  return op.type === 'hole';
}

function isGroove(op: MachiningExportPanel['ops'][number]): op is MachiningGrooveOp {
  return op.type === 'groove';
}

/** BAN face id: 5=top(A), 6=bottom(B), 1=left, 2=right, 3=front(y0), 4=back(ymax). */
function edgeFace(edge: MachiningHoleOp['edge']): string {
  switch (edge) {
    case 'x0':
      return '1';
    case 'xmax':
      return '2';
    case 'y0':
      return '3';
    case 'ymax':
      return '4';
    default:
      return '3';
  }
}

function grainCode(grain?: BanExportOptions['grain']): string {
  if (grain === 'length') return '1';
  if (grain === 'width') return '2';
  return '0';
}

export function buildPanelBan(
  p: MachiningExportPanel,
  profile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE,
  opts: BanExportOptions = {},
): string {
  const panel = transformPanelForProfile(p, profile);
  const code = opts.code ?? panel.panel;
  const now = new Date().toISOString();
  const vertical: string[] = [];
  const horizontal: string[] = [];
  const grooves: string[] = [];

  for (const op of panel.ops) {
    if (isHole(op)) {
      if (op.edge) {
        horizontal.push(
          `      <Hole Face="${edgeFace(op.edge)}" X="${num(op.x)}" Y="${num(op.y)}" Diameter="${num(op.dia)}" Depth="${num(op.depth)}"/>`,
        );
      } else {
        const face = op.face === 'B' ? '6' : '5';
        const depth = op.through ? panel.thickness : op.depth;
        vertical.push(
          `      <Hole Face="${face}" X="${num(op.x)}" Y="${num(op.y)}" Diameter="${num(op.dia)}" Depth="${num(depth)}"/>`,
        );
      }
    } else if (isGroove(op)) {
      const face = op.face === 'B' ? '6' : '5';
      grooves.push(
        `      <Groove Face="${face}" X1="${num(op.x1)}" Y1="${num(op.y1)}" X2="${num(op.x2)}" Y2="${num(op.y2)}" Width="${num(op.width)}" Depth="${num(op.depth)}"/>`,
      );
    }
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<MicroDrawBan_XML Version="2.0" Time="${esc(now)}" Source="${esc(opts.source ?? 'lamnaplus')}">`,
    `  <Panel Code="${esc(code)}" Name="${esc(panel.panel)}" Length="${num(panel.length)}" Width="${num(panel.width)}" Thickness="${num(panel.thickness)}" Material="${esc(opts.material ?? '')}" Grain="${grainCode(opts.grain)}">`,
    '    <Outline>',
    '      <Point X="0" Y="0"/>',
    `      <Point X="${num(panel.width)}" Y="0"/>`,
    `      <Point X="${num(panel.width)}" Y="${num(panel.length)}"/>`,
    `      <Point X="0" Y="${num(panel.length)}"/>`,
    '    </Outline>',
    vertical.length ? '    <VerticalDrill>' : '',
    ...vertical,
    vertical.length ? '    </VerticalDrill>' : '',
    horizontal.length ? '    <HorizontalDrill>' : '',
    ...horizontal,
    horizontal.length ? '    </HorizontalDrill>' : '',
    grooves.length ? '    <Grooves>' : '',
    ...grooves,
    grooves.length ? '    </Grooves>' : '',
    '  </Panel>',
    '</MicroDrawBan_XML>',
    '',
  ]
    .filter((line) => line !== '')
    .join('\n');
}

export function banFilename(panelName: string): string {
  return `${panelName.replace(/[^a-z0-9_-]+/gi, '_') || 'panel'}.ban`;
}
