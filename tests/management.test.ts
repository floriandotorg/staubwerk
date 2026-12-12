import { expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { TECHS } from '../src/data/research';
import { Game, idx } from '../src/sim/game';
import { step } from '../src/sim/systems';
import { World } from '../src/sim/world';

const start = () => new Game(new World(1, 1024, 1024));

it('only advertises upgrades that can actually be paid for and staffed', () => {
  const g = start();
  g.setupNew();
  g.rebuildTopology();
  const house = g.houses[0];
  house.residents = 10;
  house.needSat = [1, 1];
  g.wfAvail[1] = 10;
  expect(g.houseReady(house)).toBe(false);
  g.unlocked.add('e2_habitat2');
  expect(g.houseReady(house)).toBe(false);
  g.stock[idx('steel')] = 6;
  g.wfReq[1] = 2;
  expect(g.houseReady(house)).toBe(false);
  expect(g.upgradeHouse(house)).toContain('Arbeitskräfte');
  g.wfAvail[1] = 12;
  expect(g.houseReady(house)).toBe(true);
  expect(g.upgradeHouse(house)).toBeNull();
  expect(g.stock[idx('steel')]).toBe(0);
});

it('appends, prioritises and removes dependent research without losing other branches', () => {
  const g = start();
  g.queueResearch('e1_mining');
  g.queueResearch('e1_craft');
  expect(g.researchQueue).toEqual(['e1_scan', 'e1_mining', 'e1_logistics', 'e1_craft']);
  g.queueResearch('e1_craft', true);
  expect(g.researchCurrent).toBe('e1_logistics');
  g.queueResearch('e7_resonator');
  g.removeResearch('e1_scan');
  expect(g.researchQueue).not.toContain('e1_mining');
  expect(g.researchQueue).toContain('e1_craft');
  const seen = new Set<string>();
  for (const id of g.researchQueue) {
    expect(seen.has(id)).toBe(false);
    expect(TECHS[id].prereqs.every(p => seen.has(p))).toBe(true);
    seen.add(id);
  }
});

it('credits a running lab cycle only to the project it consumed packs for', () => {
  const g = start();
  const lab = g.spawn({ ...BUILDINGS.lab, power: 0, workforce: undefined }, 1024, 1024, 0);
  g.rebuildTopology();
  g.queueResearch('e1_scan');
  lab.inBuf.set(idx('sci1'), 1);
  step(g, 1 / 60);
  lab.progress = 0.9999;
  g.queueResearch('e1_logistics', true);
  expect(g.researchCurrent).toBe('e1_logistics');
  step(g, 1 / 60);
  expect(g.researchProgress.get('e1_scan')).toBe(1);
  expect(g.researchProgress.has('e1_logistics')).toBe(false);
});
