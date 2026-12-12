import { createSimplex, fbm, mulberry32 } from './noise';

export const W = 2048;
export const H = 2048;
export const REVEAL_DUST = 64;
export const BUILD_DUST = 64;
export const DUST_PER_ITEM = 32;
export const MOON_R = 1024;
export const inMoon = (x: number, y: number) => {
  const dx = x + 0.5 - W / 2;
  const dy = y + 0.5 - H / 2;
  return dx * dx + dy * dy <= MOON_R * MOON_R;
};
export const MOON_TILES = (() => {
  let n = 0;
  for (let y = 0; y < H; ++y) {
    for (let x = 0; x < W; ++x) {
      if (inMoon(x, y)) {
        ++n;
      }
    }
  }
  return n;
})();

export const T = { Mare: 0, Highland: 1, Floor: 2, Rim: 3, Polar: 4, Peak: 5 } as const;

export const DEPOSIT_ITEMS = ['', 'ilmenite', 'anorthosite', 'olivine', 'kreep', 'troilite', 'meteoric_iron', 'ice'] as const;
export const DEPOSIT_COLORS: [number, number, number][] = [
  [0, 0, 0], [40, 52, 78], [236, 230, 212], [110, 150, 50], [214, 110, 40], [200, 170, 60], [150, 155, 170], [150, 215, 255],
];
export const TERRAIN_NAMES = ['Mare', 'Hochland', 'Kraterboden', 'Kraterwall', 'Polarkrater', 'Zentralberg'];

const CLEAN: [number, number, number][] = [
  [82, 84, 90], [130, 127, 121], [104, 103, 100], [140, 137, 130], [62, 68, 82], [148, 144, 136],
];
const DUSTCOL: [number, number, number] = [204, 196, 182];

export interface Dirty {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export class World {
  readonly seed: number;
  readonly terrain = new Uint8Array(W * H);
  readonly shade = new Uint8Array(W * H);
  readonly dust = new Uint8Array(W * H);
  readonly deposit = new Uint8Array(W * H);
  readonly depositAmt = new Uint16Array(W * H);
  readonly explored = new Uint8Array(W * H);
  readonly occ = new Int32Array(W * H);
  readonly pixels = new Uint8ClampedArray(W * H * 4);
  readonly dustPixels = new Uint8ClampedArray(W * H * 4);
  readonly startX: number;
  readonly startY: number;
  sweptCount = 0;
  exploredCount = 0;
  dirty: Dirty | null = null;
  fullRedraw = true;

  constructor(seed: number, startX: number, startY: number) {
    this.seed = seed;
    this.startX = startX;
    this.startY = startY;
  }

  idx(x: number, y: number) {
    return y * W + x;
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < W && y < H;
  }

  markDirty(x: number, y: number) {
    const d = this.dirty;
    if (!d) {
      this.dirty = { x0: x, y0: y, x1: x, y1: y };
      return;
    }
    if (x < d.x0) {
      d.x0 = x;
    }
    if (y < d.y0) {
      d.y0 = y;
    }
    if (x > d.x1) {
      d.x1 = x;
    }
    if (y > d.y1) {
      d.y1 = y;
    }
  }

  remainingDust() {
    let mapped = 0;
    let hidden = 0;
    let target = -1;
    for (let n = 0; n < this.dust.length; ++n) {
      if (!this.dust[n]) {
        continue;
      }
      if (this.explored[n]) {
        ++mapped;
        if (target < 0) {
          target = n;
        }
      } else {
        ++hidden;
      }
    }
    return { mapped, hidden, target };
  }

  depositVisible(i: number) {
    return this.deposit[i]! > 0 && this.explored[i]! > 0 && this.dust[i]! < REVEAL_DUST && this.depositAmt[i]! > 0;
  }

  sweep(x: number, y: number, amount: number): number {
    if (!inMoon(x, y)) {
      return 0;
    }
    const i = y * W + x;
    const d = this.dust[i]!;
    const amt = Math.floor(amount);
    if (d === 0 || amt <= 0) {
      return 0;
    }
    const taken = Math.min(d, amt);
    const next = d - taken;
    this.dust[i] = next;
    if (next === 0) {
      ++this.sweptCount;
    }
    this.paint(i);
    this.markDirty(x, y);
    return taken;
  }

