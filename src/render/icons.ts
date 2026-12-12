import { ITEM_LIST, ITEMS } from '../data/items';
import type { ItemDef } from '../data/types';

const cache = new Map<string, HTMLCanvasElement>();
const urlCache = new Map<string, string>();

const shadeColor = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
};

const poly = (ctx: CanvasRenderingContext2D, pts: [number, number][]) => {
  ctx.beginPath();
  pts.forEach(([x, y], n) => (n === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
};

const drawShape = (ctx: CanvasRenderingContext2D, def: ItemDef, s: number) => {
  const c = s / 2;
  const grad = ctx.createLinearGradient(0, 0, s, s);
  grad.addColorStop(0, shadeColor(def.color, 1.35));
  grad.addColorStop(0.55, def.color);
  grad.addColorStop(1, shadeColor(def.color, 0.55));
  ctx.fillStyle = grad;
  ctx.strokeStyle = shadeColor(def.color, 0.35);
  ctx.lineWidth = s * 0.06;
  ctx.lineJoin = 'round';
  const k = s / 32;
  switch (def.shape) {
    case 'dust': {
      const dots: [number, number, number][] = [[10, 12, 5], [20, 10, 4], [16, 19, 6], [8, 22, 4], [24, 21, 5], [14, 27, 3], [24, 28, 3]];
      for (const [x, y, r] of dots) {
        ctx.beginPath();
        ctx.arc(x * k, y * k, r * k, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      return;
    }
    case 'ore':
      poly(ctx, [[6, 14], [12, 6], [22, 5], [28, 13], [26, 24], [17, 28], [7, 24]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = shadeColor(def.color, 1.6);
      ctx.lineWidth = s * 0.04;
      ctx.beginPath();
      ctx.moveTo(12 * k, 9 * k);
      ctx.lineTo(18 * k, 15 * k);
      ctx.lineTo(23 * k, 12 * k);
      ctx.stroke();
      return;
    case 'bar':
      poly(ctx, [[4, 20], [10, 11], [28, 11], [28, 14], [22, 23], [4, 23]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = shadeColor(def.color, 1.5);
      poly(ctx, [[4, 20], [10, 11], [28, 11], [22, 20]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      return;
    case 'plate':
      poly(ctx, [[5, 11], [21, 6], [28, 19], [12, 25]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      return;
    case 'brick':
      ctx.fillRect(4 * k, 10 * k, 24 * k, 13 * k);
      ctx.strokeRect(4 * k, 10 * k, 24 * k, 13 * k);
      ctx.beginPath();
      ctx.moveTo(4 * k, 16.5 * k);
      ctx.lineTo(28 * k, 16.5 * k);
      ctx.moveTo(14 * k, 10 * k);
      ctx.lineTo(14 * k, 16.5 * k);
      ctx.moveTo(20 * k, 16.5 * k);
      ctx.lineTo(20 * k, 23 * k);
      ctx.stroke();
      return;
    case 'gear': {
      ctx.beginPath();
      for (let n = 0; n < 16; ++n) {
        const a = (n / 16) * Math.PI * 2;
        const r = (n % 2 === 0 ? 13 : 10) * k;
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.arc(c, c, 4 * k, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'rod':
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(-Math.PI / 4);
      ctx.fillRect(-13 * k, -3 * k, 26 * k, 6 * k);
      ctx.strokeRect(-13 * k, -3 * k, 26 * k, 6 * k);
      ctx.restore();
      return;
    case 'wire':
      ctx.lineWidth = 3 * k;
      ctx.strokeStyle = def.color;
      ctx.beginPath();
      for (let n = 0; n < 3; ++n) {
        ctx.ellipse(c, c, (12 - n * 3) * k, (8 - n * 2) * k, 0.3, 0, Math.PI * 2);
      }
      ctx.stroke();
      return;
    case 'orb': {
      const rg = ctx.createRadialGradient(c - 4 * k, c - 4 * k, 1, c, c, 12 * k);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.3, def.color);
      rg.addColorStop(1, shadeColor(def.color, 0.4));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(c, c, 11 * k, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'drop':
      ctx.beginPath();
      ctx.moveTo(c, 4 * k);
      ctx.bezierCurveTo(c + 12 * k, 16 * k, c + 10 * k, 28 * k, c, 28 * k);
      ctx.bezierCurveTo(c - 10 * k, 28 * k, c - 12 * k, 16 * k, c, 4 * k);
      ctx.fill();
      ctx.stroke();
      return;
    case 'gas':
      ctx.globalAlpha = 0.9;
      for (const [x, y, r] of [[12, 18, 8], [20, 14, 8], [18, 22, 7]] as const) {
        ctx.beginPath();
        ctx.arc(x * k, y * k, r * k, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = shadeColor(def.color, 0.5);
      ctx.beginPath();
      ctx.arc(16 * k, 18 * k, 10 * k, 0.3, 2.5);
      ctx.stroke();
      return;
    case 'chip':
      ctx.fillRect(8 * k, 8 * k, 16 * k, 16 * k);
      ctx.strokeRect(8 * k, 8 * k, 16 * k, 16 * k);
      ctx.strokeStyle = shadeColor(def.color, 1.4);
      ctx.lineWidth = 2 * k;
      for (let n = 0; n < 4; ++n) {
        const p = (10 + n * 4) * k;
        ctx.beginPath();
        ctx.moveTo(p, 3 * k);
        ctx.lineTo(p, 8 * k);
        ctx.moveTo(p, 24 * k);
        ctx.lineTo(p, 29 * k);
        ctx.moveTo(3 * k, p);
        ctx.lineTo(8 * k, p);
        ctx.moveTo(24 * k, p);
        ctx.lineTo(29 * k, p);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(12 * k, 12 * k, 8 * k, 8 * k);
      return;
    case 'board':
      ctx.fillRect(4 * k, 7 * k, 24 * k, 18 * k);
      ctx.strokeRect(4 * k, 7 * k, 24 * k, 18 * k);
      ctx.strokeStyle = '#ffd27a';
      ctx.lineWidth = 1.5 * k;
      ctx.beginPath();
      ctx.moveTo(7 * k, 12 * k);
      ctx.lineTo(15 * k, 12 * k);
      ctx.lineTo(18 * k, 18 * k);
      ctx.lineTo(25 * k, 18 * k);
      ctx.moveTo(7 * k, 21 * k);
      ctx.lineTo(13 * k, 21 * k);
      ctx.stroke();
      return;
    case 'coil':
      ctx.fillRect(6 * k, 9 * k, 20 * k, 14 * k);
      ctx.strokeRect(6 * k, 9 * k, 20 * k, 14 * k);
      ctx.strokeStyle = '#e8a05a';
      ctx.lineWidth = 1.6 * k;
      for (let n = 0; n < 6; ++n) {
        ctx.beginPath();
        ctx.moveTo((8 + n * 3) * k, 9 * k);
        ctx.lineTo((8 + n * 3) * k, 23 * k);
        ctx.stroke();
      }
      return;
    case 'crystal':
      poly(ctx, [[16, 3], [25, 12], [21, 29], [11, 29], [7, 12]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      poly(ctx, [[16, 3], [16, 29], [11, 29], [7, 12]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      return;
    case 'cell':
      ctx.fillRect(9 * k, 6 * k, 14 * k, 22 * k);
      ctx.strokeRect(9 * k, 6 * k, 14 * k, 22 * k);
      ctx.fillStyle = shadeColor(def.color, 0.4);
      ctx.fillRect(13 * k, 3 * k, 6 * k, 3 * k);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      poly(ctx, [[17, 10], [13, 17], [16, 17], [14, 24], [19, 15], [16, 15]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      return;
    case 'pack':
      poly(ctx, [[12, 4], [20, 4], [20, 11], [27, 26], [5, 26], [12, 11]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(10 * k, 18 * k, 12 * k, 3 * k);
      return;
    case 'bot':
      ctx.beginPath();
      ctx.arc(c, 14 * k, 9 * k, Math.PI, 0);
      ctx.lineTo(25 * k, 22 * k);
      ctx.lineTo(7 * k, 22 * k);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#222';
      ctx.fillRect(6 * k, 22 * k, 20 * k, 5 * k);
      ctx.fillStyle = '#7fd3ff';
      ctx.fillRect(12 * k, 10 * k, 8 * k, 3 * k);
      return;
    case 'box':
      poly(ctx, [[16, 4], [28, 10], [28, 23], [16, 29], [4, 23], [4, 10]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4 * k, 10 * k);
      ctx.lineTo(16 * k, 16 * k);
      ctx.lineTo(28 * k, 10 * k);
      ctx.moveTo(16 * k, 16 * k);
      ctx.lineTo(16 * k, 29 * k);
      ctx.stroke();
      return;
    case 'ring':
      ctx.lineWidth = 6 * k;
      ctx.strokeStyle = def.color;
      ctx.beginPath();
      ctx.arc(c, c, 9 * k, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.2 * k;
      ctx.strokeStyle = shadeColor(def.color, 1.6);
      ctx.beginPath();
      ctx.arc(c, c, 11 * k, Math.PI * 1.1, Math.PI * 1.6);
      ctx.stroke();
      return;
    case 'star':
      ctx.beginPath();
      for (let n = 0; n < 10; ++n) {
        const a = (n / 10) * Math.PI * 2 - Math.PI / 2;
        const r = (n % 2 === 0 ? 13 : 5.5) * k;
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      return;
    case 'hex':
      ctx.beginPath();
      for (let n = 0; n < 6; ++n) {
        const a = (n / 6) * Math.PI * 2;
        ctx.lineTo(c + Math.cos(a) * 12 * k, c + Math.sin(a) * 12 * k);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = shadeColor(def.color, 1.5);
      ctx.beginPath();
      for (let n = 0; n < 6; ++n) {
        const a = (n / 6) * Math.PI * 2;
        ctx.lineTo(c + Math.cos(a) * 6 * k, c + Math.sin(a) * 6 * k);
      }
      ctx.closePath();
      ctx.stroke();
      return;
    case 'diamond':
      poly(ctx, [[16, 3], [29, 16], [16, 29], [3, 16]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      poly(ctx, [[16, 3], [22, 16], [16, 29], [10, 16]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      return;
    case 'capsule':
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath();
      ctx.roundRect(-12 * k, -5.5 * k, 24 * k, 11 * k, 5.5 * k);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8f9fa';
      ctx.beginPath();
      ctx.roundRect(0, -5.5 * k, 12 * k, 11 * k, [0, 5.5 * k, 5.5 * k, 0]);
      ctx.fill();
      ctx.restore();
      return;
    case 'prism':
      poly(ctx, [[16, 4], [28, 26], [4, 26]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3 * k;
      ctx.beginPath();
      ctx.moveTo(2 * k, 14 * k);
      ctx.lineTo(16 * k, 16 * k);
      ctx.lineTo(30 * k, 20 * k);
      ctx.stroke();
      return;
    case 'core': {
      const rg = ctx.createRadialGradient(c, c, 1, c, c, 13 * k);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.4, def.color);
      rg.addColorStop(1, shadeColor(def.color, 0.3));
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(c, c, 12 * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = shadeColor(def.color, 1.5);
      ctx.lineWidth = 1.2 * k;
      ctx.beginPath();
      ctx.ellipse(c, c, 14 * k, 5 * k, 0.6, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(6 * k, 26 * k);
      ctx.bezierCurveTo(6 * k, 10 * k, 16 * k, 4 * k, 27 * k, 5 * k);
      ctx.bezierCurveTo(28 * k, 18 * k, 20 * k, 27 * k, 6 * k, 26 * k);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(7 * k, 25 * k);
      ctx.lineTo(22 * k, 10 * k);
      ctx.stroke();
      return;
    case 'cross':
      poly(ctx, [[11, 4], [21, 4], [21, 11], [28, 11], [28, 21], [21, 21], [21, 28], [11, 28], [11, 21], [4, 21], [4, 11], [11, 11]].map(([x, y]) => [x * k, y * k]));
      ctx.fill();
      ctx.stroke();
      return;
  }
};

export const itemIcon = (id: string, size = 32): HTMLCanvasElement => {
  const key = `${id}:${size}`;
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const def = ITEMS[id];
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (def && ctx) {
    drawShape(ctx, def, size);
  }
  cache.set(key, c);
  return c;
};

export const itemIconUrl = (id: string): string => {
  const cached = urlCache.get(id);
  if (cached) {
    return cached;
  }
  const url = itemIcon(id, 48).toDataURL();
  urlCache.set(id, url);
  return url;
};

export const itemIconsByIndex: HTMLCanvasElement[] = [];
export const prepareIcons = () => {
  ITEM_LIST.forEach((def, n) => {
    itemIconsByIndex[n] = itemIcon(def.id, 32);
  });
};
