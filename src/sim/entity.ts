import type { BuildingDef, RecipeDef } from '../data/types';

export const DX = [1, 0, -1, 0] as const;
export const DY = [0, 1, 0, -1] as const;
export const SPACING = 0.25;
export const MAX_BELT_ITEMS = 4;

export interface BeltItem {
  item: number;
  pos: number;
}

export const BotState = { Idle: 0, Going: 1, Sweeping: 2, Returning: 3, Unloading: 4 } as const;

export interface Bot {
  x: number;
  y: number;
  tx: number;
  ty: number;
  state: number;
  carry: number;
  phase: number;
  acc: number;
}

export class Entity {
  readonly id: number;
  def: BuildingDef;
  readonly x: number;
  readonly y: number;
  rot: number;

  netId = -1;
  power = 0;
  active = false;
  damaged = false;
  paused = false;
  prod = 0;
  status = '';

  items: BeltItem[] = [];
  target: Entity | null = null;
  pair: Entity | null = null;
  tunnelIn = false;
  rr = 0;
  filter = -1;
  order = 0;
  curve = 0;

  recipe: RecipeDef | null = null;
  progress = 0;
  crafting = false;
  labProject: string | null = null;
  inBuf = new Map<number, number>();
  outBuf = new Map<number, number>();
  outPorts: Entity[] = [];
  adjDepots: Entity[] = [];
  outAcc = 0;
  workTime = 0;
  totalCrafted = 0;

  bots: Bot[] = [];
  scanIdx = 0;
  sweepRemainder = 0;
  scanCooldown = 0;
  dustUnits = 0;
  depositTiles: number[] = [];
  depositIdx = 0;
  focus = -1;
  modules: string[] = [];
  prodAcc = 0;
  channel = 1;
  sender = true;
  launchAcc = 0;
  interference = 0;
  core = true;
  store = new Map<number, number>();
  supplySource = -2;
  builtFrom: Entity | null = null;
  beacons: Entity[] = [];
  cleared = false;
  siteBonus = 1;
  passSwept = 0;
  fluidAmt = 0;
  fluidType = -1;
  netId2 = -1;
  pipeNets: import('./fluids').PipeNet[] = [];
  neighbors = 0;
  minerItem: number = -1;

  residents = 0;
  needSat: number[] = [];
  happiness = 0;
  covered = false;
  services = new Set<string>();
  growAcc = 0;

  fuelTime = 0;
  charge = 0;

  stage = 0;
  delivered = new Map<number, number>();
  resonatorRadius = 0;

  constructor(id: number, def: BuildingDef, x: number, y: number, rot: number) {
    this.id = id;
    this.def = def;
    this.x = x;
    this.y = y;
    this.rot = rot;
  }

  get w() {
    return this.def.w;
  }

  get h() {
    return this.def.h;
  }

  get cx() {
    return this.x + this.def.w / 2;
  }

  get cy() {
    return this.y + this.def.h / 2;
  }

  get beltLike() {
    const k = this.def.kind;
    return k === 'belt' || k === 'tunnel' || k === 'splitter' || k === 'sorter';
  }

  contains(x: number, y: number) {
    return x >= this.x && y >= this.y && x < this.x + this.def.w && y < this.y + this.def.h;
  }

  bufCount(buf: Map<number, number>) {
    let n = 0;
    for (const v of buf.values()) {
      n += v;
    }
    return n;
  }
}
