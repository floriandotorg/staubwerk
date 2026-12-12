import { BUILDING_LIST, BUILDINGS } from '../data/buildings';
import { ITEMS, ITEM_LIST } from '../data/items';
import { POP_TIERS } from '../data/population';
import { RECIPE_LIST, recipesConsuming, recipesProducing } from '../data/recipes';
import { ERA_NAMES, TECHS, TECH_LIST, TECH_UNIT_TIME } from '../data/research';
import { audio } from '../audio';
import { buildingSprite } from '../render/sprites';
import { itemIconUrl } from '../render/icons';
import { idx } from '../sim/game';
import { isFluid } from '../sim/fluids';
import { anchorStatus, DECAYING, deliverContract, trade, tradePrice } from '../sim/systems';
import { productionPlan } from '../sim/planner';
import { DEPOSIT_ITEMS, MOON_TILES, W } from '../sim/world';
import { $, chip, esc, fmt, fmtPower, fmtTime, icon, miniIcons } from './dom';
import type { UI } from './ui';

export type PanelName = 'research' | 'storage' | 'colony' | 'stats' | 'trade' | 'codex' | 'help' | 'victory' | 'intro' | 'log';

const CATEGORY_BUILDINGS = (cat: string) => BUILDING_LIST.filter((b) => b.category === cat).map((b) => b.name);

const NODE_W = 190;
const NODE_H = 76;
const COL_W = 236;
const ROW_H = 90;

export class Panels {
  readonly ui: UI;
  current: PanelName | null = null;
  private root: HTMLElement;
  private selectedTech: string | null = null;
  private codexItem = 'dust';
  private codexHistory: { id: string; top: number }[] = [];
  private thumbnails = new Map<string, string>();
  private codexFilter = '';
  private planRate = 10;
  private storageFilter = '';
  private storageAll = false;
  private tradeFilter = '';
  private lastUpdate = 0;

  constructor(ui: UI) {
    this.ui = ui;
    this.root = $('#modal-root');
    this.root.addEventListener('pointerdown', (ev) => {
      if (ev.target === this.root) {
        this.close();
      }
    });
    this.root.addEventListener('pointerdown', (ev) => this.onAction(ev));
    this.root.addEventListener('input', (ev) => {
      const t = ev.target as HTMLInputElement;
      if (t.dataset.filter === 'storage') {
        this.storageFilter = t.value.toLowerCase();
        this.renderStorageBody();
      } else if (t.dataset.filter === 'codex') {
        this.codexFilter = t.value.toLowerCase();
        this.renderCodexList();
      } else if (t.dataset.filter === 'trade') {
        this.tradeFilter = t.value.toLowerCase();
        this.renderTradeMarket();
      }
    });
  }

  get game() {
    return this.ui.game;
  }

  toggle(name: PanelName) {
    if (this.current === name) {
      this.close();
    } else {
      this.open(name);
    }
  }

  open(name: PanelName) {
    this.ui.hideTip();
    this.current = name;
    this.root.classList.add('open');
    this.render();
    document.querySelectorAll<HTMLElement>('.menu-btns [data-open]').forEach((b) => b.classList.toggle('on', b.dataset.open === name));
  }

  close() {
    if (this.current === 'victory') {
      this.game.paused = false;
    }
    this.current = null;
    this.root.classList.remove('open');
    this.root.innerHTML = '';
    document.querySelectorAll<HTMLElement>('.menu-btns [data-open]').forEach((b) => b.classList.remove('on'));
  }

  openCodex(item: string) {
    this.codexHistory = [];
    this.codexFilter = '';
    this.codexItem = item;
    this.open('codex');
  }

  private frame(title: string, sub: string, body: string, extraCls = '') {
    this.root.innerHTML = `<div class="modal panel ${extraCls}"><button class="close" data-pact="close" title="Schließen (Esc)">×</button><div class="head"><h2>${title}</h2><span class="sub">${sub}</span></div><div class="body">${body}</div></div>`;
  }

  render() {
    switch (this.current) {
      case 'research':
        return this.renderResearch();
      case 'storage':
        return this.renderStorage();
      case 'colony':
        return this.renderColony();
      case 'stats':
        return this.renderStats();
      case 'trade':
        return this.renderTrade();
      case 'codex':
        return this.renderCodex();
      case 'help':
        return this.renderHelp();
      case 'victory':
        return this.renderVictory();
      case 'intro':
        return this.renderIntro();
      case 'log':
        return this.renderLog();
      default:
        return undefined;
    }
  }

  update() {
    if (!this.current) {
      return;
    }
    const now = performance.now();
    if (now - this.lastUpdate < 900) {
      return;
    }
    this.lastUpdate = now;
    if (this.current === 'research') {
      this.updateResearch();
    } else if (this.current === 'storage') {
      this.renderStorageBody();
    } else if (this.current === 'colony' || this.current === 'stats') {
      const scroll = this.root.querySelector('.body')?.scrollTop ?? 0;
      const anchors = this.root.querySelector('.anchor-list')?.scrollTop ?? 0;
      this.render();
      const body = this.root.querySelector('.body');
      const list = this.root.querySelector('.anchor-list');
      if (list) {
        list.scrollTop = anchors;
      }
      if (body) {
        body.scrollTop = scroll;
      }
    } else if (this.current === 'trade') {
      this.renderContracts();
    }
  }

  private onAction(ev: PointerEvent) {
    const t = ev.target as HTMLElement;
    const a = t.closest<HTMLElement>('[data-pact]');
    const g = this.game;
    if (!a) {
      const item = t.closest<HTMLElement>('[data-item]');
      if (item?.dataset.item && this.current !== 'codex') {
        this.openCodex(item.dataset.item);
      } else if (item?.dataset.item) {
        this.visitCodex(item.dataset.item);
      }
      return;
    }
    audio.play('click');
    const act = a.dataset.pact;
    const id = a.dataset.id ?? '';
    switch (act) {
      case 'close':
        this.close();
        break;
      case 'tech':
        this.focusTech(id);
        break;
      case 'priority':
      case 'cancel-project':
      case 'research':
        if (act === 'cancel-project') {
          g.removeResearch(id);
        } else {
          g.queueResearch(id, act === 'priority');
        }
        this.updateResearch();
        this.renderTechDetail();
        break;
      case 'storage-all':
        this.storageAll = !this.storageAll;
        this.renderStorage();
        break;
      case 'deliver': {
        const err = deliverContract(g, Number(id));
        if (err) {
          this.ui.toast(err, 'warn');
        } else {
          audio.play('launch');
        }
        this.renderContracts();
        break;
      }
      case 'buy':
      case 'sell': {
        const err = trade(g, id, Number(a.dataset.n ?? '10'), act === 'buy');
        if (err) {
          this.ui.toast(err, 'warn');
          audio.play('error');
        }
        this.renderTradeMarket();
        break;
      }
      case 'codex':
        this.visitCodex(id);
        break;
      case 'back-entry': {
        const previous = this.codexHistory.pop();
        if (previous) {
          this.visitCodex(previous.id, previous.top);
        }
        break;
      }
      case 'show-plan':
        $('.production-plan').scrollIntoView({ block: 'start' });
        break;
      case 'show-tech':
        this.open('research');
        this.focusTech(id);
        break;
      case 'dust': {
        const { target } = g.world.remainingDust();
        if (target >= 0) {
          this.close();
          const view = this.ui.view;
          view.camX = target % W + 0.5;
          view.camY = Math.floor(target / W) + 0.5;
          view.zoom = view.targetZoom = 28;
          g.effects.push({ kind: 'pulse', x: view.camX, y: view.camY, t: 0, dur: 3, r: 4, color: '#f0c050' });
        }
        break;
      }
      case 'plan':
        this.planRate = Number(id);
        this.renderCodexDetail();
        break;
      case 'build': {
        const def = BUILDINGS[id];
        if (def) {
          this.close();
          this.ui.selectBuild(def);
        }
        break;
      }
      case 'save':
        this.ui.onSave?.();
        break;
      case 'quit':
        this.close();
        this.ui.onQuit?.();
        break;
      case 'mute':
        audio.setMuted(!audio.muted);
        this.renderHelp();
        break;
      case 'upgrade-all': {
        let n = 0;
        let reason = '';
        for (const h of [...g.houses]) {
          if (!g.houseReady(h) || !h.def.upgradeTo) {
            continue;
          }
          const err = g.upgradeHouse(h);
          if (!err) {
            ++n;
          } else if (!reason) {
            reason = err;
          }
        }
        this.ui.toast(n ? `${n} Wohngebäude ausgebaut.${reason ? ` Weitere gestoppt: ${reason}` : ''}` : reason || 'Kein Wohngebäude ist bereit zum Ausbau.', n ? 'good' : 'warn');
        this.renderColony();
        break;
      }
      case 'anchor': {
        const anchor = g.entities.get(Number(id));
        if (anchor) {
          this.close();
          this.ui.setTool('select');
          this.ui.select(anchor);
          this.ui.view.camX = anchor.cx;
          this.ui.view.camY = anchor.cy;
          this.ui.view.zoom = this.ui.view.targetZoom = 22;
        }
        break;
      }
      case 'continue':
        if (this.current === 'intro') {
          this.ui.setTool('broom');
        }
        this.close();
        break;
      case 'goto':
        this.ui.view.camX = Number(a.dataset.x);
        this.ui.view.camY = Number(a.dataset.y);
        this.close();
        break;
    }
  }

