import { DX, DY, type Entity } from '../sim/entity';
import type { Game } from '../sim/game';
import { W } from '../sim/world';

const pathLength = (e: Entity) => e.curve ? Math.PI / 4 : 1;

export const beltItemSize = (game: Game, e: Entity, n: number) => {
  const pos = e.items[n]!.pos;
  const length = pathLength(e);
  let size = 0.68;
  const ahead = e.items[n - 1];
  const behind = e.items[n + 1];
  if (ahead) {
    size = Math.min(size, (ahead.pos - pos) * length);
  } else if (e.target?.items.length && !e.tunnelIn) {
    const next = e.target;
    const nextPos = next.def.kind === 'splitter' || next.def.kind === 'sorter' ? 0.5 : next.items[next.items.length - 1]!.pos;
    size = Math.min(size, (1 - pos) * length + nextPos * pathLength(next));
  }
  if (behind) {
    size = Math.min(size, (pos - behind.pos) * length);
  } else if (pos * length < size) {
    const from = (e.rot + (e.curve || 2) + 4) % 4;
    const prev = game.entityAt(e.x + DX[from]!, e.y + DY[from]!);
    if (prev?.target === e && prev.items.length) {
      size = Math.min(size, pos * length + (1 - prev.items[0]!.pos) * pathLength(prev));
    }
  }
  return Math.max(0.19, size);
};

export const visibleEntities = (game: Game, x0: number, y0: number, x1: number, y1: number) => {
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  const out: Entity[] = [];
  if (area > Math.max(90000, game.entities.size)) {
    for (const e of game.entities.values()) {
      if (e.x + e.w > x0 && e.y + e.h > y0 && e.x <= x1 && e.y <= y1) {
        out.push(e);
      }
    }
    return out;
  }
  const occ = game.world.occ;
  for (let y = y0; y <= y1; ++y) {
    for (let x = x0; x <= x1; ++x) {
      const i = y * W + x;
      const id = occ[i];
      if (!id || (x > x0 && occ[i - 1] === id) || (y > y0 && occ[i - W] === id)) {
        continue;
      }
      const e = game.entities.get(id);
      if (e) {
        out.push(e);
      }
    }
  }
  return out;
};
