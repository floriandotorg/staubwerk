import { it } from 'vitest';
import { generateWorld } from '../src/sim/world';
import { Game, idx } from '../src/sim/game';
import { step } from '../src/sim/systems';

it('early chain rates', async () => {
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
  g.place('sweep_station', sx + 5, sy, 0);
  g.place('belt1', sx + 7, sy, 0);
  g.place('belt1', sx + 8, sy, 0);
  const sifter = g.place('sifter', sx + 9, sy, 0)!;
  g.place('depot', sx + 9, sy + 2, 0);
  const st = [...g.entities.values()].find((e) => e.def.id === 'sweep_station')!;
  const log: string[] = [];
  for (let t = 0; t < 10; ++t) {
    for (let n = 0; n < 30 * 60; ++n) {
      if (g.topologyDirty) {
        g.rebuildTopology();
      }
      step(g, 1 / 60);
      g.time += 1 / 60;
    }
    log.push(`${(t + 1) * 30}s dust=${g.produced[idx('dust')]} fine=${g.produced[idx('fine_dust')]} sifter=${sifter.status} in=${[...sifter.inBuf.values()]} out=${[...sifter.outBuf.entries()]} st=${st.status} bots=${st.bots.map((b) => b.state).join('')} swept=${world.sweptCount}`);
  }
  console.log(log.join('\n'));
}, 60000);