  private renderResearch() {
    const pos = new Map<string, [number, number]>();
    const eraX = new Map<number, number>();
    const rowOf = new Map<string, number>();
    let x = 20;
    let maxRow = 0;
    for (let era = 1; era <= 7; ++era) {
      const techs = TECH_LIST.filter((t) => t.era === era);
      const depth = new Map<string, number>();
      const d = (id: string): number => {
        const known = depth.get(id);
        if (known !== undefined) {
          return known;
        }
        const same = TECHS[id]!.prereqs.filter((p) => TECHS[p]!.era === era);
        const v = same.length ? Math.max(...same.map(d)) + 1 : 0;
        depth.set(id, v);
        return v;
      };
      techs.forEach((t) => d(t.id));
      const cols = Math.max(...techs.map((t) => depth.get(t.id) ?? 0)) + 1;
      eraX.set(era, x);
      for (let c = 0; c < cols; ++c) {
        const ids = techs.filter((t) => depth.get(t.id) === c).map((t) => t.id);
        const bary = (id: string) => {
          const ps = TECHS[id]!.prereqs.map((p) => rowOf.get(p)).filter((v): v is number => v !== undefined);
          return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0;
        };
        ids.sort((a, b) => bary(a) - bary(b) || a.localeCompare(b));
        const used = new Set<number>();
        ids.forEach((id) => {
          let r = Math.max(0, Math.round(bary(id)));
          while (used.has(r)) {
            ++r;
          }
          used.add(r);
          rowOf.set(id, r);
          pos.set(id, [x + c * COL_W, 44 + r * ROW_H]);
          maxRow = Math.max(maxRow, r);
        });
      }
      x += cols * COL_W + 40;
    }
    const width = x - 40;
    const height = 44 + (maxRow + 1) * ROW_H + 20;
    const lines: string[] = [];
    for (const t of TECH_LIST) {
      const [tx, ty] = pos.get(t.id)!;
      for (const p of t.prereqs) {
        const [ppx, ppy] = pos.get(p)!;
        const x1 = ppx + NODE_W;
        const y1 = ppy + NODE_H / 2;
        const x2 = tx;
        const y2 = ty + NODE_H / 2;
        const lane = ty - (ROW_H - NODE_H) / 2;
        const gx1 = x1 + 12 + (ty % 5) * 3;
        const gx2 = x2 - 12 - (ppy % 5) * 3;
        const d = x2 - x1 <= COL_W - NODE_W + 1
          ? `M${x1},${y1} L${gx1},${y1} L${gx1},${y2} L${x2},${y2}`
          : `M${x1},${y1} L${gx1},${y1} L${gx1},${lane} L${gx2},${lane} L${gx2},${y2} L${x2},${y2}`;
        lines.push(`<path data-edge="${p}>${t.id}" d="${d}" stroke="rgba(216,211,200,0.18)" stroke-width="1.5" fill="none" stroke-linejoin="round"/>`);
      }
    }
    const eraLabels = [...eraX.entries()].map(([era, ex]) => `<div class="era-label" style="left:${ex}px">${era}. ${ERA_NAMES[era]}</div><div style="position:absolute;left:${ex - 22}px;top:0;bottom:0;border-left:1px solid rgba(216,211,200,0.08)"></div>`).join('');
    const nodes = TECH_LIST.map((t) => {
      const [nx, ny] = pos.get(t.id)!;
      return `<div class="tech" data-pact="tech" data-id="${t.id}" style="left:${nx}px;top:${ny}px"><div class="tname">${esc(t.name)}</div><div class="tmeta">${t.packs.map((p) => `<img src="${itemIconUrl(p)}" alt="">`).join('')}<span class="num">${t.repeatable ? '∞ ' : ''}${t.units}×</span><span class="tstate"></span></div><div class="tbar"><div></div></div></div>`;
    }).join('');
    this.frame('Forschung', 'Ziehen verschiebt den Baum. Fehlende Voraussetzungen werden automatisch eingeplant.', `<div class="tree" style="width:${width}px;height:${height}px"><svg width="${width}" height="${height}">${lines.join('')}</svg>${eraLabels}${nodes}</div>`, 'research');
    const body = $('.modal .body');
    const eras = Object.entries(ERA_NAMES).map(([era, name]) => `<option value="${era}">${era} · ${esc(name)}</option>`).join('');
    body.insertAdjacentHTML('beforebegin', `<div class="research-nav">
      <select id="era-jump" aria-label="Zeitalter">${eras}</select>
      <input type="search" id="tech-search" placeholder="Technik, Gebäude oder Rezept suchen">
      <select id="tech-queue" aria-label="Forschungsplan"></select>
      <div id="tech-results" hidden></div></div>`);
    $('.modal').insertAdjacentHTML('beforeend', '<div class="tech-detail" id="tech-detail"></div>');
    body.insertAdjacentHTML('afterend', '<div id="research-route"></div>');
    const era = $<HTMLSelectElement>('#era-jump');
    const queue = $<HTMLSelectElement>('#tech-queue');
    const search = $<HTMLInputElement>('#tech-search');
    const results = $('#tech-results');
    era.onchange = () => {
      const techs = TECH_LIST.filter(t => t.era === Number(era.value));
      const first = techs.find(t => this.game.techAvailable(t.id)) ?? techs[0];
      this.focusTech(first.id);
    };
    queue.onchange = () => {
      if (queue.value) {
        this.focusTech(queue.value);
        queue.value = '';
      }
    };
    search.oninput = () => {
      const q = search.value.toLowerCase().trim();
      results.hidden = !q;
      const matches = TECH_LIST.filter(t => t.name.toLowerCase().includes(q)
        || BUILDING_LIST.some(b => b.tech === t.id && b.name.toLowerCase().includes(q))
        || RECIPE_LIST.some(r => r.tech === t.id && r.name.toLowerCase().includes(q)));
      results.innerHTML = matches.map(t => `<button data-pact="tech" data-id="${t.id}">${esc(t.name)}<small>${ERA_NAMES[t.era]}</small></button>`).join('') || '<p>Keine Treffer</p>';
    };
    search.onkeydown = ev => {
      if (ev.key === 'Escape') {
        results.hidden = true;
      }
      const id = results.querySelector<HTMLElement>('button')?.dataset.id;
      if (ev.key === 'Enter' && id && !results.hidden) {
        this.focusTech(id);
        search.blur();
      }
    };
    search.onblur = () => {
      results.hidden = true;
    };
    body.addEventListener('wheel', ev => {
      if (!ev.shiftKey && Math.abs(ev.deltaX) < 1) {
        ev.preventDefault();
        body.scrollLeft += ev.deltaY;
      }
    }, { passive: false });
    let drag: { x: number; y: number; sl: number; st: number } | null = null;
    body.onpointerdown = ev => {
      if (ev.target instanceof Element && ev.target.closest('.tech')) {
        return;
      }
      body.setPointerCapture(ev.pointerId);
      drag = { x: ev.clientX, y: ev.clientY, sl: body.scrollLeft, st: body.scrollTop };
      body.style.cursor = 'grabbing';
    };
    body.onpointermove = ev => {
      if (drag) {
        body.scrollLeft = drag.sl - (ev.clientX - drag.x);
        body.scrollTop = drag.st - (ev.clientY - drag.y);
      }
    };
    body.onlostpointercapture = () => {
      drag = null;
      body.style.cursor = '';
    };
    this.focusTech(this.game.researchCurrent ?? this.selectedTech ?? TECH_LIST.find(t => this.game.techAvailable(t.id))?.id ?? TECH_LIST[0].id);
  }

