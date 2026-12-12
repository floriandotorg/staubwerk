export type ItemShape =
  | 'dust' | 'ore' | 'bar' | 'plate' | 'gear' | 'rod' | 'orb' | 'drop' | 'gas' | 'chip' | 'board'
  | 'coil' | 'crystal' | 'cell' | 'pack' | 'bot' | 'box' | 'ring' | 'star' | 'hex' | 'diamond'
  | 'capsule' | 'prism' | 'core' | 'leaf' | 'brick' | 'wire' | 'cross';

export type ItemKind = 'raw' | 'material' | 'part' | 'consumer' | 'science' | 'fuel' | 'special';

export interface ItemDef {
  id: string;
  name: string;
  tier: number;
  color: string;
  shape: ItemShape;
  kind: ItemKind;
  desc: string;
  value: number;
}

export type Stack = readonly [string, number];
export type Output = readonly [string, number, number?];

export interface RecipeDef {
  id: string;
  name: string;
  category: string;
  time: number;
  inputs: Stack[];
  outputs: Output[];
  tech: string | null;
}

export type BuildingKind =
  | 'belt' | 'tunnel' | 'splitter' | 'sorter' | 'depot' | 'hq' | 'pylon' | 'machine' | 'miner'
  | 'generator' | 'battery' | 'house' | 'supply' | 'service' | 'sweeper' | 'scanner' | 'lab'
  | 'defense' | 'launchpad' | 'mega' | 'hub' | 'driver' | 'pipe' | 'beacon' | 'shield';

export type MenuCategory = 'logistik' | 'kehren' | 'gewinnung' | 'verarbeitung' | 'fertigung' | 'energie' | 'kolonie' | 'forschung';

export interface BuildingDef {
  id: string;
  name: string;
  kind: BuildingKind;
  menu: MenuCategory;
  w: number;
  h: number;
  cost: Stack[];
  credits: number;
  upkeep: number;
  power: number;
  workforce?: { tier: number; n: number };
  category?: string;
  speed?: number;
  radius?: number;
  beltSpeed?: number;
  tunnelRange?: number;
  bots?: number;
  botSpeed?: number;
  sweepRate?: number;
  capacity?: number;
  throughput?: number;
  fuel?: Stack;
  residents?: number;
  houseTier?: number;
  upgradeTo?: string;
  serviceTier?: number;
  tech: string | null;
  color: string;
  accent: string;
  desc: string;
  needsDeposit?: boolean;
}

export interface TechDef {
  id: string;
  name: string;
  desc: string;
  packs: string[];
  units: number;
  prereqs: string[];
  era: number;
  bonus?: { kind: BonusKind; value: number };
  repeatable?: boolean;
}

export type BonusKind = 'sweep' | 'beltSpeed' | 'craftSpeed' | 'mining' | 'research' | 'solar' | 'storage' | 'tax' | 'botSpeed' | 'happiness' | 'repair';

export interface NeedDef {
  item?: string;
  service?: string;
  perResidentPerMin: number;
  basic: boolean;
}

export interface PopTierDef {
  tier: number;
  name: string;
  plural: string;
  color: string;
  needs: NeedDef[];
  tax: number;
}
