import { audio } from '../audio';
import { MENU_ORDER } from '../data/buildings';
import { handSweep } from '../sim/systems';
import { H, W } from '../sim/world';
import type { GhostTile } from './view';
import { screenToWorld } from './view';
import type { UI } from './ui';
import type { PanelName } from './panels';

const MIN_ZOOM = 0.12;
const MAX_ZOOM = 64;

export class Input {
  readonly ui: UI;
  readonly canvas: HTMLCanvasElement;
  keys = new Set<string>();
  private rightDown = false;
  private rightMoved = false;
  private leftDown = false;
  private last = { x: 0, y: 0 };
  private dragStart: { x: number; y: number } | null = null;
  private lastPlaced: { x: number; y: number } | null = null;
  onSave: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, ui: UI) {
    this.canvas = canvas;
    this.ui = ui;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.keydown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.ui.view.broomActive = false;
      audio.broom(false);
    });
  }

  get view() {
    return this.ui.view;
  }

  get game() {
    return this.ui.game;
  }

  private updateHover(sx: number, sy: number) {
    const v = this.view;
    if (sx !== v.mouseX || sy !== v.mouseY) {
      v.movedAt = performance.now();
    }
    v.mouseX = sx;
    v.mouseY = sy;
    const [wx, wy] = screenToWorld(v, sx, sy);
    v.worldX = wx;
    v.worldY = wy;
    v.hoverX = Math.floor(wx);
    v.hoverY = Math.floor(wy);
    v.hovered = this.game.entityAt(v.hoverX, v.hoverY);
  }

  private down(e: PointerEvent) {
    audio.ensure();
    this.canvas.setPointerCapture(e.pointerId);
    this.updateHover(e.clientX, e.clientY);
    this.last = { x: e.clientX, y: e.clientY };
    const v = this.view;
    if (e.button === 2 || e.button === 1) {
      this.rightDown = true;
      this.rightMoved = false;
      return;
    }
    if (e.button !== 0) {
      return;
    }
    this.leftDown = true;
    switch (v.tool) {
      case 'select':
        this.ui.select(v.hovered);
        if (v.hovered) {
          audio.play('click');
        }
        break;
      case 'broom':
        v.broomActive = true;
        v.brushLast = { x: v.worldX, y: v.worldY };
        v.brushYield = 0;
        this.ui.hideTip();
        break;
      case 'remove':
        v.removeRect = { x0: v.hoverX, y0: v.hoverY, x1: v.hoverX, y1: v.hoverY };
        break;
      case 'build': {
        const def = v.buildDef;
        if (!def) {
          break;
        }
        if (def.kind === 'belt' || def.id === 'pipe') {
          this.dragStart = { x: v.hoverX, y: v.hoverY };
          v.dragLine = [{ x: v.hoverX, y: v.hoverY, rot: v.rot }];
        } else {
          this.placeAtHover();
        }
        break;
      }
    }
  }

  private placeAtHover() {
    const v = this.view;
    const def = v.buildDef;
    if (!def) {
      return;
    }
    const x = v.hoverX - Math.floor((def.w - 1) / 2);
    const y = v.hoverY - Math.floor((def.h - 1) / 2);
    const issue = this.game.placementIssue(def, x, y);
    if (issue) {
      if (!this.lastPlaced) {
        this.ui.toast(issue, 'warn');
        audio.play('error');
      }
      return;
    }
    const e = this.game.place(def.id, x, y, v.rot);
    if (e) {
      audio.play('place');
      this.lastPlaced = { x, y };
    }
  }

  private beltPath(sx: number, sy: number, ex: number, ey: number): GhostTile[] {
    const dx = ex - sx;
    const dy = ey - sy;
    if (dx === 0 && dy === 0) {
      return [{ x: sx, y: sy, rot: this.view.rot }];
    }
    const tiles: GhostTile[] = [];
    const hx = dx > 0 ? 0 : 2;
    const vy = dy > 0 ? 1 : 3;
    if (Math.abs(dx) >= Math.abs(dy)) {
      for (let n = 0; n <= Math.abs(dx); ++n) {
        tiles.push({ x: sx + Math.sign(dx) * n, y: sy, rot: hx });
      }
      if (dy !== 0) {
        tiles[tiles.length - 1]!.rot = vy;
        for (let n = 1; n <= Math.abs(dy); ++n) {
          tiles.push({ x: ex, y: sy + Math.sign(dy) * n, rot: vy });
        }
      }
    } else {
      for (let n = 0; n <= Math.abs(dy); ++n) {
        tiles.push({ x: sx, y: sy + Math.sign(dy) * n, rot: vy });
      }
      if (dx !== 0) {
        tiles[tiles.length - 1]!.rot = hx;
        for (let n = 1; n <= Math.abs(dx); ++n) {
          tiles.push({ x: sx + Math.sign(dx) * n, y: ey, rot: hx });
        }
      }
    }
    return tiles;
  }

  private move(e: PointerEvent) {
    const v = this.view;
    const ddx = e.clientX - this.last.x;
    const ddy = e.clientY - this.last.y;
    this.last = { x: e.clientX, y: e.clientY };
    if (this.rightDown) {
      if (Math.abs(ddx) + Math.abs(ddy) > 0) {
        this.rightMoved = true;
      }
      v.camX -= ddx / v.zoom;
      v.camY -= ddy / v.zoom;
    }
    if (e.target !== this.canvas && !this.leftDown && !this.rightDown) {
      v.hovered = null;
      return;
    }
    this.updateHover(e.clientX, e.clientY);
    if (this.leftDown) {
      if (v.tool === 'build' && v.buildDef) {
        if ((v.buildDef.kind === 'belt' || v.buildDef.id === 'pipe') && this.dragStart) {
          v.dragLine = this.beltPath(this.dragStart.x, this.dragStart.y, v.hoverX, v.hoverY);
          const last = v.dragLine[v.dragLine.length - 1];
          if (last && v.dragLine.length > 1) {
            v.rot = last.rot;
          }
        } else if (v.buildDef.kind === 'pylon') {
          const reach = v.buildDef.capacity ?? 8;
          if (this.lastPlaced && Math.hypot(v.hoverX - this.lastPlaced.x, v.hoverY - this.lastPlaced.y) >= reach - 0.5) {
            this.placeAtHover();
          }
        } else if (v.buildDef.w <= 2 && this.lastPlaced) {
          const dx = Math.abs(v.hoverX - Math.floor((v.buildDef.w - 1) / 2) - this.lastPlaced.x);
          const dy = Math.abs(v.hoverY - Math.floor((v.buildDef.h - 1) / 2) - this.lastPlaced.y);
          if (dx >= v.buildDef.w || dy >= v.buildDef.h) {
            this.placeAtHover();
          }
        }
      } else if (v.tool === 'remove' && v.removeRect) {
        v.removeRect.x1 = v.hoverX;
        v.removeRect.y1 = v.hoverY;
      }
    }
  }

  private up(e: PointerEvent) {
    const v = this.view;
    if (e.button === 2 || e.button === 1) {
      if (this.rightDown && !this.rightMoved && e.button === 2) {
        if (v.dragLine) {
          v.dragLine = null;
          this.dragStart = null;
        } else if (v.tool !== 'select') {
          this.ui.setTool('select');
        } else {
          this.ui.select(null);
        }
      }
      this.rightDown = false;
      return;
    }
    if (e.button !== 0 || !this.leftDown) {
      return;
    }
    this.leftDown = false;
    this.lastPlaced = null;
    if (v.broomActive) {
      if (v.tool === 'broom' && !this.ui.panels.current) {
        this.updateHover(e.clientX, e.clientY);
        handSweep(this.game, v.worldX, v.worldY, 0.016, v.brushLast);
      }
      v.brushLast = undefined;
      v.broomActive = false;
      audio.broom(false);
    }
    if (v.tool === 'build' && v.buildDef && v.dragLine) {
      let placed = 0;
      let failed = '';
      for (const t of v.dragLine) {
        const existing = this.game.entityAt(t.x, t.y);
        if (existing && (existing.def.kind !== 'belt' || v.buildDef.kind !== 'belt')) {
          continue;
        }
        const res = this.game.place(v.buildDef.id, t.x, t.y, t.rot);
        if (res) {
          ++placed;
        } else if (!failed) {
          failed = this.game.placementIssue(v.buildDef, t.x, t.y) ?? 'Nicht genug Material';
        }
      }
      if (placed) {
        audio.play('place');
      }
      if (failed && placed < v.dragLine.length) {
        this.ui.toast(failed, 'warn');
      }
      v.dragLine = null;
      this.dragStart = null;
    }
    if (v.tool === 'remove' && v.removeRect) {
      const r = v.removeRect;
      const xa = Math.min(r.x0, r.x1);
      const xb = Math.max(r.x0, r.x1);
      const ya = Math.min(r.y0, r.y1);
      const yb = Math.max(r.y0, r.y1);
      const hit = new Set<number>();
      for (let y = ya; y <= yb; ++y) {
        for (let x = xa; x <= xb; ++x) {
          const ent = this.game.entityAt(x, y);
          if (ent && !hit.has(ent.id) && ent.def.kind !== 'hq') {
            hit.add(ent.id);
            this.game.remove(ent);
          }
        }
      }
      if (hit.size) {
        audio.play('remove');
        if (v.selected && hit.has(v.selected.id)) {
          this.ui.select(null);
        }
      }
      v.removeRect = null;
    }
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const v = this.view;
    const [wx, wy] = screenToWorld(v, e.clientX, e.clientY);
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018));
    const nz = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, v.zoom * factor));
    v.zoom = nz;
    v.targetZoom = nz;
    v.camX = wx - (e.clientX - v.width / 2) / nz;
    v.camY = wy - (e.clientY - v.height / 2) / nz;
  }

  private keydown(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      if (e.key === 'Escape') {
        target.blur();
      }
      return;
    }
    const k = e.key.toLowerCase();
    const v = this.view;
    const ui = this.ui;
    if ((e.ctrlKey || e.metaKey) && k === 's') {
      e.preventDefault();
      this.onSave?.();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }
    this.keys.add(k);
    const panelKeys: Record<string, PanelName> = { f: 'research', i: 'storage', p: 'colony', l: 'stats', t: 'trade', c: 'codex', h: 'help', n: 'log' };
    if (k === 'escape') {
      if (ui.panels.current) {
        ui.panels.close();
      } else if (v.dragLine) {
        v.dragLine = null;
      } else if (v.tool !== 'select') {
        ui.setTool('select');
      } else {
        ui.select(null);
      }
      return;
    }
    if (panelKeys[k]) {
      ui.panels.toggle(panelKeys[k]);
      return;
    }
    if (ui.panels.current) {
      return;
    }
    if (k === ' ') {
      e.preventDefault();
      ui.setSpeed(0);
      return;
    }
    if (k === 'r') {
      if (v.tool === 'select' && v.hovered && v.hovered.beltLike) {
        v.hovered.rot = (v.hovered.rot + (e.shiftKey ? 3 : 1)) % 4;
        this.game.topologyDirty = true;
        return;
      }
      v.rot = (v.rot + (e.shiftKey ? 3 : 1)) % 4;
      return;
    }
    if (k === 'q') {
      if (v.hovered && v.hovered.def.kind !== 'hq') {
        ui.selectBuild(v.hovered.def);
        v.rot = v.hovered.rot;
      } else {
        ui.setTool('select');
      }
      return;
    }
    if (k === 'b') {
      ui.setTool(v.tool === 'broom' ? 'select' : 'broom');
      return;
    }
    if (k === 'x') {
      ui.setTool(v.tool === 'remove' ? 'select' : 'remove');
      return;
    }
    if (k === 'delete' || k === 'backspace') {
      if (v.selected && v.selected.def.kind !== 'hq') {
        this.game.remove(v.selected);
        audio.play('remove');
        ui.select(null);
      }
      return;
    }
    if (k === 'home') {
      ui.goHome();
      return;
    }
    const cat = MENU_ORDER.find((m) => m.key === k);
    if (cat) {
      if (v.tool === 'build') {
        ui.setTool('select');
      }
      ui.category = cat.id;
      ui.renderBuildButtons();
    }
  }

  update(dt: number) {
    const v = this.view;
    const speed = (this.keys.has('shift') ? 1400 : 600) * dt / v.zoom;
    if (this.keys.has('w') || this.keys.has('arrowup')) {
      v.camY -= speed;
    }
    if (this.keys.has('s') || this.keys.has('arrowdown')) {
      v.camY += speed;
    }
    if (this.keys.has('a') || this.keys.has('arrowleft')) {
      v.camX -= speed;
    }
    if (this.keys.has('d') || this.keys.has('arrowright')) {
      v.camX += speed;
    }
    v.camX = Math.max(-50, Math.min(W + 50, v.camX));
    v.camY = Math.max(-50, Math.min(H + 50, v.camY));
  }
}