  addDust(x: number, y: number, amount: number) {
    if (!inMoon(x, y)) {
      return;
    }
    const i = y * W + x;
    const d = this.dust[i]!;
    const next = Math.min(255, d + amount);
    if (d === 0 && next > 0) {
      --this.sweptCount;
    }
    this.dust[i] = next;
    this.paint(i);
    this.markDirty(x, y);
  }

  explore(cx: number, cy: number, r: number) {
    const r2 = r * r;
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(W - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(H - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; ++y) {
      for (let x = x0; x <= x1; ++x) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r2) {
          continue;
        }
        const i = y * W + x;
        if (this.explored[i] === 0 && inMoon(x, y)) {
          this.explored[i] = 1;
          ++this.exploredCount;
          this.paint(i);
        }
      }
    }
    this.markDirty(x0, y0);
    this.markDirty(x1, y1);
  }

  exploreRect(x0: number, y0: number, x1: number, y1: number) {
    for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); ++y) {
      for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); ++x) {
        const i = y * W + x;
        if (this.explored[i] === 0 && inMoon(x, y)) {
          this.explored[i] = 1;
          ++this.exploredCount;
          this.paint(i);
        }
      }
    }
    this.markDirty(Math.max(0, x0), Math.max(0, y0));
    this.markDirty(Math.min(W - 1, x1), Math.min(H - 1, y1));
  }

  paint(i: number) {
    const px = i % W;
    const py = (i - px) / W;
    const dx = (px + 0.5 - W / 2) / MOON_R;
    const dy = (py + 0.5 - H / 2) / MOON_R;
    const r2 = dx * dx + dy * dy;
    const p0 = i * 4;
    if (r2 > 1) {
      this.pixels[p0 + 3] = 0;
      this.dustPixels[p0 + 3] = 0;
      return;
    }
    const limb = r2 > 0.6 ? 0.45 + 0.55 * Math.pow(Math.sqrt(1 - r2) / Math.sqrt(0.4), 0.6) : 1;
    const t = this.terrain[i]!;
    const s = (0.35 + (this.shade[i]! / 160) * 0.65) * limb;
    const c = CLEAN[t]!;
    let r = c[0] * s;
    let g = c[1] * s;
    let b = c[2] * s;
    const explored = this.explored[i] !== 0;
    if (explored && this.deposit[i]! > 0 && this.depositAmt[i]! > 0) {
      const dc = DEPOSIT_COLORS[this.deposit[i]!]!;
      const f = 0.55;
      r += (dc[0] * Math.max(0.6, s) - r) * f;
      g += (dc[1] * Math.max(0.6, s) - g) * f;
      b += (dc[2] * Math.max(0.6, s) - b) * f;
    }
    const p = i * 4;
    this.pixels[p] = r;
    this.pixels[p + 1] = g;
    this.pixels[p + 2] = b;
    this.pixels[p + 3] = 255;
    const dust = this.dust[i]!;
    if (!explored) {
      this.dustPixels[p] = 10;
      this.dustPixels[p + 1] = 13;
      this.dustPixels[p + 2] = 24;
      this.dustPixels[p + 3] = 150;
      return;
    }
    if (dust === 0) {
      this.dustPixels[p] = 20;
      this.dustPixels[p + 1] = 34;
      this.dustPixels[p + 2] = 60;
      this.dustPixels[p + 3] = 34;
      return;
    }
    const f = Math.pow(Math.min(1, dust / 200), 0.7);
    this.dustPixels[p] = DUSTCOL[0];
    this.dustPixels[p + 1] = DUSTCOL[1];
    this.dustPixels[p + 2] = DUSTCOL[2];
    this.dustPixels[p + 3] = Math.round(255 * (0.4 + 0.38 * f));
  }

  paintAll() {
    for (let i = 0; i < W * H; ++i) {
      this.paint(i);
    }
    this.fullRedraw = true;
  }
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Crater {
  x: number;
  y: number;
  r: number;
}

