import Konva from 'konva';
import { QA_PLAN_NAME_PREFIX, type QaPlanKind } from './planNodeName';

export type QaPlanNode = {
  id: string;
  kind: QaPlanKind;
  stageIndex: number;
  visible: boolean;
  /** Konva client rect in stage-local (world mm) space, stroke excluded. */
  boundsMm: { x: number; y: number; width: number; height: number };
  /** Same rect in viewport CSS px (for real `page.mouse` input), stroke excluded. */
  screenRect: { x: number; y: number; width: number; height: number };
  selected: boolean;
  /** Stroke actually drawn by the node's first shape (what the user sees as the highlight). */
  renderedStroke: { stroke: string; strokeWidth: number } | null;
};

function firstShapeStroke(node: Konva.Node): QaPlanNode['renderedStroke'] {
  const shape =
    node instanceof Konva.Shape
      ? node
      : node instanceof Konva.Container
        ? (node.findOne((n: Konva.Node) => n instanceof Konva.Shape) as Konva.Shape | undefined)
        : undefined;
  if (!shape) return null;
  const stroke = shape.stroke();
  return { stroke: typeof stroke === 'string' ? stroke : String(stroke ?? ''), strokeWidth: shape.strokeWidth() };
}

export type QaSelectionRef = { kind: string; id?: string };

function parsePlanName(name: string): { kind: QaPlanKind; id: string } | null {
  const token = name.split(/\s+/).find((t) => t.startsWith(QA_PLAN_NAME_PREFIX));
  if (!token) return null;
  const rest = token.slice(QA_PLAN_NAME_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return null;
  return { kind: rest.slice(0, sep) as QaPlanKind, id: rest.slice(sep + 1) };
}

export function getPlanSnapshot(selected: QaSelectionRef[]): QaPlanNode[] {
  const isSelected = (kind: string, id: string) => selected.some((s) => s.kind === kind && s.id === id);
  const out: QaPlanNode[] = [];
  Konva.stages.forEach((stage, stageIndex) => {
    const nodes = stage.find((n: Konva.Node) => n.name().includes(QA_PLAN_NAME_PREFIX));
    const host = stage.container().getBoundingClientRect();
    for (const node of nodes) {
      const parsed = parsePlanName(node.name());
      if (!parsed) continue;
      const r = node.getClientRect({ relativeTo: stage, skipStroke: true, skipShadow: true });
      const s = node.getClientRect({ skipStroke: true, skipShadow: true });
      out.push({
        id: parsed.id,
        kind: parsed.kind,
        stageIndex,
        visible: node.isVisible(),
        boundsMm: { x: r.x, y: r.y, width: r.width, height: r.height },
        screenRect: { x: host.left + s.x, y: host.top + s.y, width: s.width, height: s.height },
        selected: isSelected(parsed.kind, parsed.id),
        renderedStroke: firstShapeStroke(node),
      });
    }
  });
  return out;
}
