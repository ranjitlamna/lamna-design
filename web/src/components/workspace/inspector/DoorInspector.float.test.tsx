import { beforeEach, describe, expect, it } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { DoorInspector } from './DoorInspector';
import { NumberField } from './Field';
import { useDesignStore } from '../../../stores/design.store';
import { commitActiveDrafts } from '../../../lib/commitDrafts';

const FLOAT_POS = 108.92116182572613;

describe('EXP-2026-11-10-002 door position display', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(
      {
        designName: 'door-float',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [
              { id: 'w1', start: { x: 0, y: 0 }, end: { x: 0, y: 3000 }, thickness: 150, height: 2700 },
            ],
            modules: [],
            doors: [
              {
                id: 'd1',
                wallId: 'w1',
                position: FLOAT_POS,
                width: 900,
                height: 2100,
                thickness: 40,
                swingDirection: 'in',
              },
            ],
          },
        ],
      },
      { resetHistory: true }
    );
    useDesignStore.getState().selectRoom('r1');
  });

  it('shows the click offset to three decimal places and does not snap a typed value to the 50 mm step', async () => {
    const user = userEvent.setup();
    render(<DoorInspector doorId="d1" />);

    const position = screen.getByRole('spinbutton', { name: 'From wall start mm' });
    expect(position).toHaveValue(108.921);

    await user.clear(position);
    await user.type(position, '1234');
    await user.tab();

    expect(useDesignStore.getState().state.rooms[0]!.doors![0]!.position).toBe(1234);
    expect(screen.getByRole('spinbutton', { name: 'From wall start mm' })).toHaveValue(1234);
  });

  it('does not round a fractional field that omits precision', () => {
    render(<NumberField label="IBL intensity" value={1.25} onChange={() => undefined} min={0} max={3} step={0.1} unit="" />);
    expect(screen.getByRole('spinbutton', { name: 'IBL intensity' })).toHaveValue(1.25);
  });

  it('commits a focused draft when Save asks, before blur', () => {
    const onChange = vi.fn();
    render(<NumberField label="Width" value={900} precision={0} onChange={onChange} />);
    const input = screen.getByRole('spinbutton', { name: 'Width mm' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1200' } });
    expect(onChange).not.toHaveBeenCalled();
    act(() => commitActiveDrafts());
    expect(onChange).toHaveBeenCalledWith(1200);
  });

  it('keeps a shared dimension through autosave until the designer chooses the pending entry', () => {
    const onChange = vi.fn();
    const field = (value: number) => <NumberField reviewSharedChanges label="Width" value={value} onChange={onChange} />;
    const { rerender } = render(field(600));
    const input = screen.getByRole('spinbutton', { name: 'Width mm' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '540' } });
    rerender(field(550));
    act(() => commitActiveDrafts());
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('group', { name: 'Review width change' })).toHaveTextContent('550 mm');
    fireEvent.click(screen.getByRole('button', { name: 'Use my value' }));
    expect(onChange).toHaveBeenCalledWith(540);
  });

  it('updates a focused but untouched dimension without writing the old value on blur', () => {
    const onChange = vi.fn();
    const field = (value: number) => <NumberField label="Width" value={value} onChange={onChange} />;
    const { rerender } = render(field(600));
    const input = screen.getByRole('spinbutton');
    fireEvent.focus(input);
    rerender(field(550));
    expect(input).toHaveValue(550);
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
  });
});