export const generateWorld = async (seed: number, progress: (p: number, label: string) => Promise<void>): Promise<World> => {
  const rand = mulberry32(seed);
  const n1 = createSimplex(seed);
  const n2 = createSimplex(seed + 101);
  const n3 = createSimplex(seed + 202);
  const n4 = createSimplex(seed + 303);
  const height = new Float32Array(W * H);
  const mareF = new Float32Array(W * H);
  const crater = new Uint8Array(W * H);

  await progress(0.02, 'Maria und Hochländer formen');
  const STEP = 4;
  const GW = W / STEP + 1;
  const coarse = (fn: (x: number, y: number) => number): Float32Array => {
    const grid = new Float32Array(GW * GW);
    for (let gy = 0; gy < GW; ++gy) {
      for (let gx = 0; gx < GW; ++gx) {
        grid[gy * GW + gx] = fn(gx * STEP, gy * STEP);
      }
    }
    return grid;
  };
  const sample = (grid: Float32Array, x: number, y: number): number => {
    const fx = x / STEP;
    const fy = y / STEP;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const i = y0 * GW + x0;
    const a = grid[i]!;
    const b = grid[i + 1] ?? a;
    const c = grid[i + GW] ?? a;
    const d = grid[i + GW + 1] ?? a;
    return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
  };
  const mareGrid = coarse((x, y) => smoothstep(0.08, 0.28, fbm(n1, x / 640, y / 640, 3)));
  await progress(0.08, 'Maria und Hochländer formen');
  const hillGrid = coarse((x, y) => fbm(n2, x / 110, y / 110, 5));
  await progress(0.14, 'Maria und Hochländer formen');
  const dustGrid = coarse((x, y) => n4(x / 70, y / 70));
  const patchGrid = coarse((x, y) => fbm(n2, x / 26 + 50, y / 26 + 50, 3));
  const patch2Grid = coarse((x, y) => fbm(n3, x / 22 + 90, y / 22 + 90, 3));
  await progress(0.2, 'Maria und Hochländer formen');
  for (let y = 0; y < H; ++y) {
    for (let x = 0; x < W; ++x) {
      const i = y * W + x;
      const m = sample(mareGrid, x, y);
      mareF[i] = m;
      const hills = sample(hillGrid, x, y) * 26 * (1 - 0.65 * m);
      const detail = n3(x / 9, y / 9) * 0.35;
      height[i] = hills + detail - 10 * m;
    }
    if ((y & 511) === 0) {
      await progress(0.2 + (y / H) * 0.08, 'Maria und Hochländer formen');
    }
  }

  const craters: Crater[] = [];
  const addCraters = (count: number, rmin: number, rmax: number) => {
    for (let n = 0; n < count; ++n) {
      const u = rand();
      const r = rmin * Math.pow(rmax / rmin, u * u);
      craters.push({ x: rand() * W, y: rand() * H, r });
    }
  };
  addCraters(22, 55, 170);
  addCraters(260, 18, 55);
  addCraters(2600, 7, 18);
  addCraters(14000, 2.5, 7);

  await progress(0.3, 'Einschlagkrater simulieren');
  let stamped = 0;
  for (const c of craters) {
    const reach = c.r * 1.9;
    const depth = c.r * (c.r < 15 ? 0.32 : c.r < 50 ? 0.18 : 0.1);
    const rim = depth * 0.38;
    const x0 = Math.max(0, Math.floor(c.x - reach));
    const x1 = Math.min(W - 1, Math.ceil(c.x + reach));
    const y0 = Math.max(0, Math.floor(c.y - reach));
    const y1 = Math.min(H - 1, Math.ceil(c.y + reach));
    const big = c.r > 34;
    const inv2 = 1 / (c.r * c.r);
    for (let y = y0; y <= y1; ++y) {
      for (let x = x0; x <= x1; ++x) {
        const dx = x - c.x;
        const dy = y - c.y;
        const d2 = (dx * dx + dy * dy) * inv2;
        if (d2 > 3.61) {
          continue;
        }
        const d = Math.sqrt(d2);
        const i = y * W + x;
        const dr = d - 1;
        let dh = dr * dr < 0.6 ? rim * Math.exp(-(dr * dr) / 0.05) : 0;
        if (d < 1) {
          const bowl = d * d - 1;
          dh += depth * (big ? Math.max(bowl, -0.72) : bowl);
          if (big) {
            dh += depth * 0.55 * Math.exp(-(d * d) / 0.012);
          }
          height[i] = height[i]! * (0.35 + 0.65 * d) + dh;
        } else {
          height[i] = height[i]! + dh;
        }
        if (c.r >= 5) {
          if (big && d < 0.1) {
            crater[i] = 6;
          } else if (d < 0.86) {
            crater[i] = 3;
          } else if (d < 1.12) {
            crater[i] = 4;
          }
        }
      }
    }
    ++stamped;
    if ((stamped & 1023) === 0) {
      await progress(0.3 + (stamped / craters.length) * 0.3, 'Einschlagkrater simulieren');
    }
  }

  await progress(0.62, 'Sonnenstand berechnen');
  const sx = 3;
  const sy = 2.2;
  const sz = 1.4;
  const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
  let startX = W / 2;
  let startY = H / 2;
  {
    let best = -1;
    for (let attempt = 0; attempt < 4000; ++attempt) {
      const x = Math.floor(W / 2 + (rand() - 0.5) * 360);
      const y = Math.floor(H / 2 + (rand() - 0.5) * 360);
      const i = y * W + x;
      const score = mareF[i]! * 2 - Math.abs(height[i]! - height[i + 8]!) - Math.abs(height[i]! - height[i + 8 * W]!) - (crater[i]! ? 2 : 0);
      if (score > best) {
        best = score;
        startX = x;
        startY = y;
      }
    }
  }
  const world = new World(seed, startX, startY);
  const { terrain, shade, dust, deposit, depositAmt } = world;

  for (let y = 0; y < H; ++y) {
    const lat = Math.abs(y - H / 2) / (H / 2);
    const polar = lat > 0.86;
    const latDim = 1 - Math.max(0, lat - 0.6) * 0.9;
    for (let x = 0; x < W; ++x) {
      const i = y * W + x;
      const hx = height[y * W + Math.min(W - 1, x + 1)]! - height[y * W + Math.max(0, x - 1)]!;
      const hy = height[Math.min(H - 1, y + 1) * W + x]! - height[Math.max(0, y - 1) * W + x]!;
      const nx = -hx * 0.5;
      const ny = -hy * 0.5;
      const nl = Math.sqrt(nx * nx + ny * ny + 1);
      const lambert = (nx * -sx + ny * -sy + sz) / (nl * sl);
      const s = Math.max(0.12, Math.min(1.6, 0.25 + lambert * 1.45)) * latDim;
      shade[i] = Math.max(0, Math.min(255, Math.round(s * 160)));
      const cc = crater[i]!;
      let t: number;
      if (cc === 6) {
        t = T.Peak;
      } else if (cc === 3) {
        t = polar ? T.Polar : T.Floor;
      } else if (cc === 4) {
        t = T.Rim;
      } else {
        t = mareF[i]! > 0.5 ? T.Mare : T.Highland;
      }
      terrain[i] = t;
      let d = 115 + sample(dustGrid, x, y) * 45;
      if (t === T.Highland) {
        d += 28;
      } else if (t === T.Rim) {
        d -= 35;
      } else if (t === T.Peak) {
        d -= 55;
      } else if (t === T.Polar) {
        d += 40;
      }
      dust[i] = Math.max(28, Math.min(240, Math.round(d)));
    }
    if ((y & 255) === 0) {
      await progress(0.62 + (y / H) * 0.18, 'Staubschicht ablagern');
    }
  }

  await progress(0.82, 'Lagerstätten verteilen');
  const kreepAngle = rand() * Math.PI * 2;
  const kreepX = startX + Math.cos(kreepAngle) * 420;
  const kreepY = startY + Math.sin(kreepAngle) * 300;
  for (let y = 0; y < H; ++y) {
    for (let x = 0; x < W; ++x) {
      const i = y * W + x;
      const t = terrain[i]!;
      const patch = sample(patchGrid, x, y);
      const patch2 = sample(patch2Grid, x, y);
      let dep = 0;
      if (t === T.Polar) {
        dep = 7;
      } else if (t === T.Peak) {
        dep = 3;
      } else if (t === T.Mare && patch > 0.36) {
        dep = 1;
      } else if (t === T.Highland && patch2 > 0.42) {
        dep = 2;
      } else if (t === T.Rim && patch > 0.48) {
        dep = 3;
      }
      const kd = Math.hypot((x - kreepX) / 260, (y - kreepY) / 190);
      if (kd < 1 && patch2 > 0.28 - (1 - kd) * 0.2 && t !== T.Polar) {
        dep = 4;
      }
      if (dep) {
        deposit[i] = dep;
        depositAmt[i] = 1500 + Math.floor((patch + 1) * 2200);
      }
    }
  }
  for (const c of craters) {
    if (c.r < 8 || c.r > 60 || rand() > 0.55) {
      continue;
    }
    const dep = rand() < 0.5 ? 5 : 6;
    const rr = Math.max(2, c.r * 0.28);
    for (let y = Math.floor(c.y - rr); y <= c.y + rr; ++y) {
      for (let x = Math.floor(c.x - rr); x <= c.x + rr; ++x) {
        if (!world.inside(x, y) || Math.hypot(x - c.x, y - c.y) > rr) {
          continue;
        }
        const i = y * W + x;
        if (terrain[i] === T.Polar) {
          continue;
        }
        deposit[i] = dep;
        depositAmt[i] = 2000 + Math.floor(rand() * 2500);
      }
    }
  }

  const stampPatch = (cx: number, cy: number, r: number, dep: number) => {
    for (let y = Math.floor(cy - r); y <= cy + r; ++y) {
      for (let x = Math.floor(cx - r); x <= cx + r; ++x) {
        if (!world.inside(x, y) || Math.hypot(x - cx, y - cy) > r) {
          continue;
        }
        const i = y * W + x;
        deposit[i] = dep;
        depositAmt[i] = 4000 + Math.floor(rand() * 2000);
      }
    }
  };
  for (let y = startY - 12; y <= startY + 12; ++y) {
    for (let x = startX - 12; x <= startX + 12; ++x) {
      deposit[y * W + x] = 0;
    }
  }
  const ring = (dist: number, ang: number): [number, number] => [Math.round(startX + Math.cos(ang) * dist), Math.round(startY + Math.sin(ang) * dist)];
  const base = rand() * Math.PI * 2;
  const starter: [number, number, number, number][] = [
    [1, 22, base, 4.5],
    [2, 26, base + 1.3, 4.5],
    [6, 30, base + 2.5, 3.5],
    [5, 34, base + 3.6, 3.5],
    [3, 40, base + 4.8, 3.5],
    [7, 95, base + 0.6, 4],
    [4, 80, base + 3.0, 6],
  ];
  for (const [dep, dist, ang, r] of starter) {
    const [px, py] = ring(dist, ang);
    stampPatch(px, py, r, dep);
    if (dep === 7) {
      for (let y = py - 6; y <= py + 6; ++y) {
        for (let x = px - 6; x <= px + 6; ++x) {
          if (Math.hypot(x - px, y - py) <= 6) {
            shade[y * W + x] = Math.round(shade[y * W + x]! * 0.55);
          }
        }
      }
    }
  }

  await progress(0.9, 'Landezone vorbereiten');
  for (let y = startY - 7; y <= startY + 7; ++y) {
    for (let x = startX - 7; x <= startX + 7; ++x) {
      const d = Math.hypot(x - startX - 1.5, y - startY - 1.5);
      if (d < 5.5) {
        dust[y * W + x] = 0;
      } else if (d < 7.5) {
        dust[y * W + x] = Math.round(dust[y * W + x]! * (d - 5.5) / 2);
      }
    }
  }
  let swept = 0;
  for (let y = 0; y < H; ++y) {
    for (let x = 0; x < W; ++x) {
      const i = y * W + x;
      if (!inMoon(x, y)) {
        dust[i] = 0;
        deposit[i] = 0;
      } else if (dust[i] === 0) {
        ++swept;
      }
    }
  }
  world.sweptCount = swept;
  world.explore(startX + 2, startY + 2, 42);
  world.paintAll();
  await progress(1, 'Bereit');
  return world;
};
