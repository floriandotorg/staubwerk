import { ITEM_LIST } from '../data/items';
import { DX, DY, type Entity, BotState } from '../sim/entity';
import type { Game } from '../sim/game';
import { H, W } from '../sim/world';
import type { View } from '../ui/view';
import { itemIcon, itemIconsByIndex } from './icons';
import { POI_TYPES } from '../sim/pois';
import { alpha, buildingSprite, shade } from './sprites';

const DEPOSIT_RANGE_KINDS = new Set(['sweeper', 'supply', 'service', 'defense', 'scanner', 'hub', 'beacon', 'shield']);

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly worldCanvas: HTMLCanvasElement;
  readonly dustCanvas: HTMLCanvasElement;
  private readonly worldCtx: CanvasRenderingContext2D;
  private readonly dustCtx: CanvasRenderingContext2D;
  private image: ImageData;
  private dustImage: ImageData;
  private stars: HTMLCanvasElement;
  private detail: { zoom: number; pattern: CanvasPattern | null; canvas: HTMLCanvasElement } | null = null;
  time = 0;

  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('2D context unavailable');
    }
    this.ctx = ctx;
    this.worldCanvas = document.createElement('canvas');
    this.worldCanvas.width = W;
    this.worldCanvas.height = H;
    const wctx = this.worldCanvas.getContext('2d');
    if (!wctx) {
      throw new Error('2D context unavailable');
    }
    this.worldCtx = wctx;
    this.dustCanvas = document.createElement('canvas');
    this.dustCanvas.width = W;
    this.dustCanvas.height = H;
    const dctx = this.dustCanvas.getContext('2d');
    if (!dctx) {
      throw new Error('2D context unavailable');
    }
    this.dustCtx = dctx;
    this.image = new ImageData(game.world.pixels, W, H);
    this.dustImage = new ImageData(game.world.dustPixels, W, H);
    this.worldCtx.putImageData(this.image, 0, 0);
    this.dustCtx.putImageData(this.dustImage, 0, 0);
    game.world.fullRedraw = false;
    this.stars = this.makeStars();
  }

  setGame(game: Game) {
    this.image = new ImageData(game.world.pixels, W, H);
    this.dustImage = new ImageData(game.world.dustPixels, W, H);
    this.worldCtx.putImageData(this.image, 0, 0);
    this.dustCtx.putImageData(this.dustImage, 0, 0);
    game.world.fullRedraw = false;
  }

  drawMoonTo(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.worldCanvas, x, y, w, h);
    ctx.drawImage(this.dustCanvas, x, y, w, h);
  }

  private makeStars(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return c;
    }
    ctx.fillStyle = '#04050a';
    ctx.fillRect(0, 0, 1024, 1024);
    for (let n = 0; n < 900; ++n) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const r = Math.random() < 0.08 ? 1.3 : 0.6;
      ctx.fillStyle = `rgba(${200 + Math.random() * 55},${200 + Math.random() * 55},255,${0.3 + Math.random() * 0.7})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return c;
  }

  private detailPattern(z: number): CanvasPattern | null {
    const zq = Math.round(z);
    if (this.detail && this.detail.zoom === zq) {
      return this.detail.pattern;
    }
    const tiles = 8;
    const c = document.createElement('canvas');
    c.width = zq * tiles;
    c.height = zq * tiles;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return null;
    }
    let seed = 1234;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let n = 0; n < tiles * tiles * 6; ++n) {
      const x = rnd() * c.width;
      const y = rnd() * c.height;
      const r = (0.03 + rnd() * 0.09) * zq;
      const light = rnd() < 0.5;
      ctx.fillStyle = light ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let n = 0; n < tiles * tiles * 0.6; ++n) {
      const x = rnd() * c.width;
      const y = rnd() * c.height;
      const r = (0.12 + rnd() * 0.16) * zq;
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.beginPath();
      ctx.arc(x + r * 0.2, y + r * 0.25, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    const pattern = this.ctx.createPattern(c, 'repeat');
    this.detail = { zoom: zq, pattern, canvas: c };
    return pattern;
  }

  syncWorld(game: Game) {
    if (game.world.fullRedraw) {
      this.worldCtx.putImageData(this.image, 0, 0);
      this.dustCtx.putImageData(this.dustImage, 0, 0);
      game.world.fullRedraw = false;
      game.world.dirty = null;
      return;
    }
    const d = game.consumeDirty();
    if (d) {
      this.worldCtx.putImageData(this.image, 0, 0, d.x0, d.y0, d.x1 - d.x0 + 1, d.y1 - d.y0 + 1);
      this.dustCtx.putImageData(this.dustImage, 0, 0, d.x0, d.y0, d.x1 - d.x0 + 1, d.y1 - d.y0 + 1);
    }
  }

  draw(game: Game, v: View, dt: number) {
    this.time += dt;
    this.syncWorld(game);
    const ctx = this.ctx;
    const { width, height, dpr, zoom: z } = v;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ox = width / 2 - v.camX * z;
    const oy = height / 2 - v.camY * z;
    const px = (sx: number) => sx * z + ox;
    const py = (sy: number) => sy * z + oy;

    const sp = (-v.camX * 0.02) % 1024;
    const spy = (-v.camY * 0.02) % 1024;
    for (let x = sp - 1024; x < width; x += 1024) {
      for (let y = spy - 1024; y < height; y += 1024) {
        ctx.drawImage(this.stars, x, y);
      }
    }

    const x0 = Math.max(0, Math.floor(v.camX - width / 2 / z) - 1);
    const y0 = Math.max(0, Math.floor(v.camY - height / 2 / z) - 1);
    const x1 = Math.min(W - 1, Math.ceil(v.camX + width / 2 / z) + 1);
    const y1 = Math.min(H - 1, Math.ceil(v.camY + height / 2 / z) + 1);

    ctx.save();
    ctx.shadowColor = 'rgba(170,190,240,0.4)';
    ctx.shadowBlur = Math.min(80, 30 + z * 4);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(px(W / 2), py(H / 2), (W / 2) * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (x1 >= x0 && y1 >= y0) {
      const sw = x1 - x0 + 1;
      const sh = y1 - y0 + 1;
      ctx.drawImage(this.worldCanvas, x0, y0, sw, sh, px(x0), py(y0), sw * z, sh * z);
      ctx.imageSmoothingEnabled = z < 5;
      ctx.drawImage(this.dustCanvas, x0, y0, sw, sh, px(x0), py(y0), sw * z, sh * z);
    }
    ctx.imageSmoothingEnabled = true;

    if (z >= 7) {
      const pattern = this.detailPattern(z);
      if (pattern) {
        ctx.save();
        ctx.translate(ox, oy);
        ctx.fillStyle = pattern;
        ctx.fillRect(x0 * z, y0 * z, (x1 - x0 + 1) * z, (y1 - y0 + 1) * z);
        ctx.restore();
      }
    }

    if (z >= 10) {
      this.drawDepositMarks(game, x0, y0, x1, y1, px, py, z);
    }

    if ((v.tool === 'build' || v.tool === 'remove') && z >= 12) {
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = x0; x <= x1 + 1; ++x) {
        ctx.moveTo(px(x), py(y0));
        ctx.lineTo(px(x), py(y1 + 1));
      }
      for (let y = y0; y <= y1 + 1; ++y) {
        ctx.moveTo(px(x0), py(y));
        ctx.lineTo(px(x1 + 1), py(y));
      }
      ctx.stroke();
    }

    this.drawPois(game, x0, y0, x1, y1, px, py, z);

    const showPower = v.overlay === 'power' || (v.tool === 'build' && !!v.buildDef && (v.buildDef.power !== 0 || v.buildDef.kind === 'pylon'));
    if (showPower) {
      this.drawPowerCoverage(game, px, py, z);
    }
    if (v.overlay === 'coverage' || (v.tool === 'build' && v.buildDef && (v.buildDef.kind === 'house' || v.buildDef.kind === 'supply' || v.buildDef.kind === 'service'))) {
      this.drawCoverage(game, px, py, z);
    }

    if (v.overlay === 'core' || (v.tool === 'build' && v.buildDef && (v.buildDef.kind === 'depot' || v.buildDef.kind === 'supply' || v.buildDef.kind === 'hub' || v.buildDef.kind === 'house'))) {
      ctx.save();
      ctx.fillStyle = 'rgba(217,164,65,0.05)';
      ctx.strokeStyle = 'rgba(217,164,65,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 8]);
      for (const c of game.coreCircles) {
        ctx.beginPath();
        ctx.arc(px(c.x), py(c.y), c.r * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    const visible = this.visibleEntities(game, x0, y0, x1, y1);
    const belts: Entity[] = [];
    const others: Entity[] = [];
    for (const e of visible) {
      if (e.beltLike) {
        belts.push(e);
      } else {
        others.push(e);
      }
    }

    if (z < 3) {
      for (const e of visible) {
        ctx.fillStyle = e.beltLike ? '#5a5f6a' : e.def.accent;
        ctx.fillRect(px(e.x), py(e.y), Math.max(1, e.w * z), Math.max(1, e.h * z));
      }
    } else {
      for (const e of belts) {
        this.drawBelt(e, px(e.x), py(e.y), z);
      }
      if (z >= 6) {
        for (const e of belts) {
          this.drawBeltItems(e, px(e.x), py(e.y), z);
        }
      }
      for (const e of others) {
        if (e.def.kind === 'pipe' && e.def.w === 1) {
          this.drawPipe(game, e, px(e.x), py(e.y), z);
        } else {
          this.drawBuilding(game, e, px(e.x), py(e.y), z, v);
        }
      }
      if (z >= 4) {
        this.drawWires(game, px, py, z);
      }
    }

    for (const e of game.sweepers) {
      this.drawSweeperFx(game, e, px, py, z);
    }

    this.drawEffects(game, px, py, z);
    this.drawMeteors(game, px, py, z);

    const day = game.daylight();
    const dark = (1 - day) * 0.5;
    if (dark > 0.01) {
      ctx.fillStyle = `rgba(6,10,28,${dark})`;
      ctx.fillRect(0, 0, width, height);
      if (z >= 3) {
        ctx.globalCompositeOperation = 'lighter';
        for (const e of others) {
          if (!e.active && e.def.kind !== 'house' && e.def.kind !== 'hq') {
            continue;
          }
          const r = Math.max(e.w, e.h) * z * 1.1;
          const g = ctx.createRadialGradient(px(e.cx), py(e.cy), 0, px(e.cx), py(e.cy), r);
          g.addColorStop(0, alpha(e.def.kind === 'house' ? '#ffd27a' : e.def.accent, 0.22 * dark * 2));
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(px(e.cx) - r, py(e.cy) - r, r * 2, r * 2);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }

    this.drawSelection(game, v, px, py, z);
    this.drawGhost(game, v, px, py, z);
  }

  private drawPois(game: Game, x0: number, y0: number, x1: number, y1: number, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    for (const p of game.pois) {
      if (p.x < x0 - 2 || p.x > x1 + 2 || p.y < y0 - 2 || p.y > y1 + 2 || !game.world.explored[p.y * W + p.x]) {
        continue;
      }
      const type = POI_TYPES[p.type]!;
      const cx = px(p.x + 0.5);
      const cy = py(p.y + 0.5);
      const r = Math.max(7, z * 0.9);
      if (p.claimed) {
        if (z < 6) {
          continue;
        }
        ctx.globalAlpha = 0.45;
      }
      const pulse = p.claimed ? 0 : 0.5 + Math.sin(this.time * 3 + p.x) * 0.5;
      ctx.strokeStyle = alpha(type.color, 0.4 + pulse * 0.4);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * (1.3 + pulse * 0.3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(12,14,20,0.85)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = type.color;
      ctx.stroke();
      ctx.fillStyle = type.color;
      ctx.font = `bold ${r * 0.95}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.claimed ? '✓' : type.glyph, cx, cy + 1);
      ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = 1;
    }
  }

  private visibleEntities(game: Game, x0: number, y0: number, x1: number, y1: number): Entity[] {
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    const out: Entity[] = [];
    if (area > 90000) {
      for (const e of game.entities.values()) {
        if (e.x + e.w >= x0 && e.y + e.h >= y0 && e.x <= x1 && e.y <= y1) {
          out.push(e);
        }
      }
      return out;
    }
    const seen = new Set<number>();
    const occ = game.world.occ;
    for (let y = Math.max(0, y0 - 8); y <= y1; ++y) {
      for (let x = Math.max(0, x0 - 8); x <= x1; ++x) {
        const id = occ[y * W + x]!;
        if (id && !seen.has(id)) {
          seen.add(id);
          const e = game.entities.get(id);
          if (e) {
            out.push(e);
          }
        }
      }
    }
    return out;
  }

  private drawDepositMarks(game: Game, x0: number, y0: number, x1: number, y1: number, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    const w = game.world;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = y0; y <= y1; ++y) {
      for (let x = x0; x <= x1; ++x) {
        const i = y * W + x;
        if (!w.depositVisible(i) || w.occ[i]) {
          continue;
        }
        const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
        const ox = ((h & 15) / 15) * 0.4 + 0.15;
        const oy = (((h >> 4) & 15) / 15) * 0.4 + 0.15;
        const r = 0.12 + ((h >> 8) & 7) * 0.02;
        ctx.beginPath();
        ctx.ellipse(px(x + ox + 0.05), py(y + oy + 0.06), r * z, r * z * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        const icon = this.depositIcon(w.deposit[i]!);
        if (icon) {
          ctx.drawImage(icon, px(x + ox) - r * z, py(y + oy) - r * z, r * z * 2, r * z * 2);
        }
      }
    }
  }

  private depositIcons: (HTMLCanvasElement | null)[] = [];
  private depositIcon(dep: number): HTMLCanvasElement | null {
    if (this.depositIcons[dep] !== undefined) {
      return this.depositIcons[dep] ?? null;
    }
    const ids = ['', 'ilmenite', 'anorthosite', 'olivine', 'kreep', 'troilite', 'meteoric_iron', 'ice'];
    const id = ids[dep];
    const c = id ? itemIcon(id, 24) : null;
    this.depositIcons[dep] = c;
    return c;
  }

  private drawPowerCoverage(game: Game, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(255,224,102,0.07)';
    ctx.strokeStyle = 'rgba(255,224,102,0.35)';
    ctx.lineWidth = 1;
    for (const e of game.entities.values()) {
      if (e.def.kind !== 'pylon' && e.def.kind !== 'hq') {
        continue;
      }
      const r = e.def.radius ?? 3;
      ctx.fillRect(px(e.x - r), py(e.y - r), (e.w + r * 2) * z, (e.h + r * 2) * z);
      ctx.strokeRect(px(e.x - r), py(e.y - r), (e.w + r * 2) * z, (e.h + r * 2) * z);
    }
  }

  private drawCoverage(game: Game, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    for (const e of game.entities.values()) {
      if (e.def.kind !== 'supply' && e.def.kind !== 'service') {
        continue;
      }
      ctx.fillStyle = alpha(e.def.accent, 0.06);
      ctx.strokeStyle = alpha(e.def.accent, 0.45);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px(e.cx), py(e.cy), (e.def.radius ?? 0) * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  private drawBelt(e: Entity, x: number, y: number, z: number) {
    const ctx = this.ctx;
    const k = e.def.kind;
    const accent = e.def.accent;
    if (k === 'splitter' || k === 'sorter') {
      ctx.fillStyle = '#30343c';
      ctx.fillRect(x + z * 0.04, y + z * 0.04, z * 0.92, z * 0.92);
      ctx.strokeStyle = accent;
      ctx.lineWidth = Math.max(1, z * 0.06);
      ctx.strokeRect(x + z * 0.1, y + z * 0.1, z * 0.8, z * 0.8);
      ctx.save();
      ctx.translate(x + z / 2, y + z / 2);
      ctx.rotate((e.rot * Math.PI) / 2);
      ctx.fillStyle = accent;
      if (k === 'splitter') {
        for (let r = 0; r < 4; ++r) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(z * 0.42, 0);
          ctx.lineTo(z * 0.3, -z * 0.08);
          ctx.lineTo(z * 0.3, z * 0.08);
          ctx.fill();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(z * 0.44, 0);
        ctx.lineTo(z * 0.28, -z * 0.12);
        ctx.lineTo(z * 0.28, z * 0.12);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.fillRect(-z * 0.08, -z * 0.44, z * 0.16, z * 0.1);
        ctx.fillRect(-z * 0.08, z * 0.34, z * 0.16, z * 0.1);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      if (k === 'sorter' && e.filter >= 0 && z >= 10) {
        const icon = itemIconsByIndex[e.filter];
        if (icon) {
          ctx.drawImage(icon, x + z * 0.3, y + z * 0.3, z * 0.4, z * 0.4);
        }
      }
      return;
    }
    ctx.save();
    ctx.translate(x + z / 2, y + z / 2);
    ctx.rotate((e.rot * Math.PI) / 2);
    const speed = e.def.beltSpeed ?? 1.5;
    const off = ((this.time * speed) % 0.5) * z;
    if (k === 'tunnel') {
      ctx.fillStyle = '#1c1f24';
      ctx.fillRect(-z * 0.5, -z * 0.42, z, z * 0.84);
      ctx.fillStyle = shade(accent, 0.7);
      const dir = e.tunnelIn ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(dir * z * 0.45, -z * 0.45);
      ctx.lineTo(-dir * z * 0.1, -z * 0.45);
      ctx.quadraticCurveTo(-dir * z * 0.5, 0, -dir * z * 0.1, z * 0.45);
      ctx.lineTo(dir * z * 0.45, z * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0a0b0d';
      ctx.beginPath();
      ctx.ellipse(dir * z * 0.1, 0, z * 0.2, z * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!e.pair && e.tunnelIn) {
        ctx.fillStyle = '#ff5b5b';
        ctx.beginPath();
        ctx.arc(-z * 0.3, -z * 0.3, z * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    ctx.fillStyle = '#25282e';
    if (e.curve === 0) {
      ctx.fillRect(-z * 0.5, -z * 0.42, z, z * 0.84);
      ctx.fillStyle = '#383c44';
      ctx.fillRect(-z * 0.5, -z * 0.42, z, z * 0.08);
      ctx.fillRect(-z * 0.5, z * 0.34, z, z * 0.08);
      if (z >= 8) {
        ctx.strokeStyle = alpha(accent, 0.55);
        ctx.lineWidth = Math.max(1, z * 0.06);
        ctx.beginPath();
        for (let n = -1; n < 2; ++n) {
          const cx = n * z * 0.5 + off;
          if (cx < -z * 0.55 || cx > z * 0.55) {
            continue;
          }
          ctx.moveTo(cx - z * 0.12, -z * 0.18);
          ctx.lineTo(cx + z * 0.02, 0);
          ctx.lineTo(cx - z * 0.12, z * 0.18);
        }
        ctx.stroke();
      }
    } else {
      const sgn = e.curve;
      const ccx = z * 0.5;
      const ccy = z * 0.5 * sgn;
      const a0 = sgn < 0 ? Math.PI / 2 : Math.PI;
      const a1 = sgn < 0 ? Math.PI : Math.PI * 1.5;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#25282e';
      ctx.lineWidth = z * 0.84;
      ctx.beginPath();
      ctx.arc(ccx, ccy, z * 0.5, a0, a1);
      ctx.stroke();
      ctx.strokeStyle = '#383c44';
      ctx.lineWidth = z * 0.08;
      ctx.beginPath();
      ctx.arc(ccx, ccy, z * 0.08, a0, a1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ccx, ccy, z * 0.92, a0, a1);
      ctx.stroke();
      if (z >= 8) {
        ctx.strokeStyle = alpha(accent, 0.55);
        ctx.lineWidth = Math.max(1, z * 0.06);
        const phase = ((this.time * speed) % 0.5) / 0.5;
        for (let n = 0; n < 2; ++n) {
          const [ix, iy, ang] = this.curvePoint(sgn, (n + phase) / 2);
          ctx.save();
          ctx.translate(ix * z, iy * z);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(-z * 0.12, -z * 0.16);
          ctx.lineTo(z * 0.02, 0);
          ctx.lineTo(-z * 0.12, z * 0.16);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }

  private curvePoint(sgn: number, pos: number): [number, number, number] {
    if (sgn < 0) {
      const a = Math.PI - (pos * Math.PI) / 2;
      return [0.5 + 0.5 * Math.cos(a), -0.5 + 0.5 * Math.sin(a), Math.atan2(-Math.cos(a), Math.sin(a))];
    }
    const a = Math.PI + (pos * Math.PI) / 2;
    return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a), Math.atan2(Math.cos(a), -Math.sin(a))];
  }

  private drawBeltItems(e: Entity, x: number, y: number, z: number) {
    if (e.items.length === 0) {
      return;
    }
    const ctx = this.ctx;
    const s = z * 0.42;
    const cx = x + z / 2;
    const cy = y + z / 2;
    const rot = e.rot;
    for (const it of e.items) {
      const icon = itemIconsByIndex[it.item];
      if (!icon) {
        continue;
      }
      if (e.def.kind === 'splitter' || e.def.kind === 'sorter') {
        ctx.drawImage(icon, cx - s / 2, cy - s / 2, s, s);
        continue;
      }
      if (e.def.kind === 'tunnel' && ((e.tunnelIn && it.pos > 0.55) || (!e.tunnelIn && it.pos < 0.45))) {
        continue;
      }
      let lx: number;
      let ly: number;
      if (e.def.kind === 'belt' && e.curve !== 0) {
        const p = this.curvePoint(e.curve, it.pos);
        lx = p[0];
        ly = p[1];
      } else {
        lx = it.pos - 0.5;
        ly = 0;
      }
      const wx = lx * DX[rot]! - ly * DY[rot]!;
      const wy = lx * DY[rot]! + ly * DX[rot]!;
      ctx.drawImage(icon, cx + wx * z - s / 2, cy + wy * z - s / 2, s, s);
    }
  }

  private drawBuilding(game: Game, e: Entity, x: number, y: number, z: number, v: View) {
    const ctx = this.ctx;
    const def = e.def;
    const sprite = buildingSprite(def, z);
    ctx.drawImage(sprite, x, y, def.w * z, def.h * z);
    const cx = x + (def.w * z) / 2;
    const cy = y + (def.h * z) / 2;
    const m = Math.min(def.w, def.h) * z;
    const t = this.time;

    if (e.active) {
      const cat = def.category ?? '';
      if (cat === 'smelting' || cat === 'volatile' || cat === 'mantle') {
        const g = ctx.createRadialGradient(x + def.w * z * 0.66, y + def.h * z * 0.34, 0, x + def.w * z * 0.66, y + def.h * z * 0.34, m * 0.16);
        const flick = 0.75 + Math.sin(t * 13 + e.id) * 0.15;
        g.addColorStop(0, `rgba(255,220,120,${flick})`);
        g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + def.w * z * 0.66, y + def.h * z * 0.34, m * 0.16, 0, Math.PI * 2);
        ctx.fill();
      } else if (cat === 'isotope') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 12);
        ctx.strokeStyle = def.accent;
        ctx.lineWidth = Math.max(1, m * 0.04);
        for (let n = 0; n < 4; ++n) {
          ctx.rotate(Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(m * 0.06, 0);
          ctx.lineTo(m * 0.28, 0);
          ctx.stroke();
        }
        ctx.restore();
      } else if (cat === 'assembly') {
        const a = Math.sin(t * 3 + e.id) * 0.9;
        ctx.strokeStyle = '#dee2e6';
        ctx.lineWidth = Math.max(1.5, m * 0.05);
        ctx.beginPath();
        ctx.moveTo(x + def.w * z * 0.5, y + def.h * z * 0.36);
        ctx.lineTo(x + def.w * z * (0.5 + Math.cos(a) * 0.22), y + def.h * z * (0.36 + Math.sin(a + 1) * 0.12 + 0.14));
        ctx.stroke();
      } else if (cat === 'electronics' || cat === 'semiconductor') {
        for (let n = 0; n < 3; ++n) {
          if (Math.sin(t * 6 + n * 2.1 + e.id) > 0.3) {
            ctx.fillStyle = n === 1 ? '#ff6b6b' : '#5cff8d';
            ctx.fillRect(x + def.w * z * (0.25 + n * 0.12), y + def.h * z * 0.8, Math.max(2, z * 0.12), Math.max(2, z * 0.12));
          }
        }
      } else if (cat === 'windtrap' || cat === 'cosmic') {
        ctx.strokeStyle = alpha(def.accent, 0.6);
        ctx.lineWidth = 1.5;
        const r = ((t * 0.8) % 1) * m * 0.6;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (def.kind === 'miner') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * 3);
        ctx.strokeStyle = def.accent;
        ctx.lineWidth = Math.max(1, m * 0.06);
        for (let n = 0; n < 3; ++n) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(m * 0.26, 0);
          ctx.stroke();
        }
        ctx.restore();
      } else if (def.kind === 'lab' || cat === 'particle' || cat === 'exotic' || cat === 'quantum' || def.kind === 'mega') {
        ctx.strokeStyle = alpha(def.accent, 0.8);
        ctx.lineWidth = Math.max(1, m * 0.03);
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.36, t * 2, t * 2 + Math.PI * 0.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.36, t * 2 + Math.PI, t * 2 + Math.PI * 1.6);
        ctx.stroke();
      } else if (def.kind === 'generator' && def.fuel) {
        const pulse = 0.5 + Math.sin(t * 4 + e.id) * 0.3;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, m * 0.4);
        g.addColorStop(0, alpha(def.accent, pulse));
        g.addColorStop(1, alpha(def.accent, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x, y, def.w * z, def.h * z);
      } else if (def.kind === 'hub' && z >= 6) {
        for (let n = 0; n < 4; ++n) {
          const a = t * 1.5 + n * 1.57;
          ctx.fillStyle = def.accent;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * m * 0.8, cy + Math.sin(a * 1.3) * m * 0.6, Math.max(1.5, z * 0.12), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (def.kind === 'mega' && e.stage < 4 && z >= 4) {
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.setLineDash([z * 0.4, z * 0.3]);
      ctx.lineWidth = Math.max(1, z * 0.08);
      ctx.strokeRect(x + z * 0.2, y + z * 0.2, def.w * z - z * 0.4, def.h * z - z * 0.4);
      ctx.setLineDash([]);
    }

    if (z >= 12 && def.kind !== 'pylon') {
      let iconId: string | null = null;
      if (def.kind === 'machine' && e.recipe) {
        iconId = e.recipe.outputs[0]?.[0] ?? null;
      } else if (def.kind === 'miner' && e.minerItem >= 0) {
        iconId = ITEM_LIST[e.minerItem]?.id ?? null;
      } else if (def.kind === 'depot' && e.filter >= 0) {
        iconId = ITEM_LIST[e.filter]?.id ?? null;
      }
      if (iconId) {
        const s = Math.min(m * 0.42, z * 1.1);
        ctx.fillStyle = 'rgba(10,12,16,0.65)';
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(itemIcon(iconId, 32), cx - s / 2, cy - s / 2, s, s);
      }
    }

    if (z >= 6 && def.kind !== 'pylon' && def.kind !== 'generator' && def.kind !== 'battery' && def.kind !== 'scanner') {
      let color: string | null = null;
      if (e.damaged) {
        color = '#ff3d3d';
      } else if (def.power > 0 && (e.netId < 0 || e.power < 0.05)) {
        color = '#ff3d3d';
      } else if (e.active) {
        color = '#5cff8d';
      } else if (def.kind === 'machine' || def.kind === 'miner' || def.kind === 'lab' || def.kind === 'sweeper') {
        color = '#ffcc33';
      }
      if (color) {
        const r = Math.max(1.5, z * 0.09);
        ctx.fillStyle = color;
        ctx.shadowColor = color;
        ctx.shadowBlur = r * 3;
        ctx.beginPath();
        ctx.arc(x + def.w * z - r * 2.4, y + r * 2.4, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }

    if (def.id === 'tank') {
      const net = game.pipeNets.find((n) => n.pipes.includes(e));
      if (net && net.fluid >= 0) {
        const f = net.amount / Math.max(1, net.capacity);
        ctx.fillStyle = alpha(ITEM_LIST[net.fluid]?.color ?? '#3fa7ff', 0.75);
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.32, Math.PI / 2 - Math.PI * f, Math.PI / 2 + Math.PI * f);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (e.modules.length && z >= 10) {
      for (let n = 0; n < e.modules.length; ++n) {
        const icon = itemIcon(e.modules[n]!, 32);
        const s = Math.max(6, z * 0.32);
        ctx.drawImage(icon, x + z * 0.12 + n * s * 1.05, y + def.h * z - s - z * 0.1, s, s);
      }
    }
    if (def.kind === 'depot' && !e.core && def.id !== 'dump' && z >= 8) {
      ctx.fillStyle = 'rgba(10,12,16,0.8)';
      ctx.fillRect(x + z * 0.1, y + z * 0.1, z * 1.6, z * 0.5);
      ctx.fillStyle = '#ff922b';
      ctx.font = `bold ${z * 0.36}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText('AUSSEN', x + z * 0.16, y + z * 0.48);
    }
    if (def.kind === 'driver' && z >= 8) {
      ctx.fillStyle = 'rgba(10,12,16,0.75)';
      ctx.fillRect(x + z * 0.15, y + z * 0.15, z * 1.1, z * 0.6);
      ctx.fillStyle = e.sender ? '#ff922b' : '#74c0fc';
      ctx.font = `bold ${z * 0.45}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(`${e.sender ? '↑' : '↓'}${e.channel}`, x + z * 0.22, y + z * 0.62);
    }
    if (def.kind === 'house' && z >= 10) {
      const cap = def.residents ?? 10;
      const f = e.residents / cap;
      const bw = def.w * z * 0.7;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(cx - bw / 2, y + def.h * z - z * 0.28, bw, z * 0.14);
      ctx.fillStyle = e.happiness > 0.7 ? '#5cff8d' : e.happiness > 0.4 ? '#ffcc33' : '#ff5b5b';
      ctx.fillRect(cx - bw / 2, y + def.h * z - z * 0.28, bw * f, z * 0.14);
      if (game.houseReady(e) && def.upgradeTo && game.isUnlocked(game.defs()[def.upgradeTo]?.tech ?? null)) {
        ctx.fillStyle = '#5cff8d';
        ctx.font = `bold ${z * 0.6}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('▲', cx, y + z * 0.1 + Math.sin(t * 4) * z * 0.08);
      }
      if (!e.covered) {
        this.drawWarnBadge(x + Math.max(7, z * 0.4), y + Math.max(7, z * 0.4), z, '!');
      }
    }

    if (e.damaged && z >= 4) {
      for (let n = 0; n < 3; ++n) {
        const a = t * 7 + n * 2.1 + e.id;
        ctx.fillStyle = `rgba(255,${180 + n * 20},60,${0.5 + Math.sin(a) * 0.4})`;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * m * 0.25, cy + Math.sin(a * 1.7) * m * 0.2, Math.max(1, z * 0.08), 0, Math.PI * 2);
        ctx.fill();
      }
      this.drawWarnBadge(x + Math.max(7, z * 0.4), y + Math.max(7, z * 0.4), z, '⚠');
    } else if (z >= 8 && def.power > 0 && e.netId < 0 && def.kind !== 'mega') {
      this.drawWarnBadge(x + Math.max(7, z * 0.4), y + Math.max(7, z * 0.4), z, '⚡');
    }

    if (v.hovered === e && z >= 4 && def.kind !== 'house') {
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, def.w * z - 1, def.h * z - 1);
    }
  }

  private portArrow(x: number, y: number, rot: number, z: number, color: string) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rot * Math.PI) / 2);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(z * 0.32, 0);
    ctx.lineTo(-z * 0.12, -z * 0.26);
    ctx.lineTo(-z * 0.12, z * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPorts(game: Game, e: { x: number; y: number; w: number; h: number }, px: (x: number) => number, py: (y: number) => number, z: number) {
    const check = (x: number, y: number, outward: number) => {
      const n = game.entityAt(x, y);
      if (!n || !(n.def.kind === 'belt' || n.def.kind === 'tunnel')) {
        return;
      }
      if (n.rot === outward) {
        this.portArrow(px(x + 0.5), py(y + 0.5), n.rot, z, 'rgba(116,192,252,0.95)');
      } else if (n.rot === (outward + 2) % 4) {
        this.portArrow(px(x + 0.5), py(y + 0.5), n.rot, z, 'rgba(92,255,141,0.95)');
      }
    };
    for (let xx = e.x; xx < e.x + e.w; ++xx) {
      check(xx, e.y - 1, 3);
      check(xx, e.y + e.h, 1);
    }
    for (let yy = e.y; yy < e.y + e.h; ++yy) {
      check(e.x - 1, yy, 2);
      check(e.x + e.w, yy, 0);
    }
  }

  private drawPipe(game: Game, e: Entity, x: number, y: number, z: number) {
    const ctx = this.ctx;
    const net = game.pipeNets.find((n) => n.pipes.includes(e));
    const fluidColor = net && net.fluid >= 0 ? (ITEM_LIST[net.fluid]?.color ?? '#3fa7ff') : null;
    const fill = net && net.capacity > 0 ? net.amount / net.capacity : 0;
    const cx = x + z / 2;
    const cy = y + z / 2;
    const tw = z * 0.34;
    const dirs: number[] = [];
    for (let r = 0; r < 4; ++r) {
      const n = game.entityAt(e.x + DX[r]!, e.y + DY[r]!);
      if (n && !n.beltLike && n.def.kind !== 'pylon' && (n.def.kind === 'pipe' || n.pipeNets.length > 0)) {
        dirs.push(r);
      }
    }
    if (e.def.id === 'pipe_ug') {
      dirs.length = 0;
      dirs.push((e.rot + 2) % 4);
    }
    const seg = (r: number, color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + DX[r]! * z * 0.5, cy + DY[r]! * z * 0.5);
      ctx.stroke();
    };
    ctx.lineCap = 'butt';
    if (dirs.length === 0) {
      dirs.push(0, 2);
    }
    for (const r of dirs) {
      seg(r, 'rgba(0,0,0,0.35)', tw + 3);
    }
    for (const r of dirs) {
      seg(r, '#8b939e', tw);
    }
    if (fluidColor && z >= 6) {
      for (const r of dirs) {
        seg(r, alpha(fluidColor, 0.35 + fill * 0.6), tw * 0.42);
      }
    }
    ctx.fillStyle = '#9aa3ad';
    ctx.beginPath();
    ctx.arc(cx, cy, tw * 0.62, 0, Math.PI * 2);
    ctx.fill();
    if (fluidColor) {
      ctx.fillStyle = fluidColor;
      ctx.beginPath();
      ctx.arc(cx, cy, tw * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
    if (e.def.id === 'pipe_ug') {
      ctx.fillStyle = '#2b2f36';
      ctx.beginPath();
      ctx.arc(cx, cy, tw * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = e.pair ? '#3fa7ff' : '#ff5b5b';
      ctx.lineWidth = 2;
      ctx.stroke();
      this.portArrow(cx, cy, e.rot, z * 0.6, e.pair ? '#3fa7ff' : '#ff5b5b');
    }
  }

  private drawWarnBadge(cx: number, cy: number, z: number, glyph: string) {
    const ctx = this.ctx;
    const r = Math.max(6, Math.min(12, z * 0.32));
    const bob = Math.sin(this.time * 5) * r * 0.15;
    ctx.fillStyle = 'rgba(20,20,24,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy + bob, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffcc33';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffcc33';
    ctx.font = `bold ${r * 1.2}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(glyph, cx, cy + bob + 1);
    ctx.textBaseline = 'alphabetic';
  }

  private drawWires(game: Game, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(30,30,30,0.8)';
    ctx.lineWidth = Math.max(1, z * 0.05);
    const sag = z * 0.5;
    ctx.beginPath();
    for (const [a, b] of game.powerEdges) {
      const ax = px(a.cx);
      const ay = py(a.cy) - z * 0.3;
      const bx = px(b.cx);
      const by = py(b.cy) - z * 0.3;
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + sag, bx, by);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,224,102,0.18)';
    ctx.lineWidth = Math.max(0.5, z * 0.02);
    ctx.stroke();
  }

  private drawSweeperFx(game: Game, e: Entity, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    const t = this.time;
    for (const b of e.bots) {
      const bx = px(b.x);
      const by = py(b.y);
      const r = Math.max(1.5, z * (e.def.id === 'fusion_hangar' ? 0.38 : e.def.id === 'sweep_hub' ? 0.3 : 0.24));
      if (b.state === BotState.Sweeping && z >= 3) {
        for (let n = 0; n < 5; ++n) {
          const a = t * 5 + n * 1.3 + b.phase;
          const d = r * (1.2 + ((t * 2 + n * 0.37) % 1) * 1.6);
          ctx.fillStyle = `rgba(215,205,185,${0.5 - ((t * 2 + n * 0.37) % 1) * 0.5})`;
          ctx.beginPath();
          ctx.arc(bx + Math.cos(a) * d, by + Math.sin(a) * d, r * 0.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(bx + r * 0.3, by + r * 0.4, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = e.def.accent;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      if (z >= 8) {
        ctx.strokeStyle = '#2b2b2b';
        ctx.lineWidth = Math.max(1, r * 0.25);
        ctx.beginPath();
        const a = b.state === BotState.Sweeping ? t * 18 : 0;
        ctx.moveTo(bx + Math.cos(a) * r * 1.3, by + Math.sin(a) * r * 1.3);
        ctx.lineTo(bx - Math.cos(a) * r * 1.3, by - Math.sin(a) * r * 1.3);
        ctx.stroke();
        ctx.fillStyle = b.carry > 0 ? '#c9c2b4' : '#7fd3ff';
        ctx.beginPath();
        ctx.arc(bx, by, r * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!e.bots.length && e.active && e.focus >= 0) {
      const fx = px((e.focus % W) + 0.5);
      const fy = py(Math.floor(e.focus / W) + 0.5);
      const sx = px(e.cx);
      const sy = py(e.cy);
      if (e.def.id === 'electrostatic') {
        ctx.strokeStyle = `rgba(140,200,255,${0.5 + Math.random() * 0.5})`;
        ctx.lineWidth = Math.max(1, z * 0.06);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        const segs = 7;
        for (let n = 1; n <= segs; ++n) {
          const f = n / segs;
          const jitter = n < segs ? (Math.random() - 0.5) * z * 1.2 : 0;
          ctx.lineTo(sx + (fx - sx) * f + jitter, sy + (fy - sy) * f + jitter);
        }
        ctx.stroke();
        ctx.fillStyle = 'rgba(200,230,255,0.6)';
        ctx.beginPath();
        ctx.arc(fx, fy, z * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const d = Math.hypot(fx - sx, fy - sy);
        ctx.strokeStyle = alpha(e.def.accent, 0.35 + Math.sin(t * 6) * 0.15);
        ctx.lineWidth = Math.max(1, z * 0.5);
        ctx.beginPath();
        ctx.arc(sx, sy, d, 0, Math.PI * 2);
        ctx.stroke();
        for (let n = 0; n < 30; ++n) {
          const a = Math.random() * Math.PI * 2;
          const rr = d + (Math.random() - 0.5) * z * 3;
          ctx.fillStyle = alpha(e.def.accent, Math.random());
          ctx.fillRect(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr, 2, 2);
        }
      }
    }
    if (e.def.kind === 'mega' || (game.mega && game.mega.resonatorRadius > 0 && e === game.mega)) {
      return;
    }
  }

  private drawEffects(game: Game, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    const mega = game.mega;
    if (mega && mega.resonatorRadius > 0) {
      const r = mega.resonatorRadius * z;
      const g = ctx.createRadialGradient(px(mega.cx), py(mega.cy), Math.max(0, r - z * 30), px(mega.cx), py(mega.cy), r + z * 4);
      g.addColorStop(0, 'rgba(249,248,113,0)');
      g.addColorStop(0.85, 'rgba(249,248,113,0.35)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px(mega.cx), py(mega.cy), r + z * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const fx of game.effects) {
      const p = fx.t / fx.dur;
      const x = px(fx.x);
      const y = py(fx.y);
      switch (fx.kind) {
        case 'build': {
          ctx.strokeStyle = `rgba(255,255,255,${1 - p})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, (fx.r ?? 1) * z * (0.5 + p), 0, Math.PI * 2);
          ctx.stroke();
          for (let n = 0; n < 8; ++n) {
            const a = (n / 8) * Math.PI * 2;
            ctx.fillStyle = `rgba(210,200,185,${0.6 * (1 - p)})`;
            ctx.beginPath();
            ctx.arc(x + Math.cos(a) * (fx.r ?? 1) * z * (0.6 + p * 0.8), y + Math.sin(a) * (fx.r ?? 1) * z * (0.6 + p * 0.8), z * 0.3 * (1 - p) + 1, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'impact': {
          const r = (fx.r ?? 3) * z;
          const flash = ctx.createRadialGradient(x, y, 0, x, y, r * (0.4 + p));
          flash.addColorStop(0, `rgba(255,240,200,${(1 - p) * 0.9})`);
          flash.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = flash;
          ctx.beginPath();
          ctx.arc(x, y, r * (0.4 + p), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(220,210,190,${(1 - p) * 0.8})`;
          ctx.lineWidth = Math.max(1, z * 0.3 * (1 - p));
          ctx.beginPath();
          ctx.arc(x, y, r * (0.2 + p * 1.2), 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        case 'laser': {
          ctx.strokeStyle = `rgba(255,60,60,${1 - p})`;
          ctx.lineWidth = Math.max(1.5, z * 0.15);
          ctx.shadowColor = '#ff3d3d';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(px(fx.x2 ?? fx.x), py(fx.y2 ?? fx.y));
          ctx.stroke();
          ctx.shadowBlur = 0;
          break;
        }
        case 'launch': {
          const h = p * p * 80;
          const ry = py(fx.y - h);
          ctx.fillStyle = 'rgba(255,200,120,0.9)';
          ctx.beginPath();
          ctx.moveTo(x, ry);
          ctx.lineTo(x - z * 0.4, ry + z * 1.8 + Math.random() * z);
          ctx.lineTo(x + z * 0.4, ry + z * 1.8 + Math.random() * z);
          ctx.fill();
          ctx.fillStyle = '#f1f3f5';
          ctx.fillRect(x - z * 0.25, ry - z * 1.2, z * 0.5, z * 1.3);
          for (let n = 0; n < 6; ++n) {
            ctx.fillStyle = `rgba(220,220,220,${0.3 * (1 - p)})`;
            ctx.beginPath();
            ctx.arc(x + (Math.random() - 0.5) * z * 3, y + (Math.random() - 0.5) * z, z * (0.6 + p * 2), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case 'capsule': {
          const x2 = px(fx.x2 ?? fx.x);
          const y2 = py(fx.y2 ?? fx.y);
          const arc = Math.hypot(x2 - x, y2 - y) * 0.35;
          const cx = x + (x2 - x) * p;
          const cy = y + (y2 - y) * p - Math.sin(p * Math.PI) * arc;
          ctx.strokeStyle = alpha(fx.color ?? '#ff922b', 0.25);
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 6]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo((x + x2) / 2, (y + y2) / 2 - arc * 2, x2, y2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#fff3d6';
          ctx.shadowColor = fx.color ?? '#ff922b';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(3, z * 0.35), 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          break;
        }
        case 'pulse': {
          ctx.strokeStyle = alpha(fx.color ?? '#ffffff', 1 - p);
          ctx.lineWidth = Math.max(2, z * 0.5);
          ctx.beginPath();
          ctx.arc(x, y, (fx.r ?? 20) * z * p, 0, Math.PI * 2);
          ctx.stroke();
          break;
        }
        default:
          break;
      }
    }
  }

  private drawMeteors(game: Game, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    for (const m of game.meteors) {
      if (m.t < -2) {
        continue;
      }
      const tx = px(m.x);
      const ty = py(m.y);
      const warn = 0.5 + Math.sin(this.time * 12) * 0.5;
      ctx.strokeStyle = `rgba(255,60,60,${0.4 + warn * 0.5})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(6, m.r * z), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (m.t < 0) {
        continue;
      }
      const k = 1 - m.t / m.dur;
      const hx = px(m.x + k * 30);
      const hy = py(m.y - k * 60);
      const g = ctx.createLinearGradient(hx, hy, hx + z * 6, hy - z * 12);
      g.addColorStop(0, 'rgba(255,240,200,1)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(2, z * 0.4);
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx + z * 6, hy - z * 12);
      ctx.stroke();
      ctx.fillStyle = '#fff6d5';
      ctx.beginPath();
      ctx.arc(hx, hy, Math.max(2, z * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawRange(e: { cx: number; cy: number; def: Entity['def'] }, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    const r = e.def.radius;
    if (!r) {
      return;
    }
    ctx.strokeStyle = alpha(e.def.accent, 0.75);
    ctx.fillStyle = alpha(e.def.accent, 0.07);
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(px(e.cx), py(e.cy), r * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawSelection(game: Game, v: View, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    const e = v.selected;
    if (!e || !game.entities.has(e.id)) {
      return;
    }
    const pulse = 0.6 + Math.sin(this.time * 5) * 0.3;
    ctx.strokeStyle = `rgba(255,255,255,${pulse})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(px(e.x) - 2, py(e.y) - 2, e.w * z + 4, e.h * z + 4);
    if (DEPOSIT_RANGE_KINDS.has(e.def.kind)) {
      this.drawRange(e, px, py, z);
    }
    if (!e.beltLike && z >= 8) {
      this.drawPorts(game, e, px, py, z);
    }
    if (e.def.kind === 'pylon' || e.def.kind === 'hq') {
      const r = e.def.radius ?? 3;
      ctx.strokeStyle = 'rgba(255,224,102,0.8)';
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(px(e.x - r), py(e.y - r), (e.w + r * 2) * z, (e.h + r * 2) * z);
      ctx.setLineDash([]);
    }
    if (e.def.kind === 'tunnel' && e.pair) {
      ctx.strokeStyle = 'rgba(242,193,78,0.8)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px(e.cx), py(e.cy));
      ctx.lineTo(px(e.pair.cx), py(e.pair.cy));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private drawGhost(game: Game, v: View, px: (x: number) => number, py: (y: number) => number, z: number) {
    const ctx = this.ctx;
    if (v.tool === 'broom') {
      const r = 2.6 * z;
      ctx.strokeStyle = v.broomActive ? 'rgba(255,230,150,0.95)' : 'rgba(255,230,150,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(v.worldX), py(v.worldY), r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.translate(px(v.worldX), py(v.worldY));
      ctx.rotate(v.broomActive ? Math.sin(this.time * 18) * 0.4 : -0.3);
      ctx.strokeStyle = '#c98d5a';
      ctx.lineWidth = Math.max(2, z * 0.15);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(r * 0.9, -r * 0.9);
      ctx.stroke();
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, r * 0.15);
      ctx.lineTo(r * 0.15, -r * 0.35);
      ctx.lineTo(-r * 0.1, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }
    if (v.tool === 'remove') {
      const r = v.removeRect;
      if (r) {
        const xa = Math.min(r.x0, r.x1);
        const ya = Math.min(r.y0, r.y1);
        const xb = Math.max(r.x0, r.x1);
        const yb = Math.max(r.y0, r.y1);
        ctx.fillStyle = 'rgba(255,60,60,0.15)';
        ctx.strokeStyle = 'rgba(255,60,60,0.8)';
        ctx.fillRect(px(xa), py(ya), (xb - xa + 1) * z, (yb - ya + 1) * z);
        ctx.strokeRect(px(xa), py(ya), (xb - xa + 1) * z, (yb - ya + 1) * z);
      } else {
        ctx.strokeStyle = 'rgba(255,60,60,0.8)';
        ctx.lineWidth = 2;
        const e = v.hovered;
        if (e) {
          ctx.fillStyle = 'rgba(255,60,60,0.25)';
          ctx.fillRect(px(e.x), py(e.y), e.w * z, e.h * z);
          ctx.strokeRect(px(e.x), py(e.y), e.w * z, e.h * z);
        } else {
          ctx.strokeRect(px(v.hoverX), py(v.hoverY), z, z);
        }
      }
      return;
    }
    if (v.tool !== 'build' || !v.buildDef) {
      return;
    }
    const def = v.buildDef;
    const tiles = v.dragLine ?? [{ x: v.hoverX - Math.floor((def.w - 1) / 2), y: v.hoverY - Math.floor((def.h - 1) / 2), rot: v.rot }];
    for (const t of tiles) {
      const issue = game.placementIssue(def, t.x, t.y);
      const replacing = def.kind === 'belt' && game.entityAt(t.x, t.y)?.def.kind === 'belt';
      const ok = !issue || (replacing && !game.missingCost(def.cost, def.credits));
      ctx.globalAlpha = 0.6;
      if (def.kind === 'belt' || def.kind === 'tunnel' || def.kind === 'splitter' || def.kind === 'sorter') {
        const fake = { def, rot: t.rot, items: [], curve: 0, tunnelIn: true, pair: null, filter: -1 } as unknown as Entity;
        this.drawBelt(fake, px(t.x), py(t.y), z);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#fff';
        ctx.save();
        ctx.translate(px(t.x + 0.5), py(t.y + 0.5));
        ctx.rotate((t.rot * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(z * 0.3, 0);
        ctx.lineTo(-z * 0.1, -z * 0.2);
        ctx.lineTo(-z * 0.1, z * 0.2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.drawImage(buildingSprite(def, z), px(t.x), py(t.y), def.w * z, def.h * z);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = ok ? 'rgba(80,255,140,0.18)' : 'rgba(255,60,60,0.3)';
      ctx.fillRect(px(t.x), py(t.y), def.w * z, def.h * z);
      ctx.strokeStyle = ok ? 'rgba(80,255,140,0.8)' : 'rgba(255,60,60,0.9)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px(t.x), py(t.y), def.w * z, def.h * z);
      if (!v.dragLine && def.radius) {
        this.drawRange({ cx: t.x + def.w / 2, cy: t.y + def.h / 2, def }, px, py, z);
      }
      if (z >= 8 && !(def.kind === 'belt' || def.kind === 'tunnel' || def.kind === 'splitter' || def.kind === 'sorter' || def.kind === 'pylon')) {
        this.drawPorts(game, { x: t.x, y: t.y, w: def.w, h: def.h }, px, py, z);
      }
      if (z >= 8 && def.kind === 'belt' && t === tiles[tiles.length - 1]) {
        const front = game.entityAt(t.x + DX[t.rot]!, t.y + DY[t.rot]!);
        if (front && !front.beltLike) {
          ctx.strokeStyle = 'rgba(92,255,141,0.95)';
          ctx.lineWidth = 3;
          ctx.strokeRect(px(front.x) + 1, py(front.y) + 1, front.w * z - 2, front.h * z - 2);
          this.portArrow(px(t.x + 0.5 + DX[t.rot]! * 0.5), py(t.y + 0.5 + DY[t.rot]! * 0.5), t.rot, z, 'rgba(92,255,141,0.95)');
        }
      }
      if (z >= 8 && def.kind === 'belt' && t === tiles[0]) {
        const back = game.entityAt(t.x - DX[t.rot]!, t.y - DY[t.rot]!);
        if (back && !back.beltLike && back.def.kind !== 'pylon') {
          ctx.strokeStyle = 'rgba(116,192,252,0.95)';
          ctx.lineWidth = 3;
          ctx.strokeRect(px(back.x) + 1, py(back.y) + 1, back.w * z - 2, back.h * z - 2);
        }
      }
      if (!v.dragLine && def.kind === 'pylon') {
        const r = def.radius ?? 3;
        ctx.strokeStyle = 'rgba(255,224,102,0.8)';
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(px(t.x - r), py(t.y - r), (def.w + r * 2) * z, (def.h + r * 2) * z);
        ctx.setLineDash([]);
        const reach = def.capacity ?? 8;
        ctx.strokeStyle = 'rgba(255,224,102,0.75)';
        ctx.fillStyle = 'rgba(255,224,102,0.05)';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.arc(px(t.x + def.w / 2), py(t.y + def.h / 2), reach * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        for (const n of game.entities.values()) {
          if ((n.def.kind === 'pylon' || n.def.kind === 'hq') && Math.hypot(n.cx - t.x - def.w / 2, n.cy - t.y - def.h / 2) <= Math.min(reach, n.def.kind === 'hq' ? 10 : (n.def.capacity ?? 8))) {
            ctx.strokeStyle = 'rgba(255,224,102,0.9)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(px(t.x + def.w / 2), py(t.y + def.h / 2));
            ctx.lineTo(px(n.cx), py(n.cy));
            ctx.stroke();
          }
        }
      }
    }
  }
}
