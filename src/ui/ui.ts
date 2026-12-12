import { BUILDING_LIST, BUILDINGS, MENU_ORDER, RESONATOR_STAGES } from '../data/buildings';
import { ITEMS, ITEM_LIST } from '../data/items';
import { POP_TIERS } from '../data/population';
import { TECHS, TECH_UNIT_TIME } from '../data/research';
import type { BuildingDef, MenuCategory } from '../data/types';
import { audio } from '../audio';
import { buildingSprite } from '../render/sprites';
import type { Renderer } from '../render/renderer';
import type { Entity } from '../sim/entity';
import { BOT_ITEM, type Game, RESONANCE_RADIUS, idx } from '../sim/game';
import { MISSIONS } from '../sim/missions';
import { POI_TYPES } from '../sim/pois';
import { MODULES, moduleEffect, moduleSlots } from '../data/modules';
import { availableRecipes, FUEL_REACH, launchSatellite, repair, repairAll, sendsDustToStock } from '../sim/systems';
import { DEPOSIT_ITEMS, H, MOON_TILES, TERRAIN_NAMES, W } from '../sim/world';
import { $, chip, el, esc, fmt, fmtPower, fmtTime, icon, miniIcons } from './dom';
import { Panels, type PanelName } from './panels';
import type { Tool, View } from './view';

const LED = (e: Entity): string => {
  if (e.damaged || (e.def.power > 0 && (e.netId < 0 || e.power < 0.05))) {
    return 'bad';
  }
  return e.active ? 'ok' : 'idle';
};

export class UI {
  game: Game;
  readonly view: View;
  readonly renderer: Renderer;
  readonly panels: Panels;
  category: MenuCategory = 'logistik';
  private inspectorEl: HTMLElement;
  private tooltipEl: HTMLElement;
  private toastsEl: HTMLElement;
  private missionEl: HTMLElement;
  private buildbarEl: HTMLElement;
  private hudEl: HTMLElement;
  private minimapCanvas: HTMLCanvasElement;
  private gaugeCanvas: HTMLCanvasElement;
  private clockCanvas: HTMLCanvasElement;
  private lastInspector = '';
  private picker: 'filter' | 'module' | null = null;
  private pickerQuery = '';
  private missionMin = false;
  private unsub: (() => void) | null = null;
  onSave: (() => void) | null = null;
  onQuit: (() => void) | null = null;

  constructor(game: Game, view: View, renderer: Renderer) {
    this.game = game;
    this.view = view;
    this.renderer = renderer;
    const root = $('#ui');
    root.innerHTML = `
      <div id="hud-top"></div>
      <div id="missions" class="panel"></div>
      <div id="toasts"></div>
      <div id="buildbar" class="panel"></div>
      <div id="minimap" class="panel"><canvas width="220" height="220"></canvas><div class="mm-row"></div></div>
      <div id="inspector" class="panel" style="display:none"></div>
      <div id="tooltip" class="panel"></div>
      <div id="modal-root"></div>`;
    this.hudEl = $('#hud-top');
    this.inspectorEl = $('#inspector');
    this.tooltipEl = $('#tooltip');
    this.toastsEl = $('#toasts');
    this.missionEl = $('#missions');
    this.buildbarEl = $('#buildbar');
    this.minimapCanvas = $<HTMLCanvasElement>('#minimap canvas');
    this.panels = new Panels(this);
    this.buildHud();
    this.gaugeCanvas = $<HTMLCanvasElement>('#gauge canvas');
    this.clockCanvas = $<HTMLCanvasElement>('.clock canvas');
    this.buildBuildbar();
    this.bindMinimap();
    this.bindInspector();
    this.attach(game);
  }

  attach(game: Game) {
    this.game = game;
    this.unsub?.();
    this.unsub = game.on((n) => {
      this.toast(n.text, n.kind, n.x, n.y);
      if (n.kind === 'good' && n.text.startsWith('Forschung')) {
        audio.play('research');
      } else if (n.kind === 'good') {
        audio.play('good');
      } else if (n.kind === 'warn') {
        audio.play('warn');
      } else if (n.kind === 'bad') {
        audio.play('impact');
      }
    });
  }

  private buildHud() {
    this.hudEl.innerHTML = `
      <div class="stats-strip panel">
        <div class="stat" data-tip="credits"><div><div class="label">Credits</div><div class="value num" id="s-credits">0</div><div class="delta num" id="s-delta"></div></div></div>
        <div class="stat" data-tip="pop" data-open="colony"><div><div class="label">Bevölkerung</div><div class="pop-dots" id="s-pop"></div></div></div>
        <div class="stat" data-tip="power"><div><div class="label">Strom</div><div class="value num" id="s-power">0</div><div class="power-bar"><div id="s-powerbar"></div></div></div></div>
        <div class="stat" data-open="research" style="cursor:pointer"><div><div class="label">Forschung</div><div class="value" id="s-research" style="font-size:15px;max-width:170px;overflow:hidden;text-overflow:ellipsis"></div><div class="power-bar"><div id="s-researchbar" style="background:var(--earth)"></div></div></div></div>
      </div>
      <div id="gauge" class="panel" data-open="stats" data-tip="gauge"><canvas width="116" height="116"></canvas><div><div class="big num" id="g-pct">0<small>%</small></div><div class="sub" id="g-sub">des Mondes gefegt</div></div></div>
      <div class="right-cluster">
        <div class="clock panel" data-tip="clock"><canvas width="64" height="64"></canvas><div><div class="label" style="font-size:11px;color:var(--muted)" id="c-phase">Mondtag</div><div class="value num" style="font-family:var(--cond);font-size:18px;font-weight:600" id="c-time"></div></div></div>
        <div class="speed panel" id="speed">
          <button data-speed="0" title="Pause (Leertaste)">❚❚</button>
          <button data-speed="1">1×</button>
          <button data-speed="3">3×</button>
          <button data-speed="10">10×</button>
          <button data-speed="30">30×</button>
        </div>
        <div class="menu-btns panel">
          <button data-open="research" title="Forschung (F)"><b>F</b><span>Forschung</span></button>
          <button data-open="storage" title="Kolonielager (I)"><b>I</b><span>Lager</span></button>
          <button data-open="colony" title="Kolonie (P)"><b>P</b><span>Kolonie</span></button>
          <button data-open="stats" title="Statistik (L)"><b>L</b><span>Statistik</span></button>
          <button data-open="trade" title="Erdhandel (T)"><b>T</b><span>Handel</span></button>
          <button data-open="codex" title="Kodex (C)"><b>C</b><span>Kodex</span></button>
          <button data-open="log" title="Meldungen (N)"><b>N</b><span>Meldungen</span></button>
          <button data-open="help" title="Hilfe und Menü (H)"><b>H</b><span>Menü</span></button>
          <button id="mute-btn" title="Ton an/aus"><b>${audio.muted ? '🔇' : '🔊'}</b><span>Ton</span></button>
        </div>
      </div>`;
    this.hudEl.addEventListener('pointerdown', (ev) => {
      const t = ev.target as HTMLElement;
      const open = t.closest<HTMLElement>('[data-open]');
      if (open?.dataset.open) {
        audio.play('click');
        this.panels.toggle(open.dataset.open as PanelName);
        return;
      }
      const sp = t.closest<HTMLElement>('[data-speed]');
      if (sp?.dataset.speed !== undefined) {
        audio.play('click');
        this.setSpeed(Number(sp.dataset.speed));
        return;
      }
      if (t.closest('#mute-btn')) {
        audio.setMuted(!audio.muted);
        $('#mute-btn b').textContent = audio.muted ? '🔇' : '🔊';
      }
    });
    this.hudEl.addEventListener('mousemove', (ev) => {
      const tip = (ev.target as HTMLElement).closest<HTMLElement>('[data-tip]')?.dataset.tip;
      if (tip) {
        this.showTip(this.hudTip(tip), ev.clientX, ev.clientY + 18);
      }
    });
    this.hudEl.addEventListener('mouseleave', () => this.hideTip());
  }

  setSpeed(s: number) {
    if (s === 0) {
      this.game.paused = !this.game.paused;
    } else {
      this.game.paused = false;
      this.game.speed = s;
    }
  }

