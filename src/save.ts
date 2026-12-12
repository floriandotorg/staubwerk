import { BUILDINGS } from './data/buildings';
import { RECIPES } from './data/recipes';
import { BotState } from './sim/entity';
import { Game } from './sim/game';
import { generatePois } from './sim/pois';
import { H, W, generateWorld, inMoon } from './sim/world';

const DB = 'staubwerk';
const STORE = 'saves';
const VERSION = 1;

interface SavedEntity {
  def: string;
  x: number;
  y: number;
  rot: number;
  recipe: string | null;
  filter: number;
  tunnelIn: boolean;
  inBuf: [number, number][];
  outBuf: [number, number][];
  items: [number, number][];
  residents: number;
  needSat: number[];
  stage: number;
  delivered: [number, number][];
  bots: number;
  dustUnits: number;
  fuelTime: number;
  charge: number;
  damaged: boolean;
  paused: boolean;
  resonatorRadius: number;
  progress: number;
  crafting: boolean;
  labProject?: string | null;
  totalCrafted: number;
  modules?: string[];
  channel?: number;
  sender?: boolean;
  prodAcc?: number;
  store?: [number, number][];
}

export interface SaveData {
  version: number;
  savedAt: number;
  seed: number;
  time: number;
  credits: number;
  stock: number[];
  produced: number[];
  unlocked: string[];
  researchCurrent: string | null;
  researchProgress: [string, number][];
  researchQueue: string[];
  dust: Uint8Array;
  explored: Uint8Array;
  deposit: Uint8Array;
  depositAmt: Uint16Array;
  entities: SavedEntity[];
  missionIndex: number;
  contracts: Game['contracts'];
  nextMeteorShower: number;
  nextContract: number;
  stats: Game['stats'];
  totalDustCollected: number;
  sweptHistory: number[];
  victory: boolean;
  needSat: number[][];
  speed: number;
  camX: number;
  camY: number;
  zoom: number;
  pois?: Game['pois'];
  poisClaimed?: number;
  lavaTubes?: number;
  poiSeen?: string[];
  redustedTotal?: number;
  techLevels?: [string, number][];
  prices?: number[];
}

const openDb = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export const serialize = (g: Game, cam: { camX: number; camY: number; zoom: number }): SaveData => {
  for (const net of g.nets) {
    for (const m of net.members) {
      if (m.def.kind === 'battery' && net.capacity > 0) {
        m.charge = (net.charge * (m.def.capacity ?? 0)) / net.capacity;
      }
    }
  }
  return {
    version: VERSION,
    savedAt: Date.now(),
    seed: g.world.seed,
    time: g.time,
    credits: g.credits,
    stock: [...g.stock],
    produced: [...g.produced],
    unlocked: [...g.unlocked],
    researchCurrent: g.researchCurrent,
    researchProgress: [...g.researchProgress.entries()],
    researchQueue: g.researchQueue,
    dust: g.world.dust.slice(),
    explored: g.world.explored.slice(),
    deposit: g.world.deposit.slice(),
    depositAmt: g.world.depositAmt.slice(),
    entities: [...g.entities.values()].map((e) => ({
      def: e.def.id,
      x: e.x,
      y: e.y,
      rot: e.rot,
      recipe: e.recipe?.id ?? null,
      filter: e.filter,
      tunnelIn: e.tunnelIn,
      inBuf: [...e.inBuf.entries()],
      outBuf: [...e.outBuf.entries()],
      items: e.items.map((i) => [i.item, i.pos]),
      residents: e.residents,
      needSat: e.needSat,
      stage: e.stage,
      delivered: [...e.delivered.entries()],
      bots: e.bots.length,
      dustUnits: e.dustUnits + e.bots.reduce((a, b) => a + b.carry, 0),
      fuelTime: e.fuelTime,
      charge: e.charge,
      damaged: e.damaged,
      paused: e.paused,
      resonatorRadius: e.resonatorRadius,
      progress: e.progress,
      crafting: e.crafting,
      labProject: e.labProject,
      totalCrafted: e.totalCrafted,
      modules: e.modules,
      channel: e.channel,
      sender: e.sender,
      prodAcc: e.prodAcc,
      store: [...e.store.entries()],
    })),
    missionIndex: g.missionIndex,
    contracts: g.contracts,
    nextMeteorShower: g.nextMeteorShower,
    nextContract: g.nextContract,
    stats: g.stats,
    totalDustCollected: g.totalDustCollected,
    sweptHistory: g.sweptHistory,
    victory: g.victory,
    needSat: g.needSat,
    speed: g.speed,
    camX: cam.camX,
    camY: cam.camY,
    zoom: cam.zoom,
    pois: g.pois,
    poisClaimed: g.poisClaimed,
    lavaTubes: g.lavaTubes,
    poiSeen: [...g.poiSeen],
    redustedTotal: g.redustedTotal,
    techLevels: [...g.techLevels.entries()],
    prices: [...g.priceFactor],
  };
};

