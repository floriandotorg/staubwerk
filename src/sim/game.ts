import { BUILDINGS, building } from '../data/buildings';
import { ITEM_INDEX, ITEM_LIST, item } from '../data/items';
import { RECIPES } from '../data/recipes';
import { TECHS, TECH_LIST } from '../data/research';
import { POP_TIERS } from '../data/population';
import type { BonusKind, BuildingDef, Stack } from '../data/types';
import { DX, DY, Entity } from './entity';
import { generatePois, type Poi } from './pois';
import { rebuildPipes, type PipeNet } from './fluids';
import { BUILD_DUST, DEPOSIT_ITEMS, H, MOON_TILES, W, World, inMoon, type Dirty } from './world';

export const ITEM_COUNT = ITEM_LIST.length;
export const idx = (id: string): number => {
  const n = ITEM_INDEX[id];
  if (n === undefined) {
    throw new Error(`Unknown item ${id}`);
  }
  return n;
};

export const BOT_ITEM: Record<string, string> = {
  sweep_station: 'broom_bot',
  sweep_hub: 'sweeper_bot',
  fusion_hangar: 'sweeper_bot2',
};

export const LUNAR_DAY = 1200;
export const RESONANCE_RADIUS = 320;
export const HAND_RADIUS = 2.6;
export const CORE_RADIUS_HQ = 30;
export const CORE_RADIUS_DEPOT = 26;
export const SITE_RADIUS = 30;
const FREE_KINDS = new Set(['belt', 'tunnel', 'splitter', 'sorter', 'pipe', 'pylon', 'depot', 'driver', 'scanner', 'supply']);

export interface PowerNet {
  id: number;
  nodes: Entity[];
  members: Entity[];
  gen: number;
  genCap: number;
  demand: number;
  sat: number;
  charge: number;
  capacity: number;
}

export interface Notice {
  id: number;
  text: string;
  kind: 'info' | 'good' | 'warn' | 'bad';
  time: number;
  x?: number;
  y?: number;
}

export interface Meteor {
  x: number;
  y: number;
  t: number;
  dur: number;
  r: number;
  intercepted: Entity | null;
}

export interface Effect {
  kind: 'impact' | 'laser' | 'build' | 'sweep' | 'launch' | 'pulse' | 'capsule';
  x: number;
  y: number;
  x2?: number;
  y2?: number;
  t: number;
  dur: number;
  color?: string;
  r?: number;
}

export interface Contract {
  id: number;
  item: string;
  amount: number;
  delivered: number;
  reward: number;
  bonusItem?: Stack;
  expires: number;
}

const STAT_BUCKET = 10;
const STAT_BUCKETS = 36;

export class Game {
  world: World;
  entities = new Map<number, Entity>();
  nextId = 1;
  stock = new Float64Array(ITEM_COUNT);
  produced = new Float64Array(ITEM_COUNT);
  priceFactor = new Float64Array(ITEM_COUNT).fill(1);
  credits = 6000;
  time = 0;
  speed = 1;
  paused = false;
  unlocked = new Set<string>();
  researchCurrent: string | null = null;
  researchProgress = new Map<string, number>();
  researchQueue: string[] = [];
  techLevels = new Map<string, number>();
  nets: PowerNet[] = [];
  powerEdges: [Entity, Entity][] = [];
  coreCircles: { x: number; y: number; r: number }[] = [];
  pipeNets: PipeNet[] = [];
  topologyDirty = true;
  beltOrder: Entity[] = [];
  machines: Entity[] = [];
  sweepers: Entity[] = [];
  houses: Entity[] = [];
  depots: Entity[] = [];
  hubs: Entity[] = [];
  drivers: Entity[] = [];
  beaconList: Entity[] = [];
  shields: Entity[] = [];
  labs: Entity[] = [];
  generators: Entity[] = [];
  defenses: Entity[] = [];
  launchpads: Entity[] = [];
  mega: Entity | null = null;
  capacity = new Float64Array(ITEM_COUNT);
  baseCapacity = 0;
  wfAvail = [0, 0, 0, 0, 0, 0];
  wfReq = [0, 0, 0, 0, 0, 0];
  wfRatio = [1, 1, 1, 1, 1, 1];
  tierResidents = [0, 0, 0, 0, 0, 0];
  needSat: number[][] = POP_TIERS.map((t) => t.needs.map(() => 1));
  income = 0;
  upkeep = 0;
  notices: Notice[] = [];
  noticeId = 1;
  meteors: Meteor[] = [];
  effects: Effect[] = [];
  nextMeteorShower = 900;
  showerRedusted = 0;
  showerDamaged = 0;
  showerStopped = 0;
  showerActive = false;
  redustedTotal = 0;
  pois: Poi[] = [];
  poisClaimed = 0;
  poiSeen = new Set<string>();
  lavaTubes = 0;
  decayLost = 0;
  unstableExposed = 0;
  lastImpact: { x: number; y: number } | null = null;
  showerWarned = false;
  prodStats: Float64Array[] = [];
  consStats: Float64Array[] = [];
  statBucket = 0;
  sweptHistory: number[] = [];
  contracts: Contract[] = [];
  contractId = 1;
  nextContract = 60;
  tradeCooldown = 0;
  victory = false;
  victoryTime = 0;
  handSwept = 0;
  totalDustCollected = 0;
  missionIndex = 0;
  missionDone = new Set<string>();
  stats = { built: 0, meteorsHit: 0, meteorsStopped: 0, launches: 0 };
  listeners = new Set<(n: Notice) => void>();
  autosaveAt = 120;
  dev = false;
  private accum = 0;
  private secondAcc = 0;

