import { expect, it } from 'vitest';
import { RECIPE_LIST } from '../src/data/recipes';
import { productionPlan } from '../src/sim/planner';

const early = (tech: string | null) => tech === null;

it('uses both outputs of magnetic separation for one science pack', () => {
  const plan = productionPlan('sci1', 1, early, 1);
  expect(plan.raw.get('dust')).toBeCloseTo(16);
  expect(plan.surplus.get('glass_beads')).toBeCloseTo(1.2);
  expect(plan.lines.filter(line => line.recipe.id === 'r_magsep')).toHaveLength(1);
  expect(plan.preview).toBe(false);
});

it('switches to mining routes when available and applies speed bonuses', () => {
  const plan = productionPlan('iron_ingot', 40, () => true, 2);
  expect(plan.raw.get('meteoric_iron')).toBeCloseTo(20);
  expect(plan.lines[0].machines).toBeCloseTo(0.5 / (plan.lines[0].building.speed ?? 1));
});

it('balances every craftable item including the entire resonator chain', () => {
  for (const id of new Set(RECIPE_LIST.flatMap(recipe => recipe.outputs.map(([item]) => item)))) {
    const plan = productionPlan(id, 1, early, 1);
    const balance = new Map(plan.raw);
    for (const { recipe, crafts } of plan.lines) {
      for (const [item, amount] of recipe.inputs) {
        balance.set(item, (balance.get(item) ?? 0) - crafts * amount);
      }
      for (const [item, amount, chance = 1] of recipe.outputs) {
        balance.set(item, (balance.get(item) ?? 0) + crafts * amount * chance);
      }
    }
    expect(balance.get(id), id).toBeCloseTo(1);
    expect(Math.min(...balance.values()), id).toBeGreaterThan(-0.00001);
    if (id === 'resonator_segment') {
      expect(plan.preview).toBe(true);
      expect(plan.lines.length).toBeGreaterThan(30);
    }
  }
});
