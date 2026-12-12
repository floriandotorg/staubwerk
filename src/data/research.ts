import type { BonusKind, TechDef } from './types';

const list: TechDef[] = [];
const PACKS_BY_ERA: Record<number, string[]> = {
  1: ['sci1'],
  2: ['sci1', 'sci2'],
  3: ['sci2', 'sci3'],
  4: ['sci3', 'sci4'],
  5: ['sci4', 'sci5'],
  6: ['sci5', 'sci6'],
  7: ['sci6', 'sci7'],
};

const t = (id: string, name: string, era: number, units: number, prereqs: string[], desc: string, packs?: string[], bonus?: [BonusKind, number], repeatable = false) => {
  list.push({ id, name, era, units, prereqs, desc, packs: packs ?? PACKS_BY_ERA[era] ?? ['sci1'], bonus: bonus ? { kind: bonus[0], value: bonus[1] } : undefined, repeatable });
};

t('e1_logistics', 'Bandlogistik', 1, 10, [], 'Tunnel, Verteiler und Sortierer für komplexere Bandnetze.');
t('e1_volatiles', 'Volatilchemie', 1, 15, [], 'Den Staub erhitzen und die Gase des Sonnenwinds gewinnen: Wasser, Wasserstoff, Kohlenstoff.');
t('e1_scan', 'Vermessung', 1, 10, [], 'Vermessungsmasten kartieren das Umland und finden Lagerstätten.');
t('e1_mining', 'Regolithbergbau', 1, 20, ['e1_scan'], 'Bohrer auf freigelegten Lagerstätten: Ilmenit, Anorthosit, Olivin, Troilit, Meteoreisen, Eis.');
t('e1_sweep', 'Mikrobürsten', 1, 25, [], 'Kehrleistung aller Kehreinheiten +25%.', undefined, ['sweep', 0.25]);
t('e1_steel', 'Stahlerzeugung', 1, 30, ['e1_volatiles'], 'Eisen mit Sonnenwind-Kohlenstoff zu Stahl veredeln.');
t('e1_craft', 'Ergonomische Werkbänke', 1, 30, ['e1_logistics'], 'Fertigungsgeschwindigkeit +10%.', undefined, ['craftSpeed', 0.1]);

t('e2_titanium', 'Titanmetallurgie', 2, 40, ['e1_mining', 'e2_habitat2'], 'Elektrolysezelle: Titan aus Ilmenit, Wasserstoff aus Wasser.', ['sci1']);
t('e2_aluminium', 'Aluminiumelektrolyse', 2, 40, ['e2_titanium'], 'Anorthosit laugen, Tonerde elektrolysieren. Chemiewerk.', ['sci1']);
t('e2_sulfur', 'Schwefelchemie', 2, 40, ['e1_mining', 'e1_volatiles'], 'Troilit rösten, Schwefelsäure, Schwefelbeton.', ['sci1']);
t('e2_hydroponics', 'Hydrokultur', 2, 30, ['e1_volatiles'], 'Algenfarmen, Dünger und Rationen. Grundlage für Techniker.', ['sci1']);
t('e2_habitat2', 'Technikerblöcke', 2, 40, ['e2_hydroponics', 'e1_steel'], 'Pionierkuppeln zu Technikerblöcken ausbauen.', ['sci1']);
t('e2_sci', 'Regolithdaten', 2, 50, ['e2_aluminium', 'e2_sulfur'], 'Forschungspaket II herstellen.', ['sci1']);
t('e2_automation', 'Automatisierung', 2, 60, ['e2_sci'], 'Montagewerk, Elektromotoren, Großlager und Hochspannungsmasten.');
t('e2_polymer', 'Polymerchemie', 2, 60, ['e2_sci'], 'Kunststoffe, Glasfaser und Arbeitsanzüge.');
t('e2_silicon', 'Siliziumreduktion', 2, 60, ['e2_sci'], 'Karbothermische Reduktion zu Silizium.');
t('e2_belt2', 'Schnellbänder', 2, 80, ['e2_automation'], 'Doppelt so schnelle Bänder und Tunnel.');
t('e2_arc', 'Lichtbogenofen', 2, 80, ['e2_automation'], 'Großofen mit 2,5-facher Geschwindigkeit.');
t('e2_power', 'Brennstoffzellen', 2, 70, ['e2_titanium', 'e2_sci'], 'Wasserstoffkraftwerke für die Mondnacht.');
t('e2_trade', 'Erdverbindung', 2, 80, ['e2_automation'], 'Startrampe: Handel mit der Erde und Erdaufträge.');
t('e2_windtrap', 'Sonnenwindfallen', 2, 80, ['e2_aluminium', 'e2_sci'], 'Gase direkt aus dem Sonnenwind fangen.');
t('e2_sweep', 'Elektrostatische Bürsten', 2, 100, ['e1_sweep', 'e2_sci'], 'Kehrleistung +35%, Drohnentempo +20%.', undefined, ['sweep', 0.35]);
t('e2_mining', 'Bohrkronen aus Titan', 2, 100, ['e2_sci'], 'Bergbau +30%.', undefined, ['mining', 0.3]);