  constructor(world: World) {
    this.world = world;
    for (let n = 0; n < STAT_BUCKETS; ++n) {
      this.prodStats.push(new Float64Array(ITEM_COUNT));
      this.consStats.push(new Float64Array(ITEM_COUNT));
    }
  }

  setupNew() {
    const hq = this.spawn(building('hq'), this.world.startX, this.world.startY, 0);
    hq.status = 'Bereit';
    const start: Stack[] = [
      ['iron_plate', 320], ['gear', 160], ['sinter_brick', 320], ['glass', 90], ['frame', 30], ['iron_rod', 140],
      ['broom_bot', 8], ['oxygen', 120], ['water', 160],
    ];
    for (const [id, n] of start) {
      this.stock[idx(id)] = n;
    }
    const sx = this.world.startX;
    const sy = this.world.startY;
    const dome = this.spawn(building('hab1'), sx - 3, sy - 1, 0);
    dome.residents = 8;
    this.spawn(building('supply'), sx - 3, sy + 2, 0);
    this.pois = generatePois(this.world.seed, this.world.startX, this.world.startY);
    this.recomputeCapacity();
    this.notify('Landung erfolgreich. Die Kolonie Selene-1 ist gegründet.', 'good');
  }

  on(fn: (n: Notice) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(text: string, kind: Notice['kind'] = 'info', x?: number, y?: number) {
    const n: Notice = { id: this.noticeId++, text, kind, time: this.time, x, y };
    this.notices.push(n);
    if (this.notices.length > 80) {
      this.notices.shift();
    }
    this.listeners.forEach((fn) => fn(n));
  }

  bonus(kind: BonusKind): number {
    let v = 0;
    for (const id of this.unlocked) {
      const b = TECHS[id]?.bonus;
      if (b && b.kind === kind) {
        v += b.value;
      }
    }
    for (const [id, level] of this.techLevels) {
      const b = TECHS[id]?.bonus;
      if (b && b.kind === kind) {
        v += b.value * level;
      }
    }
    return v;
  }

  techUnits(id: string): number {
    const t = TECHS[id];
    if (!t) {
      return 1;
    }
    return t.repeatable ? Math.round(t.units * Math.pow(1.5, this.techLevels.get(id) ?? 0)) : t.units;
  }

  isUnlocked(tech: string | null) {
    return tech === null || this.unlocked.has(tech);
  }

  daylight(): number {
    const phase = (this.time / LUNAR_DAY + 0.08) % 1;
    const s = Math.sin(phase * Math.PI * 2);
    return s <= 0 ? 0 : Math.pow(s, 0.45);
  }

  dayPhase(): number {
    return (this.time / LUNAR_DAY + 0.08) % 1;
  }

  sweptFraction(): number {
    return this.world.sweptCount / (MOON_TILES);
  }

  recomputeCapacity() {
    let cap = 0;
    for (const e of this.entities.values()) {
      if ((e.def.kind === 'depot' || e.def.kind === 'hq') && e.def.capacity && e.core) {
        cap += e.def.capacity;
      }
    }
    cap += this.lavaTubes * 300;
    cap *= 1 + this.bonus('storage');
    this.baseCapacity = cap;
    this.capacity.fill(cap);
  }

  space(itemIdx: number): number {
    return Math.max(0, this.capacity[itemIdx]! - this.stock[itemIdx]!);
  }

  addStock(itemIdx: number, n: number): number {
    const added = Math.min(n, this.space(itemIdx));
    this.stock[itemIdx] = this.stock[itemIdx]! + added;
    return added;
  }

  takeStock(itemIdx: number, n: number): boolean {
    if (this.stock[itemIdx]! < n) {
      return false;
    }
    this.stock[itemIdx] = this.stock[itemIdx]! - n;
    return true;
  }

  recordProd(itemIdx: number, n: number) {
    this.produced[itemIdx] = this.produced[itemIdx]! + n;
    const b = this.prodStats[this.statBucket]!;
    b[itemIdx] = b[itemIdx]! + n;
  }

  recordCons(itemIdx: number, n: number) {
    const b = this.consStats[this.statBucket]!;
    b[itemIdx] = b[itemIdx]! + n;
  }

  ratePerMin(itemIdx: number, cons = false): number {
    const arr = cons ? this.consStats : this.prodStats;
    let sum = 0;
    let count = 0;
    for (let n = 1; n <= 6; ++n) {
      const b = arr[(this.statBucket - n + STAT_BUCKETS) % STAT_BUCKETS]!;
      sum += b[itemIdx]!;
      ++count;
    }
    return (sum / (count * STAT_BUCKET)) * 60;
  }

  rateHistory(itemIdx: number, cons = false): number[] {
    const arr = cons ? this.consStats : this.prodStats;
    const out: number[] = [];
    for (let n = STAT_BUCKETS - 1; n >= 1; --n) {
      out.push((arr[(this.statBucket - n + STAT_BUCKETS) % STAT_BUCKETS]![itemIdx]! / STAT_BUCKET) * 60);
    }
    return out;
  }

  entityAt(x: number, y: number): Entity | null {
    if (x < 0 || y < 0 || x >= W || y >= H) {
      return null;
    }
    const id = this.world.occ[y * W + x]!;
    return id ? (this.entities.get(id) ?? null) : null;
  }

  spawn(def: BuildingDef, x: number, y: number, rot: number): Entity {
    const e = new Entity(this.nextId++, def, x, y, rot);
    this.entities.set(e.id, e);
    for (let yy = y; yy < y + def.h; ++yy) {
      for (let xx = x; xx < x + def.w; ++xx) {
        this.world.occ[yy * W + xx] = e.id;
      }
    }
    const terr = this.world.terrain[Math.floor(e.cy) * W + Math.floor(e.cx)]!;
    if (def.id === 'windtrap' && terr === 0) {
      e.siteBonus = 1.5;
    } else if ((def.id === 'solar_sail' || def.id === 'solar_park') && (terr === 1 || terr === 3 || terr === 5)) {
      e.siteBonus = 1.25;
    }
    if (def.kind === 'house') {
      e.residents = 2;
      e.needSat = POP_TIERS[(def.houseTier ?? 1) - 1]!.needs.map(() => 0);
    }
    if (def.kind === 'miner') {
      this.collectDeposits(e);
    }
    if (def.kind === 'machine' && def.category) {
      const options = Object.values(RECIPES).filter((r) => r.category === def.category && this.isUnlocked(r.tech));
      if (options.length === 1) {
        e.recipe = options[0]!;
      }
    }
    if (def.kind === 'mega') {
      e.stage = 0;
    }
    if (def.kind === 'tunnel') {
      const range = def.tunnelRange ?? 5;
      e.tunnelIn = true;
      for (let d = 1; d <= range; ++d) {
        const b = this.entityAt(x - DX[rot]! * d, y - DY[rot]! * d);
        if (b && b.def.kind === 'tunnel' && b.rot === rot) {
          if (b.tunnelIn && !b.pair) {
            e.tunnelIn = false;
            e.pair = b;
            b.pair = e;
          }
          break;
        }
      }
    }
    if (def.kind === 'sweeper' && !def.bots && (def.radius ?? 0) >= 60) {
      this.world.explore(e.cx, e.cy, def.radius ?? 60);
    }
    if (def.kind === 'scanner' && def.radius) {
      this.world.explore(e.cx, e.cy, def.radius);
    }
    this.topologyDirty = true;
    return e;
  }

  collectDeposits(e: Entity) {
    e.depositTiles = [];
    if (!e.def.needsDeposit) {
      return;
    }
    for (let yy = e.y; yy < e.y + e.h; ++yy) {
      for (let xx = e.x; xx < e.x + e.w; ++xx) {
        const i = yy * W + xx;
        if (this.world.deposit[i]! > 0 && this.world.depositAmt[i]! > 0) {
          e.depositTiles.push(i);
        }
      }
    }
  }

  minerOutput(e: Entity): string | null {
    if (e.def.id === 'mantle_drill') {
      return 'mantle';
    }
    const counts = new Map<number, number>();
    for (const i of e.depositTiles) {
      if (this.world.depositAmt[i]! > 0) {
        const d = this.world.deposit[i]!;
        counts.set(d, (counts.get(d) ?? 0) + 1);
      }
    }
    let best = 0;
    let bestN = 0;
    for (const [d, n] of counts) {
      if (n > bestN) {
        best = d;
        bestN = n;
      }
    }
    return best ? (DEPOSIT_ITEMS[best] ?? null) : null;
  }

  footprintDust(def: BuildingDef, x: number, y: number): boolean {
    for (let yy = y; yy < y + def.h; ++yy) {
      for (let xx = x; xx < x + def.w; ++xx) {
        if (this.world.dust[yy * W + xx]! > BUILD_DUST) {
          return false;
        }
      }
    }
    return true;
  }

  placementIssue(def: BuildingDef, x: number, y: number, ignoreCost = false): string | null {
    if (!this.isUnlocked(def.tech)) {
      return 'Noch nicht erforscht';
    }
    if (x < 0 || y < 0 || x + def.w > W || y + def.h > H) {
      return 'Außerhalb der Karte';
    }
    const needsClean = !(def.kind === 'belt' || def.kind === 'tunnel' || def.kind === 'pylon' || def.kind === 'splitter' || def.kind === 'sorter' || def.kind === 'scanner' || def.kind === 'sweeper' || (def.kind === 'pipe' && def.w === 1));
    let deposits = 0;
    for (let yy = y; yy < y + def.h; ++yy) {
      for (let xx = x; xx < x + def.w; ++xx) {
        const i = yy * W + xx;
        if (!inMoon(xx, yy)) {
          return 'Außerhalb der Mondoberfläche';
        }
        if (!this.world.explored[i]) {
          return 'Unerforschtes Gelände';
        }
        if (this.world.occ[i]) {
          const other = this.entities.get(this.world.occ[i]!);
          if (!(other && other.def.kind === 'belt' && (def.kind === 'belt') && def.w === 1)) {
            return 'Platz belegt';
          }
        }
        if (needsClean && this.world.dust[i]! > BUILD_DUST) {
          return 'Boden muss gefegt sein';
        }
        if (this.world.deposit[i]! > 0 && this.world.depositAmt[i]! > 0) {
          ++deposits;
        }
      }
    }
    if (def.needsDeposit && deposits === 0) {
      return 'Keine freigelegte Lagerstätte';
    }
    if (def.kind === 'house' && (def.houseTier ?? 1) > 1) {
      return 'Nur durch Ausbau einer Pionierkuppel erreichbar';
    }
    if (def.kind === 'mega' && this.mega) {
      return 'Nur ein Resonator möglich';
    }
    if (!ignoreCost) {
      const site = this.siteFor(def, x + def.w / 2, y + def.h / 2);
      if (site && site.length === 0) {
        return `Außerhalb des Kernlagers: Baumaterial muss in einem Außenlager im Umkreis von ${SITE_RADIUS} Feldern liegen. Baue zuerst ein Lagerdepot und beliefere es.`;
      }
      const missing = this.missingCost(def.cost, def.credits, site);
      if (missing) {
        return site ? `Außenlager: ${missing}` : missing;
      }
    }
    return null;
  }

  siteFor(def: BuildingDef, cx: number, cy: number): Entity[] | null {
    if (FREE_KINDS.has(def.kind) || this.inCore(cx, cy) || this.coreCircles.length === 0) {
      return null;
    }
    return [...this.depots].filter((d) => d.def.kind === 'depot' && !d.core && d.def.id !== 'dump' && d.def.id !== 'stasis_vault' && Math.hypot(d.cx - cx, d.cy - cy) <= SITE_RADIUS);
  }

  private siteHave(site: Entity[] | null, i: number): number {
    if (!site) {
      return this.stock[i]!;
    }
    let n = 0;
    for (const d of site) {
      n += d.store.get(i) ?? 0;
    }
    return n;
  }

  missingCost(cost: Stack[], credits: number, site: Entity[] | null = null): string | null {
    if (this.credits < credits) {
      return `Zu wenig Credits (${Math.floor(this.credits)} / ${credits})`;
    }
    for (const [id, n] of cost) {
      const have = this.siteHave(site, idx(id));
      if (have < n) {
        return `Fehlt: ${item(id).name} (${Math.floor(have)} / ${n})`;
      }
    }
    return null;
  }

  pay(cost: Stack[], credits: number, site: Entity[] | null = null) {
    this.credits -= credits;
    for (const [id, n] of cost) {
      const i = idx(id);
      this.recordCons(i, n);
      if (!site) {
        this.stock[i] = this.stock[i]! - n;
        continue;
      }
      let left = n;
      for (const d of site) {
        const have = d.store.get(i) ?? 0;
        const take = Math.min(have, left);
        d.store.set(i, have - take);
        left -= take;
        if (left <= 0) {
          break;
        }
      }
    }
  }

  refund(cost: Stack[], credits: number, factor = 1, site: Entity | null = null) {
    this.credits += credits * factor * 0.5;
    for (const [id, n] of cost) {
      const amount = Math.floor(n * factor);
      if (site && this.entities.has(site.id)) {
        site.store.set(idx(id), (site.store.get(idx(id)) ?? 0) + amount);
      } else {
        this.stock[idx(id)] = this.stock[idx(id)]! + amount;
      }
    }
  }

  place(defId: string, x: number, y: number, rot: number): Entity | null {
    const def = building(defId);
    if (def.kind === 'belt') {
      const existing = this.entityAt(x, y);
      if (existing && existing.def.kind === 'belt') {
        if (existing.def.id === def.id) {
          if (existing.rot !== rot) {
            existing.rot = rot;
            this.topologyDirty = true;
          }
          return existing;
        }
        if (this.missingCost(def.cost, def.credits)) {
          return null;
        }
        const items = existing.items;
        this.remove(existing, true);
        this.pay(def.cost, def.credits);
        const e = this.spawn(def, x, y, rot);
        e.items = items;
        return e;
      }
    }
    if (this.placementIssue(def, x, y)) {
      return null;
    }
    const site = this.siteFor(def, x + def.w / 2, y + def.h / 2);
    this.pay(def.cost, def.credits, site);
    const e = this.spawn(def, x, y, rot);
    e.builtFrom = site?.[0] ?? null;
    ++this.stats.built;
    this.effects.push({ kind: 'build', x: e.cx, y: e.cy, t: 0, dur: 0.5, r: Math.max(def.w, def.h) });
    if (def.kind === 'depot' || def.kind === 'hq') {
      this.recomputeCapacity();
    }
    if (def.kind === 'mega') {
      this.mega = e;
      this.notify('Baustelle des Selene-Resonators eröffnet. Liefert die Materialien für den ersten Bauabschnitt.', 'good', e.cx, e.cy);
    }
    return e;
  }

  remove(e: Entity, silent = false) {
    if (e.def.kind === 'hq') {
      return;
    }
    this.entities.delete(e.id);
    for (let yy = e.y; yy < e.y + e.h; ++yy) {
      for (let xx = e.x; xx < e.x + e.w; ++xx) {
        if (this.world.occ[yy * W + xx] === e.id) {
          this.world.occ[yy * W + xx] = 0;
        }
      }
    }
    if (!silent) {
      this.refund(e.def.cost, e.def.credits, 1, e.builtFrom && !e.builtFrom.core ? e.builtFrom : null);
      const giveBack = (m: Map<number, number>) => m.forEach((v, k) => this.addStock(k, v));
      giveBack(e.inBuf);
      giveBack(e.outBuf);
      e.items.forEach((it) => this.addStock(it.item, 1));
      e.modules.forEach((m) => this.addStock(idx(m), 1));
      e.store.forEach((v, k) => this.addStock(k, v));
      const botItem = BOT_ITEM[e.def.id];
      if (botItem) {
        this.addStock(idx(botItem), e.bots.length);
      }
      if (e.dustUnits > 0) {
        this.addStock(idx('dust'), Math.floor(e.dustUnits / 32));
      }
    }
    if (e.pair) {
      e.pair.pair = null;
    }
    if (e === this.mega) {
      this.mega = null;
    }
    if (e.def.kind === 'depot') {
      this.recomputeCapacity();
    }
    this.topologyDirty = true;
  }

  upgradeIssue(e: Entity): string | null {
    const def = e.def;
    if (def.kind !== 'house' || !def.upgradeTo) {
      return 'Höchste Stufe erreicht';
    }
    const next = building(def.upgradeTo);
    if (!this.isUnlocked(next.tech)) {
      return `Benötigt Forschung: ${TECHS[next.tech ?? '']?.name ?? ''}`;
    }
    if (!e.needSat.length || e.needSat.some(value => value < 0.8)) {
      return 'Alle Bedürfnisse müssen zu mindestens 80 % erfüllt sein.';
    }
    if (e.residents < (def.residents ?? 0) * 0.9) {
      return 'Mindestens 90 % der Wohnplätze müssen belegt sein.';
    }
    const tier = def.houseTier ?? 1;
    if (this.wfReq[tier]! > 0 && this.wfAvail[tier]! - e.residents < this.wfReq[tier]!) {
      return `Ausbau würde Arbeitskräfte abziehen: ${POP_TIERS[tier - 1]!.plural} werden noch gebraucht (${Math.floor(this.wfAvail[tier]! - e.residents)} von ${this.wfReq[tier]} übrig). Baue erst weitere Wohnungen dieser Stufe.`;
    }
    const site = this.siteFor(next, e.cx, e.cy);
    if (site && site.length === 0) {
      return 'Außerhalb des Kernlagers: Für den Ausbau muss ein Außenlager mit Baumaterial in der Nähe stehen.';
    }
    return this.missingCost(next.cost, next.credits, site);
  }

  upgradeHouse(e: Entity): string | null {
    const issue = this.upgradeIssue(e);
    if (issue) {
      return issue;
    }
    const tier = e.def.houseTier ?? 1;
    const next = building(e.def.upgradeTo!);
    this.pay(next.cost, next.credits, this.siteFor(next, e.cx, e.cy));
    this.wfAvail[tier] = this.wfAvail[tier]! - e.residents;
    e.def = next;
    e.needSat = POP_TIERS[(next.houseTier ?? 1) - 1]!.needs.map(() => 0.5);
    this.effects.push({ kind: 'build', x: e.cx, y: e.cy, t: 0, dur: 0.6, r: 2 });
    this.topologyDirty = true;
    return null;
  }

  houseReady(e: Entity): boolean {
    return this.upgradeIssue(e) === null;
  }

  rebuildTopology() {
    this.topologyDirty = false;
    const all = [...this.entities.values()];
    this.machines = all.filter((e) => e.def.kind === 'machine' || e.def.kind === 'miner' || e.def.kind === 'lab');
    this.sweepers = all.filter((e) => e.def.kind === 'sweeper');
    this.houses = all.filter((e) => e.def.kind === 'house');
    this.depots = all.filter((e) => e.def.kind === 'depot' || e.def.kind === 'hq');
    this.hubs = all.filter((e) => e.def.kind === 'hub');
    this.drivers = all.filter((e) => e.def.kind === 'driver');
    this.beaconList = all.filter((e) => e.def.kind === 'beacon');
    this.shields = all.filter((e) => e.def.kind === 'shield');
    this.labs = all.filter((e) => e.def.kind === 'lab');
    this.generators = all.filter((e) => e.def.kind === 'generator' || e.def.kind === 'hq' || e.def.kind === 'battery');
    this.defenses = all.filter((e) => e.def.kind === 'defense');
    this.launchpads = all.filter((e) => e.def.kind === 'launchpad');
    this.mega = all.find((e) => e.def.kind === 'mega') ?? null;

    this.rebuildCore(all);
    for (const e of all) {
      if (e.def.kind === 'tunnel' && e.tunnelIn && (!e.pair || !this.entities.has(e.pair.id))) {
        e.pair = null;
        this.linkTunnel(e);
      }
    }
    for (const e of all) {
      if (e.def.kind === 'belt') {
        e.curve = this.beltCurve(e);
      }
      if (e.beltLike) {
        e.target = this.beltTarget(e);
      }
    }
    for (const e of all) {
      e.outPorts = [];
      e.adjDepots = [];
      if (!e.beltLike && e.def.kind !== 'house' && e.def.kind !== 'pylon' && e.def.kind !== 'pipe') {
        this.computePorts(e);
      }
    }
    const belts = all.filter((e) => e.beltLike);
    const depth = new Map<number, number>();
    const visiting = new Set<number>();
    const depthOf = (e: Entity): number => {
      const known = depth.get(e.id);
      if (known !== undefined) {
        return known;
      }
      if (visiting.has(e.id)) {
        return 0;
      }
      visiting.add(e.id);
      let d = 0;
      if (e.def.kind === 'splitter' || e.def.kind === 'sorter') {
        d = 0;
        for (let r = 0; r < 4; ++r) {
          const n = this.entityAt(e.x + DX[r]!, e.y + DY[r]!);
          if (n && n.beltLike && n.def.kind === 'belt' && n.rot === r) {
            d = Math.max(d, depthOf(n) + 1);
          }
        }
      } else if (e.target && e.target.beltLike) {
        d = depthOf(e.target) + 1;
      }
      visiting.delete(e.id);
      depth.set(e.id, d);
      return d;
    };
    belts.forEach((b) => depthOf(b));
    this.beltOrder = belts.sort((a, b) => (depth.get(a.id) ?? 0) - (depth.get(b.id) ?? 0));
    rebuildPipes(this, all);
    const beacons = all.filter((e) => e.def.kind === 'beacon');
    for (const e of all) {
      e.beacons = e.def.kind === 'machine' || e.def.kind === 'miner' || e.def.kind === 'lab' ? beacons.filter((b) => Math.hypot(b.cx - e.cx, b.cy - e.cy) <= (b.def.radius ?? 6) + Math.max(e.w, e.h) / 2) : [];
    }
    const quantum = new Set(['qforge', 'qlab']);
    for (const e of all) {
      if (quantum.has(e.def.id)) {
        e.interference = all.filter((o) => o !== e && !quantum.has(o.def.id) && !o.beltLike && o.def.kind !== 'pylon' && o.def.kind !== 'house' && Math.hypot(o.cx - e.cx, o.cy - e.cy) <= 9).length;
      }
      if (e.def.id === 'fusion') {
        e.neighbors = all.filter((o) => o !== e && o.def.id === 'fusion' && o.x <= e.x + e.w && o.x + o.w >= e.x && o.y <= e.y + e.h && o.y + o.h >= e.y && !((o.x + o.w === e.x || o.x === e.x + e.w) && (o.y + o.h === e.y || o.y === e.y + e.h))).length;
      }
    }
    this.rebuildPower();
    this.rebuildCoverage();
    this.rebuildHubs();
  }

  inCore(x: number, y: number): boolean {
    return this.coreCircles.some((c) => Math.hypot(c.x - x, c.y - y) <= c.r);
  }

  rebuildCore(all: Entity[]) {
    const circles: { x: number; y: number; r: number }[] = [];
    const hq = all.find((e) => e.def.kind === 'hq');
    if (hq) {
      circles.push({ x: hq.cx, y: hq.cy, r: CORE_RADIUS_HQ });
    }
    const extenders = all.filter((e) => e.def.id === 'depot2');
    const used = new Set<number>();
    let changed = true;
    while (changed) {
      changed = false;
      for (const d of extenders) {
        if (!used.has(d.id) && circles.some((c) => Math.hypot(c.x - d.cx, c.y - d.cy) <= c.r)) {
          used.add(d.id);
          circles.push({ x: d.cx, y: d.cy, r: CORE_RADIUS_DEPOT });
          changed = true;
        }
      }
    }
    this.coreCircles = circles;
    for (const e of all) {
      const wasCore = e.core;
      e.core = e.def.kind === 'hq' || circles.some((c) => Math.hypot(c.x - e.cx, c.y - e.cy) <= c.r);
      if (e.def.kind === 'depot' && wasCore !== e.core) {
        if (e.core) {
          e.store.forEach((n, k) => this.addStock(k, n));
          e.store.clear();
        }
      }
    }
    this.recomputeCapacity();
  }

  linkTunnel(entrance: Entity) {
    const range = entrance.def.tunnelRange ?? 5;
    for (let d = 1; d <= range; ++d) {
      const x = entrance.x + DX[entrance.rot]! * d;
      const y = entrance.y + DY[entrance.rot]! * d;
      const e = this.entityAt(x, y);
      if (e && e.def.kind === 'tunnel' && e.rot === entrance.rot && !e.tunnelIn) {
        if (e.pair && e.pair !== entrance && this.entities.has(e.pair.id)) {
          return;
        }
        entrance.pair = e;
        e.pair = entrance;
        return;
      }
      if (e && e.def.kind === 'tunnel' && e.rot === entrance.rot && e.tunnelIn) {
        return;
      }
    }
  }

  beltTarget(e: Entity): Entity | null {
    if (e.def.kind === 'tunnel' && e.tunnelIn) {
      return e.pair;
    }
    if (e.def.kind === 'splitter' || e.def.kind === 'sorter') {
      return null;
    }
    const t = this.entityAt(e.x + DX[e.rot]!, e.y + DY[e.rot]!);
    if (!t) {
      return null;
    }
    if (!t.beltLike && e.curve !== 0) {
      return null;
    }
    if (t.beltLike) {
      if (t.def.kind === 'belt' && t.rot === (e.rot + 2) % 4) {
        return null;
      }
      if (t.def.kind === 'tunnel' && (!t.tunnelIn || t.rot !== e.rot)) {
        return null;
      }
      return t;
    }
    return t;
  }

  beltCurve(e: Pick<Entity, 'x' | 'y' | 'rot'>, previous?: Pick<Entity, 'x' | 'y' | 'rot'>): number {
    const feeds = (side: number) => {
      const x = e.x + DX[side]!;
      const y = e.y + DY[side]!;
      const inward = (side + 2) % 4;
      if (previous && previous.x === x && previous.y === y) {
        return previous.rot === inward;
      }
      const neighbor = this.entityAt(x, y);
      return neighbor?.rot === inward && (neighbor.def.kind === 'belt' || (neighbor.def.kind === 'tunnel' && !neighbor.tunnelIn && inward === e.rot));
    };
    if (feeds((e.rot + 2) % 4)) {
      return 0;
    }
    const fromL = feeds((e.rot + 3) % 4);
    const fromR = feeds((e.rot + 1) % 4);
    if (fromL && !fromR) {
      return -1;
    }
    if (fromR && !fromL) {
      return 1;
    }
    return 0;
  }

  computePorts(e: Entity) {
    const seen = new Set<number>();
    const consider = (x: number, y: number, outward: number) => {
      const n = this.entityAt(x, y);
      if (!n || seen.has(n.id)) {
        return;
      }
      if (n.rot === outward && ((n.def.kind === 'belt' && n.curve === 0) || (n.def.kind === 'tunnel' && n.tunnelIn))) {
        seen.add(n.id);
        e.outPorts.push(n);
      } else if ((n.def.kind === 'depot' || n.def.kind === 'hq') && e.def.kind !== 'depot' && e.def.kind !== 'hq') {
        seen.add(n.id);
        e.adjDepots.push(n);
      }
    };
    for (let xx = e.x; xx < e.x + e.w; ++xx) {
      consider(xx, e.y - 1, 3);
      consider(xx, e.y + e.h, 1);
    }
    for (let yy = e.y; yy < e.y + e.h; ++yy) {
      consider(e.x - 1, yy, 2);
      consider(e.x + e.w, yy, 0);
    }
  }

  rebuildPower() {
    const nodes = [...this.entities.values()].filter((e) => e.def.kind === 'pylon' || e.def.kind === 'hq');
    const parent = new Map<number, number>();
    const find = (a: number): number => {
      let r = a;
      while (parent.get(r) !== r) {
        r = parent.get(r)!;
      }
      parent.set(a, r);
      return r;
    };
    nodes.forEach((n) => parent.set(n.id, n.id));
    const edges: [Entity, Entity][] = [];
    const reach = (e: Entity) => (e.def.kind === 'hq' ? 10 : (e.def.capacity ?? 8));
    for (let a = 0; a < nodes.length; ++a) {
      for (let b = a + 1; b < nodes.length; ++b) {
        const na = nodes[a]!;
        const nb = nodes[b]!;
        const d = Math.hypot(na.cx - nb.cx, na.cy - nb.cy);
        if (d <= Math.min(reach(na), reach(nb)) + 0.01) {
          parent.set(find(na.id), find(nb.id));
          edges.push([na, nb]);
        }
      }
    }
    const nets = new Map<number, PowerNet>();
    for (const n of nodes) {
      const root = find(n.id);
      let net = nets.get(root);
      if (!net) {
        net = { id: root, nodes: [], members: [], gen: 0, genCap: 0, demand: 0, sat: 1, charge: 0, capacity: 0 };
        nets.set(root, net);
      }
      net.nodes.push(n);
    }
    for (const net of this.nets) {
      if (net.capacity <= 0) {
        continue;
      }
      for (const m of net.members) {
        if (m.def.kind === 'battery') {
          m.charge = (net.charge * (m.def.capacity ?? 0)) / net.capacity;
        }
      }
    }
    const oldCharge = new Map<number, number>();
    for (const e of this.entities.values()) {
      if (e.def.kind === 'battery' || e.def.kind === 'hq') {
        oldCharge.set(e.id, e.charge);
      }
      e.netId = -1;
    }
    for (const net of nets.values()) {
      for (const n of net.nodes) {
        n.netId = net.id;
        const r = n.def.radius ?? 3;
        const x0 = Math.max(0, Math.floor(n.x - r));
        const y0 = Math.max(0, Math.floor(n.y - r));
        const x1 = Math.min(W - 1, n.x + n.w - 1 + r);
        const y1 = Math.min(H - 1, n.y + n.h - 1 + r);
        for (let y = y0; y <= y1; ++y) {
          for (let x = x0; x <= x1; ++x) {
            const id = this.world.occ[y * W + x]!;
            if (!id) {
              continue;
            }
            const e = this.entities.get(id);
            if (e && e.netId === -1 && e.def.kind !== 'pylon') {
              e.netId = net.id;
            }
          }
        }
      }
    }
    for (const e of this.entities.values()) {
      if (e.netId >= 0 && e.def.kind !== 'pylon') {
        nets.get(e.netId)?.members.push(e);
      }
    }
    for (const net of nets.values()) {
      for (const m of net.members) {
        if (m.def.kind === 'battery') {
          net.capacity += m.def.capacity ?? 0;
          net.charge += oldCharge.get(m.id) ?? 0;
        }
      }
    }
    this.nets = [...nets.values()];
    this.powerEdges = edges;
  }

  rebuildCoverage() {
    const supplies = [...this.entities.values()].filter((e) => e.def.kind === 'supply');
    const services = [...this.entities.values()].filter((e) => e.def.kind === 'service');
    const localDepots = [...this.entities.values()].filter((e) => e.def.kind === 'depot' && !e.core && e.def.id !== 'dump' && e.def.id !== 'stasis_vault');
    for (const s of supplies) {
      if (this.inCore(s.cx, s.cy)) {
        s.supplySource = -1;
      } else {
        const local = localDepots.filter((d) => Math.hypot(d.cx - s.cx, d.cy - s.cy) <= (s.def.radius ?? 0)).sort((a, b) => Math.hypot(a.cx - s.cx, a.cy - s.cy) - Math.hypot(b.cx - s.cx, b.cy - s.cy))[0];
        s.supplySource = local ? local.id : -2;
      }
    }
    for (const h of this.houses) {
      const sources = supplies.filter((s) => s.supplySource !== -2 && Math.hypot(s.cx - h.cx, s.cy - h.cy) <= (s.def.radius ?? 0));
      h.supplySource = sources.some((s) => s.supplySource === -1) ? -1 : (sources[0]?.supplySource ?? -2);
      h.covered = h.supplySource !== -2;
      h.services.clear();
      for (const s of services) {
        if (Math.hypot(s.cx - h.cx, s.cy - h.cy) <= (s.def.radius ?? 0)) {
          h.services.add(s.def.id);
        }
      }
    }
  }

  hubTargets = new Map<number, Entity[]>();

  rebuildHubs() {
    this.hubTargets.clear();
    for (const hub of this.hubs) {
      const r = hub.def.radius ?? 14;
      this.hubTargets.set(hub.id, this.machines.filter((m) => Math.hypot(m.cx - hub.cx, m.cy - hub.cy) <= r));
    }
  }

  serviceActive(id: string, h: Entity): boolean {
    if (!h.services.has(id)) {
      return false;
    }
    return true;
  }

  techAvailable(id: string): boolean {
    const t = TECHS[id];
    return !!t && !this.unlocked.has(id) && t.prereqs.every((p) => this.unlocked.has(p));
  }

  techDone(id: string): boolean {
    return this.unlocked.has(id);
  }

  queueResearch(id: string, priority = false) {
    if (!TECHS[id] || this.unlocked.has(id)) {
      return;
    }
    const path: string[] = [];
    const visit = (t: string) => {
      if (this.unlocked.has(t) || path.includes(t)) {
        return;
      }
      TECHS[t]?.prereqs.forEach(visit);
      path.push(t);
    };
    visit(id);
    this.researchQueue = [...new Set(priority ? [...path, ...this.researchQueue] : [...this.researchQueue, ...path])];
    this.researchCurrent = this.researchQueue[0] ?? null;
  }

  removeResearch(id: string) {
    const kept = new Set(this.unlocked);
    this.researchQueue = this.researchQueue.filter(project => {
      if (project === id || !TECHS[project].prereqs.every(p => kept.has(p))) {
        return false;
      }
      kept.add(project);
      return true;
    });
    this.researchCurrent = this.researchQueue[0] ?? null;
  }

  completeResearch(id: string) {
    const t = TECHS[id];
    this.researchProgress.delete(id);
    if (t?.repeatable) {
      const level = (this.techLevels.get(id) ?? 0) + 1;
      this.techLevels.set(id, level);
      this.notify(`Forschung abgeschlossen: ${t.name} Stufe ${level}`, 'good');
      this.researchQueue = this.researchQueue.filter((q) => q !== id);
      this.researchCurrent = this.researchQueue.find((q) => this.techAvailable(q)) ?? null;
      return;
    }
    this.unlocked.add(id);
    this.notify(`Forschung abgeschlossen: ${t?.name ?? id}`, 'good');
    this.researchQueue = this.researchQueue.filter((q) => q !== id);
    this.researchCurrent = this.researchQueue.find((q) => this.techAvailable(q)) ?? null;
    if (t?.bonus?.kind === 'storage') {
      this.recomputeCapacity();
    }
    for (const e of this.machines) {
      if (!e.recipe && e.def.category) {
        const options = Object.values(RECIPES).filter((r) => r.category === e.def.category && this.isUnlocked(r.tech));
        if (options.length === 1) {
          e.recipe = options[0]!;
        }
      }
    }
  }

  allTechsDone(): boolean {
    return TECH_LIST.every((t) => this.unlocked.has(t.id));
  }

  frame(realDt: number, step: (g: Game, dt: number) => void) {
    if (this.paused) {
      return;
    }
    const dt = 1 / 60;
    this.accum += Math.min(1, realDt) * this.speed;
    let steps = 0;
    const maxSteps = Math.max(90, this.speed * 70);
    while (this.accum >= dt && steps < maxSteps) {
      if (this.topologyDirty) {
        this.rebuildTopology();
      }
      step(this, dt);
      this.time += dt;
      this.accum -= dt;
      ++steps;
      this.secondAcc += dt;
      if (this.secondAcc >= STAT_BUCKET) {
        this.secondAcc -= STAT_BUCKET;
        this.statBucket = (this.statBucket + 1) % STAT_BUCKETS;
        this.prodStats[this.statBucket]!.fill(0);
        this.consStats[this.statBucket]!.fill(0);
        this.sweptHistory.push(this.sweptFraction());
        if (this.sweptHistory.length > 360) {
          this.sweptHistory.shift();
        }
      }
    }
    if (steps >= maxSteps) {
      this.accum = 0;
    }
  }

  consumeDirty(): Dirty | null {
    const d = this.world.dirty;
    this.world.dirty = null;
    return d;
  }

  bestRecipeFor(e: Entity) {
    return e.recipe;
  }

  defs() {
    return BUILDINGS;
  }
}
