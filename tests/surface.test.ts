import { expect, it, vi } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { Game } from '../src/sim/game';
import { step } from '../src/sim/systems';
import { World, W } from '../src/sim/world';

it('carries fractional sweep power between ticks without repeatedly attempting empty sweeps', () => {
  const world = new World(1, 1024, 1024);
  const g = new Game(world);
  g.spawn({ ...BUILDINGS.electrostatic, workforce: undefined, power: 0, sweepRate: 90 }, 1023, 1023, 0);
  g.rebuildTopology();
  world.explored[1024 * W + 1024] = 1;
  world.addDust(1024, 1024, 200);
  const sweep = vi.spyOn(world, 'sweep');
  step(g, 1 / 60);
  step(g, 1 / 60);
  expect(sweep).toHaveBeenCalledTimes(2);
  expect(world.dust[1024 * W + 1024]).toBe(197);
});

it('locates the last dusty field and distinguishes unmapped areas', () => {
  const world = new World(1, 1024, 1024);
  world.addDust(1024, 0, 10);
  world.addDust(1024, 2047, 40);
  world.explored[1024] = 1;
  expect(world.remainingDust()).toEqual({ mapped: 1, hidden: 1, target: 1024 });
  world.sweep(1024, 0, 10);
  expect(world.remainingDust()).toEqual({ mapped: 0, hidden: 1, target: -1 });
  world.explore(1024, 2047, 3);
  expect(world.remainingDust().target).toBe(2047 * W + 1024);
});

it('distinguishes damaged, paused, scanning and depleted anchors even after victory', () => {
  const g = new Game(new World(1, 1024, 1024));
  g.victory = true;
  const mega = g.spawn({ ...BUILDINGS.resonator, power: 0 }, 1024, 1024, 0);
  mega.active = true;
  mega.stage = 4;
  mega.resonatorRadius = 320;
  const anchors = Array.from({ length: 4 }, (_, n) => g.spawn(BUILDINGS.res_anchor, 1050 + n * 10, 1024, 0));
  g.rebuildTopology();
  anchors[0].damaged = true;
  anchors[0].fuelTime = 80;
  anchors[1].paused = true;
  anchors[2].scanCooldown = 8;
  anchors[2].fuelTime = 20;
  step(g, 1 / 60);
  expect(mega.status).toContain('1 beschädigt');
  expect(mega.status).toContain('1 pausiert');
  expect(mega.status).toContain('1 in Bereitschaft');
  expect(mega.status).toContain('1 ohne Brennstoff');
  expect(anchors[3].status).toContain('per Band');
  expect(anchors[3].status).not.toContain('Rohr');
  g.time = 10;
  step(g, 1);
  expect(g.notices.some(n => n.text === 'Ein beschädigtes Gebäude wartet auf Reparatur.')).toBe(true);
});
