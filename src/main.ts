import './ui/style.css';
import { audio } from './audio';
import { ITEM_LIST } from './data/items';
import { TECH_LIST } from './data/research';
import { prepareIcons } from './render/icons';
import { Renderer } from './render/renderer';
import { deserialize, readSave, serialize, writeSave, type SaveData } from './save';
import { Game, idx } from './sim/game';
import { handSweep, step } from './sim/systems';
import { generateWorld } from './sim/world';
import { $ } from './ui/dom';
import { Input } from './ui/input';
import { showTitle } from './ui/title';
import { UI } from './ui/ui';
import { createView, screenToWorld } from './ui/view';

const canvas = $<HTMLCanvasElement>('#game');
const params = new URLSearchParams(location.search);
prepareIcons();

let game: Game | null = null;
let renderer: Renderer | null = null;
let ui: UI | null = null;
let input: Input | null = null;
let running = false;
let overCanvas = false;
let lastSave = performance.now();
let victoryShown = false;

const view = createView(1024, 1024);

const resize = () => {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  view.dpr = dpr;
  view.width = window.innerWidth;
  view.height = window.innerHeight;
  canvas.width = Math.floor(view.width * dpr);
  canvas.height = Math.floor(view.height * dpr);
};
window.addEventListener('resize', resize);
resize();

const loading = async (p: number, label: string) => {
  $('#loading').classList.add('show');
  $('#loading-bar').style.width = `${Math.round(p * 100)}%`;
  $('#loading-label').textContent = label;
  await new Promise((r) => setTimeout(r, 0));
};

const hideLoading = () => $('#loading').classList.remove('show');

const save = async (slot = 'slot1', quiet = false) => {
  if (!game) {
    return;
  }
  try {
    await writeSave(slot, serialize(game, view));
    lastSave = performance.now();
    if (!quiet) {
      ui?.toast('Spielstand gespeichert.', 'good');
    }
  } catch (err) {
    ui?.toast(`Speichern fehlgeschlagen: ${String(err)}`, 'bad');
  }
};

const begin = (g: Game, cam?: { camX: number; camY: number; zoom: number }) => {
  game = g;
  g.dev = params.has('dev');
  if (!renderer) {
    renderer = new Renderer(canvas, g);
  } else {
    renderer.setGame(g);
  }
  if (!ui) {
    ui = new UI(g, view, renderer);
    ui.onSave = () => void save();
    ui.onQuit = () => {
      void save('slot1', true).then(() => location.reload());
    };
    input = new Input(canvas, ui);
    input.onSave = () => void save();
    canvas.addEventListener('pointerenter', () => (overCanvas = true));
    canvas.addEventListener('pointerleave', () => {
      overCanvas = false;
      ui?.hideTip();
    });
  } else {
    ui.attach(g);
  }
  view.camX = cam?.camX ?? g.world.startX + 2;
  view.camY = cam?.camY ?? g.world.startY + 2;
  view.zoom = cam?.zoom ?? 26;
  view.targetZoom = view.zoom;
  ui.select(null);
  ui.renderBuildButtons();
  hideLoading();
  victoryShown = g.victory;
  exposeDev();
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
};

let last = performance.now();
let uiAcc = 0;
let tipAcc = 0;

const loop = (now: number) => {
  const dt = Math.min(1, (now - last) / 1000);
  last = now;
  const g = game;
  if (g && renderer && ui && input) {
    input.update(Math.min(0.1, dt));
    const [wx, wy] = screenToWorld(view, view.mouseX, view.mouseY);
    view.worldX = wx;
    view.worldY = wy;
    view.hoverX = Math.floor(wx);
    view.hoverY = Math.floor(wy);
    view.hovered = overCanvas ? g.entityAt(view.hoverX, view.hoverY) : null;
    if (view.broomActive && view.tool === 'broom' && !ui.panels.current) {
      const before = g.totalDustCollected;
      const swept = handSweep(g, view.worldX, view.worldY, dt, view.brushLast);
      view.brushLast = { x: view.worldX, y: view.worldY };
      view.brushDust = swept;
      view.brushYield += g.totalDustCollected - before;
      audio.broom(swept > 0, Math.min(1, swept / 200));
    } else if (view.brushDust || view.brushYield || view.broomActive) {
      view.broomActive = false;
      view.brushLast = undefined;
      view.brushDust = 0;
      view.brushYield = 0;
      audio.broom(false);
    }
    if (ui.panels.current !== 'intro') {
      g.frame(dt, step);
    }
    renderer.draw(g, view, Math.min(0.1, dt));
    uiAcc += dt;
    if (uiAcc > 0.25) {
      uiAcc = 0;
      ui.update();
    }
    tipAcc += dt;
    if (tipAcc > 0.08) {
      tipAcc = 0;
      if (overCanvas && !view.broomActive && !ui.panels.current) {
        const tip = ui.worldTip();
        if (tip) {
          ui.showTip(tip, view.mouseX + 18, view.mouseY + 18);
        } else {
          ui.hideTip();
        }
      }
    }
    if (g.victory && !victoryShown) {
      victoryShown = true;
      g.paused = true;
      ui.panels.open('victory');
    }
    if (now - lastSave > 180000) {
      lastSave = now;
      void save('slot1', true);
    }
  }
  requestAnimationFrame(loop);
};

const startNew = async (seed: number) => {
  const world = await generateWorld(seed, loading);
  const g = new Game(world);
  g.setupNew();
  begin(g);
  if (!params.has('nointro')) {
    ui?.panels.open('intro');
  }
};

const continueGame = async (data: SaveData) => {
  const g = await deserialize(data, loading);
  begin(g, { camX: data.camX, camY: data.camY, zoom: data.zoom });
  ui?.toast('Kolonie geladen.', 'good');
};

const exposeDev = () => {
  const w = window as unknown as Record<string, unknown>;
  w.game = game;
  w.view = view;
  w.dev = {
    unlockAll: () => TECH_LIST.forEach((t) => game?.completeResearch(t.id)),
    unlock: (id: string) => game?.completeResearch(id),
    give: (id: string, n = 100) => {
      if (game) {
        game.stock[idx(id)] = game.stock[idx(id)]! + n;
      }
    },
    giveAll: (n = 500) => {
      if (game) {
        ITEM_LIST.forEach((it) => (game!.stock[idx(it.id)] = game!.stock[idx(it.id)]! + n));
        game.credits += 1e7;
      }
    },
    credits: (n: number) => {
      if (game) {
        game.credits += n;
      }
    },
    speed: (s: number) => {
      if (game) {
        game.speed = s;
      }
    },
    advance: (seconds: number) => {
      if (game) {
        for (let n = 0; n < seconds * 60; ++n) {
          if (game.topologyDirty) {
            game.rebuildTopology();
          }
          step(game, 1 / 60);
          game.time += 1 / 60;
        }
      }
    },
    save: () => save(),
  };
};

const boot = async () => {
  let data: SaveData | null = null;
  try {
    data = await readSave('slot1');
  } catch {
    data = null;
  }
  const seedParam = params.get('seed');
  if (params.has('new') || seedParam) {
    $('#title').style.display = 'none';
    await startNew(Number(seedParam) || 4242);
    return;
  }
  showTitle({
    onNew: (seed) => void startNew(seed),
    onContinue: data ? () => void continueGame(data) : null,
    savedAt: data?.savedAt ?? null,
    colony: data ? { seed: data.seed, time: data.time } : null,
  });
};

void boot();
