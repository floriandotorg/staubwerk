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

const drawShape = (ctx: CanvasRenderingContext2D, def: ItemDef, size: number) => {
  ctx.scale(size / 32, size / 32);
  const shape = new Path2D(def.shape);
  const gradient = ctx.createLinearGradient(10, 3, 21, 29);
  gradient.addColorStop(0, shadeColor(def.color, 1.35));
  gradient.addColorStop(0.52, def.color);
  gradient.addColorStop(1, shadeColor(def.color, 0.65));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#0c1019';
  ctx.stroke(shape);
  ctx.fillStyle = gradient;
  ctx.fill(shape, 'evenodd');
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.stroke(shape);
  if (def.detail) {
    ctx.strokeStyle = 'rgba(9,14,24,0.72)';
    ctx.lineWidth = 2.3;
    ctx.stroke(new Path2D(def.detail));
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
export const beltIcons: HTMLCanvasElement[] = [];
export const smallBeltIcons: HTMLCanvasElement[] = [];

const beltIcon = (def: ItemDef) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return itemIcon(def.id);
  }
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fillStyle = '#10141b';
  ctx.fill();
  ctx.strokeStyle = def.color;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.drawImage(itemIcon(def.id, 48), 5, 5, 54, 54);
  return canvas;
};

export const prepareIcons = () => {
  ITEM_LIST.forEach((def, n) => {
    itemIconsByIndex[n] = itemIcon(def.id, 32);
    beltIcons[n] = beltIcon(def);
    smallBeltIcons[n] = itemIcon(def.id, 12);
  });
};
