import { ITEMS } from '../data/items';
import { itemIconUrl } from '../render/icons';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T => {
  const el = root.querySelector(sel);
  if (!(el instanceof HTMLElement)) {
    throw new Error(`Missing element ${sel}`);
  }
  return el as T;
};

export const el = (tag: string, cls = '', html = ''): HTMLElement => {
  const e = document.createElement(tag);
  if (cls) {
    e.className = cls;
  }
  if (html) {
    e.innerHTML = html;
  }
  return e;
};

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

export const fmt = (n: number, digits = 0): string => {
  const a = Math.abs(n);
  if (a >= 1e9) {
    return `${(n / 1e9).toFixed(1).replace('.', ',')} Mrd`;
  }
  if (a >= 1e6) {
    return `${(n / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace('.', ',')} Mio`;
  }
  if (a >= 1e4) {
    return `${(n / 1e3).toFixed(1).replace('.', ',')}k`;
  }
  if (digits > 0 && a < 100) {
    return n.toFixed(digits).replace('.', ',');
  }
  return Math.floor(n).toLocaleString('de-DE');
};

export const fmtPower = (kw: number): string => {
  const a = Math.abs(kw);
  if (a >= 1e6) {
    return `${(kw / 1e6).toFixed(2).replace('.', ',')} GW`;
  }
  if (a >= 1000) {
    return `${(kw / 1000).toFixed(a >= 1e4 ? 0 : 1).replace('.', ',')} MW`;
  }
  return `${Math.round(kw)} kW`;
};

export const fmtTime = (s: number): string => {
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) {
    return `${h} h ${m % 60} min`;
  }
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export const icon = (id: string) => `<img src="${itemIconUrl(id)}" alt="">`;

export const chip = (id: string, n?: number | string, lack = false, plain = false) =>
  `<span class="chip${lack ? ' lack' : ''}${plain ? ' plain' : ''}" data-item="${id}" title="${esc(ITEMS[id]?.name ?? id)}">${icon(id)}${n !== undefined ? `<span class="num">${typeof n === 'number' ? fmt(n) : n}</span>` : ''}<span>${esc(ITEMS[id]?.name ?? id)}</span></span>`;

export const miniIcons = (stacks: readonly (readonly [string, number, number?])[]) =>
  `<span class="mini-icons">${stacks
    .map(([id, n, chance]) => `<span class="mi" data-item="${id}" title="${esc(ITEMS[id]?.name ?? id)}${chance !== undefined ? `: ${Math.round(chance * 100)}% Chance` : ''}">${icon(id)}<b>${chance !== undefined ? `${Math.round(chance * 100)}%` : n}</b></span>`)
    .join('')}</span>`;