t('e3_kreep', 'KREEP-Verarbeitung', 3, 80, ['e2_polymer', 'e2_silicon', 'e2_automation'], 'Phosphat, Kalium, Seltene Erden und Thorium.', ['sci2']);
t('e3_pharma', 'Pharmazie', 3, 80, ['e3_kreep'], 'Pharmalabor und Medizin.', ['sci2']);
t('e3_habitat3', 'Ingenieurstürme', 3, 100, ['e3_pharma', 'e2_habitat2'], 'Ingenieurswohntürme, Synthkaffee und Gemeinschaftsdome.', ['sci2']);
t('e3_semis', 'Halbleiter', 3, 100, ['e2_silicon', 'e3_habitat3'], 'Halbleiterfab: Wafer und Schaltkreise.', ['sci2']);
t('e3_electronics', 'Elektronikfertigung', 3, 100, ['e3_semis'], 'Leiterplatten, Prozessoren, Sensoren. Tiefbohrer.', ['sci2']);
t('e3_battery', 'Akkutechnik', 3, 100, ['e3_electronics'], 'Aluminium-Schwefel-Akkus und Akkubänke.', ['sci2']);
t('e3_magnets', 'Neodym-Magnete', 3, 100, ['e3_kreep', 'e3_electronics'], 'Permanentmagnete und Servomotoren.', ['sci2']);
t('e3_sci3', 'Elektronikdaten', 3, 120, ['e3_battery'], 'Forschungspaket III herstellen.', ['sci2']);
t('e3_robotics', 'Robotik', 3, 150, ['e3_sci3', 'e3_magnets'], 'Kehrroboter und Kehrzentralen.');
t('e3_solar', 'Photovoltaik', 3, 150, ['e3_sci3'], 'Solarzellen und Solarparks.');
t('e3_rtg', 'Radioisotopengeneratoren', 3, 150, ['e3_sci3', 'e3_kreep'], 'Thorium-RTGs für die Nacht.');
t('e3_electrostatic', 'Elektrostatische Abscheidung', 3, 200, ['e3_robotics'], 'Stationäre Kollektoren, die Staub elektrisch absaugen.');
t('e3_meteor', 'Meteorabwehr', 3, 150, ['e3_sci3'], 'Laserbatterien gegen Mikrometeoriten.');
t('e3_satellite', 'Kartierungssatelliten', 3, 200, ['e3_solar', 'e2_trade'], 'Satelliten kartieren riesige Sektoren des Mondes.');
t('e3_modules', 'Maschinenmodule', 3, 200, ['e3_sci3', 'e3_magnets'], 'Tempo-, Produktivitäts- und Effizienzmodule für Maschinen, Bohrer und Labore.');
t('e3_massdriver', 'Massenbeschleuniger', 3, 200, ['e3_sci3', 'e3_magnets'], 'Elektromagnetische Katapulte schießen Fracht über beliebige Distanzen zu Empfängern auf demselben Kanal.');
t('e3_sweep', 'Adaptive Kehrmuster', 3, 250, ['e3_robotics'], 'Kehrleistung +50%.', undefined, ['sweep', 0.5]);
t('e3_craft', 'Fertigungsoptimierung', 3, 250, ['e3_sci3'], 'Fertigungsgeschwindigkeit +15%.', undefined, ['craftSpeed', 0.15]);
t('e3_research', 'Laborautomation', 3, 200, ['e3_sci3'], 'Forschungsgeschwindigkeit +25%.', undefined, ['research', 0.25]);

