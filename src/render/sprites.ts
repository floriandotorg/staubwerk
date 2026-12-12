import type { BuildingDef } from '../data/types';

const cache = new Map<string, HTMLCanvasElement>();

export const shade = (hex: string, f: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 255) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 255) * f)));
  const b = Math.max(0, Math.min(255, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
};

export const alpha = (hex: string, a: number): string => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

const plate = (ctx: CanvasRenderingContext2D, def: BuildingDef, w: number, h: number, inset: number) => {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, shade(def.color, 1.3));
  g.addColorStop(0.5, def.color);
  g.addColorStop(1, shade(def.color, 0.7));
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  rr(ctx, inset + w * 0.03, inset + h * 0.05, w - inset * 2, h - inset * 2, Math.min(w, h) * 0.12);
  ctx.fill();
  ctx.fillStyle = g;
  rr(ctx, inset, inset, w - inset * 2, h - inset * 2, Math.min(w, h) * 0.12);
  ctx.fill();
  ctx.strokeStyle = shade(def.color, 0.45);
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.025);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  rr(ctx, inset * 1.8, inset * 1.8, w - inset * 3.6, h - inset * 3.6, Math.min(w, h) * 0.1);
  ctx.stroke();
};

const bolts = (ctx: CanvasRenderingContext2D, w: number, h: number, inset: number) => {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  const r = Math.max(0.8, Math.min(w, h) * 0.025);
  for (const [x, y] of [[inset * 2.6, inset * 2.6], [w - inset * 2.6, inset * 2.6], [inset * 2.6, h - inset * 2.6], [w - inset * 2.6, h - inset * 2.6]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
};

const dome = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, tint: string) => {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, alpha(tint, 0.85));
  g.addColorStop(1, shade(tint, 0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.moveTo(x - r, y);
  ctx.quadraticCurveTo(x, y + r * 0.35, x + r, y);
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x - r * 0.35, y, x, y + r);
  ctx.stroke();
};

const vents = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number) => {
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (let k = 0; k < n; ++k) {
    ctx.fillRect(x, y + (k * h) / n, w, (h / n) * 0.45);
  }
};

const panelGrid = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cols: number, rows: number, color: string) => {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, shade(color, 1.4));
  g.addColorStop(1, shade(color, 0.6));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(200,220,255,0.35)';
  ctx.lineWidth = Math.max(0.6, w * 0.01);
  for (let c = 1; c < cols; ++c) {
    ctx.beginPath();
    ctx.moveTo(x + (c * w) / cols, y);
    ctx.lineTo(x + (c * w) / cols, y + h);
    ctx.stroke();
  }
  for (let r = 1; r < rows; ++r) {
    ctx.beginPath();
    ctx.moveTo(x, y + (r * h) / rows);
    ctx.lineTo(x + w, y + (r * h) / rows);
    ctx.stroke();
  }
};

