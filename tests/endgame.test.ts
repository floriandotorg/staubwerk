import { expect, it } from 'vitest';
import { BUILDINGS, RESONATOR_STAGES } from '../src/data/buildings';
import { Game, idx } from '../src/sim/game';
import { step } from '../src/sim/systems';
import { generateWorld, MOON_TILES } from '../src/sim/world';

it('builds the four resonance stages and sweeps a whole generated moon with a distributed anchor network', async () => {
  const world = await generateWorld(4242, async () => {});
  const g = new Game(world);
  g.setupNew();
  world.explore(1024, 1024, 1026);
  const x = world.startX;
  const y = world.startY;
  const mega = g.spawn(BUILDINGS.resonator, x + 5, y - 2, 0);
  g.spawn(BUILDINGS.zpe_gen, x, y + 5, 0);
  g.spawn(BUILDINGS.hab5, x - 5, y + 2, 0).residents = 50;
  for (const stage of RESONATOR_STAGES) {
    for (const [id, quantity] of stage.cost) {
      g.stock[idx(id)] += quantity;
    }
  }
  g.stock[idx('zpe_cell')] += 40;
  for (let n = 0; n < 25; ++n) {
    const dx = (n % 5 - 2) * 410;
    const dy = (Math.floor(n / 5) - 2) * 410;
    const scale = Math.min(1, 980 / Math.hypot(dx, dy));
    const ax = Math.round(1024 + dx * scale);
    const ay = Math.round(1024 + dy * scale);
    if (Math.hypot(ax - x, ay - y) < 20) {
      continue;
    }
    g.spawn(BUILDINGS.res_anchor, ax - 1, ay - 1, 0);
    g.spawn(BUILDINGS.depot, ax + 3, ay, 0).store.set(idx('zpe_cell'), 6);
  }
  expect(world.sweptCount).toBeLessThan(1000);
  for (let n = 0; n < 580 && !g.victory; ++n) {
    g.frame(1, step);
  }
  expect(mega.stage).toBe(RESONATOR_STAGES.length);
  expect(mega.active).toBe(true);
  expect(world.sweptCount).toBe(MOON_TILES);
  expect(world.dust.some(amount => amount > 0)).toBe(false);
  expect(g.victory).toBe(true);
}, 30000);
