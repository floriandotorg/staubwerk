import { ITEM_LIST } from '../data/items';
import { RECIPE_LIST, RECIPES } from '../data/recipes';
import { TECHS, TECH_UNIT_TIME } from '../data/research';
import { POP_TIERS } from '../data/population';
import { RESONATOR_STAGES } from '../data/buildings';
import { mulberry32 } from './noise';
import { moduleEffect } from '../data/modules';
import { BotState, DX, DY, Entity, MAX_BELT_ITEMS, SPACING } from './entity';
import { BOT_ITEM, Game, HAND_RADIUS, RESONANCE_RADIUS, idx } from './game';
import { DUST_PER_ITEM, H, MOON_TILES, W, inMoon } from './world';
import { updateMissions } from './missions';
import { updatePois } from './pois';
import { isFluid, pullFluid, pushFluid } from './fluids';

const rand = mulberry32(Date.now() & 0xffff);

const recipeInputs = new Map<string, Map<number, number>>();
for (const r of RECIPE_LIST) {
  recipeInputs.set(r.id, new Map(r.inputs.map(([i, n]) => [idx(i), n])));
}

const BOT_CAPACITY: Record<string, number> = { sweep_station: 320, sweep_hub: 900, fusion_hangar: 3200 };
const DUST = idx('dust');
const kw = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(2).replace('.', ',')} GW` : v >= 1000 ? `${(v / 1000).toFixed(1).replace('.', ',')} MW` : `${Math.round(v)} kW`);
export const DECAYING = ['antimatter', 'strange_matter', 'exotic_matter', 'metallic_h'];
export const LANDING_CREW = 0;

const offsetCache = new Map<number, Int16Array>();
export const scanOffsets = (radius: number): Int16Array => {
  const r = Math.round(radius);
  const cached = offsetCache.get(r);
  if (cached) {
    return cached;
  }
  const pts: [number, number, number][] = [];
  for (let y = -r; y <= r; ++y) {
    for (let x = -r; x <= r; ++x) {
      const d = x * x + y * y;
      if (d <= r * r) {
        pts.push([x, y, d + Math.atan2(y, x) * 0.01]);
      }
    }
  }
  pts.sort((a, b) => a[2] - b[2]);
  const arr = new Int16Array(pts.length * 2);
  pts.forEach((p, n) => {
    arr[n * 2] = p[0];
    arr[n * 2 + 1] = p[1];
  });
  offsetCache.set(r, arr);
  return arr;
};

export const insertInto = (g: Game, t: Entity, item: number, from: Entity | null): boolean => {
  switch (t.def.kind) {
    case 'belt':
    case 'tunnel': {
      if (t.items.length >= MAX_BELT_ITEMS || isFluid(item)) {
        return false;
      }
      if (from && from.beltLike && t.def.kind === 'belt' && t.rot === (from.rot + 2) % 4) {
        return false;
      }
      const last = t.items[t.items.length - 1];
      if (last && last.pos < SPACING) {
        return false;
      }
      t.items.push({ item, pos: 0 });
      return true;
    }
    case 'splitter':
    case 'sorter':
      if (t.items.length >= 1 || isFluid(item)) {
        return false;
      }
      t.items.push({ item, pos: 0 });
      return true;
    case 'depot':
    case 'hq':
      return acceptDepot(g, t, item);
    case 'machine':
    case 'lab':
    case 'generator':
    case 'sweeper':
      return acceptItem(g, t, item);
    case 'mega':
      return acceptMega(g, t, item);
    case 'driver':
      if (!t.sender || t.bufCount(t.inBuf) >= DRIVER_BUFFER) {
        return false;
      }
      t.inBuf.set(item, (t.inBuf.get(item) ?? 0) + 1);
      return true;
    default:
      return false;
  }
};

const acceptDepot = (g: Game, t: Entity, item: number): boolean => {
  if (t.def.id === 'dump') {
    return true;
  }
  if (!t.core) {
    const have = t.store.get(item) ?? 0;
    if (have >= (t.def.capacity ?? 400)) {
      return false;
    }
    t.store.set(item, have + 1);
    return true;
  }
  if (g.space(item) < 1) {
    return false;
  }
  g.stock[item] = g.stock[item]! + 1;
  return true;
};

const sourceGet = (g: Game, e: Entity, item: number) => (e.core ? g.stock[item]! : (e.store.get(item) ?? 0));
const sourceTake = (g: Game, e: Entity, item: number, n: number) => {
  if (e.core) {
    g.stock[item] = g.stock[item]! - n;
  } else {
    e.store.set(item, (e.store.get(item) ?? 0) - n);
  }
};

export const acceptItem = (g: Game, t: Entity, item: number): boolean => {
  const k = t.def.kind;
  let cap = 0;
  if (k === 'machine' && t.recipe) {
    const need = recipeInputs.get(t.recipe.id)!.get(item);
    if (need) {
      cap = Math.max(need * 3, 4);
    }
  } else if (k === 'lab') {
    const tech = g.researchCurrent ? TECHS[g.researchCurrent] : null;
    if (tech && tech.packs.some((p) => idx(p) === item)) {
      cap = 4;
    }
  } else if ((k === 'generator' || k === 'sweeper') && t.def.fuel && idx(t.def.fuel[0]) === item) {
    cap = 8;
  }
  if (!cap) {
    return false;
  }
  const have = t.inBuf.get(item) ?? 0;
  if (have >= cap) {
    return false;
  }
  t.inBuf.set(item, have + 1);
  return true;
};

const acceptMega = (g: Game, t: Entity, item: number): boolean => {
  const stage = RESONATOR_STAGES[t.stage];
  if (!stage) {
    return false;
  }
  const need = stage.cost.find(([id]) => idx(id) === item);
  if (!need) {
    return false;
  }
  const have = t.delivered.get(item) ?? 0;
  if (have >= need[1]) {
    return false;
  }
  t.delivered.set(item, have + 1);
  g.recordCons(item, 1);
  return true;
};

const updateBelts = (g: Game, dt: number) => {
  const bonus = 1 + g.bonus('beltSpeed');
  for (const e of g.beltOrder) {
    const kind = e.def.kind;
    if (kind === 'splitter' || kind === 'sorter') {
      routeSplitter(g, e);
      continue;
    }
    const items = e.items;
    if (items.length === 0) {
      continue;
    }
    const v = (e.def.beltSpeed ?? 1.5) * bonus * dt;
    let k = 0;
    while (k < items.length) {
      const it = items[k]!;
      let np = it.pos + v;
      if (k === 0) {
        if (np >= 1) {
          if (e.target && insertInto(g, e.target, it.item, e)) {
            items.shift();
            continue;
          }
          np = 1;
        }
      } else {
        const ahead = items[k - 1]!.pos - SPACING;
        if (np > ahead) {
          np = Math.max(it.pos, ahead);
        }
      }
      it.pos = np;
      ++k;
    }
  }
};

const routeSplitter = (g: Game, e: Entity) => {
  const it = e.items[0];
  if (!it) {
    return;
  }
  const tryDir = (dir: number): boolean => {
    const n = g.entityAt(e.x + DX[dir]!, e.y + DY[dir]!);
    if (!n) {
      return false;
    }
    if (n.beltLike) {
      if ((n.def.kind === 'belt' || n.def.kind === 'tunnel') && n.rot === dir && !(n.def.kind === 'tunnel' && !n.tunnelIn)) {
        return insertInto(g, n, it.item, null);
      }
      return false;
    }
    return insertInto(g, n, it.item, null);
  };
  if (e.def.kind === 'sorter' && e.filter >= 0) {
    if (it.item === e.filter) {
      if (tryDir(e.rot)) {
        e.items.length = 0;
      }
      return;
    }
    const sides = [(e.rot + 3) % 4, (e.rot + 1) % 4];
    for (let n = 0; n < 2; ++n) {
      const dir = sides[(e.rr + n) % 2]!;
      if (tryDir(dir)) {
        e.rr = (e.rr + n + 1) % 2;
        e.items.length = 0;
        return;
      }
    }
    return;
  }
  if (e.def.kind === 'sorter') {
    if (tryDir(e.rot)) {
      e.items.length = 0;
    }
    return;
  }
  for (let n = 0; n < 4; ++n) {
    const dir = (e.rr + n) % 4;
    if (tryDir(dir)) {
      e.rr = (dir + 1) % 4;
      e.items.length = 0;
      return;
    }
  }
};

const productivity = (g: Game, e: Entity): number => {
  let p = 1;
  if (e.def.power > 0) {
    p *= e.netId >= 0 ? e.power : 0;
  }
  if (e.def.workforce) {
    p *= g.wfRatio[e.def.workforce.tier]!;
  }
  if (e.damaged || e.paused) {
    p = 0;
  }
  if (g.credits < 0) {
    p *= 0.5;
  }
  if (e.interference > 0) {
    p /= 1 + e.interference * 0.25;
  }
  e.prod = p;
  return p;
};

const idleReason = (g: Game, e: Entity): string => {
  if (e.paused) {
    return 'Pausiert';
  }
  if (e.damaged) {
    return 'Beschädigt: Reparatur nötig';
  }
  if (e.def.power > 0 && (e.netId < 0 || e.power <= 0.01)) {
    if (e.netId < 0) {
      return 'Kein Stromanschluss: Strommast in Reichweite bauen';
    }
    const net = g.nets.find((n) => n.id === e.netId);
    if (net && net.genCap <= 0 && net.charge <= 0) {
      return 'Netz ohne Kraftwerk: Masten erreichen kein Kraftwerk';
    }
    return 'Stromausfall: zu wenig Leistung im Netz';
  }
  if (e.def.workforce && g.wfRatio[e.def.workforce.tier]! <= 0.01) {
    return `Keine ${POP_TIERS[e.def.workforce.tier - 1]!.plural}`;
  }
  return 'Gedrosselt';
};

const outCap = (n: number) => Math.max(n * 3, 6);

export const FUEL_REACH = 8;

const takeNearbyFuel = (g: Game, e: Entity, item: number, need: number): boolean => {
  for (const d of g.depots) {
    if (d.core || d.def.id === 'dump' || Math.hypot(d.cx - e.cx, d.cy - e.cy) > FUEL_REACH + Math.max(e.w, e.h) / 2 + 1) {
      continue;
    }
    const have = d.store.get(item) ?? 0;
    if (have >= need) {
      d.store.set(item, have - need);
      return true;
    }
  }
  return false;
};

const fuelHint = (fuel: string) => `Kein Brennstoff. Liefere ${ITEM_LIST[idx(fuel)]!.name} per ${isFluid(idx(fuel)) ? 'Rohr' : 'Band'}, aus dem Kernlager oder aus einem Außenlager im Umkreis von ${FUEL_REACH} Feldern.`;

const flushOutputs = (g: Game, e: Entity) => {
  if (e.outBuf.size === 0) {
    return;
  }
  if (e.pipeNets.length) {
    for (const [item, count] of e.outBuf) {
      if (!isFluid(item)) {
        continue;
      }
      let left = count;
      for (const net of e.pipeNets) {
        left -= pushFluid(net, item, left);
        if (left <= 0) {
          break;
        }
      }
      if (left <= 0.0001) {
        e.outBuf.delete(item);
      } else {
        e.outBuf.set(item, left);
      }
    }
  }
  for (const depot of e.adjDepots) {
    for (const [item, count] of e.outBuf) {
      let left = count;
      let moved = 0;
      while (left > 0 && moved < 4 && insertInto(g, depot, item, e)) {
        --left;
        ++moved;
      }
      if (left <= 0) {
        e.outBuf.delete(item);
      } else {
        e.outBuf.set(item, left);
      }
    }
  }
  const ports = e.outPorts;
  if (ports.length === 0 || e.outBuf.size === 0) {
    return;
  }
  const keys = [...e.outBuf.keys()];
  for (let p = 0; p < ports.length; ++p) {
    const port = ports[(e.rr + p) % ports.length]!;
    for (let k = 0; k < keys.length; ++k) {
      const item = keys[(e.rr + k) % keys.length]!;
      const count = e.outBuf.get(item) ?? 0;
      if (count <= 0) {
        continue;
      }
      if (insertInto(g, port, item, e)) {
        if (count <= 1) {
          e.outBuf.delete(item);
        } else {
          e.outBuf.set(item, count - 1);
        }
        break;
      }
    }
  }
  e.rr = (e.rr + 1) % 1024;
};

const updateMachine = (g: Game, e: Entity, dt: number, craftBonus: number) => {
  const r = e.recipe;
  if (!r) {
    e.status = 'Kein Rezept gewählt';
    e.active = false;
    return;
  }
  const prod = productivity(g, e);
  if (e.pipeNets.length) {
    for (const [item, n] of recipeInputs.get(r.id)!) {
      if (!isFluid(item)) {
        continue;
      }
      const cap = Math.max(n * 3, 4);
      const have = e.inBuf.get(item) ?? 0;
      if (have < cap) {
        let got = 0;
        for (const net of e.pipeNets) {
          got += pullFluid(net, item, cap - have - got);
        }
        if (got > 0) {
          e.inBuf.set(item, have + got);
        }
      }
    }
  }
  if (!e.crafting) {
    const inputs = recipeInputs.get(r.id)!;
    let ok = true;
    for (const [item, n] of inputs) {
      if ((e.inBuf.get(item) ?? 0) < n) {
        ok = false;
        break;
      }
    }
    if (ok) {
      for (const [item, n] of inputs) {
        e.inBuf.set(item, (e.inBuf.get(item) ?? 0) - n);
        g.recordCons(item, n);
      }
      e.crafting = true;
    } else {
      e.status = 'Wartet auf Zutaten';
      e.active = false;
      return;
    }
  }
  for (const [id, n] of r.outputs) {
    if ((e.outBuf.get(idx(id)) ?? 0) >= outCap(n)) {
      e.status = e.outPorts.length + e.adjDepots.length === 0 ? 'Ausgang blockiert: kein abgehendes Band und kein Depot' : `Ausgang blockiert: ${ITEM_LIST[idx(id)]!.name} fließt nicht ab`;
      e.active = false;
      return;
    }
  }
  if (prod <= 0) {
    e.status = idleReason(g, e);
    e.active = false;
    return;
  }
  e.active = true;
  e.status = prod < 0.99 ? `Produziert (${Math.round(prod * 100)}%)` : 'Produziert';
  e.workTime += dt;
  const fx = moduleEffect(e.modules, e.beacons);
  e.progress += (dt * (e.def.speed ?? 1) * craftBonus * prod * fx.speed * e.siteBonus) / r.time;
  if (e.progress >= 1) {
    e.progress = 0;
    e.crafting = false;
    ++e.totalCrafted;
    let rounds = 1;
    e.prodAcc += fx.prod;
    if (e.prodAcc >= 1) {
      e.prodAcc -= 1;
      rounds = 2;
    }
    for (let k = 0; k < rounds; ++k) {
      for (const [id, n, chance] of r.outputs) {
        if (chance !== undefined && rand() > chance) {
          continue;
        }
        const i = idx(id);
        e.outBuf.set(i, (e.outBuf.get(i) ?? 0) + n);
        g.recordProd(i, n);
      }
    }
  }
};

const updateMiner = (g: Game, e: Entity, dt: number) => {
  const prod = productivity(g, e);
  if (e.minerItem < 0 || (e.def.needsDeposit && e.depositTiles.every((i) => g.world.depositAmt[i]! <= 0))) {
    const out = g.minerOutput(e);
    e.minerItem = out ? idx(out) : -1;
  }
  if (e.minerItem < 0) {
    e.status = 'Lagerstätte erschöpft';
    e.active = false;
    return;
  }
  if ((e.outBuf.get(e.minerItem) ?? 0) >= 10) {
    e.status = 'Ausgang blockiert';
    e.active = false;
    return;
  }
  if (prod <= 0) {
    e.status = idleReason(g, e);
    e.active = false;
    return;
  }
  e.active = true;
  e.status = 'Fördert';
  const base = e.def.id === 'mantle_drill' ? 1 / 6 : 0.5;
  const fx = moduleEffect(e.modules, e.beacons);
  e.progress += dt * (e.def.speed ?? 1) * base * (1 + g.bonus('mining')) * prod * fx.speed;
  if (e.progress >= 1) {
    e.progress -= 1;
    e.prodAcc += fx.prod;
    if (e.prodAcc >= 1) {
      e.prodAcc -= 1;
      e.progress += 1;
    }
    const out = e.minerItem;
    if (e.def.needsDeposit) {
      const tiles = e.depositTiles;
      for (let n = 0; n < tiles.length; ++n) {
        const t = tiles[(e.depositIdx + n) % tiles.length]!;
        if (g.world.depositAmt[t]! > 0 && g.world.deposit[t]! > 0) {
          g.world.depositAmt[t] = g.world.depositAmt[t]! - 1;
          e.depositIdx = (e.depositIdx + n + 1) % tiles.length;
          if (g.world.depositAmt[t] === 0) {
            g.world.paint(t);
            g.world.markDirty(t % W, Math.floor(t / W));
            e.minerItem = -1;
          }
          break;
        }
      }
    }
    e.outBuf.set(out, (e.outBuf.get(out) ?? 0) + 1);
    g.recordProd(out, 1);
  }
};

const updateLab = (g: Game, e: Entity, dt: number) => {
  const project = e.labProject ?? g.researchCurrent;
  const tech = project ? TECHS[project] : null;
  const prod = productivity(g, e);
  if (!tech) {
    e.status = 'Keine Forschung gewählt';
    e.active = false;
    return;
  }
  if (!e.crafting) {
    const ok = tech.packs.every((p) => (e.inBuf.get(idx(p)) ?? 0) >= 1);
    if (!ok) {
      e.status = 'Wartet auf Forschungspakete';
      e.active = false;
      return;
    }
    for (const p of tech.packs) {
      const i = idx(p);
      e.inBuf.set(i, (e.inBuf.get(i) ?? 0) - 1);
      g.recordCons(i, 1);
    }
    e.crafting = true;
    e.labProject = tech.id;
  }
  if (prod <= 0) {
    e.status = idleReason(g, e);
    e.active = false;
    return;
  }
  e.active = true;
  e.status = `Erforscht ${tech.name}`;
  const fx = moduleEffect(e.modules, e.beacons);
  e.progress += (dt * (e.def.speed ?? 1) * (1 + g.bonus('research')) * prod * fx.speed) / (TECH_UNIT_TIME[tech.era] ?? 10);
  if (e.progress >= 1) {
    e.progress = 0;
    e.crafting = false;
    e.labProject = null;
    if (g.unlocked.has(tech.id)) {
      return;
    }
    e.prodAcc += fx.prod;
    const extra = e.prodAcc >= 1 ? 1 : 0;
    e.prodAcc -= extra;
    const done = (g.researchProgress.get(tech.id) ?? 0) + 1 + extra;
    g.researchProgress.set(tech.id, done);
    if (done >= g.techUnits(tech.id)) {
      g.completeResearch(tech.id);
    }
  }
};

const updateMachines = (g: Game, dt: number) => {
  const craftBonus = 1 + g.bonus('craftSpeed');
  for (const e of g.machines) {
    const k = e.def.kind;
    if (k === 'miner') {
      updateMiner(g, e, dt);
    } else if (k === 'lab') {
      updateLab(g, e, dt);
    } else {
      updateMachine(g, e, dt, craftBonus);
    }
    flushOutputs(g, e);
  }
};

const updateDepots = (g: Game, dt: number) => {
  for (const e of g.depots) {
    if (e.pipeNets.length && e.def.id !== 'dump') {
      const rate = (e.def.throughput ?? 8) * 3 * dt;
      for (const net of e.pipeNets) {
        if (e.filter >= 0 && isFluid(e.filter)) {
          const avail = Math.min(rate, sourceGet(g, e, e.filter));
          const moved = pushFluid(net, e.filter, avail);
          if (moved > 0) {
            sourceTake(g, e, e.filter, moved);
          }
        } else if (net.fluid >= 0 && net.amount > 0) {
          const item = net.fluid;
          const room = e.core ? g.space(item) : (e.def.capacity ?? 400) - (e.store.get(item) ?? 0);
          const moved = pullFluid(net, item, Math.min(rate, room));
          if (moved > 0) {
            if (e.core) {
              g.stock[item] = g.stock[item]! + moved;
            } else {
              e.store.set(item, (e.store.get(item) ?? 0) + moved);
            }
          }
        }
      }
    } else if (e.def.id === 'dump') {
      for (const net of e.pipeNets) {
        net.amount = 0;
        net.fluid = -1;
      }
    }
    if (e.filter < 0 || e.outPorts.length === 0) {
      continue;
    }
    e.outAcc = Math.min(4, e.outAcc + dt * (e.def.throughput ?? 8));
    let guard = e.outPorts.length;
    while (e.outAcc >= 1 && sourceGet(g, e, e.filter) >= 1 && guard > 0) {
      const port = e.outPorts[e.rr % e.outPorts.length]!;
      e.rr = (e.rr + 1) % 1024;
      if (insertInto(g, port, e.filter, e)) {
        sourceTake(g, e, e.filter, 1);
        e.outAcc -= 1;
        guard = e.outPorts.length;
      } else {
        --guard;
      }
    }
  }
};

const updateHubs = (g: Game, dt: number) => {
  for (const hub of g.hubs) {
    const prod = productivity(g, hub);
    if (!hub.core) {
      hub.active = false;
      hub.status = 'Außerhalb des Kernlagers: Drohnen haben keinen Zugriff';
      continue;
    }
    hub.active = prod > 0;
    hub.status = prod > 0 ? 'Drohnen im Einsatz' : idleReason(g, hub);
    if (prod <= 0) {
      continue;
    }
    hub.outAcc = Math.min(20, hub.outAcc + dt * (hub.def.throughput ?? 6) * prod);
    const targets = g.hubTargets.get(hub.id) ?? [];
    if (targets.length === 0) {
      continue;
    }
    let guard = targets.length * 2;
    while (hub.outAcc >= 1 && guard-- > 0) {
      const m = targets[hub.rr % targets.length]!;
      hub.rr = (hub.rr + 1) % 100000;
      let moved = false;
      for (const [item, count] of m.outBuf) {
        if (count > 0 && g.space(item) >= 1) {
          g.stock[item] = g.stock[item]! + 1;
          if (count <= 1) {
            m.outBuf.delete(item);
          } else {
            m.outBuf.set(item, count - 1);
          }
          moved = true;
          break;
        }
      }
      if (!moved) {
        const wants: number[] = [];
        if (m.def.kind === 'machine' && m.recipe) {
          recipeInputs.get(m.recipe.id)!.forEach((_, item) => wants.push(item));
        } else if (m.def.kind === 'lab' && g.researchCurrent) {
          TECHS[g.researchCurrent]!.packs.forEach((p) => wants.push(idx(p)));
        }
        for (const item of wants) {
          if (g.stock[item]! >= 1 && acceptItem(g, m, item)) {
            g.stock[item] = g.stock[item]! - 1;
            moved = true;
            break;
          }
        }
      }
      if (moved) {
        hub.outAcc -= 1;
      }
    }
  }
};

const updatePower = (g: Game, dt: number) => {
  const day = g.daylight();
  const solar = 1 + g.bonus('solar');
  for (const net of g.nets) {
    let gen = 0;
    let cap = 0;
    let demand = 0;
    for (const e of net.members) {
      const def = e.def;
      if (def.power < 0) {
        const out = -def.power;
        if (def.id === 'solar_sail' || def.id === 'solar_park') {
          const v = out * day * solar * e.siteBonus * (e.damaged ? 0 : 1);
          gen += v;
          cap += v;
          e.active = v > 0;
          e.status = v > 0 ? kw(v) : 'Mondnacht';
        } else if (def.fuel) {
          if (e.fuelTime <= 0 && !e.damaged) {
            const fi = idx(def.fuel[0]);
            const need = def.fuel[1];
            if (isFluid(fi) && (e.inBuf.get(fi) ?? 0) < need) {
              let got = 0;
              for (const net of e.pipeNets) {
                got += pullFluid(net, fi, need * 2 - got);
              }
              e.inBuf.set(fi, (e.inBuf.get(fi) ?? 0) + got);
            }
            if ((e.inBuf.get(fi) ?? 0) >= need) {
              e.inBuf.set(fi, (e.inBuf.get(fi) ?? 0) - need);
              e.fuelTime += def.speed ?? 10;
              g.recordCons(fi, need);
            } else if (e.core && g.stock[fi]! >= need) {
              g.stock[fi] = g.stock[fi]! - need;
              e.fuelTime += def.speed ?? 10;
              g.recordCons(fi, need);
            } else if (takeNearbyFuel(g, e, fi, need)) {
              e.fuelTime += def.speed ?? 10;
              g.recordCons(fi, need);
            }
          }
          const wf = def.workforce ? g.wfRatio[def.workforce.tier]! : 1;
          if (e.fuelTime > 0 && wf > 0) {
            const bonus = 1 + e.neighbors * 0.5;
            gen += out * wf * bonus;
            cap += out * wf * bonus;
            e.active = true;
            e.status = `${kw(out * wf * bonus)}${e.neighbors ? ` (Nachbarbonus +${e.neighbors * 50}%)` : ''}`;
          } else {
            e.active = false;
            e.status = e.damaged ? 'Beschädigt' : wf <= 0 && def.workforce ? `Keine Arbeitskräfte (${POP_TIERS[def.workforce.tier - 1]!.plural})` : fuelHint(def.fuel[0]);
          }
        } else {
          gen += out;
          cap += out;
          e.active = true;
          e.status = kw(out);
        }
      } else if (def.power > 0) {
        demand += def.power * (e.active ? 1 : 0.1) * (e.modules.length ? moduleEffect(e.modules, e.beacons).power : 1);
      }
    }
    let sat = 1;
    if (gen >= demand) {
      net.charge = Math.min(net.capacity, net.charge + (gen - demand) * dt);
    } else {
      const deficit = (demand - gen) * dt;
      const drawn = Math.min(deficit, net.charge);
      net.charge -= drawn;
      sat = demand > 0 ? Math.min(1, (gen + drawn / dt) / demand) : 1;
    }
    net.gen = gen;
    net.genCap = cap;
    net.demand = demand;
    net.sat = sat;
    const load = cap > 0 ? Math.min(1, demand / cap) : 0;
    for (const e of net.members) {
      e.power = sat;
      if (e.def.fuel && e.def.power < 0 && e.fuelTime > 0) {
        e.fuelTime -= dt * Math.max(0.05, load);
      }
    }
  }
  for (const e of g.machines) {
    if (e.netId < 0) {
      e.power = 0;
    }
  }
  for (const e of g.sweepers) {
    if (e.netId < 0) {
      e.power = 0;
    }
  }
};

const moveToward = (b: { x: number; y: number }, tx: number, ty: number, step: number): boolean => {
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy);
  if (d <= step) {
    b.x = tx;
    b.y = ty;
    return true;
  }
  b.x += (dx / d) * step;
  b.y += (dy / d) * step;
  return false;
};

const findTarget = (g: Game, e: Entity, offsets: Int16Array): number => {
  const cx = Math.floor(e.cx);
  const cy = Math.floor(e.cy);
  const total = offsets.length / 2;
  let steps = 0;
  while (e.scanIdx < total && steps < 600) {
    const x = cx + offsets[e.scanIdx * 2]!;
    const y = cy + offsets[e.scanIdx * 2 + 1]!;
    ++e.scanIdx;
    ++steps;
    if (x < 0 || y < 0 || x >= W || y >= H) {
      continue;
    }
    const i = y * W + x;
    if (g.world.explored[i] && g.world.dust[i]! > 0) {
      return i;
    }
  }
  if (e.scanIdx >= total) {
    e.scanIdx = 0;
    e.scanCooldown = 8;
  }
  return -1;
};

const updateSweepers = (g: Game, dt: number) => {
  const sweepBonus = 1 + g.bonus('sweep');
  const botBonus = 1 + g.bonus('sweep') * 0.4;
  for (const e of g.sweepers) {
    const def = e.def;
    let prod = productivity(g, e);
    if (def.fuel) {
      if (e.fuelTime <= 0) {
        const fi = idx(def.fuel[0]);
        if ((e.inBuf.get(fi) ?? 0) >= def.fuel[1]) {
          e.inBuf.set(fi, (e.inBuf.get(fi) ?? 0) - def.fuel[1]);
          e.fuelTime = def.speed ?? 60;
          g.recordCons(fi, def.fuel[1]);
        } else if (e.core && g.stock[fi]! >= def.fuel[1]) {
          g.stock[fi] = g.stock[fi]! - def.fuel[1];
          e.fuelTime = def.speed ?? 60;
          g.recordCons(fi, def.fuel[1]);
        } else if (!e.cleared && takeNearbyFuel(g, e, fi, def.fuel[1])) {
          e.fuelTime = def.speed ?? 60;
          g.recordCons(fi, def.fuel[1]);
        }
      }
      if (e.fuelTime <= 0) {
        prod = 0;
      }
    }
    if (e.scanCooldown > 0) {
      e.scanCooldown -= dt;
    }
    const offsets = scanOffsets(def.radius ?? 10);
    if (def.bots) {
      updateBotStation(g, e, dt, prod, offsets, sweepBonus, botBonus);
    } else {
      updateField(g, e, dt, prod, offsets, sweepBonus);
    }
    flushOutputs(g, e);
  }
};

const updateBotStation = (g: Game, e: Entity, dt: number, prod: number, offsets: Int16Array, sweepBonus: number, botBonus: number) => {
  const def = e.def;
  const botItem = BOT_ITEM[def.id];
  if (botItem && e.bots.length < (def.bots ?? 0)) {
    const bi = idx(botItem);
    if (g.stock[bi]! >= 1) {
      g.stock[bi] = g.stock[bi]! - 1;
      e.bots.push({ x: e.cx, y: e.cy, tx: -1, ty: -1, state: BotState.Idle, carry: 0, phase: rand() * 6.28, acc: 0 });
    }
  }
  while (e.dustUnits >= DUST_PER_ITEM && (e.outBuf.get(DUST) ?? 0) < 40) {
    e.dustUnits -= DUST_PER_ITEM;
    e.outBuf.set(DUST, (e.outBuf.get(DUST) ?? 0) + 1);
    g.recordProd(DUST, 1);
    g.totalDustCollected += 1;
  }
  const full = (e.outBuf.get(DUST) ?? 0) >= 40;
  const speed = (def.botSpeed ?? 2) * botBonus * (prod > 0 ? 0.3 + 0.7 * prod : 0) * dt;
  const rate = (def.sweepRate ?? 30) * sweepBonus * prod * dt;
  const cap = BOT_CAPACITY[def.id] ?? 300;
  let working = false;
  for (const b of e.bots) {
    switch (b.state) {
      case BotState.Idle: {
        if (full || prod <= 0 || e.scanCooldown > 0) {
          moveToward(b, e.cx + Math.cos(b.phase + g.time) * 0.6, e.cy + Math.sin(b.phase + g.time) * 0.6, speed * 0.3);
          break;
        }
        const t = findTarget(g, e, offsets);
        if (t >= 0) {
          b.tx = t % W;
          b.ty = Math.floor(t / W);
          b.state = BotState.Going;
        }
        break;
      }
      case BotState.Going:
        working = true;
        if (moveToward(b, b.tx + 0.5, b.ty + 0.5, speed)) {
          b.state = BotState.Sweeping;
        }
        break;
      case BotState.Sweeping: {
        working = true;
        b.acc += Math.min(rate, cap - b.carry);
        const taken = g.world.sweep(b.tx, b.ty, b.acc);
        b.acc -= Math.floor(b.acc);
        b.carry += taken;
        if (b.carry >= cap - 0.5) {
          b.state = BotState.Returning;
        } else if (g.world.dust[b.ty * W + b.tx] === 0) {
          const t = findTarget(g, e, offsets);
          if (t >= 0 && Math.hypot((t % W) - b.tx, Math.floor(t / W) - b.ty) < 6) {
            b.tx = t % W;
            b.ty = Math.floor(t / W);
            b.state = BotState.Going;
          } else {
            if (t >= 0) {
              e.scanIdx = Math.max(0, e.scanIdx - 1);
            }
            b.state = BotState.Returning;
          }
        }
        break;
      }
      case BotState.Returning:
        working = true;
        if (moveToward(b, e.cx, e.cy, speed)) {
          e.dustUnits += b.carry;
          b.carry = 0;
          if (b.tx >= 0 && g.world.dust[b.ty * W + b.tx]! > 0 && !full) {
            b.state = BotState.Going;
          } else {
            b.state = BotState.Idle;
          }
        }
        break;
      default:
        b.state = BotState.Idle;
    }
  }
  e.active = working;
  if (e.bots.length === 0) {
    e.status = `Keine ${botItem ? ITEM_LIST[idx(botItem)]!.name : 'Drohnen'} im Lager`;
  } else if (full) {
    e.status = 'Staubspeicher voll: Band anschließen';
  } else if (prod <= 0) {
    e.status = idleReason(g, e);
  } else if (!working && e.scanCooldown > 0) {
    e.status = 'Umkreis sauber';
  } else {
    e.status = `${e.bots.length} Drohnen kehren`;
  }
};

export const sendsDustToStock = (id: string) => id === 'nano_hive' || id === 'qsweeper' || id === 'res_anchor';

const updateField = (g: Game, e: Entity, dt: number, prod: number, offsets: Int16Array, sweepBonus: number) => {
  const def = e.def;
  if (def.id === 'res_anchor' && !(g.mega && g.mega.stage >= RESONATOR_STAGES.length && g.mega.active)) {
    e.active = false;
    e.status = 'Wartet auf den aktiven Selene-Resonator';
    return;
  }
  const compact = sendsDustToStock(def.id);
  if (!compact) {
    while (e.dustUnits >= DUST_PER_ITEM && (e.outBuf.get(DUST) ?? 0) < 60) {
      e.dustUnits -= DUST_PER_ITEM;
      e.outBuf.set(DUST, (e.outBuf.get(DUST) ?? 0) + 1);
      g.recordProd(DUST, 1);
      g.totalDustCollected += 1;
    }
  } else if (e.dustUnits >= DUST_PER_ITEM) {
    const items = Math.floor(e.dustUnits / DUST_PER_ITEM);
    e.dustUnits -= items * DUST_PER_ITEM;
    g.addStock(DUST, items);
    g.recordProd(DUST, items);
    g.totalDustCollected += items;
  }
  const full = !compact && (e.outBuf.get(DUST) ?? 0) >= 60;
  if (e.damaged || e.paused) {
    e.active = false;
    e.focus = -1;
    e.status = idleReason(g, e);
    return;
  }
  if (e.cleared && e.scanCooldown <= 0) {
    e.cleared = false;
  }
  if (e.cleared) {
    e.active = false;
    e.focus = -1;
    e.status = 'Umkreis vollständig gereinigt: prüft regelmäßig auf neuen Staub';
    return;
  }
  if (prod <= 0 || full || e.scanCooldown > 0) {
    e.active = false;
    e.focus = -1;
    e.status = prod <= 0 ? (def.fuel && e.fuelTime <= 0 ? fuelHint(def.fuel[0]) : idleReason(g, e)) : full ? 'Staubspeicher voll: Band anschließen' : 'Umkreis sauber';
    return;
  }
  const available = (def.sweepRate ?? 100) * sweepBonus * prod * dt + e.sweepRemainder;
  let budget = Math.floor(available);
  e.sweepRemainder = available - budget;
  const cx = Math.floor(e.cx);
  const cy = Math.floor(e.cy);
  const total = offsets.length / 2;
  let steps = 0;
  const maxSteps = def.id === 'res_anchor' ? 60000 : compact ? 20000 : 400;
  while (budget > 0 && steps < maxSteps) {
    if (e.scanIdx >= total) {
      e.scanIdx = 0;
      e.scanCooldown = def.id === 'res_anchor' || def.id === 'qsweeper' ? 20 : 6;
      e.cleared = e.passSwept === 0;
      e.passSwept = 0;
      break;
    }
    const x = cx + offsets[e.scanIdx * 2]!;
    const y = cy + offsets[e.scanIdx * 2 + 1]!;
    ++steps;
    if (x < 0 || y < 0 || x >= W || y >= H) {
      ++e.scanIdx;
      continue;
    }
    const i = y * W + x;
    if (!g.world.explored[i] || g.world.dust[i] === 0) {
      ++e.scanIdx;
      continue;
    }
    const taken = g.world.sweep(x, y, budget);
    e.passSwept += taken;
    budget -= taken;
    e.dustUnits += taken;
    e.focus = i;
    if (g.world.dust[i] === 0) {
      ++e.scanIdx;
    }
  }
  if (def.fuel) {
    e.fuelTime -= dt;
  }
  e.active = true;
  e.status = 'Kehrt';
};

const DRIVER_BUFFER = 60;

const updateDrivers = (g: Game, dt: number) => {
  for (const e of g.drivers) {
    const prod = productivity(g, e);
    if (!e.sender) {
      e.active = e.outBuf.size > 0;
      e.status = prod > 0 ? `Empfänger, Kanal ${e.channel}` : idleReason(g, e);
      flushOutputs(g, e);
      continue;
    }
    const buffered = e.bufCount(e.inBuf);
    if (prod <= 0) {
      e.status = idleReason(g, e);
      e.active = false;
      continue;
    }
    const portal = e.def.id === 'portal';
    e.launchAcc += dt * prod;
    e.status = buffered ? `Sender, Kanal ${e.channel}: ${buffered} Items geladen` : `Sender, Kanal ${e.channel}: wartet auf Fracht`;
    if (e.launchAcc < (portal ? 0.1 : 2.5) || buffered === 0) {
      e.active = false;
      continue;
    }
    e.launchAcc = 0;
    const receivers = g.drivers.filter((r) => !r.sender && r.def.id === e.def.id && r.channel === e.channel && r.prod > 0 && r.bufCount(r.outBuf) < DRIVER_BUFFER);
    if (!receivers.length) {
      e.status = `Sender, Kanal ${e.channel}: kein freier Empfänger`;
      continue;
    }
    const target = receivers[e.rr % receivers.length]!;
    e.rr = (e.rr + 1) % 1024;
    let budget = Math.min(20, DRIVER_BUFFER - target.bufCount(target.outBuf));
    for (const [item, n] of e.inBuf) {
      const move = Math.min(n, budget);
      if (move <= 0) {
        continue;
      }
      budget -= move;
      target.outBuf.set(item, (target.outBuf.get(item) ?? 0) + move);
      if (n - move <= 0) {
        e.inBuf.delete(item);
      } else {
        e.inBuf.set(item, n - move);
      }
    }
    e.active = true;
    const d = Math.hypot(target.cx - e.cx, target.cy - e.cy);
    if (portal) {
      if (g.effects.length < 200) {
        g.effects.push({ kind: 'pulse', x: target.cx, y: target.cy, t: 0, dur: 0.5, r: 2, color: '#c77dff' });
      }
      continue;
    }
    g.effects.push({ kind: 'capsule', x: e.cx, y: e.cy, x2: target.cx, y2: target.cy, t: 0, dur: Math.min(6, 0.8 + d / 120), color: e.def.accent });
  }
};

export const anchorStatus = (g: Game, e: Entity) => {
  if (e.damaged) {
    return 'beschädigt';
  }
  if (e.paused) {
    return 'pausiert';
  }
  if (!g.mega?.active) {
    return 'warten auf Resonanz';
  }
  if (e.cleared) {
    return 'fertig';
  }
  if (e.fuelTime <= 0) {
    return 'ohne Brennstoff';
  }
  return e.active ? 'aktiv' : 'in Bereitschaft';
};

const updateMega = (g: Game, dt: number) => {
  const e = g.mega;
  if (!e) {
    return;
  }
  const stage = RESONATOR_STAGES[e.stage];
  if (stage) {
    e.status = `Bauabschnitt ${e.stage + 1}/${RESONATOR_STAGES.length}: ${stage.name}`;
    e.outAcc += dt;
    if (e.outAcc >= 1 && e.core) {
      e.outAcc = 0;
      for (const [id, n] of stage.cost) {
        const i = idx(id);
        const have = e.delivered.get(i) ?? 0;
        const take = Math.min(n - have, Math.floor(g.stock[i]!), Math.max(1, Math.ceil(n / 60)));
        if (take > 0) {
          g.stock[i] = g.stock[i]! - take;
          g.recordCons(i, take);
          e.delivered.set(i, have + take);
        }
      }
    }
    if (stage.cost.every(([id, n]) => (e.delivered.get(idx(id)) ?? 0) >= n)) {
      ++e.stage;
      e.delivered.clear();
      g.effects.push({ kind: 'pulse', x: e.cx, y: e.cy, t: 0, dur: 3, r: 40, color: '#f9f871' });
      if (e.stage >= RESONATOR_STAGES.length) {
        g.notify('Der Selene-Resonator ist vollendet. Er beginnt zu schwingen.', 'good', e.cx, e.cy);
      } else {
        g.notify(`Resonator: Bauabschnitt ${e.stage} abgeschlossen.`, 'good', e.cx, e.cy);
      }
    }
    e.active = false;
    return;
  }
  const prod = productivity(g, e);
  if (prod <= 0.02) {
    e.status = e.damaged || e.paused ? idleReason(g, e) : e.netId < 0 ? 'Kein Stromanschluss: Der Resonator braucht 200 MW' : `Zu wenig Strom: ${Math.round(prod * 100)}% von 200 MW`;
    e.active = false;
    return;
  }
  e.active = true;
  const power = prod < 0.99 ? ` mit ${Math.round(prod * 100)}% Leistung, mehr Strom beschleunigt die Welle` : '';
  e.status = `Resonanzwelle breitet sich aus${power}`;
  const maxR = RESONANCE_RADIUS;
  if (e.resonatorRadius >= maxR) {
    const anchors = g.sweepers.filter((a) => a.def.id === 'res_anchor');
    const counts = new Map<string, number>();
    for (const anchor of anchors) {
      const status = anchorStatus(g, anchor);
      counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    const summary = [...counts].map(([status, count]) => `${count} ${status}`).join(', ');
    e.status = anchors.length === 0 ? 'Baue Resonanzanker über den ganzen Mond verteilt.' : `Anker · ${summary}.`;
    return;
  }
  const prevR = e.resonatorRadius;
  const nextR = Math.min(maxR, prevR + dt * 4 * prod);
  e.resonatorRadius = nextR;
  const cx = e.cx;
  const cy = e.cy;
  const y0 = Math.max(0, Math.floor(cy - nextR));
  const y1 = Math.min(H - 1, Math.ceil(cy + nextR));
  for (let y = y0; y <= y1; ++y) {
    const dy = y + 0.5 - cy;
    const outer = nextR * nextR - dy * dy;
    if (outer < 0) {
      continue;
    }
    const ox = Math.sqrt(outer);
    const inner = prevR * prevR - dy * dy;
    const ix = inner > 0 ? Math.sqrt(inner) : -1;
    const spans: [number, number][] = ix < 0 ? [[cx - ox, cx + ox]] : [[cx - ox, cx - ix], [cx + ix, cx + ox]];
    for (const [a, b] of spans) {
      const xa = Math.max(0, Math.floor(a));
      const xb = Math.min(W - 1, Math.ceil(b));
      for (let x = xa; x <= xb; ++x) {
        const i = y * W + x;
        if (!inMoon(x, y)) {
          continue;
        }
        if (!g.world.explored[i]) {
          g.world.explored[i] = 1;
          ++g.world.exploredCount;
        }
        if (g.world.dust[i]! > 0) {
          g.world.sweep(x, y, 255);
        } else {
          g.world.paint(i);
          g.world.markDirty(x, y);
        }
      }
    }
  }
  if (nextR >= maxR) {
    g.notify('Die Resonanzwelle hat 320 Felder erreicht. Verteilt Resonanzanker über den Mond, um die Schwingung weiterzutragen.', 'good', e.cx, e.cy);
  }
};

const updateColony = (g: Game) => {
  const avail = [0, 0, 0, 0, 0, 0];
  const residents = [0, 0, 0, 0, 0, 0];
  const covered = [0, 0, 0, 0, 0, 0];
  for (const h of g.houses) {
    const t = h.def.houseTier ?? 1;
    avail[t] = avail[t]! + h.residents;
    residents[t] = residents[t]! + h.residents;
    if (h.covered) {
      covered[t] = covered[t]! + h.residents;
    }
  }
  avail[1] = avail[1]! + LANDING_CREW;
  const req = [0, 0, 0, 0, 0, 0];
  for (const e of g.entities.values()) {
    const wf = e.def.workforce;
    if (wf && !e.paused) {
      req[wf.tier] = req[wf.tier]! + wf.n;
    }
  }
  g.wfAvail = avail;
  g.wfReq = req;
  g.tierResidents = residents;
  g.wfRatio = avail.map((a, t) => (req[t]! <= 0 ? 1 : Math.min(1, a / req[t]!)));

  const groups = new Map<string, { tier: number; source: number; pop: number; sat: number[] }>();
  for (const h of g.houses) {
    if (!h.covered) {
      continue;
    }
    const t = h.def.houseTier ?? 1;
    const key = `${t}|${h.supplySource}`;
    let grp = groups.get(key);
    if (!grp) {
      grp = { tier: t, source: h.supplySource, pop: 0, sat: [] };
      groups.set(key, grp);
    }
    grp.pop += h.residents;
  }
  const totals = POP_TIERS.map((t) => t.needs.map(() => ({ w: 0, s: 0 })));
  for (const grp of groups.values()) {
    const tier = POP_TIERS[grp.tier - 1]!;
    const depot = grp.source >= 0 ? g.entities.get(grp.source) : undefined;
    tier.needs.forEach((need, ni) => {
      if (!need.item) {
        grp.sat[ni] = 1;
        return;
      }
      const i = idx(need.item);
      const demand = (grp.pop * need.perResidentPerMin) / 60;
      const have = depot ? (depot.store.get(i) ?? 0) : g.stock[i]!;
      let sat = 1;
      if (demand > 0) {
        const take = Math.min(demand, have);
        if (depot) {
          depot.store.set(i, have - take);
        } else {
          g.stock[i] = g.stock[i]! - take;
        }
        g.recordCons(i, take);
        sat = take / demand;
      }
      grp.sat[ni] = sat;
      const tot = totals[grp.tier - 1]![ni]!;
      tot.w += grp.pop;
      tot.s += sat * grp.pop;
    });
  }
  POP_TIERS.forEach((tier, ti) => {
    tier.needs.forEach((need, ni) => {
      if (!need.item) {
        return;
      }
      const tot = totals[ti]![ni]!;
      const sat = tot.w > 0 ? tot.s / tot.w : g.stock[idx(need.item)]! > 0 ? 1 : 0;
      const row = g.needSat[ti]!;
      row[ni] = row[ni]! + (sat - row[ni]!) * 0.15;
    });
  });

  let shield = 0;
  for (const d of g.depots) {
    if (d.def.id === 'stasis_vault' && d.power > 0.5 && !d.damaged) {
      shield += 150;
    }
  }
  let unstable = 0;
  for (const id of DECAYING) {
    unstable += g.stock[idx(id)]!;
  }
  if (unstable > shield + 0.5) {
    const exposed = (unstable - shield) / unstable;
    for (const id of DECAYING) {
      const i = idx(id);
      const loss = g.stock[i]! * exposed * 0.03 / 60;
      g.stock[i] = g.stock[i]! - loss;
      g.decayLost += loss;
    }
  }
  g.unstableExposed = Math.max(0, unstable - shield);

  let income = 0;
  const taxBonus = 1 + g.bonus('tax');
  for (const h of g.houses) {
    const tier = POP_TIERS[(h.def.houseTier ?? 1) - 1]!;
    if (h.needSat.length !== tier.needs.length) {
      h.needSat = tier.needs.map(() => 0.5);
    }
    let basicSum = 0;
    let basicN = 0;
    let all = 0;
    tier.needs.forEach((need, ni) => {
      let s: number;
      if (need.service) {
        s = h.services.has(need.service) ? 1 : 0;
      } else {
        s = h.covered ? (groups.get(`${tier.tier}|${h.supplySource}`)?.sat[ni] ?? 0) : 0;
      }
      h.needSat[ni] = h.needSat[ni]! + (s - h.needSat[ni]!) * 0.2;
      all += h.needSat[ni]!;
      if (need.basic) {
        basicSum += h.needSat[ni]!;
        ++basicN;
      }
    });
    const basic = basicN ? basicSum / basicN : 1;
    h.happiness = all / tier.needs.length;
    const cap = h.def.residents ?? 10;
    if (basic >= 0.7 && h.residents < cap) {
      h.growAcc += 0.3;
    } else if (basic < 0.4 && h.residents > 1) {
      h.growAcc -= 0.12;
    }
    if (h.growAcc >= 1) {
      h.growAcc = 0;
      h.residents = Math.min(cap, h.residents + 1);
    } else if (h.growAcc <= -1) {
      h.growAcc = 0;
      h.residents = Math.max(1, h.residents - 1);
    }
    if (h.residents > cap) {
      h.residents = cap;
    }
    h.status = !h.covered ? 'Kein versorgter Versorgungsknoten in Reichweite' : basic < 0.4 ? 'Bewohner unzufrieden: Grundbedarf fehlt' : g.houseReady(h) && h.def.upgradeTo ? 'Bereit zum Ausbau' : 'Bewohnt';
    income += h.residents * tier.tax * (0.35 + 0.65 * h.happiness) * taxBonus;
  }
  let upkeep = 0;
  for (const e of g.entities.values()) {
    upkeep += e.def.upkeep * (e.paused ? 0.3 : 1);
  }
  g.income = income;
  g.upkeep = upkeep;
  g.credits += (income - upkeep) / 60;
};

const spawnShower = (g: Game) => {
  const era = Math.max(1, ...[...g.unlocked].map((t) => TECHS[t]?.era ?? 1));
  const count = era <= 1 ? 2 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * (2 + era * 2));
  const targets = [...g.entities.values()].filter((e) => e.def.kind !== 'belt');
  for (let n = 0; n < count; ++n) {
    let x: number;
    let y: number;
    if (targets.length && rand() < 0.75) {
      const t = targets[Math.floor(rand() * targets.length)]!;
      x = t.cx + (rand() - 0.5) * 30;
      y = t.cy + (rand() - 0.5) * 30;
    } else {
      x = g.world.startX + (rand() - 0.5) * 160;
      y = g.world.startY + (rand() - 0.5) * 160;
    }
    g.meteors.push({ x, y, t: -rand() * 8, dur: 2.4, r: era <= 1 ? 1.5 + rand() * 1.5 : 2 + rand() * (2 + era * 0.6), intercepted: null });
  }
};

const impact = (g: Game, m: { x: number; y: number; r: number }) => {
  const r = m.r;
  for (let y = Math.floor(m.y - r * 1.3); y <= m.y + r * 1.3; ++y) {
    for (let x = Math.floor(m.x - r * 1.3); x <= m.x + r * 1.3; ++x) {
      if (x < 0 || y < 0 || x >= W || y >= H) {
        continue;
      }
      const d = Math.hypot(x - m.x, y - m.y) / r;
      if (d > 1.3) {
        continue;
      }
      const amount = d < 1 ? 140 * (1 - d * 0.5) : 50 * (1.3 - d) / 0.3;
      if (g.world.dust[y * W + x] === 0) {
        ++g.showerRedusted;
        ++g.redustedTotal;
      }
      g.world.addDust(x, y, Math.round(amount));
    }
  }
  const hit = new Set<Entity>();
  for (let y = Math.floor(m.y - r * 0.7); y <= m.y + r * 0.7; ++y) {
    for (let x = Math.floor(m.x - r * 0.7); x <= m.x + r * 0.7; ++x) {
      const e = g.entityAt(x, y);
      if (e && e.def.kind !== 'hq' && e.def.kind !== 'mega' && !hit.has(e)) {
        hit.add(e);
      }
    }
  }
  let damaged = 0;
  for (const e of hit) {
    if (e.def.kind === 'belt' || e.def.kind === 'pylon') {
      continue;
    }
    if (!e.damaged) {
      e.damaged = true;
      ++damaged;
    }
  }
  ++g.stats.meteorsHit;
  g.effects.push({ kind: 'impact', x: m.x, y: m.y, t: 0, dur: 1.4, r: r * 2.2 });
  if (rand() < 0.35) {
    const cx = Math.round(m.x);
    const cy = Math.round(m.y);
    for (let y = cy - 1; y <= cy + 1; ++y) {
      for (let x = cx - 1; x <= cx + 1; ++x) {
        if (x >= 0 && y >= 0 && x < W && y < H && !g.world.occ[y * W + x]) {
          const i = y * W + x;
          g.world.deposit[i] = 6;
          g.world.depositAmt[i] = 800 + Math.floor(rand() * 800);
        }
      }
    }
  }
  g.showerDamaged += damaged;
  g.lastImpact = { x: m.x, y: m.y };
};

const finishShower = (g: Game) => {
  if (!g.showerActive || g.meteors.length > 0) {
    return;
  }
  g.showerActive = false;
  const parts: string[] = [];
  if (g.showerRedusted > 0) {
    parts.push(`${g.showerRedusted} gefegte Felder wurden neu eingestaubt`);
  }
  if (g.showerDamaged > 0) {
    parts.push(`${g.showerDamaged} Gebäude beschädigt`);
  }
  if (g.showerStopped > 0) {
    parts.push(`${g.showerStopped} Meteoriten abgefangen`);
  }
  const text = parts.length ? `Meteoritenschauer vorbei: ${parts.join(', ')}.` : 'Meteoritenschauer vorbei. Keine Schäden.';
  g.notify(text, g.showerDamaged > 0 ? 'bad' : g.showerRedusted > 0 ? 'warn' : 'info', g.lastImpact?.x, g.lastImpact?.y);
};

const updateMeteors = (g: Game, dt: number) => {
  for (let n = g.meteors.length - 1; n >= 0; --n) {
    const m = g.meteors[n]!;
    m.t += dt;
    if (m.t > 0 && !m.intercepted && m.t > m.dur * 0.4) {
      for (const d of g.defenses) {
        if (!d.damaged && d.power > 0.5 && Math.hypot(d.cx - m.x, d.cy - m.y) <= (d.def.radius ?? 0)) {
          m.intercepted = d;
          const k = 1 - m.t / m.dur;
          g.effects.push({ kind: 'laser', x: d.cx, y: d.cy, x2: m.x + k * 30, y2: m.y - k * 60, t: 0, dur: 0.35 });
          ++g.stats.meteorsStopped;
          ++g.showerStopped;
          break;
        }
      }
      if (m.intercepted) {
        g.effects.push({ kind: 'impact', x: m.x + (1 - m.t / m.dur) * 30, y: m.y - (1 - m.t / m.dur) * 60, t: 0, dur: 0.6, r: 1.5, color: '#ffb347' });
        g.meteors.splice(n, 1);
        continue;
      }
    }
    if (m.t >= m.dur) {
      impact(g, m);
      g.meteors.splice(n, 1);
    }
  }
  finishShower(g);
};

const alertLast = new Map<string, number>();
const alert = (g: Game, key: string, text: string, kind: 'warn' | 'bad', x?: number, y?: number) => {
  const last = alertLast.get(key) ?? -1e9;
  if (g.time - last < 120) {
    return;
  }
  alertLast.set(key, g.time);
  g.notify(text, kind, x, y);
};

const updateAlerts = (g: Game) => {
  for (const net of g.nets) {
    if (net.members.length > 0 && net.sat < 0.6 && net.demand > 0) {
      const n = net.nodes[0];
      if (net.genCap <= 0 && net.capacity <= 0) {
        alert(g, `power${net.id}`, 'Ein Stromnetz hat kein Kraftwerk: Seine Masten sind nicht mit dem Landemodul oder einem Generator verbunden. Masten verbinden sich nur bis 8 Felder.', 'warn', n?.cx, n?.cy);
      } else {
        alert(g, `power${net.id}`, `Stromengpass: Ein Netz liefert nur ${Math.round(net.sat * 100)}% des Bedarfs. Baue Generatoren oder Akkus.`, 'warn', n?.cx, n?.cy);
      }
    }
  }
  for (let t = 1; t <= 5; ++t) {
    if ((g.wfReq[t] ?? 0) > (g.wfAvail[t] ?? 0) * 1.05 && (g.wfReq[t] ?? 0) > 0) {
      alert(g, `wf${t}`, `Arbeitskräftemangel: ${POP_TIERS[t - 1]!.plural} fehlen (${Math.floor(g.wfAvail[t] ?? 0)} von ${g.wfReq[t]}). Betriebe arbeiten langsamer.`, 'warn');
    }
  }
  POP_TIERS.forEach((tier, ti) => {
    tier.needs.forEach((need, ni) => {
      if (need.item && need.basic && (g.tierResidents[tier.tier] ?? 0) > 0 && (g.needSat[ti]![ni] ?? 1) < 0.5) {
        alert(g, `need${tier.tier}${need.item}`, `${tier.plural} fehlt ${ITEM_LIST[idx(need.item)]!.name}. Die Bevölkerung schrumpft.`, 'bad');
      }
    });
  });
  const full: string[] = [];
  for (let n = 0; n < g.stock.length; ++n) {
    if (g.stock[n]! >= g.capacity[n]! - 0.5 && g.ratePerMin(n) > 0 && n !== DUST) {
      full.push(ITEM_LIST[n]!.name);
    }
  }
  if (full.length) {
    alert(g, 'full', `Kernlager voll bei ${full.length === 1 ? full[0] : `${full.length} Waren: ${full.slice(0, 4).join(', ')}${full.length > 4 ? ' …' : ''}`}. Baue Lagerdepots, verkaufe oder verbrauche mehr.`, 'warn');
  }
  if (g.unstableExposed > 1) {
    alert(g, 'decay', `Exotische Materie zerfällt: ${Math.round(g.unstableExposed)} Einheiten ohne Eindämmung. Baue Stasistresore.`, 'warn');
  }
  if (g.credits < 0) {
    alert(g, 'credits', 'Die Kolonie ist im Minus. Alle Betriebe arbeiten nur mit halber Kraft.', 'bad');
  }
  let damaged = 0;
  for (const e of g.entities.values()) {
    if (e.damaged) {
      ++damaged;
    }
  }
  if (damaged > 0) {
    alert(g, 'damaged', damaged === 1 ? 'Ein beschädigtes Gebäude wartet auf Reparatur.' : `${damaged} beschädigte Gebäude warten auf Reparatur.`, 'warn');
  }
};

const updateMarket = (g: Game) => {
  for (let i = 0; i < g.priceFactor.length; ++i) {
    const f = g.priceFactor[i]!;
    g.priceFactor[i] = f + (1 - f) * 0.004;
  }
};

const updateRepair = (g: Game) => {
  if (g.bonus('repair') <= 0) {
    return;
  }
  for (const e of g.entities.values()) {
    if (e.damaged && Math.random() < 0.1) {
      repair(g, e);
    }
  }
};

const terminatorStorm = (g: Game) => {
  const era = Math.max(1, ...[...g.unlocked].map((t) => TECHS[t]?.era ?? 1));
  const targets = [...g.entities.values()].filter((e) => !e.beltLike && e.def.kind !== 'pipe');
  const regions = 1 + era;
  let redusted = 0;
  let shielded = 0;
  for (let n = 0; n < regions; ++n) {
    const t = targets.length ? targets[Math.floor(rand() * targets.length)]! : null;
    const cx = (t ? t.cx : g.world.startX) + (rand() - 0.5) * 60;
    const cy = (t ? t.cy : g.world.startY) + (rand() - 0.5) * 60;
    const r = 10 + rand() * (8 + era * 3);
    for (let y = Math.floor(cy - r); y <= cy + r; ++y) {
      for (let x = Math.floor(cx - r); x <= cx + r; ++x) {
        if (x < 0 || y < 0 || x >= W || y >= H || Math.hypot(x - cx, y - cy) > r) {
          continue;
        }
        const i = y * W + x;
        if (g.world.dust[i] !== 0 || g.world.occ[i] || rand() > 0.55) {
          continue;
        }
        if (g.shields.some((sh) => sh.active && Math.hypot(sh.cx - x, sh.cy - y) <= (sh.def.radius ?? 35))) {
          ++shielded;
          continue;
        }
        g.world.addDust(x, y, 12 + Math.floor(rand() * 30));
        ++redusted;
        ++g.redustedTotal;
      }
    }
    g.effects.push({ kind: 'pulse', x: cx, y: cy, t: 0, dur: 3, r, color: '#91a7ff' });
  }
  if (redusted + shielded > 0) {
    g.notify(`Terminatorsturm: Elektrostatisch aufgeladener Staub hat sich auf ${redusted} gefegten Feldern abgesetzt${shielded ? `, ${shielded} Felder waren durch Staubschirme geschützt` : ''}.`, redusted > 0 ? 'warn' : 'info');
  }
};

let lastDaylight = 1;

const updateEvents = (g: Game) => {
  const day = g.daylight();
  if (lastDaylight > 0 && day === 0 && g.unlocked.has('e2_sci')) {
    terminatorStorm(g);
  }
  if (lastDaylight === 0 && day > 0 && g.unlocked.has('e2_sci') && g.dayPhase() < 0.1) {
    terminatorStorm(g);
  }
  lastDaylight = day;
  updateMarket(g);
  updateRepair(g);
  if (Math.floor(g.time) % 10 === 0) {
    updateAlerts(g);
  }
  if (!g.showerWarned && g.time > g.nextMeteorShower - 30) {
    g.showerWarned = true;
    g.notify('Warnung: Meteoritenschauer in 30 Sekunden. Einschläge wirbeln Staub auf gefegte Flächen und beschädigen Gebäude. Meteorabwehr schützt.', 'warn');
  }
  if (g.time >= g.nextMeteorShower) {
    g.showerActive = true;
    g.showerRedusted = 0;
    g.showerDamaged = 0;
    g.showerStopped = 0;
    spawnShower(g);
    g.showerWarned = false;
    g.nextMeteorShower = g.time + 420 + rand() * 420;
  }
  if (g.launchpads.length > 0 && g.time >= g.nextContract) {
    g.nextContract = g.time + 120;
    if (g.contracts.length < 3) {
      generateContract(g);
    }
  }
  g.contracts = g.contracts.filter((c) => {
    if (g.time > c.expires) {
      g.notify(`Erdauftrag über ${ITEM_LIST[idx(c.item)]!.name} ist abgelaufen.`, 'warn');
      return false;
    }
    return true;
  });
};

const generateContract = (g: Game) => {
  const producible = new Set<string>();
  for (const r of RECIPE_LIST) {
    if (g.isUnlocked(r.tech)) {
      r.outputs.forEach(([o]) => producible.add(o));
    }
  }
  const options = ITEM_LIST.filter((i) => producible.has(i.id) && i.kind !== 'science' && i.value >= 0.5 && i.tier >= 1);
  if (!options.length) {
    return;
  }
  const pick = options[Math.floor(rand() * options.length)]!;
  const amount = Math.max(10, Math.round((400 / Math.sqrt(pick.value)) / 10) * 10);
  const reward = Math.round(amount * pick.value * 6 + 500);
  g.contracts.push({ id: g.contractId++, item: pick.id, amount, delivered: 0, reward, expires: g.time + 900 });
  g.notify(`Neuer Erdauftrag: ${amount} ${pick.name} für ${reward} Credits.`, 'info');
};

export const handSweep = (g: Game, x: number, y: number, dt: number, prev?: { x: number; y: number }): number => {
  const dist = prev ? Math.hypot(x - prev.x, y - prev.y) : 0;
  const steps = Math.max(1, Math.ceil(dist));
  const effort = Math.max(dt * 2, Math.min(32, dist) * 0.44) / steps;
  let total = 0;
  for (let n = 1; n <= steps; ++n) {
    const f = n / steps;
    total += sweepStamp(g, prev ? prev.x + (x - prev.x) * f : x, prev ? prev.y + (y - prev.y) * f : y, effort);
  }
  return total;
};

const sweepStamp = (g: Game, x: number, y: number, dt: number): number => {
  const r = HAND_RADIUS;
  const rate = 1100 * (1 + g.bonus('sweep')) * dt;
  let total = 0;
  for (let yy = Math.floor(y - r); yy <= y + r; ++yy) {
    for (let xx = Math.floor(x - r); xx <= x + r; ++xx) {
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) {
        continue;
      }
      const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y) / r;
      if (d > 1 || !g.world.explored[yy * W + xx]) {
        continue;
      }
      total += g.world.sweep(xx, yy, Math.ceil(rate * (1 - d * 0.6) * 0.12));
    }
  }
  if (total > 0) {
    g.handSwept += total;
    const items = Math.floor(g.handSwept / DUST_PER_ITEM);
    if (items > 0) {
      g.handSwept -= items * DUST_PER_ITEM;
      g.addStock(DUST, items);
      g.recordProd(DUST, items);
      g.totalDustCollected += items;
    }
  }
  return total;
};

export const launchSatellite = (g: Game): string | null => {
  if (!g.launchpads.some((p) => p.prod > 0 || p.power > 0)) {
    return 'Keine betriebsbereite Startrampe';
  }
  const si = idx('satellite');
  if (g.stock[si]! < 1) {
    return 'Kein Kartierungssatellit im Lager';
  }
  let best = -1;
  let bx = 0;
  let by = 0;
  const step = 128;
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      let unexplored = 0;
      for (let yy = y; yy < y + step; yy += 8) {
        for (let xx = x; xx < x + step; xx += 8) {
          if (!g.world.explored[yy * W + xx]) {
            ++unexplored;
          }
        }
      }
      if (unexplored === 0) {
        continue;
      }
      const dist = Math.hypot(x + step / 2 - g.world.startX, y + step / 2 - g.world.startY);
      const score = unexplored / (1 + dist / 400);
      if (score > best) {
        best = score;
        bx = x;
        by = y;
      }
    }
  }
  if (best < 0) {
    return 'Der ganze Mond ist bereits kartiert';
  }
  g.stock[si] = g.stock[si]! - 1;
  g.recordCons(si, 1);
  const pad = g.launchpads[0]!;
  g.effects.push({ kind: 'launch', x: pad.cx, y: pad.cy, t: 0, dur: 3 });
  g.world.exploreRect(bx - 96, by - 96, bx + step + 96, by + step + 96);
  ++g.stats.launches;
  g.notify('Satellit im Orbit. Neuer Sektor kartiert.', 'good', bx + step / 2, by + step / 2);
  return null;
};

export const deliverContract = (g: Game, id: number): string | null => {
  const c = g.contracts.find((x) => x.id === id);
  if (!c) {
    return 'Auftrag nicht gefunden';
  }
  if (!g.launchpads.length) {
    return 'Startrampe benötigt';
  }
  const i = idx(c.item);
  const send = Math.min(c.amount - c.delivered, Math.floor(g.stock[i]!));
  if (send <= 0) {
    return 'Keine Ware im Lager';
  }
  g.stock[i] = g.stock[i]! - send;
  g.recordCons(i, send);
  c.delivered += send;
  if (c.delivered >= c.amount) {
    g.credits += c.reward;
    g.contracts = g.contracts.filter((x) => x.id !== id);
    g.notify(`Erdauftrag erfüllt: +${c.reward} Credits.`, 'good');
    const pad = g.launchpads[0]!;
    g.effects.push({ kind: 'launch', x: pad.cx, y: pad.cy, t: 0, dur: 3 });
    ++g.stats.launches;
  }
  return null;
};

export const tradePrice = (itemId: string, buy: boolean, g?: Game): number => {
  const i = idx(itemId);
  const v = ITEM_LIST[i]!.value;
  const f = g ? g.priceFactor[i]! : 1;
  return buy ? Math.ceil(v * 4 * f + 0.5) : Math.max(0.02, Math.round(v * 0.5 * f * 100) / 100);
};

export const trade = (g: Game, itemId: string, amount: number, buy: boolean): string | null => {
  if (!g.launchpads.length) {
    return 'Startrampe benötigt';
  }
  const i = idx(itemId);
  const price = tradePrice(itemId, buy, g);
  if (buy) {
    const n = Math.min(amount, Math.floor(g.space(i)));
    if (n <= 0) {
      return 'Lager voll';
    }
    const cost = n * price;
    if (g.credits < cost) {
      return 'Zu wenig Credits';
    }
    g.credits -= cost;
    g.stock[i] = g.stock[i]! + n;
    g.priceFactor[i] = Math.min(4, g.priceFactor[i]! * Math.pow(1.004, n));
    return null;
  }
  const n = Math.min(amount, Math.floor(g.stock[i]!));
  if (n <= 0) {
    return 'Nichts zu verkaufen';
  }
  g.stock[i] = g.stock[i]! - n;
  g.credits += n * price;
  g.priceFactor[i] = Math.max(0.25, g.priceFactor[i]! * Math.pow(0.996, n));
  return null;
};

export const repair = (g: Game, e: Entity): string | null => {
  if (!e.damaged) {
    return null;
  }
  const cost = e.def.cost.map(([id, n]) => [id, Math.max(1, Math.ceil(n * 0.2))] as const);
  const site = g.siteFor(e.def, e.cx, e.cy);
  if (site && site.length === 0) {
    return 'Reparatur außerhalb des Kernlagers braucht ein Außenlager mit Material in der Nähe';
  }
  const missing = g.missingCost(cost, 0, site);
  if (missing) {
    return missing;
  }
  g.pay(cost, 0, site);
  e.damaged = false;
  return null;
};

export const repairAll = (g: Game): number => {
  let n = 0;
  for (const e of g.entities.values()) {
    if (e.damaged && !repair(g, e)) {
      ++n;
    }
  }
  return n;
};

const updateEffects = (g: Game, dt: number) => {
  for (let n = g.effects.length - 1; n >= 0; --n) {
    const fx = g.effects[n]!;
    fx.t += dt;
    if (fx.t >= fx.dur) {
      g.effects.splice(n, 1);
    }
  }
};

let colonyAcc = 0;

export const step = (g: Game, dt: number) => {
  updatePower(g, dt);
  updateBelts(g, dt);
  updateMachines(g, dt);
  updateDepots(g, dt);
  updateHubs(g, dt);
  updateDrivers(g, dt);
  for (const b of g.beaconList) {
    b.active = b.modules.length > 0 && b.power > 0.5;
    b.status = b.modules.length ? (b.power > 0.5 ? 'Strahlt Modulwirkung ab' : 'Kein Strom') : 'Keine Module eingesetzt';
  }
  for (const sh of g.shields) {
    sh.active = sh.power > 0.5 && !sh.damaged;
    sh.status = sh.active ? 'Schirm aktiv' : sh.damaged ? 'Beschädigt' : 'Kein Strom';
  }
  updateSweepers(g, dt);
  updateMega(g, dt);
  updateMeteors(g, dt);
  updateEffects(g, dt);
  colonyAcc += dt;
  if (colonyAcc >= 1) {
    colonyAcc -= 1;
    updateColony(g);
    updateEvents(g);
    updateMissions(g);
    updatePois(g);
    if (!g.victory && g.world.sweptCount >= MOON_TILES) {
      g.victory = true;
      g.victoryTime = g.time;
      g.notify('Der Mond ist sauber. Jedes einzelne Staubkorn.', 'good');
    }
  }
};

export const availableRecipes = (g: Game, category: string) => RECIPE_LIST.filter((r) => r.category === category && g.isUnlocked(r.tech));
export const recipeById = (id: string) => RECIPES[id] ?? null;