export const writeSave = async (slot: string, data: SaveData) => {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(data, slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
};

export const readSave = async (slot: string): Promise<SaveData | null> => {
  const db = await openDb();
  const data = await new Promise<unknown>((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(slot);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  db.close();
  if (!data || typeof data !== 'object' || (data as { version?: number }).version !== VERSION) {
    return null;
  }
  return data as SaveData;
};

export const deserialize = async (data: SaveData, progress: (p: number, label: string) => Promise<void>): Promise<Game> => {
  const world = await generateWorld(data.seed, (p, l) => progress(p * 0.9, l));
  world.dust.set(data.dust);
  world.explored.set(data.explored);
  world.deposit.set(data.deposit);
  world.depositAmt.set(data.depositAmt);
  let swept = 0;
  let explored = 0;
  for (let i = 0; i < W * H; ++i) {
    if (!inMoon(i % W, Math.floor(i / W))) {
      continue;
    }
    if (world.dust[i] === 0) {
      ++swept;
    }
    if (world.explored[i]) {
      ++explored;
    }
  }
  world.sweptCount = swept;
  world.exploredCount = explored;
  world.paintAll();
  await progress(0.95, 'Kolonie wiederherstellen');
  const g = new Game(world);
  g.time = data.time;
  g.credits = data.credits;
  g.stock.set(data.stock);
  g.produced.set(data.produced);
  data.unlocked.forEach((u) => g.unlocked.add(u));
  g.researchCurrent = data.researchCurrent;
  g.researchProgress = new Map(data.researchProgress);
  g.researchQueue = data.researchQueue;
  for (const s of data.entities) {
    const def = BUILDINGS[s.def];
    if (!def) {
      continue;
    }
    const e = g.spawn(def, s.x, s.y, s.rot);
    e.recipe = s.recipe ? (RECIPES[s.recipe] ?? null) : e.recipe;
    e.filter = s.filter;
    e.tunnelIn = s.tunnelIn;
    e.inBuf = new Map(s.inBuf);
    e.outBuf = new Map(s.outBuf);
    e.items = s.items.map(([item, pos]) => ({ item, pos }));
    e.residents = s.residents;
    if (s.needSat.length) {
      e.needSat = s.needSat;
    }
    e.stage = s.stage;
    e.delivered = new Map(s.delivered);
    for (let n = 0; n < s.bots; ++n) {
      e.bots.push({ x: e.cx, y: e.cy, tx: -1, ty: -1, state: BotState.Idle, carry: 0, phase: Math.random() * 6.28, acc: 0 });
    }
    e.dustUnits = s.dustUnits;
    e.fuelTime = s.fuelTime;
    e.charge = s.charge;
    e.damaged = s.damaged;
    e.paused = s.paused;
    e.resonatorRadius = s.resonatorRadius;
    e.progress = s.progress;
    e.crafting = s.crafting;
    e.labProject = e.def.kind === 'lab' && e.crafting ? s.labProject ?? g.researchCurrent : null;
    e.totalCrafted = s.totalCrafted;
    e.modules = s.modules ?? [];
    e.channel = s.channel ?? 1;
    e.sender = s.sender ?? true;
    e.prodAcc = s.prodAcc ?? 0;
    e.store = new Map(s.store ?? []);
  }
  for (const e of g.entities.values()) {
    if (e.def.kind === 'tunnel') {
      e.pair = null;
    }
  }
  g.missionIndex = data.missionIndex;
  g.contracts = data.contracts;
  g.nextMeteorShower = data.nextMeteorShower;
  g.nextContract = data.nextContract;
  g.stats = data.stats;
  g.totalDustCollected = data.totalDustCollected;
  g.sweptHistory = data.sweptHistory;
  g.victory = data.victory;
  g.needSat = data.needSat;
  g.speed = data.speed || 1;
  g.pois = data.pois ?? generatePois(data.seed, world.startX, world.startY);
  g.poisClaimed = data.poisClaimed ?? 0;
  g.lavaTubes = data.lavaTubes ?? 0;
  g.poiSeen = new Set(data.poiSeen ?? []);
  g.redustedTotal = data.redustedTotal ?? 0;
  g.techLevels = new Map(data.techLevels ?? []);
  if (data.prices) {
    g.priceFactor.set(data.prices);
  }
  g.recomputeCapacity();
  g.rebuildTopology();
  for (const net of g.nets) {
    net.charge = Math.min(net.capacity, net.members.reduce((a, m) => a + (m.def.kind === 'battery' ? m.charge : 0), 0));
  }
  return g;
};
