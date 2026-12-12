import { createSimplex, fbm, mulberry32 } from '../sim/noise';
import { $, esc, fmtTime } from './dom';

const drawMoon = (size: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) {
    return c;
  }
  const img = ctx.createImageData(size, size);
  const n1 = createSimplex(7);
  const n2 = createSimplex(9);
  const rand = mulberry32(42);
  const craters: [number, number, number][] = [];
  for (let k = 0; k < 160; ++k) {
    const u = rand();
    craters.push([rand() * 2 - 1, rand() * 2 - 1, 0.015 + u * u * u * 0.16]);
  }
  const r = size / 2;
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const nx = (x - r) / r;
      const ny = (y - r) / r;
      const d2 = nx * nx + ny * ny;
      const p = (y * size + x) * 4;
      if (d2 > 1) {
        img.data[p + 3] = 0;
        continue;
      }
      const nz = Math.sqrt(1 - d2);
      const u = nx / (1 + nz * 0.2);
      const v = ny / (1 + nz * 0.2);
      const mare = Math.max(0, fbm(n1, u * 1.6 + 3, v * 1.6 + 1, 4) - 0.05) * 1.8;
      let h = fbm(n2, u * 6, v * 6, 4) * 0.12;
      for (const [cx, cy, cr] of craters) {
        const dd = Math.hypot(u - cx, v - cy) / cr;
        if (dd < 1.4) {
          h += dd < 1 ? (dd * dd - 1) * 0.25 : 0;
          h += 0.08 * Math.exp(-((dd - 1) * (dd - 1)) / 0.02);
        }
      }
      const light = Math.max(0, nx * -0.55 + ny * -0.35 + nz * 0.76);
      const base = 0.75 - Math.min(0.42, mare * 0.45) + h * 0.6;
      const k = Math.max(0, base * (0.12 + light * 1.05));
      const tint = [1, 0.97, 0.9];
      img.data[p] = Math.min(255, 215 * k * tint[0]!);
      img.data[p + 1] = Math.min(255, 210 * k * tint[1]!);
      img.data[p + 2] = Math.min(255, 200 * k * tint[2]!);
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
};

export interface TitleActions {
  onNew: (seed: number) => void;
  onContinue: (() => void) | null;
  savedAt: number | null;
  colony: { seed: number; time: number } | null;
}

export const showTitle = (actions: TitleActions) => {
  const root = $('#title');
  root.style.display = 'flex';
  const defaultSeed = Math.floor(Math.random() * 99999);
  root.innerHTML = `<canvas class="bg"></canvas>
    <div class="content">
      <div class="eyebrow">Mission Selene</div>
      <h1>Staub<span class="dust">werk</span></h1>
      <p class="tagline">Mit dem ersten Besenstrich gewinnt ihr Mondstaub. Baut daraus eine Kolonie und die Maschinen, die auch das letzte Korn erreichen.</p>
      <div class="actions">
        ${actions.onContinue ? `<button class="btn primary" id="t-continue">Kolonie fortsetzen</button><span style="color:var(--muted);font-size:12px;margin-top:-4px">${actions.colony ? `Mond ${actions.colony.seed} · Spielzeit ${fmtTime(actions.colony.time)}<br>` : ''}Gespeichert ${esc(new Date(actions.savedAt ?? 0).toLocaleString('de-DE'))}</span>` : ''}
        <button class="btn ${actions.onContinue ? '' : 'primary'}" id="t-new">Neue Kolonie gründen</button>
        <div class="seed-row">Mond-Nummer <input class="field" id="t-seed" type="number" value="${defaultSeed}"></div>
      </div>
    </div>
    <div class="footer"><span>2.048 × 2.048 Felder</span><span>Sieben Zeitalter</span><span>Vom Besen zum Quantenfeld</span></div>`;
  const bg = root.querySelector<HTMLCanvasElement>('canvas.bg');
  const moon = drawMoon(560);
  let raf = 0;
  const stars = Array.from({ length: 260 }, () => [Math.random(), Math.random(), Math.random()] as const);
  const render = (t: number) => {
    if (!bg) {
      return;
    }
    const w = Math.round(bg.clientWidth * devicePixelRatio);
    const h = Math.round(bg.clientHeight * devicePixelRatio);
    if (bg.width !== w || bg.height !== h) {
      bg.width = w;
      bg.height = h;
    }
    const ctx = bg.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.clearRect(0, 0, w, h);
    for (const [x, y, b] of stars) {
      ctx.fillStyle = `rgba(220,225,255,${0.25 + b * 0.6 * (0.7 + Math.sin(t / 900 + b * 20) * 0.3)})`;
      ctx.fillRect(x * w, y * h, devicePixelRatio, devicePixelRatio);
    }
    const size = Math.min(h * 0.82, w * 0.5);
    const mx = w * 0.7 - size / 2;
    const my = h * 0.5 - size / 2 + Math.sin(t / 3000) * 6;
    const glow = ctx.createRadialGradient(mx + size / 2, my + size / 2, size * 0.45, mx + size / 2, my + size / 2, size * 0.62);
    glow.addColorStop(0, 'rgba(180,190,220,0.18)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(moon, mx, my, size, size);
    const sx = mx + size * 0.72;
    const sy = my + size * 0.6;
    for (let n = 0; n < 40; ++n) {
      const a = t / 400 + n * 0.7;
      const d = ((t / 20 + n * 13) % 60) * (size / 900);
      ctx.fillStyle = `rgba(230,220,200,${0.5 - d / (size / 15)})`;
      ctx.beginPath();
      ctx.arc(sx + Math.cos(a) * d * 2, sy + Math.sin(a) * d - d * 0.8, size * 0.004, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(render);
  };
  raf = requestAnimationFrame(render);
  const close = () => {
    cancelAnimationFrame(raf);
    root.style.display = 'none';
    root.innerHTML = '';
  };
  root.querySelector('#t-new')?.addEventListener('click', () => {
    const seed = Number(($<HTMLInputElement>('#t-seed')).value) || defaultSeed;
    close();
    actions.onNew(seed);
  });
  root.querySelector('#t-continue')?.addEventListener('click', () => {
    close();
    actions.onContinue?.();
  });
};