  private focusTech(id: string) {
    this.selectedTech = id;
    $('#tech-results').hidden = true;
    $<HTMLInputElement>('#tech-search').value = '';
    $<HTMLSelectElement>('#era-jump').value = String(TECHS[id].era);
    const body = $('.modal .body');
    const node = $(`.tech[data-id="${id}"]`);
    const visible = Math.max(1, Math.floor(body.clientWidth / COL_W));
    body.scrollLeft = node.offsetLeft - Math.floor(visible / 2) * COL_W - 20;
    body.scrollTop = node.offsetTop - (body.clientHeight - NODE_H) / 2;
    this.updateResearch();
    this.renderTechDetail();
    $('#tech-detail').scrollTop = 0;
  }

  private updateResearch() {
    const g = this.game;
    const queue = $<HTMLSelectElement>('#tech-queue');
    const key = g.researchQueue.join(',');
    if (queue.dataset.key !== key) {
      queue.dataset.key = key;
      queue.innerHTML = `<option value="">Forschungsplan · ${g.researchQueue.length}</option>` + g.researchQueue.map((id, n) => `<option value="${id}">${n + 1}. ${esc(TECHS[id].name)}</option>`).join('');
      queue.disabled = !key;
      const route = g.researchQueue.length ? g.researchQueue : TECH_LIST.filter(t => g.techAvailable(t.id)).map(t => t.id);
      $('#research-route').innerHTML = `<div>${key ? 'Forschungsplan' : 'Jetzt verfügbar'}</div><div class="route-list">${route.map((id, n) => `<button class="btn small" data-pact="tech" data-id="${id}">${key ? `${n + 1} · ` : ''}${esc(TECHS[id].name)}</button>`).join('')}</div>`;
      this.renderTechDetail();
    }
    this.root.querySelectorAll<HTMLElement>('#research-route button').forEach(button => {
      button.classList.toggle('active', button.dataset.id === this.selectedTech);
    });
    this.root.querySelectorAll<HTMLElement>('.tech').forEach((n) => {
      const id = n.dataset.id ?? '';
      const t = TECHS[id]!;
      const done = g.unlocked.has(id);
      const avail = g.techAvailable(id);
      n.className = `tech ${done ? 'done' : avail ? 'avail' : 'locked'}${g.researchCurrent === id ? ' current' : ''}${g.researchQueue.includes(id) && g.researchCurrent !== id ? ' queued' : ''}`;
      if (this.selectedTech === id) {
        n.style.outline = '1px solid #fff';
      } else {
        n.style.outline = '';
      }
      const p = done ? 1 : (g.researchProgress.get(id) ?? 0) / g.techUnits(id);
      const bar = n.querySelector<HTMLElement>('.tbar > div');
      if (bar) {
        bar.style.width = `${(p * 100).toFixed(1)}%`;
        bar.style.background = done ? 'var(--lichen)' : 'var(--gold)';
      }
      const st = n.querySelector<HTMLElement>('.tstate');
      if (st) {
        const level = g.techLevels.get(id) ?? 0;
        st.textContent = done ? 'erforscht' : g.researchQueue.includes(id) ? `#${g.researchQueue.indexOf(id) + 1}` : t.repeatable && level > 0 ? `Stufe ${level}` : '';
      }
    });
    this.root.querySelectorAll<SVGPathElement>('path[data-edge]').forEach((p) => {
      const [from, to] = (p.dataset.edge ?? '').split('>');
      const done = to ? g.unlocked.has(to) : false;
      const avail = to ? g.techAvailable(to) : false;
      const highlight = from === this.selectedTech || to === this.selectedTech;
      p.setAttribute('stroke-width', highlight ? '2.5' : '1.5');
      p.setAttribute('stroke', highlight ? '#f0c050' : done ? 'rgba(143,207,138,0.5)' : avail ? 'rgba(217,164,65,0.55)' : 'rgba(216,211,200,0.14)');
    });
  }

  private renderTechDetail() {
    const box = this.root.querySelector<HTMLElement>('#tech-detail');
    const id = this.selectedTech;
    if (!box) {
      return;
    }
    if (!id) {
      box.style.display = 'none';
      return;
    }
    box.style.display = 'block';
    const g = this.game;
    const t = TECHS[id]!;
    const buildings = BUILDING_LIST.filter((b) => b.tech === id);
    const recipes = RECIPE_LIST.filter((r) => r.tech === id);
    const done = g.unlocked.has(id);
    const progress = g.researchProgress.get(id) ?? 0;
    const unitTime = TECH_UNIT_TIME[t.era] ?? 10;
    box.innerHTML = `<h2 style="font-size:20px">${esc(t.name)}</h2><div class="desc">${ERA_NAMES[t.era]}</div><p class="desc" style="color:var(--text)">${esc(t.desc)}</p>
      <div class="section"><div class="title">Kosten</div><div class="chips">${t.packs.map((p) => chip(p, g.techUnits(id), false, true)).join('')}</div><div class="desc">${g.techUnits(id)} Einheiten zu je ${unitTime} s Laborzeit${done ? '' : `, ${fmt(progress)} erledigt`}</div></div>
      ${t.prereqs.length ? `<div class="section"><div class="title">Voraussetzungen</div><div class="desc">${t.prereqs.map((p) => `<button class="btn small ${g.unlocked.has(p) ? 'pos' : ''}" data-pact="tech" data-id="${p}">${esc(TECHS[p]!.name)}</button>`).join(' ')}</div></div>` : ''}
      ${buildings.length ? `<div class="section"><div class="title">Gebäude</div><div class="desc" style="color:var(--text)">${buildings.map((b) => esc(b.name)).join(', ')}</div></div>` : ''}
      ${recipes.length ? `<div class="section"><div class="title">Rezepte</div><div class="recipe-list">${recipes.map((r) => `<div class="recipe" style="cursor:default">${miniIcons(r.inputs)}<span class="arrow">▸</span>${miniIcons(r.outputs)}</div>`).join('')}</div></div>` : ''}
      ${t.bonus ? `<div class="section"><div class="title">Bonus</div><div class="pos">${esc(t.desc)}</div></div>` : ''}
      <div class="btn-row">${done ? '<span class="pos">Erforscht</span>' : g.researchQueue.includes(id)
        ? `${g.researchCurrent === id ? '<span class="pos">In Arbeit</span>' : `<button class="btn small" data-pact="priority" data-id="${id}">Vorziehen</button>`}<button class="btn small" data-pact="cancel-project" data-id="${id}">Mit Folgeprojekten entfernen</button>`
        : `<button class="btn primary" data-pact="research" data-id="${id}">${g.researchCurrent ? 'An Plan anhängen' : g.techAvailable(id) ? 'Erforschen' : 'Mit Voraussetzungen vormerken'}</button>`}</div>`;
  }

