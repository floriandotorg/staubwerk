import { describe, expect, it } from 'vitest';
import { ITEMS, ITEM_LIST } from '../src/data/items';
import { RECIPE_LIST } from '../src/data/recipes';
import { BUILDING_LIST, BUILDINGS, RESONATOR_STAGES } from '../src/data/buildings';
import { TECH_LIST, TECHS } from '../src/data/research';
import { POP_TIERS } from '../src/data/population';
import { MODULES } from '../src/data/modules';

const ORES = ['ilmenite', 'anorthosite', 'olivine', 'kreep', 'troilite', 'meteoric_iron', 'ice'];

const techOrder = (): string[] => {
  const done = new Set<string>();
  const order: string[] = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (const t of TECH_LIST) {
      if (!done.has(t.id) && t.prereqs.every((p) => done.has(p))) {
        done.add(t.id);
        order.push(t.id);
        progress = true;
      }
    }
  }
  return order;
};

const isUnlocked = (tech: string | null, unlocked: Set<string>) => tech === null || unlocked.has(tech);

const producible = (unlocked: Set<string>): Set<string> => {
  const buildings = BUILDING_LIST.filter((b) => isUnlocked(b.tech, unlocked));
  const categories = new Set(buildings.map((b) => b.category).filter((c): c is string => !!c));
  const items = new Set<string>(['dust']);
  if (buildings.some((b) => b.id === 'drill')) {
    ORES.forEach((o) => items.add(o));
  }
  if (buildings.some((b) => b.id === 'mantle_drill')) {
    items.add('mantle');
  }
  const recipes = RECIPE_LIST.filter((r) => isUnlocked(r.tech, unlocked) && categories.has(r.category));
  let changed = true;
  while (changed) {
    changed = false;
    for (const r of recipes) {
      if (r.inputs.every(([i]) => items.has(i))) {
        for (const [o] of r.outputs) {
          if (!items.has(o)) {
            items.add(o);
            changed = true;
          }
        }
      }
    }
  }
  return items;
};

const houseTech = (tier: number): string | null => {
  const house = BUILDING_LIST.find((b) => b.kind === 'house' && b.houseTier === tier);
  if (!house) {
    throw new Error(`no house for tier ${tier}`);
  }
  return house.tech;
};

describe('game data', () => {
  it('references only existing items', () => {
    for (const r of RECIPE_LIST) {
      for (const [i] of [...r.inputs, ...r.outputs]) {
        expect(ITEMS[i], `${r.id} uses ${i}`).toBeDefined();
      }
    }
    for (const b of BUILDING_LIST) {
      for (const [i] of b.cost) {
        expect(ITEMS[i], `${b.id} costs ${i}`).toBeDefined();
      }
    }
    for (const s of RESONATOR_STAGES) {
      for (const [i] of s.cost) {
        expect(ITEMS[i], `resonator uses ${i}`).toBeDefined();
      }
    }
  });

  it('references only existing techs', () => {
    for (const r of RECIPE_LIST) {
      if (r.tech) {
        expect(TECHS[r.tech], `${r.id} tech ${r.tech}`).toBeDefined();
      }
    }
    for (const b of BUILDING_LIST) {
      if (b.tech && b.tech !== 'never') {
        expect(TECHS[b.tech], `${b.id} tech ${b.tech}`).toBeDefined();
      }
    }
    for (const t of TECH_LIST) {
      for (const p of t.prereqs) {
        expect(TECHS[p], `${t.id} prereq ${p}`).toBeDefined();
      }
    }
  });

  it('has an acyclic tech tree', () => {
    expect(techOrder().length).toBe(TECH_LIST.length);
  });

  it('every recipe category has a building', () => {
    for (const r of RECIPE_LIST) {
      expect(BUILDING_LIST.some((b) => b.category === r.category), r.category).toBe(true);
    }
  });

  it('every tech unlocks something or grants a bonus', () => {
    for (const t of TECH_LIST) {
      const unlocks = RECIPE_LIST.some((r) => r.tech === t.id) || BUILDING_LIST.some((b) => b.tech === t.id) || !!t.bonus;
      expect(unlocks, t.id).toBe(true);
    }
  });

  it('every item can eventually be produced and is used somewhere', () => {
    const all = new Set(TECH_LIST.map((t) => t.id));
    const items = producible(all);
    const consumed = new Set<string>();
    RECIPE_LIST.forEach((r) => r.inputs.forEach(([i]) => consumed.add(i)));
    BUILDING_LIST.forEach((b) => b.cost.forEach(([i]) => consumed.add(i)));
    RESONATOR_STAGES.forEach((s) => s.cost.forEach(([i]) => consumed.add(i)));
    POP_TIERS.forEach((p) => p.needs.forEach((n) => n.item && consumed.add(n.item)));
    TECH_LIST.forEach((t) => t.packs.forEach((p) => consumed.add(p)));
    BUILDING_LIST.forEach((b) => b.fuel && consumed.add(b.fuel[0]));
    ['broom_bot', 'sweeper_bot', 'sweeper_bot2', 'satellite', ...Object.keys(MODULES)].forEach((i) => consumed.add(i));
    for (const i of ITEM_LIST) {
      expect(items.has(i.id), `${i.id} producible`).toBe(true);
      expect(consumed.has(i.id), `${i.id} used`).toBe(true);
    }
  });

  it('progression is feasible in tech order', () => {
    const unlocked = new Set<string>();
    for (const id of techOrder()) {
      const tech = TECHS[id]!;
      const before = producible(unlocked);
      for (const p of tech.packs) {
        expect(before.has(p), `${id} needs pack ${p}`).toBe(true);
      }
      unlocked.add(id);
      const after = producible(unlocked);
      for (const b of BUILDING_LIST.filter((x) => x.tech === id)) {
        for (const [i] of b.cost) {
          expect(after.has(i), `${b.id} cost ${i} after ${id}`).toBe(true);
        }
        if (b.workforce) {
          expect(isUnlocked(houseTech(b.workforce.tier), unlocked), `${b.id} needs workforce tier ${b.workforce.tier} at ${id}`).toBe(true);
        }
        if (b.fuel) {
          expect(after.has(b.fuel[0]), `${b.id} fuel`).toBe(true);
        }
        if (b.kind === 'house' && b.houseTier) {
          const tier = POP_TIERS[b.houseTier - 1]!;
          const previous = POP_TIERS[b.houseTier - 2];
          for (const n of previous?.needs ?? []) {
            if (n.item) {
              expect(after.has(n.item), `${b.id} previous tier need ${n.item}`).toBe(true);
            }
          }
          for (const n of tier.needs.filter((x) => x.basic)) {
            if (n.item) {
              expect(after.has(n.item), `${b.id} need ${n.item}`).toBe(true);
            }
            if (n.service) {
              expect(isUnlocked(BUILDINGS[n.service]!.tech, unlocked), `${b.id} service ${n.service}`).toBe(true);
            }
          }
        }
      }
    }
  });

  it('initial buildings are affordable from initial production', () => {
    const items = producible(new Set());
    for (const b of BUILDING_LIST.filter((x) => x.tech === null)) {
      for (const [i] of b.cost) {
        expect(items.has(i), `${b.id} cost ${i}`).toBe(true);
      }
      if (b.workforce) {
        expect(b.workforce.tier, b.id).toBe(1);
      }
    }
    for (const n of POP_TIERS[0]!.needs) {
      if (n.item === 'water') {
        continue;
      }
      expect(items.has(n.item!), `pioneer need ${n.item}`).toBe(true);
    }
  });
});