  private hudTip(kind: string): string {
    const g = this.game;
    if (kind === 'credits') {
      return `<b class="t">Credits</b>Steuern: <span class="pos">+${fmt(g.income)}</span> pro Minute<br>Unterhalt: <span class="neg">-${fmt(g.upkeep)}</span> pro Minute<br><span class="desc">Wohlhabende, zufriedene Bewohner zahlen mehr Steuern. Unter null Credits arbeiten alle Betriebe nur mit halber Kraft.</span>`;
    }
    if (kind === 'pop') {
      return `<b class="t">Bevölkerung und Arbeitskräfte</b>${POP_TIERS.map((t) => `${t.plural}: ${fmt(g.tierResidents[t.tier] ?? 0)}, Bedarf ${fmt(g.wfReq[t.tier] ?? 0)}`).join('<br>')}<br><span class="desc">Klicken für Details.</span>`;
    }
    if (kind === 'power') {
      const nets = g.nets.filter((n) => n.members.length > 0);
      return `<b class="t">Stromnetze</b>${nets.length === 0 ? 'Kein Netz' : nets.map((n, k) => `Netz ${k + 1}: ${fmtPower(n.gen)} erzeugt, ${fmtPower(n.demand)} Bedarf${n.capacity > 0 ? `, Akku ${Math.round((n.charge / n.capacity) * 100)}%` : ''}${n.sat < 0.99 ? ` <span class="neg">(${Math.round(n.sat * 100)}%)</span>` : ''}`).join('<br>')}<br><span class="desc">Solarsegel liefern nur am Mondtag. Akkubänke speichern Überschuss für die Nacht.</span>`;
    }
    if (kind === 'gauge') {
      const hist = g.sweptHistory;
      const rate = hist.length >= 7 ? (hist[hist.length - 1]! - hist[hist.length - 7]!) * MOON_TILES : 0;
      const left = MOON_TILES - g.world.sweptCount;
      const eta = rate > 0 ? left / rate : Infinity;
      return `<b class="t">Das Ziel: den ganzen Mond fegen</b>${g.world.sweptCount.toLocaleString('de-DE')} von ${MOON_TILES.toLocaleString('de-DE')} Feldern sind sauber.<br>Kehrleistung zuletzt: ${rate > 0 ? `${fmt(rate)} Felder pro Minute` : 'noch keine'}<br>Bei diesem Tempo: ${eta === Infinity ? 'unendlich' : eta > 60 * 24 * 365 ? 'mehr als ein Jahr' : fmtTime(eta * 60)}. Bessere Kehrtechnik verkürzt das gewaltig.<br>Kartiert: ${((g.world.exploredCount / (MOON_TILES)) * 100).toFixed(2).replace('.', ',')}% der Oberfläche (blauer Ring).<br>Durch Meteoriten neu eingestaubt: ${fmt(g.redustedTotal)} Felder.<br><span class="desc">Klicken für Statistik.</span>`;
    }
    if (kind === 'clock') {
      const p = g.dayPhase();
      return `<b class="t">Mondzyklus</b>Ein Mondtag dauert hier 20 Minuten, die Hälfte davon ist Nacht.<br>Sonne: ${Math.round(g.daylight() * 100)}%<br>Phase: ${Math.round(p * 100)}%<br>Nächster Meteoritenschauer in ${fmt(Math.max(0, g.nextMeteorShower - g.time) / 60)} min`;
    }
    return '';
  }

