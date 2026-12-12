import { describe, expect, it } from 'vitest';
import { generateWorld } from '../src/sim/world';
import { Game, idx } from '../src/sim/game';
import { step } from '../src/sim/systems';

const run = (g: Game, seconds: number) => {
  for (let n = 0; n < seconds * 60; ++n) {
    if (g.topologyDirty) {
      g.rebuildTopology();
    }
    step(g, 1 / 60);
    g.time += 1 / 60;
  }
};

describe('simulation', () => {
  it('runs a dust chain from sweeping to a depot', async () => {
    const world = await generateWorld(4242, async () => {});
    const g = new Game(world);
    g.setupNew();
    const sx = world.startX;
    const sy = world.startY;
    for (let y = sy - 4; y < sy + 8; ++y) {
      for (let x = sx; x < sx + 20; ++x) {
        world.sweep(x, y, 255);
      }
    }
    expect(g.place('sweep_station', sx + 5, sy, 0)).not.toBeNull();
    expect(g.place('belt1', sx + 7, sy, 0)).not.toBeNull();
    expect(g.place('belt1', sx + 8, sy, 0)).not.toBeNull();
    const sifter = g.place('sifter', sx + 9, sy, 0);
    expect(sifter).not.toBeNull();
    expect(g.place('belt1', sx + 11, sy, 0)).not.toBeNull();
    expect(g.place('depot', sx + 12, sy, 0)).not.toBeNull();
    run(g, 120);
    expect(g.produced[idx('dust')]).toBeGreaterThan(5);
    expect(g.produced[idx('fine_dust')]).toBeGreaterThan(2);
    expect(g.stock[idx('fine_dust')]).toBeGreaterThan(0);

    g.completeResearch('e3_massdriver');
    g.completeResearch('e3_modules');
    g.credits = 1e6;
    ['magnet', 'steel', 'concrete', 'processor', 'control_unit', 'mod_speed1'].forEach((i) => (g.stock[idx(i)] = 500));
    g.wfAvail[2] = 100;
    for (const h of g.houses) {
      h.residents = 10;
    }
    const sender = g.place('mass_driver', sx + 1, sy + 4, 0)!;
    const receiver = g.place('mass_driver', sx + 6, sy + 4, 0)!;
    expect(sender && receiver).toBeTruthy();
    receiver.sender = false;
    sender.inBuf.set(idx('gear'), 30);
    const depot2 = g.place('depot', sx + 9, sy + 4, 0);
    expect(depot2).not.toBeNull();
    const before = g.stock[idx('gear')]!;
    g.tierResidents[2] = 50;
    const hab = g.place('hab1', sx + 1, sy - 4, 0)!;
    hab.def = { ...hab.def, houseTier: 2 };
    hab.residents = 20;
    run(g, 10);
    expect(g.stock[idx('gear')]!).toBeGreaterThan(before);

    for (let y = sy - 2; y < sy + 4; ++y) {
      for (let x = sx + 60; x < sx + 66; ++x) {
        world.sweep(x, y, 255);
      }
    }
    world.explore(sx + 62, sy, 10);
    const outpost = g.place('depot', sx + 60, sy, 0)!;
    expect(outpost).toBeTruthy();
    g.rebuildTopology();
    expect(outpost.core).toBe(false);
    const coreDepot = g.depots.find((d) => d.def.id === 'depot' && d.core);
    expect(coreDepot).toBeTruthy();
    const stockBefore = g.stock[idx('glass')]!;
    outpost.store.set(idx('glass'), 5);
    expect(g.stock[idx('glass')]).toBe(stockBefore);
    g.remove(outpost);
    expect(g.stock[idx('glass')]).toBeGreaterThanOrEqual(stockBefore + 5);

    for (let y = sy + 8; y < sy + 14; ++y) {
      for (let x = sx - 6; x < sx + 12; ++x) {
        world.sweep(x, y, 255);
      }
    }
    const reductor = g.place('reductor', sx - 4, sy + 9, 0)!;
    expect(reductor).toBeTruthy();
    for (let x = sx - 2; x <= sx + 3; ++x) {
      expect(g.place('pipe', x, sy + 9, 0)).toBeTruthy();
    }
    g.place('depot', sx + 4, sy + 9, 0);
    g.place('dump', sx - 4, sy + 11, 0);
    g.rebuildTopology();
    expect(reductor.pipeNets.length).toBe(1);
    reductor.inBuf.set(idx('silicate'), 9);
    const o2 = g.stock[idx('oxygen')]!;
    run(g, 20);
    expect(g.stock[idx('oxygen')]!).toBeGreaterThan(o2);

    const fx = sx + 70;
    const fy = sy + 30;
    for (let y = fy - 4; y < fy + 6; ++y) {
      for (let x = fx - 4; x < fx + 8; ++x) {
        world.sweep(x, y, 255);
      }
    }
    world.explore(fx, fy, 12);
    g.rebuildTopology();
    expect(g.placementIssue(g.defs().sifter!, fx, fy)).toContain('Außerhalb des Kernlagers');
    const far = g.place('depot', fx + 3, fy, 0)!;
    expect(far).toBeTruthy();
    g.rebuildTopology();
    expect(g.placementIssue(g.defs().sifter!, fx, fy)).toContain('Außenlager');
    far.store.set(idx('iron_plate'), 20);
    far.store.set(idx('gear'), 10);
    far.store.set(idx('sinter_brick'), 10);
    const stockPlates = g.stock[idx('iron_plate')]!;
    expect(g.place('sifter', fx, fy, 0)).toBeTruthy();
    expect(far.store.get(idx('iron_plate'))).toBe(12);
    expect(g.stock[idx('iron_plate')]).toBe(stockPlates);
  }, 60000);
});
