import { expect, it } from 'vitest';
import { DX, DY } from '../src/sim/entity';
import { Game } from '../src/sim/game';
import { World } from '../src/sim/world';

it.each([0, 1, 2, 3])('requires a straight belt at building side %i', (outward) => {
  const game = new Game(new World(1, 1024, 1024));
  const defs = game.defs();
  const building = game.spawn(defs.sifter!, 100, 100, 0);
  const x = 100 + (outward === 0 ? building.w : DX[outward]!);
  const y = 100 + (outward === 1 ? building.h : DY[outward]!);
  const belt = game.spawn(defs.belt1!, x, y, outward);
  const inward = (outward + 2) % 4;
  const side = (outward + 1) % 4;
  const feeder = game.spawn(defs.belt1!, x + DX[side]!, y + DY[side]!, outward);

  game.rebuildTopology();
  expect(building.outPorts).toContain(belt);
  feeder.rot = (side + 2) % 4;
  game.rebuildTopology();
  expect(feeder.target).toBe(belt);
  expect(belt.curve).not.toBe(0);
  expect(building.outPorts).not.toContain(belt);

  belt.rot = inward;
  game.rebuildTopology();
  expect(belt.target).toBeNull();
  feeder.rot = outward;
  game.rebuildTopology();
  expect(belt.target).toBe(building);
  belt.rot = side;
  game.rebuildTopology();
  expect(belt.target).not.toBe(building);
  expect(building.outPorts).not.toContain(belt);
});

it('keeps bends connected when the last tile before a building is straight', () => {
  const game = new Game(new World(1, 1024, 1024));
  const defs = game.defs();
  const a = game.spawn(defs.belt1!, 100, 99, 1);
  const bend = game.spawn(defs.belt1!, 100, 100, 0);
  const end = game.spawn(defs.belt1!, 101, 100, 0);
  const depot = game.spawn(defs.depot!, 102, 100, 0);
  game.rebuildTopology();
  expect(a.target).toBe(bend);
  expect(bend.target).toBe(end);
  expect(end.target).toBe(depot);
});