  private renderStorage() {
    const g = this.game;
    this.frame('Kolonielager', `Kapazität ${fmt(g.baseCapacity)} je Ware. Lagerdepots erhöhen sie.`, `<div style="display:flex;gap:10px;margin-bottom:10px;align-items:center"><input type="search" placeholder="Ware suchen" data-filter="storage" value="${esc(this.storageFilter)}"><button class="btn small${this.storageAll ? ' active' : ''}" data-pact="storage-all">Alle Waren zeigen</button><span class="desc">Raten der letzten Minute. Klicke eine Ware für Rezepte.</span></div><table class="data"><thead><tr><th>Ware</th><th class="r">Bestand</th><th class="r">Füllstand</th><th class="r">Erzeugt/min</th><th class="r">Verbraucht/min</th><th class="r">Bilanz</th></tr></thead><tbody id="storage-body"></tbody></table>`);
    this.renderStorageBody();
  }

  private renderStorageBody() {
    const body = this.root.querySelector('#storage-body');
    if (!body) {
      return;
    }
    const g = this.game;
    const rows = ITEM_LIST.map((it, n) => ({ it, n }))
      .filter(({ it, n }) => (this.storageAll || g.stock[n]! >= 1 || g.produced[n]! > 0) && (!this.storageFilter || it.name.toLowerCase().includes(this.storageFilter)))
      .map(({ it, n }) => {
        const prod = g.ratePerMin(n);
        const cons = g.ratePerMin(n, true);
        const net = prod - cons;
        const fill = g.stock[n]! / Math.max(1, g.capacity[n]!);
        const decays = DECAYING.includes(it.id);
        return `<tr><td><div class="item-cell" data-item="${it.id}">${icon(it.id)}${esc(it.name)}${decays ? ' <span class="tag" style="color:#ff8fab">zerfällt ohne Stasistresor</span>' : ''}</div></td><td class="r">${fmt(g.stock[n]!)}</td><td class="r"><div class="bar" style="width:80px;display:inline-block;vertical-align:middle"><div style="width:${Math.min(100, fill * 100).toFixed(0)}%;${fill > 0.95 ? 'background:var(--oxide)' : ''}"></div></div></td><td class="r">${prod > 0 ? fmt(prod, 1) : ''}</td><td class="r">${cons > 0 ? fmt(cons, 1) : ''}</td><td class="r ${net > 0.05 ? 'pos' : net < -0.05 ? 'neg' : ''}">${Math.abs(net) > 0.05 ? `${net > 0 ? '+' : ''}${fmt(net, 1)}` : ''}</td></tr>`;
      })
      .join('');
    body.innerHTML = rows || '<tr><td colspan="6" class="desc">Noch nichts im Lager.</td></tr>';
  }

  private renderColony() {
    const g = this.game;
    const cards = POP_TIERS.map((tier, ti) => {
      const houses = g.houses.filter((h) => h.def.houseTier === tier.tier);
      const unlocked = BUILDING_LIST.some((b) => b.kind === 'house' && b.houseTier === tier.tier && g.isUnlocked(b.tech));
      const needs = tier.needs
        .map((n, ni) => {
          let s = g.needSat[ti]![ni]!;
          if (n.service) {
            s = houses.length ? houses.filter((h) => h.services.has(n.service!)).length / houses.length : 0;
          }
          const name = n.item ? ITEMS[n.item]!.name : (BUILDINGS[n.service ?? '']?.name ?? '');
          const ic = n.item ? icon(n.item) : '<span>⌂</span>';
          const pop = houses.filter((h) => h.covered).reduce((a, h) => a + h.residents, 0);
          const perMin = n.item ? pop * n.perResidentPerMin : 0;
          const none = houses.length === 0;
          return `<div class="need-row" ${n.item ? `data-item="${n.item}" style="cursor:pointer"` : ''}>${ic}<span>${esc(name)} <span class="tag${n.basic ? ' basic' : ''}">${n.basic ? 'Grundbedarf' : 'Luxus'}</span>${perMin > 0 ? `<span class="desc"> ${fmt(perMin, 1)}/min</span>` : ''}</span><div class="bar"><div style="width:${none ? 0 : (s * 100).toFixed(0)}%;${s < 0.5 ? 'background:var(--oxide)' : ''}"></div></div><span class="num" style="text-align:right">${none ? '–' : `${Math.round(s * 100)}%`}</span></div>`;
        })
        .join('');
      return `<div class="card" style="${unlocked ? '' : 'opacity:0.45'}"><h4 style="color:${tier.color}">${tier.plural}</h4><dl class="kv"><dt>Bewohner</dt><dd>${fmt(g.tierResidents[tier.tier] ?? 0)}</dd><dt>Wohngebäude</dt><dd>${houses.length}</dd><dt>Arbeitskräfte benötigt</dt><dd class="${(g.wfReq[tier.tier] ?? 0) > (g.tierResidents[tier.tier] ?? 0) ? 'neg' : ''}">${fmt(g.wfReq[tier.tier] ?? 0)}</dd><dt>Steuer je Kopf</dt><dd>${String(tier.tax).replace('.', ',')}/min</dd><dt>Bereit zum Ausbau</dt><dd>${houses.filter((h) => g.houseReady(h)).length}</dd></dl><div class="section"><div class="title">Bedürfnisse</div>${needs}</div></div>`;
    }).join('');
    this.frame('Kolonie', `Einnahmen ${fmt(g.income)}/min, Unterhalt ${fmt(g.upkeep)}/min`, `<div class="btn-row" style="margin:0 0 12px"><button class="btn small" data-pact="upgrade-all">Alle bereiten Wohngebäude ausbauen</button><span class="desc">Wohnungen brauchen einen Versorgungsknoten in Reichweite. Erfüllte Grundbedürfnisse lassen die Bevölkerung wachsen, Luxus erhöht die Steuern.</span></div><div class="grid-3">${cards}</div>`);
  }

  private sparkline(values: number[], color: string, w = 520, h = 90): string {
    if (values.length < 2) {
      return '<div class="desc">Noch zu wenige Daten. Statistiken werden alle 10 Sekunden erfasst.</div>';
    }
    const max = Math.max(...values, 1e-9);
    const min = Math.min(...values);
    const span = Math.max(1e-9, max - min);
    const pts = values.map((v, n) => `${((n / (values.length - 1)) * w).toFixed(1)},${(h - 4 - ((v - min) / span) * (h - 8)).toFixed(1)}`).join(' ');
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2"/></svg>`;
  }

  private anchorMap() {
    const g = this.game;
    const anchors = g.sweepers.filter(e => e.def.id === 'res_anchor');
    if (!g.mega && !anchors.length) {
      return '';
    }
    const markers = anchors.map(e => {
      const status = anchorStatus(g, e);
      const color = status === 'beschädigt' || status === 'ohne Brennstoff' ? '#ff795d' : status === 'aktiv' || status === 'fertig' ? '#92e9dd' : '#f0c050';
      const name = `${e.x}, ${e.y} · ${status} · ${Math.max(0, Math.ceil(e.fuelTime))} s`;
      const point = `<button data-pact="anchor" data-id="${e.id}" style="top:${100 * e.cy / W}%;left:${100 * e.cx / W}%;background:${color}" title="${name}" aria-label="${name}"></button>`;
      const area = `<circle cx="${e.cx}" cy="${e.cy}" r="${e.def.radius}" fill="${color}" fill-opacity="0.11" stroke="${color}" stroke-width="5"/>`;
      const row = `<button data-pact="anchor" data-id="${e.id}"><span class="num">${e.x}, ${e.y}</span><span style="color:${color}">${status}</span><span class="num">${Math.max(0, Math.ceil(e.fuelTime))} s</span></button>`;
      return { area, point, row, alert: e.damaged || e.paused || e.fuelTime <= 0 };
    });
    const center = g.mega ? `<circle cx="${g.mega.cx}" cy="${g.mega.cy}" r="${g.mega.resonatorRadius}" stroke="#f0c050" stroke-width="8" fill="none"/>` : '';
    return `<div class="card anchor-card">
      <div class="anchor-map"><canvas width="600" height="600"></canvas>
      <svg viewBox="0 0 ${W} ${W}">${markers.map(m => m.area).join('')}${center}</svg>
      ${markers.map(m => m.point).join('')}</div>
      <div><h4>Ankernetz · ${anchors.length}</h4>
      <p>${esc(g.mega?.status || 'Resonator fehlt')}</p>
      <p class="desc">Die Kreise zeigen die Reichweite. Wähle einen Anker, um ihn vor Ort zu prüfen.</p>
      <div class="anchor-list"><header><span>Position</span><span>Zustand</span><span>Restlaufzeit</span></header>
      ${markers.sort((a, b) => Number(b.alert) - Number(a.alert)).map(m => m.row).join('')}</div></div>
    </div>`;
  }

