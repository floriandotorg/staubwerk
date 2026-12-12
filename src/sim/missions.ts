import type { Stack } from '../data/types';
import { type Game, idx } from './game';
import { H, MOON_TILES, W } from './world';

export interface Mission {
  id: string;
  title: string;
  desc: string;
  hint: string;
  progress: (g: Game) => [number, number];
  reward: { credits?: number; items?: Stack[] };
  target?: (g: Game) => { x: number; y: number } | null;
}

const nearestDeposit = (deps: number[]) => (g: Game) => {
  const sx = g.world.startX;
  const sy = g.world.startY;
  for (let r = 4; r < 400; r += 4) {
    for (let a = 0; a < 64; ++a) {
      const x = Math.round(sx + Math.cos((a / 64) * Math.PI * 2) * r);
      const y = Math.round(sy + Math.sin((a / 64) * Math.PI * 2) * r);
      if (x < 0 || y < 0 || x >= W || y >= H) {
        continue;
      }
      const i = y * W + x;
      if (deps.includes(g.world.deposit[i]!) && g.world.depositAmt[i]! > 0 && g.world.explored[i]) {
        return { x, y };
      }
    }
  }
  return null;
};

const nearestPoi = (g: Game) => {
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (const p of g.pois) {
    if (p.claimed || !g.world.explored[p.y * W + p.x]) {
      continue;
    }
    const d = Math.hypot(p.x - g.world.startX, p.y - g.world.startY);
    if (d < bd) {
      bd = d;
      best = { x: p.x, y: p.y };
    }
  }
  return best;
};

const produced = (id: string, n: number) => (g: Game): [number, number] => [Math.min(n, Math.floor(g.produced[idx(id)]!)), n];
const builtCount = (ids: string[], n: number) => (g: Game): [number, number] => {
  let c = 0;
  for (const e of g.entities.values()) {
    if (ids.includes(e.def.id)) {
      ++c;
    }
  }
  return [Math.min(n, c), n];
};
const residents = (tier: number, n: number) => (g: Game): [number, number] => [Math.min(n, g.tierResidents[tier] ?? 0), n];
const researched = (id: string) => (g: Game): [number, number] => [g.unlocked.has(id) ? 1 : 0, 1];
const swept = (fraction: number) => (g: Game): [number, number] => {
  const target = Math.ceil(MOON_TILES * fraction);
  return [Math.min(target, g.world.sweptCount), target];
};

