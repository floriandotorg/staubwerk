export interface ModuleEffect {
  speed: number;
  prod: number;
  power: number;
}

export const MODULES: Record<string, ModuleEffect> = {
  mod_speed1: { speed: 0.25, prod: 0, power: 0.4 },
  mod_prod1: { speed: -0.1, prod: 0.06, power: 0.3 },
  mod_eff1: { speed: 0, prod: 0, power: -0.35 },
  mod_speed2: { speed: 0.5, prod: 0, power: 0.7 },
  mod_prod2: { speed: -0.15, prod: 0.12, power: 0.6 },
  mod_eff2: { speed: 0, prod: 0, power: -0.6 },
  mod_quantum: { speed: 0.6, prod: 0.15, power: 1 },
};

export const moduleSlots = (w: number, kind: string): number => {
  if (kind === 'beacon') {
    return 2;
  }
  if (kind !== 'machine' && kind !== 'miner' && kind !== 'lab') {
    return 0;
  }
  return w >= 4 ? 4 : w >= 3 ? 2 : 1;
};

export const moduleEffect = (modules: string[], beacons: { modules: string[]; power: number }[] = []): ModuleEffect => {
  const out = { speed: 1, prod: 0, power: 1 };
  for (const m of modules) {
    const e = MODULES[m];
    if (e) {
      out.speed += e.speed;
      out.prod += e.prod;
      out.power += e.power;
    }
  }
  for (const b of beacons) {
    if (b.power < 0.5) {
      continue;
    }
    for (const m of b.modules) {
      const e = MODULES[m];
      if (e) {
        out.speed += e.speed * 0.5;
        out.power += e.power * 0.5;
      }
    }
  }
  out.speed = Math.max(0.2, out.speed);
  out.power = Math.max(0.2, out.power);
  return out;
};