const decorate = (ctx: CanvasRenderingContext2D, def: BuildingDef, w: number, h: number, z: number) => {
  const inset = Math.max(1, z * 0.08);
  const cx = w / 2;
  const cy = h / 2;
  const m = Math.min(w, h);
  const acc = def.accent;
  switch (def.kind) {
    case 'hq': {
      plate(ctx, def, w, h, inset);
      ctx.fillStyle = shade(def.color, 0.6);
      for (const [x, y] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) {
        ctx.beginPath();
        ctx.arc(w * x, h * y, m * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = shade(def.color, 1.1);
      ctx.beginPath();
      for (let n = 0; n < 8; ++n) {
        const a = (n / 8) * Math.PI * 2 + Math.PI / 8;
        ctx.lineTo(cx + Math.cos(a) * m * 0.36, cy + Math.sin(a) * m * 0.36);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.stroke();
      ctx.fillStyle = acc;
      ctx.fillRect(cx - m * 0.36, cy - m * 0.04, m * 0.72, m * 0.08);
      dome(ctx, cx, cy, m * 0.17, '#9fd8e8');
      ctx.fillStyle = '#20232a';
      ctx.font = `bold ${m * 0.07}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText('SELENE-1', cx, cy + m * 0.3);
      return;
    }
    case 'depot': {
      plate(ctx, def, w, h, inset);
      if (def.id === 'stasis_vault') {
        ctx.fillStyle = '#0b0b18';
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.33, 0, Math.PI * 2);
        ctx.fill();
        for (let n = 0; n < 3; ++n) {
          ctx.strokeStyle = alpha(acc, 0.9 - n * 0.25);
          ctx.lineWidth = m * 0.025;
          ctx.beginPath();
          ctx.ellipse(cx, cy, m * 0.3, m * (0.1 + n * 0.08), (n * Math.PI) / 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        return;
      }
      if (def.id === 'dump') {
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.04;
        ctx.setLineDash([m * 0.06, m * 0.05]);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }
      const n = def.w === 2 ? 2 : 3;
      const cell = (m - inset * 6) / n;
      for (let a = 0; a < n; ++a) {
        for (let b = 0; b < n; ++b) {
          const x = inset * 3 + a * cell;
          const y = inset * 3 + b * cell;
          ctx.fillStyle = shade(def.color, 0.85 + ((a + b) % 2) * 0.2);
          ctx.fillRect(x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.84);
          ctx.strokeStyle = 'rgba(0,0,0,0.35)';
          ctx.lineWidth = Math.max(1, cell * 0.05);
          ctx.strokeRect(x + cell * 0.08, y + cell * 0.08, cell * 0.84, cell * 0.84);
          ctx.beginPath();
          ctx.moveTo(x + cell * 0.08, y + cell * 0.08);
          ctx.lineTo(x + cell * 0.92, y + cell * 0.92);
          ctx.stroke();
        }
      }
      ctx.fillStyle = acc;
      ctx.fillRect(inset * 2, h - inset * 2 - m * 0.05, w - inset * 4, m * 0.05);
      return;
    }
    case 'pylon': {
      if (def.w === 1) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(cx + m * 0.08, cy + m * 0.1, m * 0.3, m * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = shade(def.color, 0.8);
        ctx.lineWidth = Math.max(1, m * 0.09);
        ctx.beginPath();
        ctx.moveTo(cx - m * 0.22, cy + m * 0.28);
        ctx.lineTo(cx, cy - m * 0.3);
        ctx.lineTo(cx + m * 0.22, cy + m * 0.28);
        ctx.moveTo(cx - m * 0.3, cy - m * 0.12);
        ctx.lineTo(cx + m * 0.3, cy - m * 0.12);
        ctx.stroke();
      } else {
        ctx.fillStyle = shade(def.color, 0.7);
        rr(ctx, w * 0.2, h * 0.2, w * 0.6, h * 0.6, m * 0.1);
        ctx.fill();
        ctx.strokeStyle = shade(def.color, 1.2);
        ctx.lineWidth = m * 0.06;
        ctx.beginPath();
        ctx.moveTo(w * 0.1, h * 0.35);
        ctx.lineTo(w * 0.9, h * 0.35);
        ctx.moveTo(w * 0.1, h * 0.65);
        ctx.lineTo(w * 0.9, h * 0.65);
        ctx.stroke();
      }
      ctx.fillStyle = acc;
      ctx.beginPath();
      ctx.arc(cx, cy - m * 0.12, m * 0.08, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'generator': {
      if (def.id === 'solar_sail' || def.id === 'solar_park') {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(inset * 2, inset * 3, w - inset * 3, h - inset * 3);
        const cols = def.w * 2;
        panelGrid(ctx, inset, inset, w - inset * 2, h - inset * 2, cols, cols, acc === '#6ea8ff' ? '#24345e' : '#1a2b5c');
        ctx.strokeStyle = '#b8bec8';
        ctx.lineWidth = Math.max(1, m * 0.02);
        ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
        return;
      }
      plate(ctx, def, w, h, inset);
      if (def.id === 'rtg') {
        ctx.fillStyle = shade(def.color, 0.6);
        for (let n = 0; n < 8; ++n) {
          const a = (n / 8) * Math.PI * 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a);
          ctx.fillRect(m * 0.12, -m * 0.04, m * 0.28, m * 0.08);
          ctx.restore();
        }
        ctx.fillStyle = acc;
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.15, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      if (def.id === 'fusion' || def.id === 'zpe_gen') {
        ctx.strokeStyle = shade(def.color, 1.6);
        ctx.lineWidth = m * 0.08;
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = shade(def.color, 0.5);
        ctx.lineWidth = m * 0.02;
        for (let n = 0; n < 16; ++n) {
          const a = (n / 16) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * m * 0.25, cy + Math.sin(a) * m * 0.25);
          ctx.lineTo(cx + Math.cos(a) * m * 0.35, cy + Math.sin(a) * m * 0.35);
          ctx.stroke();
        }
        return;
      }
      for (let n = 0; n < 3; ++n) {
        const x = w * (0.25 + n * 0.25);
        ctx.fillStyle = shade(def.color, 1.3);
        rr(ctx, x - m * 0.08, h * 0.2, m * 0.16, h * 0.6, m * 0.08);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.stroke();
      }
      return;
    }
    case 'battery': {
      plate(ctx, def, w, h, inset);
      for (let n = 0; n < 4; ++n) {
        const x = inset * 3 + ((w - inset * 6) / 4) * n;
        ctx.fillStyle = shade(acc, 0.8);
        ctx.fillRect(x + 1, h * 0.25, (w - inset * 6) / 4 - 2, h * 0.5);
      }
      return;
    }
    case 'house': {
      plate(ctx, def, w, h, inset);
      const t = def.houseTier ?? 1;
      if (t === 1) {
        dome(ctx, w * 0.36, h * 0.38, m * 0.22, '#cfe8ff');
        dome(ctx, w * 0.68, h * 0.66, m * 0.17, '#cfe8ff');
      } else if (t === 2) {
        ctx.fillStyle = shade(def.color, 0.75);
        ctx.fillRect(w * 0.18, h * 0.2, w * 0.64, h * 0.6);
        for (let a = 0; a < 3; ++a) {
          for (let b = 0; b < 3; ++b) {
            ctx.fillStyle = (a + b) % 3 === 0 ? '#ffd27a' : '#1e2a3a';
            ctx.fillRect(w * (0.24 + a * 0.19), h * (0.26 + b * 0.18), w * 0.12, h * 0.1);
          }
        }
      } else if (t === 3) {
        ctx.fillStyle = shade(def.color, 0.7);
        rr(ctx, w * 0.25, h * 0.12, w * 0.5, h * 0.76, m * 0.06);
        ctx.fill();
        ctx.fillStyle = '#6ec6ff';
        for (let b = 0; b < 5; ++b) {
          ctx.fillRect(w * 0.31, h * (0.18 + b * 0.13), w * 0.38, h * 0.06);
        }
      } else if (t === 4) {
        dome(ctx, cx, cy, m * 0.32, '#d0b8ff');
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.04;
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.38, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#e8fffb';
        ctx.beginPath();
        ctx.moveTo(cx, h * 0.06);
        ctx.lineTo(w * 0.72, h * 0.8);
        ctx.lineTo(w * 0.28, h * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = alpha(acc, 0.7);
        ctx.beginPath();
        ctx.moveTo(cx, h * 0.06);
        ctx.lineTo(w * 0.72, h * 0.8);
        ctx.lineTo(cx, h * 0.8);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }
    case 'supply': {
      plate(ctx, def, w, h, inset);
      ctx.strokeStyle = acc;
      ctx.lineWidth = m * 0.06;
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = acc;
      for (let n = 0; n < 4; ++n) {
        const a = (n / 4) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * m * 0.24, cy + Math.sin(a) * m * 0.24, m * 0.07, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    case 'service': {
      plate(ctx, def, w, h, inset);
      dome(ctx, cx, cy, m * 0.33, def.accent);
      return;
    }
    case 'sweeper': {
      plate(ctx, def, w, h, inset);
      if (def.bots) {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.04;
        ctx.setLineDash([m * 0.08, m * 0.06]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = acc;
        ctx.font = `bold ${m * 0.3}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('K', cx, cy + m * 0.02);
      } else {
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.035;
        for (let n = 1; n <= 3; ++n) {
          ctx.beginPath();
          ctx.arc(cx, cy, m * 0.11 * n, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    case 'mega': {
      plate(ctx, def, w, h, inset);
      for (let n = 0; n < 5; ++n) {
        ctx.strokeStyle = n % 2 ? shade(def.color, 0.6) : acc;
        ctx.lineWidth = m * 0.025;
        ctx.beginPath();
        ctx.arc(cx, cy, m * (0.1 + n * 0.075), 0, Math.PI * 2);
        ctx.stroke();
      }
      return;
    }
    case 'scanner': {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(cx + m * 0.08, cy + m * 0.12, m * 0.3, m * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = shade(def.color, 0.9);
      ctx.lineWidth = m * 0.08;
      ctx.beginPath();
      ctx.moveTo(cx, cy + m * 0.35);
      ctx.lineTo(cx, cy - m * 0.05);
      ctx.stroke();
      ctx.fillStyle = shade(def.color, 1.3);
      ctx.beginPath();
      ctx.ellipse(cx, cy - m * 0.12, m * 0.32, m * 0.16, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = acc;
      ctx.beginPath();
      ctx.arc(cx, cy - m * 0.12, m * 0.06, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'beacon': {
      plate(ctx, def, w, h, inset);
      ctx.strokeStyle = acc;
      ctx.lineWidth = m * 0.04;
      for (let n = 0; n < 3; ++n) {
        ctx.beginPath();
        ctx.arc(cx, cy, m * (0.12 + n * 0.1), -Math.PI * 0.8, -Math.PI * 0.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, m * (0.12 + n * 0.1), Math.PI * 0.2, Math.PI * 0.8);
        ctx.stroke();
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.06, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    case 'shield': {
      plate(ctx, def, w, h, inset);
      dome(ctx, cx, cy, m * 0.3, acc);
      return;
    }
    case 'pipe': {
      if (def.id === 'tank') {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(cx + m * 0.04, cy + m * 0.05, m * 0.42, 0, Math.PI * 2);
        ctx.fill();
        const g = ctx.createRadialGradient(cx - m * 0.15, cy - m * 0.15, m * 0.05, cx, cy, m * 0.42);
        g.addColorStop(0, '#c9d1da');
        g.addColorStop(1, '#5c646e');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3d434b';
        ctx.lineWidth = m * 0.03;
        ctx.stroke();
        return;
      }
      ctx.fillStyle = '#8b939e';
      ctx.fillRect(cx - m * 0.18, 0, m * 0.36, h);
      ctx.fillRect(0, cy - m * 0.18, w, m * 0.36);
      return;
    }
    case 'driver': {
      plate(ctx, def, w, h, inset);
      ctx.strokeStyle = shade(def.color, 1.5);
      ctx.lineWidth = m * 0.05;
      for (let n = 0; n < 5; ++n) {
        ctx.beginPath();
        ctx.arc(cx, cy, m * (0.12 + n * 0.055), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = acc;
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.08, 0, Math.PI * 2);
      ctx.fill();
      bolts(ctx, w, h, inset);
      return;
    }
    case 'launchpad': {
      plate(ctx, def, w, h, inset);
      ctx.fillStyle = '#2b2b2b';
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = acc;
      ctx.lineWidth = m * 0.03;
      ctx.stroke();
      ctx.fillStyle = '#e9ecef';
      ctx.beginPath();
      ctx.moveTo(cx, cy - m * 0.24);
      ctx.lineTo(cx + m * 0.07, cy + m * 0.14);
      ctx.lineTo(cx - m * 0.07, cy + m * 0.14);
      ctx.closePath();
      ctx.fill();
      return;
    }
    case 'defense': {
      plate(ctx, def, w, h, inset);
      ctx.fillStyle = shade(def.color, 0.6);
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = acc;
      ctx.lineWidth = m * 0.08;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + m * 0.32, cy - m * 0.32);
      ctx.stroke();
      return;
    }
    case 'lab': {
      plate(ctx, def, w, h, inset);
      dome(ctx, cx, cy, m * 0.3, '#ffffff');
      ctx.strokeStyle = acc;
      ctx.lineWidth = m * 0.035;
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      bolts(ctx, w, h, inset);
      return;
    }
    case 'hub': {
      plate(ctx, def, w, h, inset);
      ctx.fillStyle = '#20232a';
      for (const [x, y] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]] as const) {
        ctx.beginPath();
        ctx.arc(w * x, h * y, m * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.02;
        ctx.stroke();
      }
      return;
    }
    case 'miner': {
      plate(ctx, def, w, h, inset);
      ctx.fillStyle = shade(def.color, 0.55);
      ctx.beginPath();
      ctx.arc(cx, cy, m * 0.3, 0, Math.PI * 2);
      ctx.fill();
      vents(ctx, inset * 3, inset * 3, m * 0.12, h - inset * 6, 5);
      bolts(ctx, w, h, inset);
      return;
    }
    default: {
      plate(ctx, def, w, h, inset);
      const cat = def.category ?? '';
      if (cat === 'smelting' || cat === 'volatile' || cat === 'mantle') {
        ctx.fillStyle = shade(def.color, 0.55);
        ctx.beginPath();
        ctx.arc(w * 0.66, h * 0.34, m * 0.17, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1a1a1a';
        ctx.beginPath();
        ctx.arc(w * 0.66, h * 0.34, m * 0.11, 0, Math.PI * 2);
        ctx.fill();
        vents(ctx, w * 0.15, h * 0.55, w * 0.4, h * 0.3, 4);
      } else if (cat === 'sifting') {
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = Math.max(1, m * 0.02);
        for (let n = 1; n < 8; ++n) {
          ctx.beginPath();
          ctx.moveTo(w * 0.2 + (n * w * 0.6) / 8, h * 0.2);
          ctx.lineTo(w * 0.2 + (n * w * 0.6) / 8, h * 0.8);
          ctx.moveTo(w * 0.2, h * 0.2 + (n * h * 0.6) / 8);
          ctx.lineTo(w * 0.8, h * 0.2 + (n * h * 0.6) / 8);
          ctx.stroke();
        }
      } else if (cat === 'magnetic') {
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.12;
        ctx.beginPath();
        ctx.arc(cx, cy - m * 0.02, m * 0.2, Math.PI, 0);
        ctx.lineTo(cx + m * 0.2, cy + m * 0.22);
        ctx.moveTo(cx - m * 0.2, cy - m * 0.02);
        ctx.lineTo(cx - m * 0.2, cy + m * 0.22);
        ctx.stroke();
        ctx.fillStyle = '#e9ecef';
        ctx.fillRect(cx - m * 0.26, cy + m * 0.16, m * 0.12, m * 0.08);
        ctx.fillRect(cx + m * 0.14, cy + m * 0.16, m * 0.12, m * 0.08);
      } else if (cat === 'assembly') {
        ctx.fillStyle = shade(def.color, 0.6);
        rr(ctx, w * 0.16, h * 0.56, w * 0.68, h * 0.26, m * 0.04);
        ctx.fill();
        ctx.fillStyle = '#2b2f36';
        for (let n = 0; n < 4; ++n) {
          ctx.fillRect(w * (0.2 + n * 0.16), h * 0.62, w * 0.1, h * 0.14);
        }
        ctx.fillStyle = shade(acc, 0.8);
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.36, m * 0.12, 0, Math.PI * 2);
        ctx.fill();
      } else if (cat === 'electronics') {
        ctx.fillStyle = '#0f3d2b';
        rr(ctx, w * 0.16, h * 0.16, w * 0.68, h * 0.68, m * 0.04);
        ctx.fill();
        ctx.strokeStyle = '#ffd27a';
        ctx.lineWidth = Math.max(1, m * 0.02);
        ctx.beginPath();
        for (let n = 0; n < 5; ++n) {
          const yy = h * (0.24 + n * 0.12);
          ctx.moveTo(w * 0.2, yy);
          ctx.lineTo(w * (0.4 + (n % 3) * 0.1), yy);
          ctx.lineTo(w * (0.45 + (n % 3) * 0.1), yy + h * 0.06);
          ctx.lineTo(w * 0.8, yy + h * 0.06);
        }
        ctx.stroke();
        ctx.fillStyle = '#222';
        ctx.fillRect(w * 0.42, h * 0.4, w * 0.16, h * 0.2);
      } else if (cat === 'semiconductor') {
        ctx.fillStyle = '#eef2f6';
        rr(ctx, w * 0.12, h * 0.12, w * 0.76, h * 0.76, m * 0.05);
        ctx.fill();
        panelGrid(ctx, w * 0.2, h * 0.2, w * 0.6, h * 0.3, 4, 2, '#5c7cfa');
        ctx.fillStyle = acc;
        ctx.fillRect(w * 0.2, h * 0.62, w * 0.6, h * 0.06);
      } else if (cat === 'nano') {
        ctx.strokeStyle = acc;
        ctx.lineWidth = Math.max(1, m * 0.018);
        const r = m * 0.07;
        for (let row = 0; row < 6; ++row) {
          for (let col = 0; col < 6; ++col) {
            const hx = w * 0.22 + col * r * 1.75 + (row % 2) * r * 0.87;
            const hy = h * 0.22 + row * r * 1.5;
            ctx.beginPath();
            for (let k = 0; k < 6; ++k) {
              const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
              ctx.lineTo(hx + Math.cos(a) * r * 0.85, hy + Math.sin(a) * r * 0.85);
            }
            ctx.closePath();
            ctx.stroke();
          }
        }
      } else if (cat === 'pharma') {
        ctx.fillStyle = acc;
        ctx.fillRect(cx - m * 0.08, cy - m * 0.26, m * 0.16, m * 0.52);
        ctx.fillRect(cx - m * 0.26, cy - m * 0.08, m * 0.52, m * 0.16);
      } else if (cat === 'food') {
        for (const [fx, fy] of [[0.32, 0.38], [0.68, 0.38], [0.5, 0.68]] as const) {
          ctx.fillStyle = '#e9ecef';
          ctx.beginPath();
          ctx.arc(w * fx, h * fy, m * 0.13, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = acc;
          ctx.beginPath();
          ctx.arc(w * fx, h * fy, m * 0.08, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (cat === 'reduction') {
        const g = ctx.createLinearGradient(w * 0.3, 0, w * 0.7, 0);
        g.addColorStop(0, shade(def.color, 0.6));
        g.addColorStop(0.5, shade(def.color, 1.4));
        g.addColorStop(1, shade(def.color, 0.6));
        ctx.fillStyle = g;
        rr(ctx, w * 0.3, h * 0.15, w * 0.4, h * 0.7, m * 0.18);
        ctx.fill();
        ctx.fillStyle = acc;
        ctx.fillRect(w * 0.3, h * 0.46, w * 0.4, h * 0.08);
      } else if (cat === 'windtrap' || cat === 'cosmic') {
        ctx.fillStyle = shade(def.color, 1.4);
        ctx.beginPath();
        ctx.ellipse(cx, cy, m * 0.36, m * 0.3, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shade(def.color, 0.7);
        ctx.beginPath();
        ctx.ellipse(cx + m * 0.03, cy + m * 0.03, m * 0.27, m * 0.21, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.03;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - m * 0.18, cy - m * 0.24);
        ctx.stroke();
      } else if (cat === 'pressure') {
        ctx.fillStyle = '#ced4da';
        ctx.beginPath();
        ctx.moveTo(cx, h * 0.18);
        ctx.lineTo(w * 0.72, cy);
        ctx.lineTo(cx, h * 0.82);
        ctx.lineTo(w * 0.28, cy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = acc;
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.06, 0, Math.PI * 2);
        ctx.fill();
      } else if (cat === 'farming') {
        panelGrid(ctx, w * 0.15, h * 0.15, w * 0.7, h * 0.7, 3, 3, '#2e8b57');
      } else if (cat === 'electrolysis' || cat === 'chemistry' || cat === 'separation' || cat === 'kreep' || cat === 'cryo') {
        const tanks = def.w >= 3 ? 3 : 2;
        for (let n = 0; n < tanks; ++n) {
          const x = w * (0.2 + (n * 0.6) / Math.max(1, tanks - 1));
          const tankGrad = ctx.createRadialGradient(x - m * 0.04, h * 0.38, 1, x, h * 0.42, m * 0.14);
          tankGrad.addColorStop(0, '#ffffff');
          tankGrad.addColorStop(0.5, acc);
          tankGrad.addColorStop(1, shade(acc, 0.4));
          ctx.fillStyle = tankGrad;
          ctx.beginPath();
          ctx.arc(x, h * 0.42, m * (tanks === 3 ? 0.11 : 0.15), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = m * 0.03;
        ctx.beginPath();
        ctx.moveTo(w * 0.15, h * 0.72);
        ctx.lineTo(w * 0.85, h * 0.72);
        ctx.stroke();
      } else if (cat === 'isotope') {
        ctx.fillStyle = '#20232a';
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.03;
        ctx.stroke();
      } else if (cat === 'particle' || cat === 'exotic' || cat === 'quantum') {
        ctx.strokeStyle = acc;
        ctx.lineWidth = m * 0.05;
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = shade(def.color, 0.5);
        ctx.beginPath();
        ctx.arc(cx, cy, m * 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = shade(def.color, 0.75);
        rr(ctx, w * 0.18, h * 0.18, w * 0.64, h * 0.64, m * 0.06);
        ctx.fill();
        ctx.fillStyle = acc;
        ctx.fillRect(w * 0.18, h * 0.18, w * 0.64, m * 0.05);
        vents(ctx, w * 0.24, h * 0.3, w * 0.1, h * 0.45, 5);
      }
      bolts(ctx, w, h, inset);
    }
  }
};

export const buildingSprite = (def: BuildingDef, z: number): HTMLCanvasElement => {
  const zq = z < 8 ? Math.max(2, Math.round(z)) : Math.round(z / 2) * 2;
  const key = `${def.id}:${zq}`;
  const cached = cache.get(key);
  if (cached) {
    return cached;
  }
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(def.w * zq));
  c.height = Math.max(1, Math.ceil(def.h * zq));
  const ctx = c.getContext('2d');
  if (ctx) {
    decorate(ctx, def, c.width, c.height, zq);
  }
  if (cache.size > 900) {
    cache.clear();
  }
  cache.set(key, c);
  return c;
};
