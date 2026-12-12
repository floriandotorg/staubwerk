import { TECHS } from '../data/research';
import { mulberry32 } from './noise';
import { type Game, idx } from './game';
import { H, W } from './world';

export interface PoiType {
  id: string;
  name: string;
  desc: string;
  color: string;
  glyph: string;
}

export interface Poi {
  x: number;
  y: number;
  type: string;
  claimed: boolean;
}

export const POI_TYPES: Record<string, PoiType> = {
  wreck: { id: 'wreck', name: 'Sondenwrack', desc: 'Überreste einer Landesonde aus der ersten Erkundungswelle. Enthält verwertbares Material.', color: '#ffb347', glyph: '⛭' },
  cache: { id: 'cache', name: 'Versorgungsdepot', desc: 'Ein vergessenes Depot einer früheren Mission. Credits und Forschungsmaterial.', color: '#f2c14e', glyph: '▣' },
  geode: { id: 'geode', name: 'Kristallgeode', desc: 'Eine aufgebrochene Geode voller Spinellkristalle.', color: '#ff3d7f', glyph: '◆' },
  magnetic: { id: 'magnetic', name: 'Magnetanomalie', desc: 'Ein vergrabener Eisen-Nickel-Meteorit. Wird zur reichen Lagerstätte.', color: '#adb5bd', glyph: '⊕' },
  coldtrap: { id: 'coldtrap', name: 'Kältefalle', desc: 'Ein Mikrokrater im ewigen Schatten. Wird zur Eislagerstätte.', color: '#74c0fc', glyph: '❄' },
  helium: { id: 'helium', name: 'Helium-Anomalie', desc: 'Ungewöhnlich gasreicher Regolith. Liefert Helium-3 und Heliumgemisch.', color: '#ffe9a8', glyph: '☀' },
  monolith: { id: 'monolith', name: 'Monolith', desc: 'Niemand weiß, wer ihn aufgestellt hat. Seine Oberfläche ist voller Gleichungen.', color: '#e5dbff', glyph: '▮' },
  lavatube: { id: 'lavatube', name: 'Lavaröhre', desc: 'Ein kilometerlanger Hohlraum. Perfekt als Lager, erhöht die Kapazität dauerhaft.', color: '#c8742c', glyph: '◠' },
};

const WEIGHTS: [string, number][] = [['wreck', 5], ['cache', 3], ['geode', 2], ['magnetic', 3], ['coldtrap', 2], ['helium', 2], ['monolith', 1], ['lavatube', 1]];

export const generatePois = (seed: number, sx: number, sy: number): Poi[] => {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const pois: Poi[] = [
    { x: sx + 24, y: sy - 14, type: 'wreck', claimed: false },
    { x: sx - 60, y: sy + 46, type: 'cache', claimed: false },
    { x: sx + 70, y: sy + 60, type: 'magnetic', claimed: false },
  ];
  const total = WEIGHTS.reduce((a, [, w]) => a + w, 0);
  while (pois.length < 110) {
    const x = Math.floor(40 + rand() * (W - 80));
    const y = Math.floor(40 + rand() * (H - 80));
    if (Math.hypot(x - W / 2, y - H / 2) > 980 || Math.hypot(x - sx, y - sy) < 50 || pois.some((p) => Math.hypot(p.x - x, p.y - y) < 60)) {
      continue;
    }
    let pick = rand() * total;
    let type = 'wreck';
    for (const [t, w] of WEIGHTS) {
      pick -= w;
      if (pick <= 0) {
        type = t;
        break;
      }
    }
    pois.push({ x, y, type, claimed: false });
  }
  return pois;
};

const currentEra = (g: Game) => Math.max(1, ...[...g.unlocked].map((t) => TECHS[t]?.era ?? 1));