t('e4_isotopes', 'Isotopentrennung', 4, 150, ['e3_sci3'], 'Deuterium und Helium-3.', ['sci3']);
t('e4_cryo', 'Kryotechnik', 4, 150, ['e3_sci3'], 'Flüssighelium und Kryomodule.', ['sci3']);
t('e4_supercond', 'Supraleitung', 4, 200, ['e4_cryo', 'e3_magnets'], 'Supraleiterbänder und Magnetbänder.', ['sci3']);
t('e4_alloys', 'Hochleistungswerkstoffe', 4, 200, ['e3_sci3', 'e3_magnets'], 'Titanaluminid, Kohlefaser, Verbundplatten, Robotermontage.', ['sci3']);
t('e4_fusion', 'Fusionsenergie', 4, 300, ['e4_supercond', 'e4_isotopes', 'e4_alloys'], 'Plasmaspulen, Fusionspellets und Fusionsreaktoren.', ['sci3']);
t('e4_sci4', 'Fusionsdaten', 4, 200, ['e4_fusion'], 'Forschungspaket IV herstellen.', ['sci3']);
t('e4_greenhouse', 'Gewächshäuser', 4, 250, ['e4_sci4', 'e3_habitat3'], 'Gemüse, Gourmetmenüs und Komfortmodule.');
t('e4_habitat4', 'Forscherresidenzen', 4, 300, ['e4_greenhouse'], 'Forscherresidenzen, Holo-Tablets und Akademien.');
t('e4_hub', 'Logistikdrohnen', 4, 300, ['e4_sci4'], 'Drohnenhäfen versorgen Fabriken direkt aus dem Lager.');
t('e4_sweep', 'Fusionskehrer', 4, 350, ['e4_sci4', 'e3_sweep'], 'Schwere Kehrroboter mit Fusionsantrieb.');
t('e4_lab2', 'Großforschung', 4, 350, ['e4_habitat4'], 'Großforschungslabore.');
t('e4_solar', 'Perowskit-Tandemzellen', 4, 300, ['e4_sci4', 'e3_solar'], 'Solarertrag +50%.', undefined, ['solar', 0.5]);
t('e4_storage', 'Kompaktlagerung', 4, 300, ['e4_sci4'], 'Lagerkapazität +50%.', undefined, ['storage', 0.5]);
t('e4_belts', 'Bandschmierung im Vakuum', 4, 300, ['e4_sci4'], 'Bandgeschwindigkeit +25%.', undefined, ['beltSpeed', 0.25]);

t('e4_repair', 'Wartungsdrohnen', 4, 300, ['e4_hub'], 'Beschädigte Gebäude reparieren sich selbst, solange das Kernlager die Materialien hat.', undefined, ['repair', 1]);
t('inf_mining', 'Tiefenprospektion', 4, 250, ['e2_mining', 'e4_sci4'], 'Endlos erforschbar: Bergbau +10% je Stufe. Jede Stufe kostet 50% mehr.', undefined, ['mining', 0.1], true);
t('inf_sweep', 'Kehrtechnik', 4, 300, ['e4_sweep'], 'Endlos erforschbar: Kehrleistung +15% je Stufe. Jede Stufe kostet 50% mehr.', undefined, ['sweep', 0.15], true);
t('e5_deepdrill', 'Mantelbohrung', 5, 300, ['e4_habitat4'], 'Mantelbohrer und Mantelschmelzen: Spinell und seltene Isotope.', ['sci4']);
t('e5_nano', 'Nanomaterialien', 5, 300, ['e4_habitat4'], 'Nanofabrik: Nanoröhren, Graphen, Aerogel.', ['sci4']);
t('e5_qdots', 'Quantenpunkte', 5, 400, ['e5_nano', 'e5_deepdrill'], 'Quantenpunkte und photonische Chips.', ['sci4']);
t('e5_meta', 'Metamaterialien', 5, 400, ['e5_qdots'], 'Metamaterial und Nano-Assembler.', ['sci4']);
t('e5_sci5', 'Nanodaten', 5, 400, ['e5_meta'], 'Forschungspaket V herstellen.', ['sci4']);
t('e5_modules', 'Photonische Module', 5, 500, ['e5_sci5', 'e3_modules'], 'Module der zweiten Generation.');
t('e5_swarm', 'Nanoschwärme', 5, 500, ['e5_sci5'], 'Nanoschwarm-Stöcke fegen riesige Gebiete.');
t('e5_habitat5', 'Visionärsspitzen', 5, 600, ['e5_sci5', 'e4_habitat4'], 'Visionärsspitzen, Nanomedizin, Neurallinks und Kontemplationsgärten.');
t('e5_craft', 'Molekulare Präzision', 5, 600, ['e5_sci5'], 'Fertigungsgeschwindigkeit +25%.', undefined, ['craftSpeed', 0.25]);
t('e5_sweep', 'Selbstreplizierende Bürsten', 5, 700, ['e5_swarm'], 'Kehrleistung +100%.', undefined, ['sweep', 1]);
t('e5_tax', 'Kolonialverwaltung', 5, 500, ['e5_habitat5'], 'Steuereinnahmen +30%.', undefined, ['tax', 0.3]);