  private renderStats() {
    const g = this.game;
    const dust = g.world.remainingDust();
    const swept = g.sweptHistory.map((v) => v * 100);
    const top = ITEM_LIST.map((it, n) => ({ it, rate: g.ratePerMin(n) })).filter((x) => x.rate > 0).sort((a, b) => b.rate - a.rate).slice(0, 14);
    const nets = g.nets.filter((n) => n.members.length > 0);
    this.frame('Statistik', `Spielzeit ${fmtTime(g.time)}`, `<div class="grid-2">
      ${this.anchorMap()}
      <div class="card"><h4>Gefegte Fläche</h4><div class="big num" style="font-family:var(--cond);font-size:40px;font-weight:700">${(g.world.sweptCount < MOON_TILES ? Math.min(99.9999, g.sweptFraction() * 100) : 100).toFixed(4).replace('.', ',')}%</div><div class="desc">${g.world.sweptCount.toLocaleString('de-DE')} von ${MOON_TILES.toLocaleString('de-DE')} Feldern sauber, ${(g.world.exploredCount / (MOON_TILES) * 100).toFixed(2).replace('.', ',')}% kartiert</div>${this.sparkline(swept, '#d9a441')}<dl class="kv"><dt>Staub auf kartierten Feldern</dt><dd>${dust.mapped.toLocaleString('de-DE')}</dd><dt>Staub im unerforschten Gebiet</dt><dd>${dust.hidden.toLocaleString('de-DE')}</dd></dl>${dust.mapped ? '<button class="btn small" data-pact="dust">Staub auf der Karte zeigen</button>' : dust.hidden ? '<p class="desc">Mit Vermessungsmasten oder Satelliten kartieren.</p>' : ''}</div>
      <div class="card"><h4>Kolonie</h4><dl class="kv"><dt>Mondstaub gesammelt</dt><dd>${fmt(g.totalDustCollected)}</dd><dt>Gebäude errichtet</dt><dd>${fmt(g.stats.built)}</dd><dt>Gebäude aktuell</dt><dd>${fmt(g.entities.size)}</dd><dt>Technologien</dt><dd>${g.unlocked.size} / ${TECH_LIST.length}</dd><dt>Meteoriten eingeschlagen</dt><dd>${g.stats.meteorsHit}</dd><dt>Meteoriten abgefangen</dt><dd>${g.stats.meteorsStopped}</dd><dt>Raketenstarts</dt><dd>${g.stats.launches}</dd><dt>Fundstätten geborgen</dt><dd>${g.poisClaimed} / ${g.pois.length}</dd><dt>Neu eingestaubte Felder</dt><dd>${fmt(g.redustedTotal)}</dd></dl></div>
      <div class="card"><h4>Top-Produktion pro Minute</h4><table class="data"><tbody>${top.map(({ it, rate }) => `<tr><td><div class="item-cell" data-item="${it.id}">${icon(it.id)}${esc(it.name)}</div></td><td class="r">${fmt(rate, 1)}</td></tr>`).join('') || '<tr><td class="desc">Noch keine Produktion.</td></tr>'}</tbody></table></div>
      <div class="card"><h4>Stromnetze</h4>${nets.map((n, k) => `<div class="section"><div class="title"><span>Netz ${k + 1}, ${n.members.length} Gebäude</span><span class="${n.sat < 0.99 ? 'neg' : 'pos'}">${Math.round(n.sat * 100)}%</span></div><dl class="kv"><dt>Erzeugung</dt><dd>${fmtPower(n.gen)}</dd><dt>Bedarf</dt><dd>${fmtPower(n.demand)}</dd>${n.capacity > 0 ? `<dt>Akku</dt><dd>${fmt(n.charge / 1000)} / ${fmt(n.capacity / 1000)} MJ</dd>` : ''}</dl></div>`).join('') || '<div class="desc">Keine Netze.</div>'}</div>
    </div>`);
    const ctx = this.root.querySelector<HTMLCanvasElement>('.anchor-map canvas')?.getContext('2d');
    if (ctx) {
      this.ui.renderer.drawMoonTo(ctx, 0, 0, 600, 600);
    }
  }

  private renderTrade() {
    const g = this.game;
    if (!g.launchpads.length) {
      this.frame('Erdhandel', 'Benötigt eine Startrampe', `<div class="card" style="max-width:520px"><h4>Keine Startrampe</h4><p class="desc">Erforsche „Erdverbindung“ und baue eine Startrampe. Dann kannst du Waren mit der Erde handeln, Aufträge erfüllen und Kartierungssatelliten starten.</p>${g.isUnlocked('e2_trade') ? '<button class="btn primary" data-pact="build" data-id="launchpad">Startrampe bauen</button>' : ''}</div>`);
      return;
    }
    this.frame('Erdhandel', `Credits: ${fmt(g.credits)}`, `<div class="grid-2"><div><div class="section"><div class="title">Erdaufträge</div><div id="contracts"></div></div></div><div><div class="section"><div class="title">Markt</div><input type="search" placeholder="Ware suchen" data-filter="trade" value="${esc(this.tradeFilter)}" style="margin-bottom:8px"><div id="market" style="max-height:560px;overflow:auto"></div></div></div></div>`);
    this.renderContracts();
    this.renderTradeMarket();
  }

  private renderContracts() {
    const box = this.root.querySelector('#contracts');
    if (!box) {
      return;
    }
    const g = this.game;
    box.innerHTML = g.contracts.length
      ? g.contracts
          .map((c) => {
            const have = g.stock[idx(c.item)]!;
            return `<div class="card" style="margin-bottom:8px"><div style="display:flex;align-items:center;gap:10px">${chip(c.item, c.amount, have < c.amount - c.delivered)}<span class="pos">${fmt(c.reward)} Credits</span><span class="desc" style="margin-left:auto">läuft ab in ${fmtTime(Math.max(0, c.expires - g.time))}</span></div><div class="bar" style="margin:8px 0"><div style="width:${((c.delivered / c.amount) * 100).toFixed(0)}%"></div></div><button class="btn small primary" data-pact="deliver" data-id="${c.id}" ${have >= 1 ? '' : 'disabled'}>Aus dem Lager liefern (${fmt(Math.min(have, c.amount - c.delivered))})</button></div>`;
          })
          .join('')
      : `<div class="desc">Gerade keine Aufträge. Neue Anfragen kommen etwa alle zwei Minuten.</div>`;
  }

  private renderTradeMarket() {
    const box = this.root.querySelector('#market');
    if (!box) {
      return;
    }
    const g = this.game;
    const producible = new Set<string>();
    RECIPE_LIST.forEach((r) => g.isUnlocked(r.tech) && r.outputs.forEach(([o]) => producible.add(o)));
    const items = ITEM_LIST.filter((it) => (producible.has(it.id) || g.stock[idx(it.id)]! > 0 || it.kind === 'raw') && it.tier <= 3 && it.kind !== 'science' && (!this.tradeFilter || it.name.toLowerCase().includes(this.tradeFilter)));
    box.innerHTML = `<table class="data"><thead><tr><th>Ware</th><th class="r">Bestand</th><th class="r">Kauf</th><th></th><th class="r">Verkauf</th><th></th></tr></thead><tbody>${items
      .map((it) => {
        const buy = tradePrice(it.id, true, g);
        const sell = tradePrice(it.id, false, g);
        const f = g.priceFactor[idx(it.id)]!;
        const trend = f > 1.05 ? '<span class="neg" title="Preis gestiegen">▲</span>' : f < 0.95 ? '<span class="pos" title="Preis gefallen">▼</span>' : '';
        const decays = DECAYING.includes(it.id);
        return `<tr><td><div class="item-cell" data-item="${it.id}">${icon(it.id)}${esc(it.name)}${decays ? ' <span class="tag" style="color:#ff8fab">zerfällt ohne Stasistresor</span>' : ''}</div></td><td class="r">${fmt(g.stock[idx(it.id)]!)}</td><td class="r">${fmt(buy, 1)} ${trend}</td><td><button class="btn small" data-pact="buy" data-id="${it.id}" data-n="10">+10</button> <button class="btn small" data-pact="buy" data-id="${it.id}" data-n="100">+100</button></td><td class="r">${fmt(sell, 2)}</td><td><button class="btn small" data-pact="sell" data-id="${it.id}" data-n="10">−10</button> <button class="btn small" data-pact="sell" data-id="${it.id}" data-n="100">−100</button></td></tr>`;
      })
      .join('')}</tbody></table><div class="desc" style="margin-top:6px">Die Erde liefert nur Waren bis Stufe 3. Preise reagieren auf Angebot und Nachfrage: Wer viel verkauft, drückt den Preis, wer viel kauft, treibt ihn. Sie erholen sich mit der Zeit.</div>`;
  }

