import { describe, expect, it } from 'vitest';
import {
  pickCreatedSpaceItem,
  pickNewestNamedSpaceItem,
  toPlusSpaceItemCreateBody,
} from './lamnaplus-cutlist.service.js';

describe('toPlusSpaceItemCreateBody', () => {
  it('wraps a single module as Plus space_items[]', () => {
    expect(
      toPlusSpaceItemCreateBody({ space_id: 53, name: 'Base 600', description: 'base 600×720×580mm' })
    ).toEqual({
      space_id: 53,
      space_items: [{ name: 'Base 600', description: 'base 600×720×580mm' }],
    });
  });
});

describe('pickCreatedSpaceItem', () => {
  it('picks the named row from a Plus array', () => {
    const raw = [
      { id: 1, name: 'Old' },
      { id: 9, name: 'Base 600' },
    ];
    expect(pickCreatedSpaceItem(raw, 'Base 600')).toEqual({ id: 9, name: 'Base 600' });
  });

  it('falls back to the last row', () => {
    expect(pickCreatedSpaceItem([{ id: 2, name: 'A' }], 'Missing')).toEqual({ id: 2, name: 'A' });
  });
});

describe('pickNewestNamedSpaceItem', () => {
  it('takes the last name match from an oldest-first list', () => {
    expect(
      pickNewestNamedSpaceItem(
        [
          { id: 1, name: 'Base 600' },
          { id: 4, name: 'Wall' },
          { id: 7, name: 'Base 600' },
        ],
        'Base 600'
      )
    ).toEqual({ id: 7, name: 'Base 600' });
  });
});