  private buildBuildbar() {
    const tabs = MENU_ORDER.map((m) => `<button class="tab" data-cat="${m.id}"><kbd>${m.key}</kbd>${m.name}</button>`).join('');
    this.buildbarEl.innerHTML = `<div class="tabs">${tabs}<button class="tab" data-locked aria-pressed="false">Gesperrte zeigen</button><button class="tab" data-fold aria-expanded="true">Bauleiste ▾</button></div><div class="tools-row" id="tools-row"></div>`;
    this.buildbarEl.addEventListener('pointerdown', (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('[data-fold]')) {
        this.foldBuildbar(!this.buildbarEl.classList.contains('folded'));
        return;
      }
      const toggle = t.closest('[data-locked]');
      if (toggle) {
        const show = this.buildbarEl.classList.toggle('show-locked');
        toggle.textContent = show ? 'Gesperrte ausblenden' : 'Gesperrte zeigen';
        toggle.setAttribute('aria-pressed', String(show));
        return;
      }
      const tab = t.closest<HTMLElement>('[data-cat]');
      if (tab?.dataset.cat) {
        audio.play('click');
        this.category = tab.dataset.cat as MenuCategory;
        this.renderBuildButtons();
        return;
      }
      const b = t.closest<HTMLElement>('[data-build]');
      if (b?.dataset.build) {
        audio.play('click');
        const def = BUILDINGS[b.dataset.build];
        if (def) {
          this.selectBuild(def);
        }
        return;
      }
      const tool = t.closest<HTMLElement>('[data-tool]');
      if (tool?.dataset.tool) {
        audio.play('click');
        this.setTool(tool.dataset.tool as Tool);
      }
    });
    this.buildbarEl.addEventListener('mousemove', (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-build]');
      const tool = (ev.target as HTMLElement).closest<HTMLElement>('[data-tool]');
      if (b?.dataset.build) {
        const def = BUILDINGS[b.dataset.build];
        if (def) {
          const r = b.getBoundingClientRect();
          this.showTip(this.buildTip(def), r.left, r.top - 10, true);
        }
      } else if (tool?.dataset.tool) {
        const r = tool.getBoundingClientRect();
        const tips: Record<string, string> = {
          select: '<b class="t">Auswählen (Esc)</b>Gebäude anklicken für Details. Rechte Maustaste ziehen verschiebt die Ansicht.',
          broom: '<b class="t">Besen (B)</b>Mit gedrückter Maustaste Staub von Hand fegen. Der Staub landet im Lager. Gebäude brauchen gefegten Boden.',
          remove: '<b class="t">Abriss (X)</b>Klicken oder Rechteck ziehen, um Gebäude abzureißen. Baukosten werden vollständig erstattet.',
        };
        this.showTip(tips[tool.dataset.tool] ?? '', r.left, r.top - 10, true);
      } else {
        this.hideTip();
      }
    });
    this.buildbarEl.addEventListener('mouseleave', () => this.hideTip());
    this.renderBuildButtons();
  }

  private foldBuildbar(folded: boolean) {
    this.buildbarEl.classList.toggle('folded', folded);
    const button = $('[data-fold]');
    button.textContent = folded ? 'Bauleiste ▴' : 'Bauleiste ▾';
    button.setAttribute('aria-expanded', String(!folded));
    this.hideTip();
  }

  renderBuildButtons() {
    this.foldBuildbar(false);
    const row = $('#tools-row');
    this.buildbarEl.querySelectorAll<HTMLElement>('.tab').forEach((t) => t.classList.toggle('on', t.dataset.cat === this.category));
    const defs = BUILDING_LIST.filter((b) => b.menu === this.category && b.tech !== 'never' && !(b.kind === 'house' && (b.houseTier ?? 1) > 1));
    const v = this.view;
    row.innerHTML = `
      <div class="hand-tools"><button class="bbtn${v.tool === 'select' ? ' on' : ''}" data-tool="select"><div class="glyph">⌖</div><span>Auswahl</span></button>
      <button class="bbtn${v.tool === 'broom' ? ' on' : ''}" data-tool="broom"><kbd>B</kbd><div class="glyph">🧹</div><span>Besen</span></button>
      <button class="bbtn${v.tool === 'remove' ? ' on' : ''}" data-tool="remove"><kbd>X</kbd><div class="glyph" style="color:var(--oxide)">✕</div><span>Abriss</span></button>
      </div>
      ${defs.map((d) => `<button class="bbtn" data-build="${d.id}"><canvas width="72" height="72"></canvas><span>${esc(d.name)}</span></button>`).join('')}`;
    row.querySelectorAll<HTMLElement>('[data-build]').forEach((b) => {
      const def = BUILDINGS[b.dataset.build ?? ''];
      const c = b.querySelector('canvas');
      const ctx = c?.getContext('2d');
      if (!def || !c || !ctx) {
        return;
      }
      const z = 64 / Math.max(def.w, def.h);
      const s = buildingSprite(def, z);
      const dw = def.w * z;
      const dh = def.h * z;
      if (def.kind === 'belt' || def.kind === 'tunnel' || def.kind === 'splitter' || def.kind === 'sorter') {
        ctx.fillStyle = '#25282e';
        ctx.fillRect(10, 18, 52, 36);
        ctx.fillStyle = def.accent;
        ctx.beginPath();
        ctx.moveTo(50, 36);
        ctx.lineTo(28, 24);
        ctx.lineTo(28, 48);
        ctx.fill();
        if (def.kind !== 'belt') {
          ctx.strokeStyle = def.accent;
          ctx.lineWidth = 3;
          ctx.strokeRect(10, 18, 52, 36);
        }
      } else {
        ctx.drawImage(s, (72 - dw) / 2, (72 - dh) / 2, dw, dh);
      }
    });
    this.refreshBuildButtons();
  }

  refreshBuildButtons() {
    const g = this.game;
    this.buildbarEl.querySelectorAll<HTMLElement>('[data-build]').forEach((b) => {
      const def = BUILDINGS[b.dataset.build ?? ''];
      if (!def) {
        return;
      }
      const unlocked = g.isUnlocked(def.tech);
      b.classList.toggle('locked', !unlocked);
      b.classList.toggle('poor', unlocked && !!g.missingCost(def.cost, def.credits));
      b.classList.toggle('on', this.view.tool === 'build' && this.view.buildDef === def);
    });
    this.buildbarEl.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.classList.toggle('on', this.view.tool === b.dataset.tool));
  }

  buildTip(def: BuildingDef): string {
    const g = this.game;
    const unlocked = g.isUnlocked(def.tech);
    const parts = [`<b class="t">${esc(def.name)}</b>`, `<div class="desc">${esc(def.desc)}</div>`];
    if (!unlocked) {
      parts.push(`<div class="warn">Benötigt Forschung: ${esc(TECHS[def.tech ?? '']?.name ?? '')}</div>`);
    }
    parts.push(`<div class="chips" style="margin:6px 0">${def.cost.map(([id, n]) => chip(id, n, g.stock[idx(id)]! < n, true)).join('')}${def.credits ? `<span class="chip plain${g.credits < def.credits ? ' lack' : ''}">◈ ${fmt(def.credits)} Credits</span>` : ''}</div>`);
    const facts: string[] = [`Größe ${def.w}×${def.h}`];
    if (def.power > 0) {
      facts.push(`Strom ${fmtPower(def.power)}`);
    } else if (def.power < 0) {
      facts.push(`Erzeugt ${fmtPower(-def.power)}`);
    }
    if (def.workforce) {
      facts.push(`${def.workforce.n} ${def.workforce.n === 1 ? POP_TIERS[def.workforce.tier - 1]!.name : POP_TIERS[def.workforce.tier - 1]!.plural}`);
    }
    if (def.upkeep) {
      facts.push(`Unterhalt ${fmt(def.upkeep, 1)}/min`);
    }
    if (def.speed && def.kind === 'machine') {
      facts.push(`Tempo ${String(def.speed).replace('.', ',')}×`);
    }
    if (def.radius && def.kind !== 'pylon') {
      facts.push(`Radius ${def.radius}`);
    }
    parts.push(`<div class="desc">${facts.join(', ')}</div>`);
    return parts.join('');
  }

  selectBuild(def: BuildingDef) {
    if (!this.game.isUnlocked(def.tech)) {
      this.toast(`${def.name} ist noch nicht erforscht: ${TECHS[def.tech ?? '']?.name ?? ''}`, 'warn');
      audio.play('error');
      return;
    }
    this.view.tool = 'build';
    this.view.buildDef = def;
    this.category = def.menu;
    this.renderBuildButtons();
  }

  setTool(t: Tool) {
    this.view.tool = t;
    if (t !== 'build') {
      this.view.buildDef = null;
    }
    this.view.dragLine = null;
    this.refreshBuildButtons();
  }

  select(e: Entity | null) {
    this.view.selected = e;
    this.picker = null;
    this.lastInspector = '';
    this.renderInspector();
  }

  toast(text: string, kind: 'info' | 'good' | 'warn' | 'bad' = 'info', x?: number, y?: number) {
    const t = el('div', `toast panel ${kind}`, esc(text));
    if (x !== undefined && y !== undefined) {
      t.title = 'Klicken, um hinzuspringen';
      t.addEventListener('pointerdown', () => {
        this.view.camX = x;
        this.view.camY = y;
      });
    }
    this.toastsEl.prepend(t);
    while (this.toastsEl.children.length > 4) {
      this.toastsEl.lastElementChild?.remove();
    }
    setTimeout(() => t.remove(), 8000);
  }

  showTip(html: string, x: number, y: number, above = false) {
    const t = this.tooltipEl;
    if (!html) {
      this.hideTip();
      return;
    }
    t.innerHTML = html;
    t.style.display = 'block';
    const r = t.getBoundingClientRect();
    let left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x));
    let top = above ? y - r.height : y;
    if (top < 8) {
      top = 8;
    }
    if (top + r.height > window.innerHeight - 8) {
      top = window.innerHeight - r.height - 8;
    }
    if (left < 8) {
      left = 8;
    }
    const insp = this.inspectorEl.style.display !== 'none' ? this.inspectorEl.getBoundingClientRect() : null;
    if (insp && !above && left + r.width > insp.left && top < insp.bottom && top + r.height > insp.top) {
      left = Math.max(8, x - r.width - 36);
    }
    t.style.left = `${left}px`;
    t.style.top = `${top}px`;
  }

  hideTip() {
    this.tooltipEl.style.display = 'none';
  }

  worldTip(): string {
    const g = this.game;
    const v = this.view;
    if (v.tool === 'build' && v.buildDef) {
      const def = v.buildDef;
      const tiles = v.dragLine ?? [{ x: v.hoverX - Math.floor((def.w - 1) / 2), y: v.hoverY - Math.floor((def.h - 1) / 2), rot: v.rot }];
      const t = tiles[tiles.length - 1]!;
      const issue = g.placementIssue(def, t.x, t.y);
      const replacing = def.kind === 'belt' && g.entityAt(t.x, t.y)?.def.kind === 'belt';
      const lines = [`<b class="t">${esc(def.name)}${tiles.length > 1 ? ` ×${tiles.length}` : ''}</b>`, `<div class="chips" style="margin:2px 0 4px">${def.cost.map(([id, n]) => chip(id, n * tiles.length, g.stock[idx(id)]! < n * tiles.length, true)).join('')}${def.credits ? `<span class="chip plain">◈ ${fmt(def.credits * tiles.length)}</span>` : ''}</div>`];
      if (issue && !replacing) {
        lines.push(`<span class="warn">${esc(issue)}</span>`);
      }
      if (def.kind === 'belt' || def.kind === 'tunnel' || def.kind === 'splitter' || def.kind === 'sorter') {
        lines.push('<span class="desc">R dreht. Ziehen legt eine Strecke.</span>');
        const last = tiles[tiles.length - 1]!;
        const first = tiles[0]!;
        const front = g.entityAt(last.x + [1, 0, -1, 0][last.rot]!, last.y + [0, 1, 0, -1][last.rot]!);
        const back = g.entityAt(first.x - [1, 0, -1, 0][first.rot]!, first.y - [0, 1, 0, -1][first.rot]!);
        if (front && !front.beltLike) {
          lines.push(`<span class="pos">▶ beliefert ${esc(front.def.name)}</span>`);
        }
        if (back && !back.beltLike && back.def.kind !== 'pylon') {
          lines.push(`<span style="color:#74c0fc">◀ nimmt Produkte von ${esc(back.def.name)} auf</span>`);
        }
      } else if (def.kind === 'machine' && v.zoom >= 8) {
        lines.push('<span class="desc">Grüne Pfeile: Band liefert hinein. Blaue Pfeile: Band nimmt Produkte auf.</span>');
      } else if (def.kind === 'pylon') {
        const reach = def.capacity ?? 8;
        const linked = [...g.entities.values()].some((n) => (n.def.kind === 'pylon' || n.def.kind === 'hq') && Math.hypot(n.cx - t.x - def.w / 2, n.cy - t.y - def.h / 2) <= Math.min(reach, n.def.kind === 'hq' ? 10 : (n.def.capacity ?? 8)));
        lines.push(linked ? '<span class="pos">Verbindet sich mit dem Netz</span>' : '<span class="warn">Nicht verbunden: kein Mast oder Landemodul in Reichweite</span>');
      }
      if (def.id === 'windtrap' || def.id === 'solar_sail' || def.id === 'solar_park') {
        const terr = g.world.terrain[(t.y + Math.floor(def.h / 2)) * W + t.x + Math.floor(def.w / 2)]!;
        const good = def.id === 'windtrap' ? terr === 0 : terr === 1 || terr === 3 || terr === 5;
        lines.push(good ? `<span class="pos">Standortbonus +${def.id === 'windtrap' ? 50 : 25}%</span>` : `<span class="desc">Kein Standortbonus (${def.id === 'windtrap' ? 'Mare' : 'Hochland oder Kraterwall'} wäre besser)</span>`);
      }
      if (def.needsDeposit) {
        const out = new Map<number, number>();
        for (let y = t.y; y < t.y + def.h; ++y) {
          for (let x = t.x; x < t.x + def.w; ++x) {
            const i = y * W + x;
            if (g.world.deposit[i]! > 0 && g.world.depositAmt[i]! > 0) {
              out.set(g.world.deposit[i]!, (out.get(g.world.deposit[i]!) ?? 0) + g.world.depositAmt[i]!);
            }
          }
        }
        out.forEach((amt, dep) => lines.push(`${chip(DEPOSIT_ITEMS[dep]!, amt, false, true)}`));
      }
      return lines.join('<br>');
    }
    if (v.tool === 'broom') {
      return '';
    }
    const e = v.hovered;
    if (e) {
      if (e.def.kind === 'belt') {
        return e.items.length ? `<b class="t">${esc(e.def.name)}</b>${e.items.map((i) => esc(ITEM_LIST[i.item]!.name)).join(', ')}` : '';
      }
      return `<b class="t">${esc(e.def.name)}</b><span class="desc">${esc(e.status || '')}</span>`;
    }
    const x = v.hoverX;
    const y = v.hoverY;
    if (x < 0 || y < 0 || x >= W || y >= H) {
      return '';
    }
    const poi = g.pois.find((p) => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1 && g.world.explored[p.y * W + p.x]);
    if (poi) {
      const type = POI_TYPES[poi.type]!;
      return `<b class="t">${esc(type.name)}</b><span class="desc">${esc(type.desc)}</span><br>${poi.claimed ? '<span class="pos">Geborgen</span>' : '<span class="warn">Fege die 3×3 Felder frei, um sie zu bergen.</span>'}`;
    }
    const i = y * W + x;
    if (!g.world.explored[i]) {
      return '<b class="t">Unerforscht</b><span class="desc">Vermessungsmasten und Satelliten kartieren neues Gelände.</span>';
    }
    if (v.zoom < 6 || performance.now() - v.movedAt < 700) {
      return '';
    }
    const dust = g.world.dust[i]!;
    const lines = [`<b class="t">${TERRAIN_NAMES[g.world.terrain[i]!]}</b>`, dust > 0 ? `Staubschicht ${Math.round((dust / 255) * 100)}%${dust > 64 ? ' <span class="desc">(zu staubig zum Bauen)</span>' : ''}` : '<span class="pos">Sauber gefegt</span>'];
    const dep = g.world.deposit[i]!;
    if (dep && g.world.depositAmt[i]! > 0) {
      lines.push(g.world.depositVisible(i) ? `Lagerstätte: ${esc(ITEMS[DEPOSIT_ITEMS[dep]!]!.name)} (${fmt(g.world.depositAmt[i]!)})` : '<span class="desc">Unter dem Staub schimmert etwas.</span>');
    }
    return lines.join('<br>');
  }

  private bindMinimap() {
    const c = this.minimapCanvas;
    let drag = false;
    const jump = (ev: PointerEvent) => {
      const r = c.getBoundingClientRect();
      const reg = this.minimapRegion();
      this.view.camX = reg.x + ((ev.clientX - r.left) / r.width) * reg.size;
      this.view.camY = reg.y + ((ev.clientY - r.top) / r.height) * reg.size;
    };
    c.addEventListener('pointerdown', (ev) => {
      drag = true;
      jump(ev);
    });
    window.addEventListener('pointermove', (ev) => drag && this.mmMode === 'moon' && jump(ev));
    window.addEventListener('pointerup', () => (drag = false));
    const row = $('#minimap .mm-row');
    row.innerHTML = `<span><button data-mm="1" title="Zwischen Umgebung und ganzem Mond wechseln">Nah</button></span><span><button data-ov="power" title="Stromnetz anzeigen">Strom</button><button data-ov="core" title="Kerngebiet des Lagers anzeigen">Lager</button><button data-ov="coverage" title="Versorgungsradien anzeigen">Vers.</button><button data-home="1" title="Zum Landemodul (Pos1)">⌂</button></span>`;
    row.addEventListener('pointerdown', (ev) => {
      const t = ev.target as HTMLElement;
      const ov = t.dataset.ov;
      if (ov) {
        this.view.overlay = this.view.overlay === ov ? 'none' : (ov as View['overlay']);
        row.querySelectorAll<HTMLElement>('[data-ov]').forEach((b) => b.classList.toggle('on', b.dataset.ov === this.view.overlay));
      }
      if (t.dataset.home) {
        this.goHome();
      }
      if (t.dataset.mm) {
        this.mmMode = this.mmMode === 'moon' ? 'local' : 'moon';
        t.textContent = this.mmMode === 'moon' ? 'Mond' : 'Nah';
        this.mmSummaryAt = 0;
      }
    });
  }

  goHome() {
    this.view.camX = this.game.world.startX + 2;
    this.view.camY = this.game.world.startY + 2;
    this.view.targetZoom = 22;
  }

  private mmMode: 'moon' | 'local' = 'local';
  private mmSummary: HTMLCanvasElement | null = null;
  private mmSummaryAt = 0;

  private minimapRegion(): { x: number; y: number; size: number } {
    if (this.mmMode === 'moon') {
      return { x: 0, y: 0, size: W };
    }
    const size = 360;
    const x = Math.max(0, Math.min(W - size, this.view.camX - size / 2));
    const y = Math.max(0, Math.min(H - size, this.view.camY - size / 2));
    return { x, y, size };
  }

  private updateSummary() {
    const now = performance.now();
    if (this.mmSummary && now - this.mmSummaryAt < 2500) {
      return;
    }
    this.mmSummaryAt = now;
    const N = 256;
    const cell = W / N;
    const c = this.mmSummary ?? document.createElement('canvas');
    c.width = N;
    c.height = N;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return;
    }
    const img = ctx.createImageData(N, N);
    const dust = this.game.world.dust;
    for (let cy = 0; cy < N; ++cy) {
      for (let cx = 0; cx < N; ++cx) {
        let swept = 0;
        for (let y = cy * cell; y < (cy + 1) * cell; y += 2) {
          const row = y * W;
          for (let x = cx * cell; x < (cx + 1) * cell; x += 2) {
            if (dust[row + x] === 0) {
              ++swept;
            }
          }
        }
        if (swept > 0) {
          const p = (cy * N + cx) * 4;
          const f = Math.min(1, swept / ((cell * cell) / 4));
          img.data[p] = 92;
          img.data[p + 1] = 225;
          img.data[p + 2] = 230;
          img.data[p + 3] = Math.round(90 + 165 * f);
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    this.mmSummary = c;
  }

  private drawMinimap() {
    const c = this.minimapCanvas;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return;
    }
    const reg = this.minimapRegion();
    const s = c.width / reg.size;
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.renderer.worldCanvas, reg.x, reg.y, reg.size, reg.size, 0, 0, c.width, c.height);
    ctx.drawImage(this.renderer.dustCanvas, reg.x, reg.y, reg.size, reg.size, 0, 0, c.width, c.height);
    if (this.mmMode === 'moon') {
      this.updateSummary();
      if (this.mmSummary) {
        ctx.drawImage(this.mmSummary, 0, 0, c.width, c.height);
      }
    }
    ctx.fillStyle = '#f2c14e';
    for (const e of this.game.entities.values()) {
      if (e.beltLike && this.mmMode === 'moon') {
        continue;
      }
      const ex = (e.x - reg.x) * s;
      const ey = (e.y - reg.y) * s;
      if (ex < -4 || ey < -4 || ex > c.width || ey > c.height) {
        continue;
      }
      ctx.fillStyle = e.beltLike ? '#8a8f98' : e.def.kind === 'house' ? '#ffd27a' : e.damaged ? '#ff5b5b' : '#f2c14e';
      const min = this.mmMode === 'moon' ? 2 : 1;
      ctx.fillRect(ex, ey, Math.max(min, e.w * s), Math.max(min, e.h * s));
    }
    for (const p of this.game.pois) {
      if (p.claimed || !this.game.world.explored[p.y * W + p.x]) {
        continue;
      }
      const px = (p.x - reg.x) * s;
      const py = (p.y - reg.y) * s;
      if (px < 0 || py < 0 || px > c.width || py > c.height) {
        continue;
      }
      ctx.fillStyle = POI_TYPES[p.type]!.color;
      ctx.strokeStyle = '#000';
      ctx.beginPath();
      ctx.moveTo(px, py - 4);
      ctx.lineTo(px + 4, py);
      ctx.lineTo(px, py + 4);
      ctx.lineTo(px - 4, py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    const v = this.view;
    const vw = (v.width / v.zoom) * s;
    const vh = (v.height / v.zoom) * s;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect((v.camX - reg.x) * s - vw / 2, (v.camY - reg.y) * s - vh / 2, Math.max(3, vw), Math.max(3, vh));
  }

  private drawGauge() {
    const c = this.gaugeCanvas;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return;
    }
    const s = c.width;
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.38, 0, Math.PI * 2);
    ctx.clip();
    this.renderer.drawMoonTo(ctx, s / 2 - s * 0.38, s / 2 - s * 0.38, s * 0.76, s * 0.76);
    const g = ctx.createRadialGradient(s * 0.4, s * 0.38, s * 0.05, s / 2, s / 2, s * 0.4);
    g.addColorStop(0, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    ctx.restore();
    const f = this.game.sweptFraction();
    const explored = this.game.world.exploredCount / (MOON_TILES);
    ctx.lineWidth = s * 0.045;
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.45, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(143,184,222,0.45)';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.45, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * explored);
    ctx.stroke();
    ctx.strokeStyle = '#d9a441';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.45, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.004, f));
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  private drawClock() {
    const c = this.clockCanvas;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return;
    }
    const s = c.width;
    ctx.clearRect(0, 0, s, s);
    const p = this.game.dayPhase();
    ctx.fillStyle = '#1b2030';
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(240,192,80,0.25)';
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2);
    ctx.arc(s / 2, s / 2, s * 0.46, Math.PI, 0);
    ctx.fill();
    const a = Math.PI + p * Math.PI * 2;
    const day = this.game.daylight() > 0;
    ctx.fillStyle = day ? '#f0c050' : '#8fb8de';
    ctx.beginPath();
    ctx.arc(s / 2 + Math.cos(a) * s * 0.32, s / 2 + Math.sin(a) * s * 0.32, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderMission() {
    const g = this.game;
    const m = MISSIONS[g.missionIndex];
    this.missionEl.classList.toggle('min', this.missionMin);
    if (!m) {
      this.missionEl.style.display = 'none';
      return;
    }
    const [cur, target] = m.progress(g);
    const pct = target > 0 ? (cur / target) * 100 : 0;
    const html = `<button class="collapse" data-mtoggle="1" title="Ein-/Ausklappen">${this.missionMin ? '▸' : '▾'}</button>
      <div class="step">Mission ${g.missionIndex + 1} von ${MISSIONS.length}</div>
      <h3>${esc(m.title)}</h3>
      <p>${esc(m.desc)}</p>
      <div class="bar"><div style="width:${pct.toFixed(1)}%"></div></div>
      <div class="meta" style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:4px"><span class="num">${fmt(cur)} / ${fmt(target)}</span><span>${m.reward.credits ? `Belohnung ${fmt(m.reward.credits)} Credits` : m.reward.items ? `Belohnung ${m.reward.items.map(([id, n]) => `${n} ${ITEMS[id]?.name ?? id}`).join(', ')}` : ''}</span></div>
      <p class="hint">${esc(m.hint)}</p>${m.target ? '<button class="btn small" data-mtarget="1" style="margin-top:2px">Auf Karte zeigen</button>' : ''}`;
    if (this.missionEl.dataset.last !== html) {
      this.missionEl.innerHTML = html;
      this.missionEl.dataset.last = html;
    }
  }

  private bindInspector() {
    this.missionEl.addEventListener('pointerdown', (ev) => {
      if ((ev.target as HTMLElement).closest('[data-mtarget]')) {
        const m = MISSIONS[this.game.missionIndex];
        const t = m?.target?.(this.game);
        if (t) {
          this.view.camX = t.x + 0.5;
          this.view.camY = t.y + 0.5;
          this.view.zoom = Math.max(this.view.zoom, 16);
          this.game.effects.push({ kind: 'pulse', x: t.x + 0.5, y: t.y + 0.5, t: 0, dur: 2, r: 8, color: '#d9a441' });
        } else {
          this.toast('Noch kein passendes Ziel kartiert. Baue Vermessungsmasten, um mehr Gelände aufzudecken.', 'warn');
        }
        return;
      }
      if ((ev.target as HTMLElement).closest('[data-mtoggle]')) {
        this.missionMin = !this.missionMin;
        this.missionEl.dataset.last = '';
        this.renderMission();
      }
    });
    this.inspectorEl.addEventListener('input', (ev) => {
      const t = ev.target as HTMLInputElement;
      if (t.dataset.pickq) {
        this.pickerQuery = t.value;
        const pos = t.selectionStart;
        this.lastInspector = '';
        t.blur();
        this.renderInspector();
        const again = this.inspectorEl.querySelector<HTMLInputElement>('[data-pickq]');
        again?.focus();
        if (again && pos !== null) {
          again.setSelectionRange(pos, pos);
        }
      }
    });
    this.inspectorEl.addEventListener('pointerdown', (ev) => {
      const t = ev.target as HTMLElement;
      const a = t.closest<HTMLElement>('[data-act]');
      const e = this.view.selected;
      if (!a || !e) {
        const it = t.closest<HTMLElement>('[data-item]');
        if (it?.dataset.item) {
          this.panels.openCodex(it.dataset.item);
        }
        return;
      }
      const g = this.game;
      const act = a.dataset.act;
      audio.play('click');
      switch (act) {
        case 'close':
          this.select(null);
          return;
        case 'recipe': {
          const r = availableRecipes(g, e.def.category ?? '').find((x) => x.id === a.dataset.id);
          if (r && e.recipe !== r) {
            e.inBuf.forEach((v, k) => g.addStock(k, v));
            e.inBuf.clear();
            e.recipe = r;
            e.crafting = false;
            e.progress = 0;
          }
          break;
        }
        case 'pause':
          e.paused = !e.paused;
          break;
        case 'remove':
          g.remove(e);
          audio.play('remove');
          this.select(null);
          return;
        case 'repair': {
          const err = repair(g, e);
          if (err) {
            this.toast(err, 'warn');
          }
          break;
        }
        case 'repairall':
          this.toast(`${repairAll(g)} Gebäude repariert.`, 'good');
          break;
        case 'upgrade': {
          const err = g.upgradeHouse(e);
          if (err) {
            this.toast(err, 'warn');
            audio.play('error');
          } else {
            audio.play('place');
          }
          break;
        }
        case 'upgradeall': {
          let n = 0;
          let reason = '';
          for (const h of [...g.houses]) {
            if (h.def.id !== e.def.id || !g.houseReady(h)) {
              continue;
            }
            const err = g.upgradeHouse(h);
            if (!err) {
              ++n;
            } else if (!reason) {
              reason = err;
            }
          }
          this.toast(n ? `${n} Wohngebäude ausgebaut.${reason ? ` Weitere gestoppt: ${reason}` : ''}` : reason || 'Kein Gebäude dieser Art ist bereit zum Ausbau.', n ? 'good' : 'warn');
          break;
        }
        case 'picker':
          this.picker = this.picker ? null : 'filter';
          break;
        case 'filter':
          e.filter = Number(a.dataset.id);
          this.picker = null;
          break;
        case 'nofilter':
          e.filter = -1;
          this.picker = null;
          break;
        case 'satellite': {
          const err = launchSatellite(g);
          if (err) {
            this.toast(err, 'warn');
          } else {
            audio.play('launch');
          }
          break;
        }
        case 'trade':
          this.panels.open('trade');
          break;
        case 'anchors':
          this.panels.open('stats');
          break;
        case 'research':
          this.panels.open('research');
          break;
        case 'copy':
          this.selectBuild(e.def);
          return;
        case 'modpicker':
          this.picker = this.picker === 'module' ? null : 'module';
          break;
        case 'modadd': {
          const id = a.dataset.id ?? '';
          if (e.modules.length < moduleSlots(e.def.w, e.def.kind) && g.takeStock(idx(id), 1)) {
            e.modules.push(id);
          }
          if (e.modules.length >= moduleSlots(e.def.w, e.def.kind)) {
            this.picker = null;
          }
          break;
        }
        case 'modremove': {
          const k = Number(a.dataset.id);
          const m = e.modules[k];
          if (m) {
            e.modules.splice(k, 1);
            g.addStock(idx(m), 1);
          }
          break;
        }
        case 'modall': {
          let n = 0;
          for (const other of g.machines) {
            if (other.def.id !== e.def.id || other === e) {
              continue;
            }
            const slots = moduleSlots(other.def.w, other.def.kind);
            for (const m of e.modules) {
              if (other.modules.length < slots && g.takeStock(idx(m), 1)) {
                other.modules.push(m);
                ++n;
              }
            }
          }
          this.toast(n ? `${n} Module in gleiche Gebäude eingesetzt.` : 'Keine freien Plätze oder keine Module im Lager.', n ? 'good' : 'warn');
          break;
        }
        case 'flush': {
          const net = g.pipeNets.find((n) => n.pipes.includes(e));
          if (net) {
            net.amount = 0;
            net.fluid = -1;
          }
          break;
        }
        case 'sender':
          e.sender = !e.sender;
          e.inBuf.forEach((v, k) => g.addStock(k, v));
          e.inBuf.clear();
          break;
        case 'channel':
          e.channel = Number(a.dataset.id);
          break;
      }
      this.lastInspector = '';
      this.renderInspector();
    });
  }

  renderInspector() {
    if (document.activeElement instanceof HTMLInputElement && this.inspectorEl.contains(document.activeElement)) {
      return;
    }
    const e = this.view.selected;
    const g = this.game;
    if (!e || !g.entities.has(e.id)) {
      this.inspectorEl.style.display = 'none';
      this.view.selected = null;
      return;
    }
    this.inspectorEl.style.display = 'block';
    const def = e.def;
    const parts: string[] = [];
    parts.push(`<button class="close" data-act="close" title="Schließen (Esc)">×</button><h2>${esc(def.name)}</h2>`);
    parts.push(`<div class="status-line"><span class="led ${LED(e)}"></span><span>${esc(e.status || (e.active ? 'Aktiv' : 'Bereit'))}</span></div>`);
    parts.push(`<div class="desc">${esc(def.desc)}</div>`);

    const k = def.kind;
    if (k === 'machine') {
      parts.push(this.machineSection(e));
    } else if (k === 'miner') {
      const out = g.minerOutput(e);
      let left = 0;
      e.depositTiles.forEach((i) => (left += g.world.depositAmt[i]!));
      const rate = (e.def.id === 'mantle_drill' ? 1 / 6 : 0.5) * (def.speed ?? 1) * (1 + g.bonus('mining')) * 60;
      parts.push(`<div class="section"><div class="title">Förderung</div><dl class="kv"><dt>Rohstoff</dt><dd>${out ? chip(out, undefined, false, true) : 'keiner'}</dd>${def.needsDeposit ? `<dt>Verbleibend</dt><dd>${fmt(left)}</dd>` : ''}<dt>Rate</dt><dd>${fmt(rate * e.prod, 1)} / min</dd></dl></div>`);
      parts.push(this.bufferSection(e));
    } else if (k === 'lab') {
      const tech = g.researchCurrent ? TECHS[g.researchCurrent] : null;
      parts.push(`<div class="section"><div class="title">Forschung</div>${tech ? `<b>${esc(tech.name)}</b><div class="bar" style="margin:6px 0"><div style="width:${(((g.researchProgress.get(tech.id) ?? 0) / g.techUnits(tech.id)) * 100).toFixed(1)}%"></div></div><div class="desc">Braucht pro Einheit: ${tech.packs.map((p) => chip(p, 1, false, true)).join(' ')}<br>${fmt(TECH_UNIT_TIME[tech.era] ?? 10)} s je Einheit bei Tempo ${String(def.speed ?? 1).replace('.', ',')}×</div>` : '<span class="desc">Keine Forschung gewählt.</span>'} <div class="btn-row"><button class="btn small" data-act="research">Forschungsbaum öffnen</button></div></div>`);
      parts.push(this.bufferSection(e));
    } else if (k === 'depot' || k === 'hq') {
      if (def.id === 'dump') {
        parts.push('<div class="section"><div class="desc">Alles, was hineinläuft, wird vernichtet.</div></div>');
      } else {
        if (e.core) {
          parts.push(`<div class="section"><div class="title">Kernlager</div><div class="desc"><span class="pos">Teil des Kernlagers.</span> Alles, was hier ankommt, steht der ganzen Kolonie zur Verfügung: für Bauprojekte, Versorgungsknoten, Drohnenhäfen und Handel.${def.id === 'depot2' ? ' Dieses Großlager erweitert das Kerngebiet um 26 Felder.' : ''}</div><dl class="kv"><dt>Kapazität je Ware</dt><dd>${fmt(g.baseCapacity)}</dd><dt>Dieses Gebäude</dt><dd>+${fmt(def.capacity ?? 0)}</dd></dl></div>`);
          parts.push(this.filterSection(e, 'Ausgabe aufs Band', 'Gibt die gewählte Ware aus dem Kernlager auf alle abgehenden Bänder aus.'));
        } else {
          const slots: string[] = [];
          e.store.forEach((n, id) => {
            if (n >= 1) {
              slots.push(`<div class="slot" title="${esc(ITEM_LIST[id]!.name)}" data-item="${ITEM_LIST[id]!.id}">${icon(ITEM_LIST[id]!.id)}<b class="num">${fmt(n)}</b></div>`);
            }
          });
          parts.push(`<div class="section"><div class="title">Außenlager</div><div class="desc"><span class="neg">Außerhalb des Kernlagers.</span> Dieses Depot hat einen eigenen Bestand (bis ${fmt(def.capacity ?? 0)} je Ware). Versorgungsknoten in Reichweite beliefern Wohnungen daraus. Um Waren in die Kolonie zu bringen, nutze Bänder, Massenbeschleuniger oder baue Großlager, die das Kerngebiet bis hierher erweitern.</div><div class="buf-row" style="margin-top:6px">${slots.join('') || '<span class="desc">leer</span>'}</div></div>`);
          parts.push(this.filterSection(e, 'Ausgabe aufs Band', 'Gibt die gewählte Ware aus diesem Außenlager auf alle abgehenden Bänder aus.'));
        }
      }
      if (k === 'hq') {
        parts.push(`<div class="section"><div class="title">Landemodul</div><div class="desc">Erzeugt ${fmtPower(-def.power)} Strom und versorgt Gebäude im Umkreis von ${def.radius} Feldern. Strommasten in bis zu 10 Feldern Entfernung verbinden sich.</div></div>`);
        parts.push(this.powerSection(e));
      }
    } else if (k === 'sorter') {
      parts.push(this.filterSection(e, 'Filter', 'Gefilterte Ware läuft geradeaus weiter, alles andere zur Seite.'));
    } else if (k === 'sweeper') {
      const botItem = BOT_ITEM[def.id];
      const rows = [`<dt>Radius</dt><dd>${def.radius} Felder</dd>`, `<dt>Kehrleistung</dt><dd>${fmt((def.sweepRate ?? 0) * (1 + g.bonus('sweep')))} Staub/s${def.bots ? ' je Einheit' : ''}</dd>`];
      if (def.bots && botItem) {
        rows.push(`<dt>Einheiten</dt><dd>${e.bots.length} / ${def.bots} ${esc(ITEMS[botItem]!.name)}</dd>`);
        rows.push(`<dt>Im Lager</dt><dd>${fmt(g.stock[idx(botItem)]!)}</dd>`);
      }
      if (def.fuel) {
        rows.push(`<dt>Brennstoff</dt><dd>${chip(def.fuel[0], def.fuel[1], false, true)} je ${def.speed} s</dd><dt>Restlaufzeit</dt><dd>${fmt(Math.max(0, e.fuelTime))} s</dd>`);
      }
      parts.push(`<div class="section"><div class="title">Kehrbetrieb</div><dl class="kv">${rows.join('')}</dl></div>`);
      if (!sendsDustToStock(def.id)) {
        parts.push(this.bufferSection(e));
      } else {
        parts.push('<div class="desc">Der Staub wird verdichtet und direkt ins Kolonielager teleportiert. Überschuss zerfällt.</div>');
      }
      if (def.power > 0) {
        parts.push(this.powerSection(e));
      } else if (def.id === 'res_anchor') {
        parts.push(`<div class="section"><div class="title">Versorgung</div><div class="desc">Die Energie liefert der Resonator. Nullpunktzellen kommen per Band, aus dem Kernlager oder aus einem Außenlager im Umkreis von ${FUEL_REACH} Feldern.</div></div>`);
      }
    } else if (k === 'house') {
      parts.push(this.houseSection(e));
    } else if (k === 'supply' || k === 'service') {
      const n = g.houses.filter((h) => Math.hypot(h.cx - e.cx, h.cy - e.cy) <= (def.radius ?? 0)).length;
      const src = k === 'supply' ? (e.supplySource === -1 ? '<span class="pos">Kernlager</span>' : e.supplySource >= 0 ? '<span class="pos">Außenlager in Reichweite</span>' : '<span class="neg">keine Quelle: Außerhalb des Kernlagers braucht der Knoten ein Lagerdepot in Reichweite</span>') : '';
      parts.push(`<div class="section"><dl class="kv"><dt>Radius</dt><dd>${def.radius} Felder</dd><dt>Wohngebäude in Reichweite</dt><dd>${n}</dd>${k === 'supply' ? `<dt>Warenquelle</dt><dd>${src}</dd>` : ''}</dl></div>`);
    } else if (k === 'generator') {
      const rows = [`<dt>Leistung</dt><dd>${fmtPower(-def.power)}</dd>`];
      if (def.fuel) {
        rows.push(`<dt>Brennstoff</dt><dd>${chip(def.fuel[0], def.fuel[1], false, true)} je ${def.speed} s</dd><dt>Restlaufzeit</dt><dd>${fmt(Math.max(0, e.fuelTime))} s</dd>`);
      }
      parts.push(`<div class="section"><dl class="kv">${rows.join('')}</dl>${def.fuel ? '<div class="desc">Nimmt Brennstoff per Band an oder bedient sich aus dem Kolonielager.</div>' : ''}</div>`);
      parts.push(this.powerSection(e));
    } else if (k === 'battery' || k === 'pylon') {
      parts.push(this.powerSection(e));
    } else if (k === 'belt' || k === 'tunnel' || k === 'splitter') {
      parts.push(`<div class="section"><dl class="kv"><dt>Tempo</dt><dd>${fmt((def.beltSpeed ?? 1.5) * 4 * (1 + g.bonus('beltSpeed')), 1)} Items/s</dd>${k === 'tunnel' ? `<dt>Verbunden</dt><dd>${e.pair ? 'ja' : '<span class="neg">nein</span>'}</dd><dt>Rolle</dt><dd>${e.tunnelIn ? 'Eingang' : 'Ausgang'}</dd>` : ''}</dl><div class="chips" style="margin-top:6px">${e.items.map((i) => chip(ITEM_LIST[i.item]!.id, undefined, false, true)).join('')}</div></div>`);
    } else if (k === 'pipe') {
      const net = g.pipeNets.find((n) => n.pipes.includes(e));
      parts.push(`<div class="section"><div class="title">Rohrnetz</div>${net ? `<dl class="kv"><dt>Inhalt</dt><dd>${net.fluid >= 0 ? chip(ITEM_LIST[net.fluid]!.id, undefined, false, true) : 'leer'}</dd><dt>Füllstand</dt><dd>${fmt(net.amount)} / ${fmt(net.capacity)}</dd><dt>Rohre und Tanks</dt><dd>${net.pipes.length}</dd></dl><div class="desc">Ein Netz führt genau eine Sorte. Maschinen speisen Gase und Flüssigkeiten ein und entnehmen sie, Depots nehmen sie ins Lager auf oder geben ihre gewählte Ware ins Netz ab.</div><div class="btn-row"><button class="btn small" data-act="flush">Netz leeren</button></div>` : ''}${e.def.id === 'pipe_ug' ? `<div class="desc">${e.pair ? '<span class="pos">Verbunden</span>' : '<span class="neg">Kein Gegenstück: Setze eine zweite Rohrunterführung in Pfeilrichtung (bis 10 Felder).</span>'}</div>` : ''}</div>`);
    } else if (k === 'launchpad') {
      parts.push(`<div class="section"><div class="title">Raumfahrt</div><dl class="kv"><dt>Kartierungssatelliten im Lager</dt><dd>${fmt(g.stock[idx('satellite')]!)}</dd><dt>Erdaufträge offen</dt><dd>${g.contracts.length}</dd></dl><div class="btn-row"><button class="btn small" data-act="satellite" ${g.stock[idx('satellite')]! < 1 ? 'disabled' : ''}>Satellit starten</button><button class="btn small" data-act="trade">Erdhandel öffnen</button></div></div>`);
    } else if (k === 'mega') {
      parts.push(this.megaSection(e));
    } else if (k === 'defense') {
      parts.push(`<div class="section"><dl class="kv"><dt>Radius</dt><dd>${def.radius} Felder</dd><dt>Abgefangen (gesamt)</dt><dd>${g.stats.meteorsStopped}</dd></dl></div>`);
    } else if (k === 'scanner') {
      parts.push(`<div class="section"><div class="desc">Hat das Gelände im Umkreis von ${def.radius} Feldern kartiert.</div></div>`);
    } else if (k === 'hub') {
      const n = g.hubTargets.get(e.id)?.length ?? 0;
      parts.push(`<div class="section"><dl class="kv"><dt>Belieferte Gebäude</dt><dd>${n}</dd><dt>Durchsatz</dt><dd>${def.throughput} Items/s</dd></dl></div>`);
    }

    if (e.interference > 0 || def.id === 'qforge' || def.id === 'qlab') {
      parts.push(`<div class="section"><div class="title">Quantenkohärenz</div><div class="desc">${e.interference ? `<span class="neg">${e.interference} störende Gebäude im Umkreis von 9 Feldern: Tempo ${Math.round(100 / (1 + e.interference * 0.25))}%</span>` : '<span class="pos">Ungestört. Halte andere Maschinen mindestens 9 Felder entfernt.</span>'}</div></div>`);
    }
    if (e.siteBonus !== 1) {
      parts.push(`<div class="section"><div class="title">Standortbonus</div><div class="desc pos">+${Math.round((e.siteBonus - 1) * 100)}% durch das Gelände (${def.id === 'windtrap' ? 'Mare-Regolith ist reich an Sonnenwindgasen' : 'erhöhte, helle Lage'}).</div></div>`);
    } else if (def.id === 'windtrap' || def.id === 'solar_sail' || def.id === 'solar_park') {
      parts.push(`<div class="section"><div class="title">Standortbonus</div><div class="desc">Keiner. ${def.id === 'windtrap' ? 'Im Mare liefern Sonnenwindfallen 50% mehr.' : 'Auf Hochland, Kraterwällen und Zentralbergen liefern Solaranlagen 25% mehr.'}</div></div>`);
    }
    if (def.id === 'fusion') {
      parts.push(`<div class="section"><div class="title">Nachbarbonus</div><div class="desc">${e.neighbors} angrenzende Reaktoren: +${e.neighbors * 50}% Leistung. Reaktoren, die sich mit einer Seite berühren, verstärken sich gegenseitig.</div></div>`);
    }
    if (def.id === 'stasis_vault') {
      parts.push(`<div class="section"><div class="title">Eindämmung</div><dl class="kv"><dt>Ungeschützte exotische Materie</dt><dd class="${g.unstableExposed > 0 ? 'neg' : 'pos'}">${fmt(g.unstableExposed)}</dd><dt>Bisher zerfallen</dt><dd>${fmt(g.decayLost, 1)}</dd></dl></div>`);
    }
    if (k === 'driver') {
      const peers = g.drivers.filter((d) => d !== e && d.channel === e.channel);
      parts.push(`<div class="section"><div class="title">Betriebsart</div><div class="btn-row" style="margin-top:0"><button class="btn small${e.sender ? ' active' : ''}" data-act="sender">Sender</button><button class="btn small${!e.sender ? ' active' : ''}" data-act="sender">Empfänger</button></div></div><div class="section"><div class="title">Kanal</div><div class="btn-row" style="margin-top:0">${[1, 2, 3, 4, 5, 6, 7, 8].map((c) => `<button class="btn small${e.channel === c ? ' active' : ''}" data-act="channel" data-id="${c}">${c}</button>`).join('')}</div><div class="desc">${peers.filter((p) => p.sender !== e.sender).length} ${e.sender ? 'Empfänger' : 'Sender'} auf diesem Kanal. ${e.sender ? 'Bänder, die hineinzeigen, beladen den Sender.' : 'Gibt Fracht auf abgehende Bänder oder ein angrenzendes Depot aus.'}</div></div>`);
      parts.push(this.bufferSection(e));
    }
    const slots = moduleSlots(def.w, k);
    if (slots > 0 && g.unlocked.has('e3_modules')) {
      const fx = moduleEffect(e.modules, e.beacons);
      const pct = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`;
      const slotHtml = Array.from({ length: slots }, (_, n) => {
        const m = e.modules[n];
        return m ? `<div class="slot" data-act="modremove" data-id="${n}" title="${esc(ITEMS[m]!.name)} (klicken zum Entfernen)" style="cursor:pointer">${icon(m)}</div>` : '<div class="slot empty" data-act="modpicker" title="Modul einsetzen" style="cursor:pointer;font-size:18px;opacity:0.6">+</div>';
      }).join('');
      let picker = '';
      if (this.picker === 'module') {
        const avail = Object.keys(MODULES).filter((m) => g.stock[idx(m)]! >= 1 && !(k === 'beacon' && MODULES[m]!.prod > 0));
        picker = `<div class="buf-row" style="margin-top:6px">${avail.map((m) => `<div class="slot" data-act="modadd" data-id="${m}" title="${esc(ITEMS[m]!.name)}: ${esc(ITEMS[m]!.desc)}" style="cursor:pointer">${icon(m)}<b class="num">${fmt(g.stock[idx(m)]!)}</b></div>`).join('') || '<span class="desc">Keine Module im Lager.</span>'}</div>`;
      }
      parts.push(`<div class="section"><div class="title"><span>Module</span><span>Tempo ${pct(fx.speed - 1)}, Ertrag ${pct(fx.prod)}, Strom ${pct(fx.power - 1)}</span></div><div class="buf-row">${slotHtml}</div>${picker}${e.beacons.length ? `<div class="desc">${e.beacons.length} Feldverstärker in Reichweite wirken mit.</div>` : ''}${e.modules.length ? '<div class="btn-row" style="margin-top:6px"><button class="btn small" data-act="modall">In alle gleichen Gebäude kopieren</button></div>' : ''}</div>`);
    }
    if (def.workforce) {
      const ratio = g.wfRatio[def.workforce.tier]!;
      parts.push(`<div class="section"><dl class="kv"><dt>Arbeitskräfte</dt><dd>${def.workforce.n} ${def.workforce.n === 1 ? POP_TIERS[def.workforce.tier - 1]!.name : POP_TIERS[def.workforce.tier - 1]!.plural} ${ratio < 0.999 ? `<span class="neg">(${Math.round(ratio * 100)}%)</span>` : ''}</dd>${def.upkeep ? `<dt>Unterhalt</dt><dd>${fmt(def.upkeep, 1)} Credits/min</dd>` : ''}</dl></div>`);
    }
    if (def.power > 0 && k !== 'sweeper' && k !== 'hq') {
      parts.push(`<div class="section"><dl class="kv"><dt>Strombedarf</dt><dd>${fmtPower(def.power)} ${e.netId < 0 ? '<span class="neg">(kein Anschluss)</span>' : e.power < 0.99 ? `<span class="neg">(${Math.round(e.power * 100)}%)</span>` : ''}</dd></dl></div>`);
    }

    const btns: string[] = [];
    if (k === 'mega' || def.id === 'res_anchor') {
      btns.push('<button class="btn small" data-act="anchors">Ankernetz anzeigen</button>');
    }
    if (e.damaged) {
      btns.push('<button class="btn small primary" data-act="repair">Reparieren (20% Baukosten)</button><button class="btn small" data-act="repairall">Alle reparieren</button>');
    }
    if (k !== 'hq' && k !== 'belt' && k !== 'pylon' && k !== 'house') {
      btns.push(`<button class="btn small" data-act="pause">${e.paused ? 'Fortsetzen' : 'Pausieren'}</button>`);
    }
    if (k !== 'hq') {
      btns.push('<button class="btn small" data-act="copy" title="Pipette (Q)">Gleiches bauen</button>');
      btns.push('<button class="btn small" data-act="remove">Abreißen</button>');
    }
    parts.push(`<div class="btn-row">${btns.join('')}</div>`);
    const html = parts.join('');
    if (html !== this.lastInspector) {
      this.lastInspector = html;
      this.inspectorEl.innerHTML = html;
    }
  }

  private machineSection(e: Entity): string {
    const g = this.game;
    const recipes = availableRecipes(g, e.def.category ?? '');
    const speed = (e.def.speed ?? 1) * (1 + g.bonus('craftSpeed')) * moduleEffect(e.modules, e.beacons).speed;
    const list = recipes
      .map((r) => `<div class="recipe${e.recipe === r ? ' on' : ''}" data-act="recipe" data-id="${r.id}"><div class="rname">${esc(r.name)}</div>${r.inputs.length ? miniIcons(r.inputs) : '<span class="desc">aus dem Nichts</span>'}<span class="arrow">▸</span>${miniIcons(r.outputs)}<span class="time num">${fmt(r.time / speed, 1)} s</span></div>`)
      .join('');
    const parts = [`<div class="section"><div class="title"><span>Rezept</span><span>Tempo ${String(Math.round(speed * 100) / 100).replace('.', ',')}×</span></div><div class="recipe-list">${list || '<span class="desc">Noch kein Rezept erforscht.</span>'}</div></div>`];
    if (e.recipe) {
      parts.push(`<div class="section"><div class="title"><span>Fortschritt</span><span>${fmt(e.totalCrafted)} hergestellt</span></div><div class="bar"><div style="width:${(e.progress * 100).toFixed(0)}%"></div></div></div>`);
      parts.push(this.bufferSection(e));
      const perMin = (60 / (e.recipe.time / speed));
      parts.push(`<div class="section"><div class="title">Bei voller Leistung pro Minute</div><div class="desc">Verbraucht ${e.recipe.inputs.map(([id, n]) => `${fmt(n * perMin, 1)} ${esc(ITEMS[id]!.name)}`).join(', ') || 'nichts'}<br>Erzeugt ${e.recipe.outputs.map(([id, n, c]) => `${fmt(n * perMin * (c ?? 1), 1)} ${esc(ITEMS[id]!.name)}`).join(', ')}</div></div>`);
    }
    return parts.join('');
  }

  private bufferSection(e: Entity): string {
    const slot = (id: number, n: number) => `<div class="slot${n <= 0 ? ' empty' : ''}" title="${esc(ITEM_LIST[id]!.name)}" data-item="${ITEM_LIST[id]!.id}">${icon(ITEM_LIST[id]!.id)}<b class="num">${fmt(n)}</b></div>`;
    const ins: string[] = [];
    if (e.def.kind === 'machine' && e.recipe) {
      for (const [id] of e.recipe.inputs) {
        ins.push(slot(idx(id), e.inBuf.get(idx(id)) ?? 0));
      }
    } else {
      e.inBuf.forEach((n, id) => ins.push(slot(id, n)));
    }
    const outs: string[] = [];
    e.outBuf.forEach((n, id) => outs.push(slot(id, n)));
    if (e.dustUnits > 0 && !outs.length) {
      outs.push(slot(idx('dust'), Math.floor(e.dustUnits / 32)));
    }
    const portInfo = e.outPorts.length + e.adjDepots.length === 0 && (e.def.kind === 'machine' || e.def.kind === 'miner' || e.def.kind === 'sweeper') ? '<div class="desc neg">Kein Ausgang: Lege ein Band, das vom Gebäude wegzeigt, oder stelle ein Lagerdepot direkt daneben.</div>' : '';
    return `<div class="section"><div class="grid-2"><div><div class="title">Eingang</div><div class="buf-row">${ins.join('') || '<span class="desc">leer</span>'}</div></div><div><div class="title">Ausgang</div><div class="buf-row">${outs.join('') || '<span class="desc">leer</span>'}</div></div></div>${portInfo}</div>`;
  }

  private filterSection(e: Entity, title: string, desc: string): string {
    const g = this.game;
    const cur = e.filter >= 0 ? ITEM_LIST[e.filter]! : null;
    let html = `<div class="section"><div class="title">${title}</div><div class="desc">${desc}</div><div class="btn-row" style="margin-top:6px">${cur ? chip(cur.id, e.def.kind === 'sorter' ? undefined : g.stock[e.filter]!, false, true) : '<span class="desc">keine</span>'}<button class="btn small" data-act="picker">${this.picker ? 'Schließen' : 'Ware wählen'}</button>${cur ? '<button class="btn small" data-act="nofilter">Entfernen</button>' : ''}</div>`;
    if (this.picker) {
      const have = (n: number) => (e.core ? g.stock[n]! : (e.store.get(n) ?? 0));
      const q = this.pickerQuery.toLowerCase();
      const items = ITEM_LIST.map((it, n) => ({ it, n })).filter(({ it, n }) => (e.def.kind === 'sorter' ? g.produced[n]! > 0 || g.stock[n]! > 0 || it.tier <= 1 : have(n) >= 1) && (!q || it.name.toLowerCase().includes(q)));
      html += `<input class="field" data-pickq="1" placeholder="Ware suchen" value="${esc(this.pickerQuery)}" style="width:100%;margin-top:8px"><div class="chips" style="margin-top:6px;max-height:240px;overflow:auto">${items.map(({ it, n }) => `<span class="chip" data-act="filter" data-id="${n}">${icon(it.id)}<span>${esc(it.name)}</span>${e.def.kind === 'sorter' ? '' : `<span class="num desc">${fmt(have(n))}</span>`}</span>`).join('') || '<span class="desc">Nichts gefunden.</span>'}</div>`;
    }
    return `${html}</div>`;
  }

  private powerSection(e: Entity): string {
    const net = this.game.nets.find((n) => n.id === e.netId);
    if (!net) {
      return '<div class="section"><div class="desc neg">Nicht mit einem Stromnetz verbunden.</div></div>';
    }
    return `<div class="section"><div class="title">Stromnetz</div><dl class="kv"><dt>Erzeugung</dt><dd>${fmtPower(net.gen)}</dd><dt>Bedarf</dt><dd>${fmtPower(net.demand)}</dd><dt>Versorgung</dt><dd class="${net.sat < 0.99 ? 'neg' : 'pos'}">${Math.round(net.sat * 100)}%</dd>${net.capacity > 0 ? `<dt>Akkus</dt><dd>${fmt(net.charge / 1000)} / ${fmt(net.capacity / 1000)} MJ</dd>` : ''}<dt>Gebäude im Netz</dt><dd>${net.members.length}</dd></dl></div>`;
  }

  private houseSection(e: Entity): string {
    const g = this.game;
    const def = e.def;
    const tier = POP_TIERS[(def.houseTier ?? 1) - 1]!;
    const rows = tier.needs
      .map((n, k) => {
        const s = e.needSat[k] ?? 0;
        const label = n.item ? `${icon(n.item)}` : `<span style="font-size:16px">⌂</span>`;
        const name = n.item ? ITEMS[n.item]!.name : (BUILDINGS[n.service ?? '']?.name ?? '');
        return `<div class="need-row">${label}<span>${esc(name)} <span class="tag${n.basic ? ' basic' : ''}">${n.basic ? 'Grundbedarf' : 'Luxus'}</span></span><div class="bar"><div style="width:${(s * 100).toFixed(0)}%;${s < 0.5 ? 'background:var(--oxide)' : ''}"></div></div><span class="num" style="text-align:right">${Math.round(s * 100)}%</span></div>`;
      })
      .join('');
    const parts = [`<div class="section"><dl class="kv"><dt>${tier.plural}</dt><dd>${e.residents} / ${def.residents}</dd><dt>Zufriedenheit</dt><dd>${Math.round(e.happiness * 100)}%</dd><dt>Steuern</dt><dd>${fmt(e.residents * tier.tax * (0.35 + 0.65 * e.happiness), 1)} Credits/min</dd><dt>Versorgung</dt><dd>${e.supplySource === -1 ? '<span class="pos">aus dem Kernlager</span>' : e.supplySource >= 0 ? '<span class="pos">aus einem Außenlager</span>' : '<span class="neg">kein Versorgungsknoten</span>'}</dd></dl></div>`];
    parts.push(`<div class="section"><div class="title">Bedürfnisse</div>${rows}</div>`);
    if (def.upgradeTo) {
      const next = BUILDINGS[def.upgradeTo]!;
      const unlocked = g.isUnlocked(next.tech);
      const issue = g.upgradeIssue(e);
      parts.push(`<div class="section"><div class="title">Ausbau zu ${esc(next.name)}</div><div class="chips">${next.cost.map(([id, n]) => chip(id, n, g.stock[idx(id)]! < n, true)).join('')}<span class="chip plain">◈ ${fmt(next.credits)}</span></div><div class="desc">${esc(issue ?? 'Alle Voraussetzungen sind erfüllt.')}</div><div class="btn-row"><button class="btn small primary" data-act="upgrade" ${issue ? 'disabled' : ''}>Ausbauen</button><button class="btn small" data-act="upgradeall" ${unlocked ? '' : 'disabled'}>Alle bereiten ausbauen</button></div></div>`);
    }
    return parts.join('');
  }

  private megaSection(e: Entity): string {
    const stage = RESONATOR_STAGES[e.stage];
    if (!stage) {
      return `<div class="section"><div class="title">Resonanz</div><div class="bar"><div style="width:${((e.resonatorRadius / RESONANCE_RADIUS) * 100).toFixed(1)}%"></div></div><div class="desc">Reinigungswelle · ${fmt(e.resonatorRadius)} von ${RESONANCE_RADIUS} Feldern</div></div>`;
    }
    const rows = stage.cost
      .map(([id, n]) => {
        const have = e.delivered.get(idx(id)) ?? 0;
        return `<div class="need-row">${icon(id)}<span>${esc(ITEMS[id]!.name)}</span><div class="bar"><div style="width:${((have / n) * 100).toFixed(1)}%"></div></div><span class="num" style="text-align:right">${fmt(have)}/${fmt(n)}</span></div>`;
      })
      .join('');
    return `<div class="section"><div class="title">Bauabschnitt ${e.stage + 1} von ${RESONATOR_STAGES.length}: ${esc(stage.name)}</div>${rows}<div class="desc">Material wird automatisch aus dem Lager gezogen oder per Band geliefert.</div></div>`;
  }

  update() {
    const g = this.game;
    $('#s-credits').textContent = fmt(g.credits);
    $('#s-credits').className = `value num${g.credits < 0 ? ' neg' : ''}`;
    const delta = g.income - g.upkeep;
    $('#s-delta').innerHTML = `<span class="${delta >= 0 ? 'pos' : 'neg'}">${delta >= 0 ? '+' : ''}${fmt(delta)}/min</span>`;
    $('#s-pop').innerHTML = POP_TIERS.filter((t) => t.tier === 1 || (g.tierResidents[t.tier] ?? 0) > 0)
      .map((t) => `<span class="pop-dot" title="${t.plural}"><i style="background:${t.color}"></i>${fmt(g.tierResidents[t.tier] ?? 0)}${(g.wfReq[t.tier] ?? 0) > (g.wfAvail[t.tier] ?? 0) ? '<span class="neg" style="font-size:12px" title="Zu wenig Arbeitskräfte">!</span>' : ''}</span>`)
      .join('');
    let gen = 0;
    let demand = 0;
    let worst = 1;
    for (const n of g.nets) {
      gen += n.gen;
      demand += n.demand;
      if (n.members.length > 1) {
        worst = Math.min(worst, n.sat);
      }
    }
    $('#s-power').innerHTML = `${fmtPower(demand)} <span style="font-size:13px;color:var(--muted)">/ ${fmtPower(gen)}</span>`;
    const bar = $('#s-powerbar');
    bar.style.width = `${Math.min(100, gen > 0 ? (demand / gen) * 100 : 0)}%`;
    bar.style.background = worst < 0.99 ? 'var(--oxide)' : 'var(--amber)';
    const tech = g.researchCurrent ? TECHS[g.researchCurrent] : null;
    $('#s-research').textContent = tech ? tech.name : 'Keine gewählt';
    $('#s-researchbar').style.width = tech ? `${(((g.researchProgress.get(tech.id) ?? 0) / g.techUnits(tech.id)) * 100).toFixed(1)}%` : '0%';
    const f = g.sweptFraction() * 100;
    const digits = f < 0.1 || (f >= 99.9 && f < 100) ? 4 : f < 1 ? 3 : f < 10 ? 2 : 1;
    $('#g-pct').innerHTML = `${(f < 100 ? Math.min(f, 99.9999) : f).toFixed(digits).replace('.', ',')}<small>%</small>`;
    const hist = g.sweptHistory;
    const rate = hist.length >= 7 ? ((hist[hist.length - 1]! - hist[hist.length - 7]!) * MOON_TILES) : 0;
    const remaining = MOON_TILES - g.world.sweptCount;
    $('#g-sub').textContent = remaining === 0 ? 'Der Mond ist sauber' : g.victory ? `${remaining.toLocaleString('de-DE')} ${remaining === 1 ? 'Feld' : 'Felder'} neu eingestaubt` : f >= 99 ? `Noch ${(MOON_TILES - g.world.sweptCount).toLocaleString('de-DE')} Felder` : `des Mondes gefegt, ${rate > 0 ? `+${fmt(rate)} Felder/min` : `${fmt(g.world.sweptCount)} Felder`}`;
    const day = g.daylight() > 0;
    $('#c-phase').textContent = day ? 'Mondtag' : 'Mondnacht';
    const phase = g.dayPhase();
    const toSwitch = day ? (0.5 - phase + (phase > 0.5 ? 1 : 0)) * 1200 : (1 - phase) * 1200;
    const toShower = g.nextMeteorShower - g.time;
    if (g.meteors.length > 0) {
      $('#c-phase').innerHTML = '<span class="neg">Meteoritenschauer</span>';
      $('#c-time').textContent = 'Einschläge!';
    } else if (toShower < 60) {
      $('#c-phase').innerHTML = '<span class="neg">Meteoritenwarnung</span>';
      $('#c-time').textContent = `Schauer in ${Math.ceil(toShower)} s`;
    } else {
      $('#c-time').textContent = `${day ? 'Nacht' : 'Tag'} in ${Math.ceil(toSwitch / 60)} min`;
    }
    document.querySelectorAll<HTMLElement>('#speed [data-speed]').forEach((b) => {
      const s = Number(b.dataset.speed);
      b.classList.toggle('on', s === 0 ? g.paused : !g.paused && g.speed === s);
    });
    this.drawGauge();
    this.drawClock();
    this.drawMinimap();
    this.renderMission();
    this.renderInspector();
    this.refreshBuildButtons();
    this.panels.update();
  }
}
