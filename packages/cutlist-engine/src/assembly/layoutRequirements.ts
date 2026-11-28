export interface LayoutRequirementBoard {
  materialName?: string;
  thickness?: number;
  width?: number;
  length?: number;
  placements?: {
    finalCutWidth?: number;
    finalCutLength?: number;
    copies?: number;
    banding?: string;
  }[];
}

export interface LayoutRequirements {
  boards: { materialName: string; thickness: number; boardSize: string; count: number }[];
  edgebanding: { notation: string; meters: number }[];
}

/** Boards per material/size and edge metres per notation. One calc for layout save and the requirements PDF. */
export function computeLayoutRequirements(boards: LayoutRequirementBoard[]): LayoutRequirements {
  const boardMap = new Map<string, LayoutRequirements['boards'][number]>();
  const edgeMm = new Map<string, number>();

  for (const board of boards) {
    const materialName = String(board.materialName ?? '');
    const thickness = Number(board.thickness) || 0;
    const width = Number(board.width) || 0;
    const length = Number(board.length) || 0;
    const boardSize = `${width}x${length}`;
    const key = `${materialName}|${thickness}|${boardSize}`;
    const existing = boardMap.get(key) ?? { materialName, thickness, boardSize, count: 0 };
    existing.count += 1;
    boardMap.set(key, existing);

    for (const part of board.placements ?? []) {
      const copies = Math.max(1, Number(part.copies) || 1);
      const partW = Number(part.finalCutWidth) || 0;
      const partL = Number(part.finalCutLength) || 0;
      String(part.banding || '0-0-0-0')
        .split('-')
        .forEach((edge, edgeIndex) => {
          const token = edge.trim();
          if (!token || token === '0' || token.toUpperCase() === 'NIL') return;
          const notation = token.split('*')[0]?.trim() || token;
          const edgeLength = edgeIndex === 0 || edgeIndex === 1 ? partL : partW;
          edgeMm.set(notation, (edgeMm.get(notation) ?? 0) + edgeLength * copies);
        });
    }
  }

  return {
    boards: [...boardMap.values()],
    edgebanding: [...edgeMm.entries()].map(([notation, mm]) => ({ notation, meters: mm / 1000 })),
  };
}
