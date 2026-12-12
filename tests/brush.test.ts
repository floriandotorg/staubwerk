import { expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import { handSweep } from '../src/sim/systems';
import { World, W } from '../src/sim/world';

it('clears a continuous path across fast strokes without joining separate strokes', () => {
  const world = new World(1, 1024, 1024);
  const g = new Game(world);
  const row = W * 1024;
  world.dust.fill(180, row + 1000, row + 1060);
  world.explored.fill(1, row + 1000, row + 1060);
  handSweep(g, 1000.5, 1024.5, 0.016);
  handSweep(g, 1030.5, 1024.5, 0.016, { x: 1000.5, y: 1024.5 });
  expect(Math.max(...world.dust.slice(row + 1001, row + 1030))).toBeLessThan(64);
  handSweep(g, 1059.5, 1024.5, 0.016);
  expect(world.dust[row + 1045]).toBe(180);
});