t('inf_craft', 'Fertigungstechnik', 5, 400, ['e5_craft'], 'Endlos erforschbar: Fertigungstempo +6% je Stufe.', undefined, ['craftSpeed', 0.06], true);
t('e6_cosmic', 'Strahlungsfang', 6, 500, ['e5_sci5'], 'Kosmische Hochenergieteilchen einfangen.', ['sci5']);
t('e6_accel', 'Teilchenbeschleunigung', 6, 600, ['e6_cosmic', 'e5_habitat5'], 'Antimaterie und seltsame Materie.', ['sci5']);
t('e6_pressure', 'Höchstdruckphysik', 6, 600, ['e5_sci5'], 'Metallischer Wasserstoff.', ['sci5']);
t('e6_timecrystal', 'Zeitkristalle', 6, 700, ['e6_cosmic', 'e5_habitat5'], 'Exotik-Reaktor und Zeitkristalle.', ['sci5']);
t('e6_sci6', 'Exotikdaten', 6, 700, ['e6_accel', 'e6_pressure', 'e6_timecrystal'], 'Forschungspaket VI herstellen.', ['sci5']);
t('e6_casimir', 'Vakuumtechnik', 6, 800, ['e6_sci6'], 'Casimir-Platten, exotische Materie und Neutronium.');
t('e6_qlab', 'Quantenlabor', 6, 800, ['e6_sci6'], 'Quantenlabore forschen 8x so schnell.');
t('e6_research', 'Superpositionsforschung', 6, 800, ['e6_qlab'], 'Forschungsgeschwindigkeit +50%.', undefined, ['research', 0.5]);

t('inf_research', 'Erkenntnistheorie', 6, 400, ['e6_research'], 'Endlos erforschbar: Forschungstempo +8% je Stufe.', undefined, ['research', 0.08], true);
t('e7_qubits', 'Quanteninformatik', 7, 1000, ['e6_casimir'], 'Quantenschmiede: Qubits, Verschränkungskerne, Quantenprozessoren.', ['sci6']);
t('e7_zpe', 'Nullpunktenergie', 7, 1000, ['e6_casimir'], 'Nullpunktzellen und Nullpunkt-Generatoren.', ['sci6']);
t('e7_coherence', 'Makrokohärenz', 7, 1200, ['e7_qubits'], 'Kohärenzmatrizen und Tachyonenlinsen.', ['sci6']);
t('e7_sci7', 'Quantendaten', 7, 1000, ['e7_coherence', 'e7_zpe'], 'Forschungspaket VII herstellen.', ['sci6']);
t('e7_qsweep', 'Quanten-Entstaubung', 7, 1500, ['e7_sci7'], 'Quantenfeld-Emitter und Quanten-Entstauber.');
t('e7_anchor', 'Raumzeitverankerung', 7, 1500, ['e7_sci7'], 'Dimensionsanker.');
t('e7_qmodule', 'Quantenmodule', 7, 1200, ['e7_sci7', 'e5_modules'], 'Module, die Tempo und Ertrag zugleich steigern.');
t('e7_resonator', 'Selene-Resonator', 7, 3000, ['e7_qsweep', 'e7_anchor'], 'Errichte den Resonator und verteile Anker über den Mond. Jeder Anker braucht Nullpunktzellen und reinigt einen Radius von 320 Feldern.');

t('inf_quantum', 'Quantenkehrfeld', 7, 800, ['e7_qsweep'], 'Endlos erforschbar: Kehrleistung +30% je Stufe.', undefined, ['sweep', 0.3], true);

export const TECHS: Record<string, TechDef> = Object.fromEntries(list.map((x) => [x.id, x]));
export const TECH_LIST = list;

export const TECH_UNIT_TIME: Record<number, number> = { 1: 8, 2: 12, 3: 16, 4: 22, 5: 30, 6: 40, 7: 50 };

export const ERA_NAMES: Record<number, string> = {
  1: 'Staubzeitalter',
  2: 'Regolith-Industrie',
  3: 'Elektronik & KREEP',
  4: 'Fusion & Kryotechnik',
  5: 'Nanotechnologie',
  6: 'Exotische Materie',
  7: 'Quantenzeitalter',
};
