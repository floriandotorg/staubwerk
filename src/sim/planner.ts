import { BUILDINGS, BUILDING_LIST } from '../data/buildings';
import { ITEM_LIST } from '../data/items';
import { RECIPE_LIST } from '../data/recipes';
import type { BuildingDef, RecipeDef } from '../data/types';
import { DEPOSIT_ITEMS } from './world';

type Available = (tech: string | null) => boolean;
type Process = { building: BuildingDef; recipe: RecipeDef; duration: number };

const columns = new Map(ITEM_LIST.map((item, n) => [item.id, n]));
const epsilon = 1e-9;

const solveDual = (rows: Float64Array[], target: string) => {
  const count = columns.size;
  const end = count + rows.length;
  const objective = new Float64Array(end + 1);
  objective[columns.get(target)!] = -1;
  rows.forEach((row, n) => {
    row[count + n] = 1;
  });
  const tableau = [...rows, objective];
  for (let n = 0; n < 4096; ++n) {
    const entering = objective.findIndex(value => value < -epsilon);
    if (entering < 0) {
      return objective.slice(count, end);
    }
    let pivot: Float64Array | undefined;
    let min = Infinity;
    for (const row of rows) {
      if (row[entering] > epsilon && row[end] / row[entering] < min) {
        min = row[end] / row[entering];
        pivot = row;
      }
    }
    if (!pivot) {
      return null;
    }
    const scale = pivot[entering];
    for (let n = 0; n <= end; ++n) {
      pivot[n] /= scale;
    }
    for (const row of tableau) {
      const factor = row[entering];
      if (row !== pivot && factor !== 0) {
        for (let n = 0; n <= end; ++n) {
          row[n] -= factor * pivot[n];
        }
      }
    }
  }
  return null;
};

const planWith = (target: string, rate: number, available: Available, speed: number, preview: boolean) => {
  const sources = ['dust'];
  if (available(BUILDINGS.drill.tech)) {
    sources.push(...DEPOSIT_ITEMS.slice(1));
  }
  if (available(BUILDINGS.mantle_drill.tech)) {
    sources.push('mantle');
  }
  const machines = new Map<string, BuildingDef>();
  for (const b of BUILDING_LIST) {
    if (b.category && available(b.tech) && (machines.get(b.category)?.speed ?? 0) < (b.speed ?? 1)) {
      machines.set(b.category, b);
    }
  }
  const processes: Process[] = [];
  for (const recipe of RECIPE_LIST) {
    const building = machines.get(recipe.category);
    if (building && available(recipe.tech)) {
      processes.push({ building, recipe, duration: recipe.time / ((building.speed ?? 1) * speed) });
    }
  }
  const end = columns.size + sources.length + processes.length;
  const rows = sources.map(id => {
    const row = new Float64Array(end + 1);
    row[columns.get(id)!] = 1;
    row[end] = 1;
    return row;
  });
  for (const { recipe, duration } of processes) {
    const row = new Float64Array(end + 1);
    for (const [id, amount] of recipe.inputs) {
      row[columns.get(id)!] -= amount;
    }
    for (const [id, amount, chance = 1] of recipe.outputs) {
      row[columns.get(id)!] += amount * chance;
    }
    row[end] = duration;
    rows.push(row);
  }
  const solution = solveDual(rows, target);
  if (!solution) {
    return null;
  }
  const raw = new Map<string, number>();
  sources.forEach((id, n) => {
    if (solution[n] > epsilon) {
      raw.set(id, rate * solution[n]);
    }
  });
  const balance = new Map(raw);
  balance.set(target, (balance.get(target) ?? 0) - rate);
  const lines = processes.flatMap(({ building, recipe, duration }, n) => {
    const crafts = solution[n + sources.length] * rate;
    if (crafts <= epsilon) {
      return [];
    }
    for (const [id, amount] of recipe.inputs) {
      balance.set(id, (balance.get(id) ?? 0) - crafts * amount);
    }
    for (const [id, amount, chance = 1] of recipe.outputs) {
      balance.set(id, (balance.get(id) ?? 0) + crafts * amount * chance);
    }
    return [{ building, recipe, crafts, machines: crafts * duration / 60 }];
  });
  const surplus = new Map([...balance].filter(([, amount]) => amount > epsilon));
  return { lines, raw, surplus, preview };
};

export const productionPlan = (target: string, rate: number, available: Available, speed: number) => {
  const plan = planWith(target, rate, available, speed, false) ?? planWith(target, rate, () => true, speed, true);
  if (!plan) {
    throw new Error(`Kein Produktionsweg für ${target}`);
  }
  return plan;
};
