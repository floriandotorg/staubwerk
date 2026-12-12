import { expect, it } from 'vitest';
import { ITEMS, ITEM_LIST } from '../src/data/items';

it('distinguishes fine dust from silicate by shape alone', () => {
  expect(ITEMS.fine_dust!.shape).not.toBe(ITEMS.silicate!.shape);
});

it('uses a distinct silhouette for every item regardless of color', () => {
  const shapes = new Map<string, string>();
  for (const item of ITEM_LIST) {
    const shape = item.shape;
    expect(shapes.get(shape), item.id).toBeUndefined();
    shapes.set(shape, item.id);
  }
});