  private visitCodex(id: string, top?: number) {
    const box = $('#codex-detail');
    if (top === undefined && this.codexItem !== id) {
      this.codexHistory.push({ id: this.codexItem, top: box.scrollTop });
      if (this.codexHistory.length > 40) {
        this.codexHistory.shift();
      }
    }
    this.codexItem = id;
    this.renderCodexList();
    this.renderCodexDetail();
    box.scrollTop = top ?? 0;
    this.root.querySelector('#codex-list .row.on')?.scrollIntoView({ block: 'nearest' });
  }

  private buildingImage(id: string) {
    const b = BUILDINGS[id];
    if (b.beltSpeed) {
      return `<span class="codex-belt" style="color:${b.accent}">▶</span>`;
    }
    const url = this.thumbnails.get(id) ?? buildingSprite(b, 64 / Math.max(b.w, b.h)).toDataURL();
    this.thumbnails.set(id, url);
    return `<img src="${url}" alt="">`;
  }

  private renderCodex() {
    this.frame('Kodex', `${ITEM_LIST.length} Waren, ${RECIPE_LIST.length} Rezepte, ${BUILDING_LIST.length - 1} Gebäude`, `<div class="codex"><div><input type="search" placeholder="Suchen" data-filter="codex" value="${esc(this.codexFilter)}" style="width:100%;margin-bottom:8px"><div class="list" id="codex-list" style="height:calc(100% - 44px)"></div></div><div class="detail" id="codex-detail"></div></div>`);
    $('.modal .head').insertAdjacentHTML('beforeend', '<button class="btn small" data-pact="back-entry">← Zurück</button>');
    this.renderCodexList();
    this.renderCodexDetail();
    this.root.querySelector('#codex-list .row.on')?.scrollIntoView({ block: 'center' });
  }

  private renderCodexList() {
    const box = this.root.querySelector('#codex-list');
    if (!box) {
      return;
    }
    const tiers = new Map<number, string[]>();
    for (const it of ITEM_LIST) {
      if (this.codexFilter && !it.name.toLowerCase().includes(this.codexFilter)) {
        continue;
      }
      const arr = tiers.get(it.tier) ?? [];
      arr.push(`<div class="row${it.id === this.codexItem ? ' on' : ''}" data-pact="codex" data-id="${it.id}">${icon(it.id)}${esc(it.name)}</div>`);
      tiers.set(it.tier, arr);
    }
    const items = [...tiers.entries()].sort((a, b) => a[0] - b[0]).map(([t, rows]) => `<div class="tier-h">${t === 0 ? 'Rohstoffe' : t === 8 ? 'Megaprojekt' : `Stufe ${t}: ${ERA_NAMES[t] ?? ''}`}</div>${rows.join('')}`).join('');
    const buildings = BUILDING_LIST.filter((b) => b.tech !== 'never' && (!this.codexFilter || b.name.toLowerCase().includes(this.codexFilter)))
      .map((b) => `<div class="row${`b:${b.id}` === this.codexItem ? ' on' : ''}" data-pact="codex" data-id="b:${b.id}">${this.buildingImage(b.id)}${esc(b.name)}</div>`)
      .join('');
    box.innerHTML = !items && !buildings ? '<p class="desc">Keine Treffer. Versuche einen kürzeren Suchbegriff.</p>' : `${items}${buildings ? `<div class="tier-h">Gebäude</div>${buildings}` : ''}`;
  }

  private renderBuildingDetail(box: Element, id: string) {
    const g = this.game;
    const b = BUILDINGS[id]!;
    const recipes = b.category ? RECIPE_LIST.filter((r) => r.category === b.category) : [];
    const facts: string[] = [`<dt>Größe</dt><dd>${b.w} × ${b.h}</dd>`];
    if (b.power > 0) {
      facts.push(`<dt>Strombedarf</dt><dd>${fmtPower(b.power)}</dd>`);
    } else if (b.power < 0) {
      facts.push(`<dt>Stromerzeugung</dt><dd>${fmtPower(-b.power)}</dd>`);
    }
    if (b.workforce) {
      facts.push(`<dt>Arbeitskräfte</dt><dd>${b.workforce.n} ${b.workforce.n === 1 ? POP_TIERS[b.workforce.tier - 1]!.name : POP_TIERS[b.workforce.tier - 1]!.plural}</dd>`);
    }
    if (b.upkeep) {
      facts.push(`<dt>Unterhalt</dt><dd>${fmt(b.upkeep, 1)} Credits/min</dd>`);
    }
    if (b.speed && b.kind === 'machine') {
      facts.push(`<dt>Tempo</dt><dd>${String(b.speed).replace('.', ',')}×</dd>`);
    }
    if (b.radius) {
      facts.push(`<dt>Reichweite</dt><dd>${b.radius} Felder</dd>`);
    }
    if (b.fuel) {
      facts.push(`<dt>Brennstoff</dt><dd>${b.fuel[1]} ${esc(ITEMS[b.fuel[0]]!.name)} je ${b.speed} s</dd>`);
    }
    const unlocked = g.isUnlocked(b.tech);
    box.innerHTML = `<div class="codex-heading">${this.buildingImage(id)}<div><h2>${esc(b.name)}</h2><div class="desc">${unlocked ? 'Verfügbar' : `<button class="btn small" data-pact="show-tech" data-id="${b.tech}">Zur Forschung · ${esc(TECHS[b.tech ?? '']?.name ?? '')}</button>`}</div></div></div>
      <p style="line-height:1.5;max-width:640px">${esc(b.desc)}</p>
      <div class="section"><div class="title">Baukosten</div><div class="chips">${b.cost.map(([cid, n]) => chip(cid, n)).join('')}${b.credits ? `<span class="chip plain">◈ ${fmt(b.credits)} Credits</span>` : ''}</div></div>
      <div class="section"><dl class="kv" style="max-width:420px">${facts.join('')}</dl></div>
      ${recipes.length ? `<div class="section"><div class="title">Rezepte</div><div class="recipe-list">${recipes.map((r) => `<div class="recipe" style="cursor:default;${g.isUnlocked(r.tech) ? '' : 'opacity:0.5'}"><div class="rname">${esc(r.name)}</div>${r.inputs.length ? miniIcons(r.inputs) : '<span class="desc">ohne Zutaten</span>'}<span class="arrow">▸</span>${miniIcons(r.outputs)}<span class="time">${String(r.time).replace('.', ',')} s</span></div>`).join('')}</div></div>` : ''}
      ${unlocked && !(b.kind === 'house' && (b.houseTier ?? 1) > 1) ? `<div class="btn-row"><button class="btn primary" data-pact="build" data-id="${b.id}">Bauen</button></div>` : ''}`;
  }