export const MISSIONS: Mission[] = [
  { id: 'm_broom', title: 'Der erste Besenstrich', desc: 'Wähle den Besen (B) und fege mit gedrückter Maustaste 40 Mondstaub zusammen.', hint: 'Der Staub landet direkt im Kolonielager des Landemoduls.', progress: (g) => [Math.min(40, Math.floor(g.totalDustCollected)), 40], reward: { credits: 300 } },
  { id: 'm_station', title: 'Kehrdrohnen', desc: 'Öffne die Kategorie Kehren & Erkunden (Taste 2) und baue eine Kehrstation.', hint: 'Gebäude brauchen gefegten Boden. Die Station holt sich Kehrdrohnen selbst aus dem Lager und braucht Strom: Das Landemodul versorgt 6 Felder Umkreis, Strommasten erweitern das Netz.', progress: builtCount(['sweep_station'], 1), reward: { items: [['broom_bot', 4]] } },
  { id: 'm_sifter', title: 'Sieben', desc: 'Baue ein Staubsieb, verbinde es per Förderband mit der Kehrstation und stelle ein Lagerdepot direkt an das Sieb. Siebe 20 Feinstaub.', hint: 'Das Sieb erzeugt drei Produkte. Ohne Abfluss für alle drei blockiert es. Ein angrenzendes Lagerdepot nimmt alles auf. Bänder, die in ein Gebäude zeigen, beliefern es, Bänder, die wegzeigen, nehmen Produkte auf.', progress: produced('fine_dust', 20), reward: { credits: 400 } },
  { id: 'm_magsep', title: 'Magnetische Trennung', desc: 'Leite den Feinstaub in einen Magnetabscheider und gewinne 15 Eisenstaub.', hint: 'Nebenprodukte wie Kies müssen abfließen können, sonst blockiert die Maschine. Eine Abraumhalde vernichtet Überschuss, ein Lagerdepot sammelt ihn.', progress: produced('iron_dust', 15), reward: { credits: 400 } },
  { id: 'm_furnace', title: 'Feuer auf dem Mond', desc: 'Schmelze im Sinterofen 15 Eisenbarren und brenne 15 Sinterziegel.', hint: 'Jedes Gebäude zeigt im Info-Fenster an, was ihm fehlt. Klicke darauf.', progress: (g) => [Math.min(30, Math.min(15, Math.floor(g.produced[idx('iron_ingot')]!)) + Math.min(15, Math.floor(g.produced[idx('sinter_brick')]!))), 30], reward: { credits: 500 } },
  { id: 'm_workshop', title: 'Handwerk', desc: 'Stelle in einer Werkbank 25 Eisenplatten her.', hint: 'Wähle das Rezept im Info-Fenster der Werkbank. Ein Lagerdepot direkt neben einer Maschine nimmt die Produkte automatisch auf.', progress: produced('iron_plate', 25), reward: { items: [['gear', 40]] } },
  { id: 'm_oxygen', title: 'Atemluft', desc: 'Gewinne im Reduktionsreaktor 30 Sauerstoff aus Silikat.', hint: 'Sauerstoff ist ein Gas: Er fließt nicht über Förderbänder, sondern durch Rohrleitungen oder direkt in ein angrenzendes Lagerdepot. Pioniere brauchen ihn im Kernlager.', progress: produced('oxygen', 30), reward: { credits: 600 } },
  { id: 'm_pioneers', title: 'Die ersten Siedler', desc: 'Baue Pionierkuppeln mit einem Versorgungsknoten und erreiche 30 Pioniere.', hint: 'Der Versorgungsknoten verteilt Waren aus dem Lager an alle Kuppeln in seinem Umkreis. Fabriken brauchen Arbeitskräfte.', progress: residents(1, 30), reward: { credits: 800 } },
  { id: 'm_lab', title: 'Wissenschaft', desc: 'Stelle 10 Analysekits her und baue ein Forschungslabor.', hint: 'Labore bekommen Forschungspakete per Band. Ein Lagerdepot kann eine gewählte Ware wieder auf ein Band ausgeben.', progress: (g) => [Math.min(10, Math.floor(g.produced[idx('sci1')]!)) + Math.min(1, g.labs.length), 11], reward: { items: [['sci1', 10]] } },
  { id: 'm_volatiles', title: 'Das Gas der Sonne', desc: 'Erforsche Volatilchemie (F).', hint: 'Der Sonnenwind hat Wasserstoff, Kohlenstoff und Stickstoff in den Staub geschossen. Erhitzen setzt sie frei.', progress: researched('e1_volatiles'), reward: { credits: 800 } },
  { id: 'm_water', title: 'Wasser', desc: 'Gewinne 60 Wasser aus flüchtigen Gasen.', hint: 'Der Volatilextraktor gibt Gase ab, die per Rohrleitung zum Gastrenner fließen. Jedes Rohrnetz führt nur eine Sorte. Ein Depot mit gewählter Ausgabe speist Flüssigkeiten ins Netz.', progress: produced('water', 60), reward: { credits: 1000 } },
  { id: 'm_poi', title: 'Fundstätten', desc: 'Berge eine Fundstätte: Fege die Fläche um das leuchtende Symbol frei.', hint: 'Fundstätten liegen überall auf dem Mond: Wracks, Geoden, Anomalien, Monolithen. Die erste liegt ganz in der Nähe des Landemoduls.', progress: (g) => [Math.min(1, g.poisClaimed), 1], reward: { credits: 800 }, target: nearestPoi },
  { id: 'm_mining', title: 'Unter dem Staub', desc: 'Erforsche Regolithbergbau und baue einen Regolithbohrer auf einer Lagerstätte.', hint: 'Lagerstätten werden erst sichtbar, wenn der Staub darüber weggefegt ist. Vermessungsmasten erweitern das kartierte Gebiet.', progress: builtCount(['drill', 'drill2'], 1), reward: { credits: 1200 }, target: nearestDeposit([1, 2, 3, 5, 6]) },
  { id: 'm_steel', title: 'Stahl', desc: 'Veredle 25 Stahl aus Eisen und Kohlenstoff.', hint: 'Stahl braucht Kohlenstoff aus dem Gastrenner.', progress: produced('steel', 25), reward: { credits: 1500 } },
  { id: 'm_techniker', title: 'Facharbeiter', desc: 'Baue Pionierkuppeln zu Technikerblöcken aus und erreiche 40 Techniker.', hint: 'Kuppeln, deren Bedürfnisse zu 80% erfüllt sind, zeigen einen grünen Pfeil. Techniker brauchen zusätzlich Algenrationen.', progress: residents(2, 40), reward: { credits: 2500 } },
  { id: 'm_titanium', title: 'Titan', desc: 'Stelle 30 Titanplatten her.', hint: 'Ilmenit liefert Titandioxid, die Elektrolysezelle macht daraus Titan.', progress: produced('titanium_plate', 30), reward: { credits: 2500 }, target: nearestDeposit([1]) },
  { id: 'm_sci2', title: 'Regolithdaten', desc: 'Stelle 30 Regolithdaten her.', hint: 'Regolithdaten brauchen Titan, Aluminium und Lunarbeton. Drei Produktionsketten, die zusammenlaufen.', progress: produced('sci2', 30), reward: { items: [['sci2', 20]] } },
  { id: 'm_swept1', title: 'Ein sauberer Fleck', desc: 'Fege 0,05% der Mondoberfläche.', hint: 'Mehr Kehrstationen in verschiedenen Richtungen arbeiten parallel. Der Staub ist Rohstoff, nicht Abfall.', progress: swept(0.0005), reward: { credits: 3000 } },
  { id: 'm_trade', title: 'Erdverbindung', desc: 'Baue eine Startrampe und erfülle einen Erdauftrag.', hint: 'Im Handelsfenster (T) siehst du Aufträge der Erde. Sie zahlen gut.', progress: (g) => [Math.min(1, g.stats.launches), 1], reward: { credits: 5000 } },
  { id: 'm_kreep', title: 'KREEP', desc: 'Gewinne 20 Phosphat aus KREEP-Erz.', hint: 'Die KREEP-Provinz liegt weit außerhalb des Kernlagers. Depots dort sind Außenlager mit eigenem Bestand: Bringt das Erz per Band oder Massenbeschleuniger heim, oder erweitert das Kerngebiet mit Großlagern.', progress: produced('phosphate', 20), reward: { credits: 5000 }, target: nearestDeposit([4]) },
  { id: 'm_outpost', title: 'Außenposten', desc: 'Versorge eine Wohnkuppel außerhalb des Kernlagers aus einem Außenlager.', hint: 'Baue fern der Basis ein Lagerdepot, einen Versorgungsknoten und eine Pionierkuppel. Liefere Sauerstoff und Wasser per Rohr, Band oder Massenbeschleuniger in das Außenlager. Bauen außerhalb des Kerns kostet Material aus dem Außenlager.', progress: (g) => [Math.min(1, g.houses.filter((h) => h.supplySource >= 0 && h.residents >= 4).length), 1], reward: { credits: 6000 } },
  { id: 'm_engineers', title: 'Ingenieure', desc: 'Erreiche 60 Ingenieure.', hint: 'Ingenieure brauchen Medizin und wünschen sich Synthkaffee und einen Gemeinschaftsdom.', progress: residents(3, 60), reward: { credits: 8000 } },
  { id: 'm_sci3', title: 'Elektronik', desc: 'Stelle 40 Elektronikdaten her.', hint: 'Prozessoren brauchen Schaltkreise aus der Halbleiterfab und Leiterplatten.', progress: produced('sci3', 40), reward: { items: [['sci3', 30]] } },
  { id: 'm_robots', title: 'Roboterflotte', desc: 'Baue eine Kehrzentrale mit Kehrrobotern.', hint: 'Kehrroboter fegen schneller und weiter.', progress: builtCount(['sweep_hub'], 1), reward: { items: [['sweeper_bot', 4]] } },
  { id: 'm_swept2', title: 'Ein halbes Prozent', desc: 'Fege 0,5% der Mondoberfläche.', hint: 'Elektrostatische Kollektoren arbeiten ohne Drohnen.', progress: swept(0.005), reward: { credits: 15000 } },
  { id: 'm_fusion', title: 'Sternenfeuer', desc: 'Baue einen Fusionsreaktor.', hint: 'Helium-3 aus dem Sonnenwind und Deuterium aus Wasser ergeben Fusionspellets.', progress: builtCount(['fusion'], 1), reward: { credits: 30000 } },
  { id: 'm_scientists', title: 'Akademiker', desc: 'Erreiche 80 Wissenschaftler.', hint: 'Wissenschaftler brauchen Holo-Tablets und wünschen sich Gourmetmenüs, Komfortmodule und eine Akademie.', progress: residents(4, 80), reward: { credits: 40000 } },
  { id: 'm_nano', title: 'Atom für Atom', desc: 'Stelle 10 Nano-Assembler her.', hint: 'Für photonische Chips braucht ihr Spinell aus dem Mondmantel.', progress: produced('nanoassembler', 10), reward: { credits: 60000 } },
  { id: 'm_swarm', title: 'Der Schwarm', desc: 'Baue einen Nanoschwarm-Stock.', hint: 'Nanoschwärme fegen ganze Krater in Minuten.', progress: builtCount(['nano_hive'], 1), reward: { items: [['nanoswarm', 5]] } },
  { id: 'm_visionaries', title: 'Visionäre', desc: 'Erreiche 100 Visionäre.', hint: 'Die höchste Bevölkerungsstufe braucht Nanomedizin, Gourmetmenüs und Kontemplationsgärten.', progress: residents(5, 100), reward: { credits: 150000 } },
  { id: 'm_swept3', title: 'Fünf Prozent', desc: 'Fege 5% der Mondoberfläche.', hint: 'Kartierungssatelliten erschließen neue Sektoren für eure Schwärme.', progress: swept(0.05), reward: { credits: 200000 } },
  { id: 'm_exotic', title: 'Verbotene Materie', desc: 'Stelle 5 exotische Materie her.', hint: 'Antimaterie, seltsame Materie und Casimir-Platten. Physik aus dem 30. Jahrhundert.', progress: produced('exotic_matter', 5), reward: { credits: 300000 } },
  { id: 'm_qsweep', title: 'Quanten-Entstaubung', desc: 'Baue einen Quanten-Entstauber.', hint: 'Jedes Staubkorn einzeln adressiert.', progress: builtCount(['qsweeper'], 1), reward: { items: [['zpe_cell', 10]] } },
  { id: 'm_resonator', title: 'Der Selene-Resonator', desc: 'Errichte den Selene-Resonator und vollende alle vier Bauabschnitte.', hint: 'Der Resonator zieht Baumaterial automatisch aus dem Lager oder per Band.', progress: (g) => [g.mega ? g.mega.stage : 0, 4], reward: { credits: 1000000 } },
  { id: 'm_final', title: 'Ein sauberer Mond', desc: 'Befreie den gesamten Mond vom Staub.', hint: 'Der Resonator braucht 200 MW. Resonanzanker tragen seine Schwingung je 320 Felder weit, aber jeder braucht vor Ort Nullpunktzellen: per Band, Massenbeschleuniger oder Portal. Kartierungssatelliten erschließen die Bauplätze.', progress: swept(1), reward: {} },
];

export const updateMissions = (g: Game) => {
  const m = MISSIONS[g.missionIndex];
  if (!m) {
    return;
  }
  const [cur, target] = m.progress(g);
  if (cur >= target) {
    g.missionDone.add(m.id);
    if (m.reward.credits) {
      g.credits += m.reward.credits;
    }
    for (const [id, n] of m.reward.items ?? []) {
      g.stock[idx(id)] = g.stock[idx(id)]! + n;
    }
    const parts: string[] = [];
    if (m.reward.credits) {
      parts.push(`${m.reward.credits.toLocaleString('de-DE')} Credits`);
    }
    g.notify(`Mission erfüllt: ${m.title}${parts.length ? ` (+${parts.join(', ')})` : ''}`, 'good');
    ++g.missionIndex;
  }
};
