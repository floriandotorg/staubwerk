import { expect, it } from 'vitest';
import { beltItemSize, visibleEntities } from '../src/render/visibility';
import { Game } from '../src/sim/game';
import { World } from '../src/sim/world';

const game = new Game(new World(1, 1024, 1024));
const belt = (x: number, y: number, rot = 0) => game.spawn(game.defs().belt1!, x, y, rot);

it('shows large isolated items and keeps packed items distinct across tile boundaries', () => {
  const a = belt(25, 30);
  const b = belt(26, 30);
  a.target = b;
  a.items = [{ item: 0, pos: 0.9 }];
  expect(beltItemSize(game, a, 0)).toBeGreaterThan(0.6);
  b.items = [{ item: 1, pos: 0.15 }];
  expect(beltItemSize(game, a, 0)).toBeCloseTo(0.25);
  expect(beltItemSize(game, b, 0)).toBeCloseTo(0.25);
  b.items.unshift({ item: 2, pos: 0.4 });
  expect(beltItemSize(game, b, 0)).toBeCloseTo(0.25);
});

it.each([-1, 1])('accounts for the shorter path on a bend from side %i', (side) => {
  const x = 50 + side * 5;
  const a = belt(x, 30 + side, side === -1 ? 1 : 3);
  const b = belt(x, 30);
  a.target = b;
  b.curve = side;
  a.items = [{ item: 1, pos: 1 }];
  b.items = [{ item: 0, pos: 0.25 }];
  expect(beltItemSize(game, b, 0)).toBeCloseTo(Math.PI / 16);
  expect(beltItemSize(game, a, 0)).toBeCloseTo(Math.PI / 16);
});

it('includes a clipped building once and excludes belts outside the viewport', () => {
  const hq = game.spawn(game.defs().hq!, 100, 100, 0);
  const inside = belt(105, 103);
  belt(101, 105);
  belt(106, 103);
  expect(visibleEntities(game, 102, 102, 105, 105)).toEqual([hq, inside]);
  expect(visibleEntities(game, 102, 102, 104, 104)).toEqual([hq]);
});