  private renderCodexDetail() {
    const box = this.root.querySelector('#codex-detail');
    if (!box) {
      return;
    }
    $<HTMLButtonElement>('[data-pact="back-entry"]').disabled = !this.codexHistory.length;
    if (this.codexItem.startsWith('b:')) {
      this.renderBuildingDetail(box, this.codexItem.slice(2));
      return;
    }
    const g = this.game;
    const it = ITEMS[this.codexItem]!;
    const recipeRow = (r: (typeof RECIPE_LIST)[number]) => {
      const locked = !g.isUnlocked(r.tech);
      return `<div class="recipe" style="cursor:default;${locked ? 'border-style:dashed' : ''}"><div class="rname">${esc(r.name)} in ${esc(CATEGORY_BUILDINGS(r.category).join(' / '))}${locked ? ` <button class="btn small" data-pact="show-tech" data-id="${r.tech}">Zur Forschung · ${esc(TECHS[r.tech ?? '']?.name ?? '')}</button>` : ''}</div>${r.inputs.length ? miniIcons(r.inputs) : '<span class="desc">ohne Zutaten</span>'}<span class="arrow">▸</span>${miniIcons(r.outputs)}<span class="time">${String(r.time).replace('.', ',')} s</span></div>`;
    };
    const producing = recipesProducing(it.id);
    const consuming = recipesConsuming(it.id);
    const buildings = BUILDING_LIST.filter((b) => b.cost.some(([id]) => id === it.id));
    const needs = POP_TIERS.filter((t) => t.needs.some((n) => n.item === it.id));
    const techs = TECH_LIST.filter((t) => t.packs.includes(it.id));
    const depIdx = DEPOSIT_ITEMS.indexOf(it.id as (typeof DEPOSIT_ITEMS)[number]);
    const n = idx(it.id);
    box.innerHTML = `<div style="display:flex;gap:16px;align-items:center"><img class="big-icon" src="${itemIconUrl(it.id)}" alt=""><div><h2>${esc(it.name)}</h2><div class="desc">${it.tier === 0 ? 'Rohstoff' : `Stufe ${it.tier}`}, Wert ${fmt(it.value, 1)} Credits, im Lager ${fmt(g.stock[n]!)}</div></div></div>
      <p style="line-height:1.5;max-width:640px">${esc(it.desc)}${isFluid(idx(it.id)) ? ' <span class="tag basic">Gas oder Flüssigkeit: nur per Rohrleitung</span>' : ''}</p>
      ${producing.length ? '<button class="btn small" data-pact="show-plan">Zum Produktionsrechner ↓</button>' : ''}
      ${it.id === 'dust' ? '<div class="section"><div class="title">Herkunft</div><div class="desc">Wird beim Fegen gewonnen: mit dem Besen, von Kehrdrohnen, Kollektoren und Schwärmen.</div></div>' : ''}
      ${depIdx > 0 ? '<div class="section"><div class="title">Herkunft</div><div class="desc">Lagerstätte unter dem Staub. Freifegen, dann mit einem Regolithbohrer abbauen.</div></div>' : ''}
      ${it.id === 'mantle' ? '<div class="section"><div class="title">Herkunft</div><div class="desc">Mantelbohrer, überall platzierbar.</div></div>' : ''}
      ${producing.length ? `<div class="section"><div class="title">Hergestellt durch</div><div class="recipe-list">${producing.map(recipeRow).join('')}</div></div>` : ''}
      ${consuming.length ? `<div class="section"><div class="title">Verwendet in</div><div class="recipe-list">${consuming.map(recipeRow).join('')}</div></div>` : ''}
      ${buildings.length ? `<div class="section"><div class="title">Baumaterial für</div><div class="chips">${buildings.map((b) => `<span class="chip" data-pact="codex" data-id="b:${b.id}">${esc(b.name)} (${b.cost.find(([id]) => id === it.id)?.[1]})</span>`).join('')}</div></div>` : ''}
      ${needs.length ? `<div class="section"><div class="title">Bedürfnis von</div><div class="desc" style="color:var(--text)">${needs.map((t) => t.plural).join(', ')}</div></div>` : ''}
      ${techs.length ? `<div class="section"><div class="title">Forschungspaket für</div><div class="desc">${techs.length} Technologien</div></div>` : ''}
      ${producing.length ? this.planner(it.id) : ''}`;
  }

  private planner(target: string): string {
    const g = this.game;
    const plan = productionPlan(target, this.planRate, tech => g.isUnlocked(tech), 1 + g.bonus('craftSpeed'));
    const flows = (values: Map<string, number>) => [...values].map(([id, amount]) => chip(id, fmt(amount, amount < 1 ? 3 : 1))).join('');
    let count = 0;
    let power = 0;
    const rows = plan.lines.map(({ building, recipe, machines, crafts }) => {
      const needed = Math.ceil(machines - 1e-9);
      count += needed;
      power += needed * building.power;
      const ready = g.isUnlocked(recipe.tech) && g.isUnlocked(building.tech);
      const installed = g.machines.filter(e => e.recipe === recipe && e.def === building).length;
      return `<div class="plan-line">
        <div>${miniIcons(recipe.outputs)}</div>
        <div><strong>${esc(recipe.name)}</strong><div class="desc">${fmt(crafts, 2)} Zyklen/min · ${fmt(100 * machines / needed, 1)} % Auslastung</div></div>
        <div class="num">${fmt(needed)} × ${esc(building.name)}<div class="desc">${ready ? `${installed} eingerichtet` : 'Forschung fehlt'}</div></div>
        <button class="btn small" data-pact="codex" data-id="b:${building.id}">Details</button>
      </div>`;
    });
    const rates = [1, 5, 10, 30, 60, 120];
    return `<div class="section production-plan">
      <h3>Produktionsrechner · ${esc(ITEMS[target].name)}</h3>
      <div class="btn-row">${rates.map(r => `<button class="btn small${r === this.planRate ? ' active' : ''}" data-pact="plan" data-id="${r}">${r}/min</button>`).join('')}</div>
      <p class="desc">${plan.preview ? '<strong>Vorschau mit allen Technologien.</strong> ' : ''}Der Plan minimiert Maschinenzeit und rechnet je Rohstoff eine Sekunde an. Er nutzt Nebenprodukte und mittlere Erträge. Ohne Module, Abbau und Transport.</p>
      <div class="plan-summary num">${count.toLocaleString('de-DE')} Maschinen · ${fmtPower(power)} Anschlussleistung</div>
      <p>Rohstoffe pro Minute</p><div class="chips">${flows(plan.raw) || 'Keine'}</div>
      ${plan.surplus.size ? `<p>Überschuss pro Minute</p><div class="chips">${flows(plan.surplus)}</div>` : ''}
      <p>Fertigung</p>${rows.join('')}
    </div>`;
  }