const stampDeposit = (g: Game, cx: number, cy: number, r: number, dep: number) => {
  for (let y = cy - r; y <= cy + r; ++y) {
    for (let x = cx - r; x <= cx + r; ++x) {
      if (x < 0 || y < 0 || x >= W || y >= H || Math.hypot(x - cx, y - cy) > r || g.world.occ[y * W + x]) {
        continue;
      }
      const i = y * W + x;
      g.world.deposit[i] = dep;
      g.world.depositAmt[i] = 6000 + Math.floor(Math.random() * 3000);
      g.world.paint(i);
      g.world.markDirty(x, y);
    }
  }
};

const claim = (g: Game, p: Poi) => {
  p.claimed = true;
  ++g.poisClaimed;
  const era = currentEra(g);
  const give = (id: string, n: number) => {
    g.stock[idx(id)] = g.stock[idx(id)]! + n;
  };
  const type = POI_TYPES[p.type]!;
  let reward = '';
  switch (p.type) {
    case 'wreck':
      give('iron_plate', 80 * era);
      give('gear', 40 * era);
      give('glass', 30 * era);
      g.credits += 800 * era;
      reward = `${80 * era} Eisenplatten, ${40 * era} Zahnräder, ${30 * era} Mondglas, ${800 * era} Credits`;
      break;
    case 'cache': {
      const pack = `sci${Math.min(7, era)}`;
      give(pack, 20);
      g.credits += 2000 * era;
      reward = `20 Forschungspakete, ${2000 * era} Credits`;
      break;
    }
    case 'geode':
      give('spinel', 25);
      give('glass', 150);
      reward = '25 Spinellkristalle, 150 Mondglas';
      break;
    case 'magnetic':
      stampDeposit(g, p.x, p.y, 4, 6);
      reward = 'eine reiche Meteoreisen-Lagerstätte';
      break;
    case 'coldtrap':
      stampDeposit(g, p.x, p.y, 4, 7);
      reward = 'eine Eislagerstätte';
      break;
    case 'helium':
      give('helium_mix', 300);
      give('helium3', 20);
      reward = '300 Heliumgemisch, 20 Helium-3';
      break;
    case 'monolith': {
      const tech = g.researchCurrent ? TECHS[g.researchCurrent] : null;
      if (tech) {
        const add = Math.ceil(g.techUnits(tech.id) * 0.5);
        const done = Math.min(g.techUnits(tech.id), (g.researchProgress.get(tech.id) ?? 0) + add);
        g.researchProgress.set(tech.id, done);
        reward = `${add} Forschungseinheiten für ${tech.name}`;
        if (done >= g.techUnits(tech.id)) {
          g.completeResearch(tech.id);
        }
      } else {
        g.credits += 10000;
        reward = '10.000 Credits, weil gerade nichts erforscht wurde';
      }
      break;
    }
    case 'lavatube':
      g.lavaTubes += 1;
      g.recomputeCapacity();
      reward = '+300 Lagerkapazität je Ware, dauerhaft';
      break;
  }
  g.effects.push({ kind: 'pulse', x: p.x + 0.5, y: p.y + 0.5, t: 0, dur: 2, r: 12, color: type.color });
  g.notify(`${type.name} geborgen: ${reward}.`, 'good', p.x, p.y);
};

export const updatePois = (g: Game) => {
  for (const p of g.pois) {
    if (p.claimed || !g.world.explored[p.y * W + p.x]) {
      continue;
    }
    if (!p.claimed && !g.poiSeen.has(`${p.x},${p.y}`)) {
      g.poiSeen.add(`${p.x},${p.y}`);
      if (g.time > 5) {
        g.notify(`Fundstätte entdeckt: ${POI_TYPES[p.type]!.name}. Fege den Bereich frei, um sie zu bergen.`, 'info', p.x, p.y);
      }
    }
    let clean = true;
    for (let y = p.y - 1; y <= p.y + 1 && clean; ++y) {
      for (let x = p.x - 1; x <= p.x + 1; ++x) {
        if (g.world.dust[y * W + x]! > 0) {
          clean = false;
          break;
        }
      }
    }
    if (clean) {
      claim(g, p);
    }
  }
};
