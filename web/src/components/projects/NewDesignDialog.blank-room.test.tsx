import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Wall } from '@lamna/types';
import { NewDesignDialog } from './NewDesignDialog';
import { getDefaultDesign } from '../../services/mock-data';

vi.mock('../../hooks/useDesignTemplates', () => ({
  useDesignTemplates: () => ({ isLoading: false, data: [] }),
}));

/** Plan size of the closed default rectangle, in millimetres. */
function planExtents(walls: Wall[]): { width: number; depth: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const wall of walls) {
    for (const point of [wall.start, wall.end]) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }
  return { width: maxX - minX, depth: maxY - minY };
}

function planLabel(widthMm: number, depthMm: number): string {
  return `${widthMm / 1000}m × ${depthMm / 1000}m`;
}

describe('EXP-2026-11-10-001 blank room contract', () => {
  it('seeds a neutral 5m × 4m room, not a 4m × 3m kitchen', () => {
    const design = getDefaultDesign();
    const room = design.rooms[0];
    expect(room).toBeDefined();
    const { width, depth } = planExtents(room!.walls);
    expect(room!.name).toBe('Room');
    expect(width).toBe(5000);
    expect(depth).toBe(4000);
    expect(room!.walls).toHaveLength(4);
    expect(room!.walls.every((wall) => wall.height === 2700 && wall.thickness === 150)).toBe(true);
    expect(room!.modules).toEqual([]);
  });

  it('shows that same plan on both dialog steps', async () => {
    const user = userEvent.setup();
    const room = getDefaultDesign().rooms[0]!;
    const label = planLabel(planExtents(room.walls).width, planExtents(room.walls).depth);

    render(
      <NewDesignDialog open projectName="Smoke" onClose={() => undefined} onSubmit={() => undefined} />
    );

    expect(screen.getByText(new RegExp(`Empty ${label}`))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