  private renderHelp() {
    const keys: [string, string][] = [
      ['W A S D, Pfeiltasten', 'Ansicht verschieben (oder rechte Maustaste ziehen)'],
      ['Mausrad', 'Zoomen, von einzelnen Bändern bis zum ganzen Mond'],
      ['1 bis 8', 'Baukategorien'],
      ['R', 'Drehen'],
      ['Q', 'Pipette: Gebäude unter der Maus kopieren'],
      ['B', 'Besen: Staub von Hand fegen'],
      ['X', 'Abriss, auch als Rechteck ziehen'],
      ['Esc, Rechtsklick', 'Werkzeug ablegen, Fenster schließen'],
      ['Leertaste', 'Pause'],
      ['Pos1', 'Zurück zum Landemodul'],
      ['F, I, P, L, T, C, N, H', 'Forschung, Lager, Kolonie, Statistik, Handel, Kodex, Meldungen, Menü'],
      ['Strg+S', 'Speichern'],
    ];
    this.frame('Menü', 'Steuerung und Spielstand', `<div class="grid-2"><div class="card"><h4>Steuerung</h4><div class="help-grid">${keys.map(([k, d]) => `<span>${k.split(', ').map((x) => `<kbd>${esc(x)}</kbd>`).join(' ')}</span><span>${esc(d)}</span>`).join('')}</div></div>
      <div class="card"><h4>Grundlagen</h4><p class="desc" style="color:var(--text);line-height:1.55">Euer Ziel: den ganzen Mond vom Staub befreien. Der Staub ist zugleich euer wichtigster Rohstoff. Sieben, magnetisch trennen, schmelzen, ausgasen: Aus Staub werden Ziegel, Eisen, Glas, Wasser und Sauerstoff.<br><br>Gebäude stehen nur auf gefegtem Boden. Bänder, die in ein Gebäude zeigen, beliefern es. Bänder, die wegzeigen, nehmen Produkte auf. Ein Lagerdepot direkt neben einer Maschine sammelt deren Produkte ein und kann eine Ware wieder ausgeben. Gase und Flüssigkeiten fließen nur durch Rohrleitungen, jedes Rohrnetz führt eine Sorte.<br><br>Das Kernlager umfasst das Gebiet um das Landemodul und wächst mit Großlagern. Depots außerhalb sind Außenlager mit eigenem Bestand: Ihre Waren müssen per Band, Massenbeschleuniger oder Portal heimgebracht werden.<br><br>Bewohner brauchen Waren aus dem Lager über Versorgungsknoten. Zufriedene Bewohner zahlen Steuern, stellen Arbeitskräfte und lassen sich zur nächsten Stufe ausbauen.</p></div>
      <div class="card"><h4>Der Weg zum sauberen Mond</h4><p class="desc" style="color:var(--text);line-height:1.55">Sieben Zeitalter führen vom Besen zum Quantenfeld: Staubzeitalter, Regolith-Industrie, Elektronik und KREEP, Fusion und Kryotechnik, Nanotechnologie, exotische Materie und schließlich das Quantenzeitalter.<br><br>Jede Stufe bringt stärkere Kehrtechnik: Kehrdrohnen, Kehrroboter, elektrostatische Kollektoren, Fusionskehrer, Nanoschwärme, Quanten-Entstauber. Am Ende versetzt der Selene-Resonator den ganzen Mond in Schwingung.<br><br>Auf der Karte liegen Fundstätten: Wracks, Geoden, Anomalien. Kartiere sie mit Vermessungsmasten oder Satelliten und fege sie frei, um sie zu bergen.</p></div>
      <div class="card"><h4>Spielstand</h4><div class="btn-row"><button class="btn primary" data-pact="save">Speichern</button><button class="btn" data-pact="mute">${audio.muted ? 'Ton einschalten' : 'Ton ausschalten'}</button><button class="btn" data-pact="quit">Zum Hauptmenü</button></div><p class="desc">Automatisches Speichern alle drei Minuten.</p></div></div>`);
  }

  private renderLog() {
    const g = this.game;
    const colors: Record<string, string> = { info: 'var(--earth)', good: 'var(--lichen)', warn: 'var(--amber)', bad: 'var(--oxide)' };
    const rows = [...g.notices].reverse().map((n) => `<tr><td class="num desc" style="width:80px">${fmtTime(n.time)}</td><td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${colors[n.kind]};margin-right:8px"></span>${esc(n.text)}</td><td style="width:90px">${n.x !== undefined ? `<button class="btn small" data-pact="goto" data-x="${n.x}" data-y="${n.y}">Hinspringen</button>` : ''}</td></tr>`).join('');
    this.frame('Meldungen', 'Die letzten 80 Ereignisse', `<table class="data"><tbody>${rows || '<tr><td class="desc">Noch keine Meldungen.</td></tr>'}</tbody></table>`);
  }

  private renderIntro() {
    this.frame('Willkommen auf Selene-1', 'Eure Aufgabe in einem Satz: Befreit den ganzen Mond vom Staub.', `<div class="grid-2" style="align-items:start">
      <div><p style="line-height:1.6;font-size:15px;max-width:520px">Der Mond ist von einer Staubschicht bedeckt, älter als jedes Leben auf der Erde. Ihr landet mit einem Modul, ein paar Vorräten und einem Besen. Alles andere baut ihr selbst: aus Staub werden Ziegel, Eisen, Glas, Wasser und Luft, daraus Fabriken, Wohnkuppeln und Labore, und irgendwann Maschinen, die noch niemand erfunden hat.</p>
      <p style="line-height:1.6;font-size:15px;max-width:520px">Der Staub ist Hindernis und Rohstoff zugleich. Gebäude stehen nur auf gefegtem Boden, und unter dem Staub liegen Erze, Eis und Fundstätten. Die Anzeige oben in der Mitte zeigt, wie viel des Mondes schon sauber ist.</p></div>
      <div class="card"><h4>Die ersten Schritte</h4><div class="help-grid"><span><kbd>B</kbd></span><span>Besen nehmen und mit gedrückter Maustaste fegen</span><span><kbd>2</kbd></span><span>Kehrstation bauen: Drohnen fegen von selbst</span><span><kbd>1</kbd></span><span>Förderbänder ziehen, Produkte weiterleiten</span><span><kbd>4</kbd> <kbd>5</kbd></span><span>Verarbeitung und Fertigung: Sieb, Abscheider, Ofen, Werkbank</span><span><kbd>7</kbd></span><span>Kolonie: Wohnkuppeln und Versorgungsknoten</span><span><kbd>F</kbd></span><span>Forschung wählen</span><span><kbd>H</kbd></span><span>Hilfe und alle Tasten</span></div><p class="desc" style="margin-top:12px">Die Missionen links oben führen euch Schritt für Schritt. Rechte Maustaste ziehen verschiebt die Ansicht, das Mausrad zoomt.</p></div>
    </div><div class="btn-row" style="margin-top:20px"><button class="btn primary" data-pact="continue">Mit dem Fegen beginnen</button></div>`, 'intro');
  }

  private renderVictory() {
    const g = this.game;
    const anchors = g.sweepers.filter(e => e.def.id === 'res_anchor');
    const exact = (n: number) => Math.floor(n).toLocaleString('de-DE');
    const metrics = [
      ['Spielzeit', fmtTime(g.victoryTime || g.time)],
      ['Bewohner', exact(g.tierResidents.reduce((a, b) => a + b, 0))],
      ['Gebäude errichtet', exact(g.stats.built)],
      ['Technologien', exact(g.unlocked.size)],
      ['Resonanzanker', exact(anchors.length)],
      ['Mondstaub gesammelt', exact(g.totalDustCollected)],
    ];
    this.frame('', '', `<div class="final-orbit">
      <canvas width="840" height="840" aria-label="Der gereinigte Mond mit eurer Landestelle und allen Resonanzankern"></canvas>
      <div class="final-key"><span>● Landemodul</span>${anchors.length ? '<span>● Resonanzanker</span>' : ''}</div>
    </div>
    <div class="final-report">
      <div class="final-label">Mission Selene · Mond ${g.world.seed}</div>
      <h2>Der Mond<br>ist sauber.</h2>
      <p>Vom ersten Besenstrich bis zum letzten Staubkorn. Eure Kolonie hat alle <strong>${exact(MOON_TILES)} Felder</strong> gereinigt.</p>
      <dl>${metrics.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <button class="btn primary" data-pact="continue">Weiterspielen</button>
    </div>`, 'victory');
    const ctx = $<HTMLCanvasElement>('.final-orbit canvas').getContext('2d');
    if (!ctx) {
      return;
    }
    const size = 768;
    const center = 420;
    this.ui.renderer.drawMoonTo(ctx, 36, 36, size, size);
    const shadow = ctx.createRadialGradient(284, 272, 60, center, center, 384);
    shadow.addColorStop(0, '#f4e3bd33');
    shadow.addColorStop(0.7, '#04112722');
    shadow.addColorStop(1, '#040916ea');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(center, center, 384, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d7eaff60';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    ctx.arc(center, center, 408, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const marker = (x: number, y: number, color: string, radius: number) => {
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 20;
      ctx.beginPath();
      ctx.arc(36 + size * x / W, 36 + size * y / W, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#151a24';
      ctx.stroke();
    };
    for (const e of anchors) {
      marker(e.cx, e.cy, '#89eeff', 7);
    }
    marker(g.world.startX + 2, g.world.startY + 2, '#ffbe46', 12);
  }
}
