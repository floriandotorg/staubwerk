import { ITEM_INDEX } from '../data/items';
import { DX, DY, type Entity } from './entity';
import type { Game } from './game';

export const FLUID_IDS = ['oxygen', 'water', 'hydrogen', 'volatiles', 'nitrogen', 'helium_mix', 'sulfuric_acid', 'liquid_helium', 'deuterium', 'helium3', 'wastewater'];
export const FLUIDS = new Set(FLUID_IDS.map((id) => ITEM_INDEX[id]!));
export const isFluid = (item: number) => FLUIDS.has(item);

export interface PipeNet {
  id: number;
  fluid: number;
  amount: number;
  capacity: number;
  pipes: Entity[];
}

const isPipe = (e: Entity | null | undefined): e is Entity => !!e && e.def.kind === 'pipe';

export const rebuildPipes = (g: Game, all: Entity[]) => {
  const pipes = all.filter((e) => e.def.kind === 'pipe');
  for (const net of g.pipeNets) {
    if (net.pipes.length === 0) {
      continue;
    }
    for (const p of net.pipes) {
      const share = (p.def.capacity ?? 20) / Math.max(1, net.capacity);
      p.fluidAmt = net.amount * share;
      p.fluidType = net.amount > 0.01 ? net.fluid : -1;
    }
  }
  for (const p of pipes) {
    p.pair = null;
  }
  for (const p of pipes) {
    if (p.def.id !== 'pipe_ug' || p.pair) {
      continue;
    }
    const range = p.def.tunnelRange ?? 10;
    for (let d = 1; d <= range; ++d) {
      const o = g.entityAt(p.x + DX[p.rot]! * d, p.y + DY[p.rot]! * d);
      if (o && o.def.id === 'pipe_ug' && !o.pair && (o.rot === p.rot || (o.rot + 2) % 4 === p.rot)) {
        p.pair = o;
        o.pair = p;
        break;
      }
    }
  }
  const netOf = new Map<number, PipeNet>();
  const nets: PipeNet[] = [];
  for (const start of pipes) {
    if (netOf.has(start.id)) {
      continue;
    }
    const net: PipeNet = { id: nets.length, fluid: -1, amount: 0, capacity: 0, pipes: [] };
    nets.push(net);
    const queue = [start];
    netOf.set(start.id, net);
    while (queue.length) {
      const e = queue.pop()!;
      net.pipes.push(e);
      const neighbors: Entity[] = [];
      for (let xx = e.x - 1; xx <= e.x + e.w; ++xx) {
        for (let yy = e.y - 1; yy <= e.y + e.h; ++yy) {
          const edge = (xx === e.x - 1 || xx === e.x + e.w) !== (yy === e.y - 1 || yy === e.y + e.h);
          if (!edge) {
            continue;
          }
          const n = g.entityAt(xx, yy);
          if (isPipe(n)) {
            neighbors.push(n);
          }
        }
      }
      if (e.pair) {
        neighbors.push(e.pair);
      }
      for (const n of neighbors) {
        if (!netOf.has(n.id)) {
          netOf.set(n.id, net);
          queue.push(n);
        }
      }
    }
  }
  for (const net of nets) {
    const byType = new Map<number, number>();
    for (const p of net.pipes) {
      net.capacity += p.def.capacity ?? 20;
      if (p.fluidType >= 0 && p.fluidAmt > 0) {
        byType.set(p.fluidType, (byType.get(p.fluidType) ?? 0) + p.fluidAmt);
      }
      p.netId2 = net.id;
    }
    let best = -1;
    let bestAmt = 0;
    for (const [t, a] of byType) {
      if (a > bestAmt) {
        best = t;
        bestAmt = a;
      }
    }
    net.fluid = best;
    net.amount = Math.min(net.capacity, bestAmt);
  }
  g.pipeNets = nets;
  for (const e of all) {
    e.pipeNets = [];
    if (e.def.kind === 'pipe' || e.beltLike) {
      continue;
    }
    const seen = new Set<number>();
    for (let xx = e.x - 1; xx <= e.x + e.w; ++xx) {
      for (let yy = e.y - 1; yy <= e.y + e.h; ++yy) {
        const edge = (xx === e.x - 1 || xx === e.x + e.w) !== (yy === e.y - 1 || yy === e.y + e.h);
        if (!edge) {
          continue;
        }
        const n = g.entityAt(xx, yy);
        if (isPipe(n)) {
          const net = netOf.get(n.id);
          if (net && !seen.has(net.id)) {
            seen.add(net.id);
            e.pipeNets.push(net);
          }
        }
      }
    }
  }
};

export const pushFluid = (net: PipeNet, item: number, n: number): number => {
  if (net.fluid !== -1 && net.fluid !== item) {
    return 0;
  }
  const moved = Math.min(n, net.capacity - net.amount);
  if (moved <= 0) {
    return 0;
  }
  net.fluid = item;
  net.amount += moved;
  return moved;
};

export const pullFluid = (net: PipeNet, item: number, n: number): number => {
  if (net.fluid !== item) {
    return 0;
  }
  const moved = Math.min(n, net.amount);
  net.amount -= moved;
  if (net.amount < 0.001) {
    net.amount = 0;
    net.fluid = -1;
  }
  return moved;
};
