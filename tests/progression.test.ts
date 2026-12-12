import { expect, it } from 'vitest';
import { BUILDING_LIST, RESONATOR_STAGES } from '../src/data/buildings';
import { POP_TIERS } from '../src/data/population';
import { RECIPE_LIST } from '../src/data/recipes';
import { TECHS, TECH_LIST } from '../src/data/research';
import { Game } from '../src/sim/game';
import { DEPOSIT_ITEMS, World } from '../src/sim/world';

it('can supply the research packs, specialists and factories of each automatic research plan', () => {
  const g = new Game(new World(1, 1024, 1024));
  const failures = new Set<string>();
  for (const goal of TECH_LIST) {
    g.researchQueue = [];
    g.queueResearch(goal.id);
    const techs = new Set<string>();
    const sites = new Set<string>();
    const categories = new Set<string>();
    const items = new Set(['dust', 'iron_plate', 'sinter_brick', 'gear', 'frame', 'glass', 'iron_rod', 'oxygen', 'water']);
    const unlocked = (tech: string | null) => !tech || techs.has(tech);
    const expand = () => {
      let count = -1;
      while (count !== sites.size + items.size) {
        count = sites.size + items.size;
        for (const b of BUILDING_LIST) {
          if (sites.has(b.id) || !unlocked(b.tech) || !b.cost.every(([id]) => items.has(id))) {
            continue;
          }
          if (b.workforce && !sites.has('hab' + b.workforce.tier)) {
            continue;
          }
          if (b.houseTier && b.houseTier > 1) {
            const previous = POP_TIERS[b.houseTier - 2];
            if (!sites.has('hab' + previous.tier) || !previous.needs.every(n => n.item ? items.has(n.item) : sites.has(n.service!))) {
              continue;
            }
          }
          sites.add(b.id);
          if (b.category) {
            categories.add(b.category);
          }
          if (b.id === 'drill') {
            DEPOSIT_ITEMS.slice(1).forEach(id => items.add(id));
          }
          if (b.id === 'mantle_drill') {
            items.add('mantle');
          }
        }
        for (const r of RECIPE_LIST) {
          if (categories.has(r.category) && unlocked(r.tech) && r.inputs.every(([id]) => items.has(id))) {
            r.outputs.forEach(([id]) => items.add(id));
          }
        }
      }
    };
    expand();
    for (const id of g.researchQueue) {
      for (const pack of TECHS[id].packs) {
        if (!items.has(pack)) {
          failures.add(id + ' needs ' + pack);
        }
      }
      techs.add(id);
      expand();
    }
    for (const b of BUILDING_LIST.filter(b => b.tech === goal.id)) {
      if (!sites.has(b.id)) {
        const missing = b.cost.filter(([item]) => !items.has(item)).map(([item]) => item);
        failures.add(goal.id + ' cannot build ' + b.id + ' missing ' + missing.join(','));
      }
    }
    if (goal.id === 'e7_resonator') {
      for (const stage of RESONATOR_STAGES) {
        for (const [id] of stage.cost) {
          if (!items.has(id)) {
            failures.add('resonator needs ' + id);
          }
        }
      }
    }
  }
  expect([...failures]).toEqual([]);
});
