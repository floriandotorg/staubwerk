import type { PopTierDef } from './types';

export const POP_TIERS: PopTierDef[] = [
  {
    tier: 1, name: 'Pionier', plural: 'Pioniere', color: '#ffd27a', tax: 0.6,
    needs: [
      { item: 'oxygen', perResidentPerMin: 0.25, basic: true },
      { item: 'water', perResidentPerMin: 0.15, basic: true },
    ],
  },
  {
    tier: 2, name: 'Techniker', plural: 'Techniker', color: '#ff9f43', tax: 1.4,
    needs: [
      { item: 'oxygen', perResidentPerMin: 0.25, basic: true },
      { item: 'water', perResidentPerMin: 0.15, basic: true },
      { item: 'rations', perResidentPerMin: 0.1, basic: true },
      { item: 'workwear', perResidentPerMin: 0.02, basic: false },
      { item: 'moonbrew', perResidentPerMin: 0.04, basic: false },
    ],
  },
  {
    tier: 3, name: 'Ingenieur', plural: 'Ingenieure', color: '#4dabf7', tax: 3,
    needs: [
      { item: 'oxygen', perResidentPerMin: 0.25, basic: true },
      { item: 'water', perResidentPerMin: 0.15, basic: true },
      { item: 'rations', perResidentPerMin: 0.1, basic: true },
      { item: 'medicine', perResidentPerMin: 0.03, basic: true },
      { item: 'coffee', perResidentPerMin: 0.04, basic: false },
      { item: 'moonbrew', perResidentPerMin: 0.03, basic: false },
      { service: 'community', perResidentPerMin: 0, basic: false },
    ],
  },
  {
    tier: 4, name: 'Wissenschaftler', plural: 'Wissenschaftler', color: '#be4bdb', tax: 6,
    needs: [
      { item: 'oxygen', perResidentPerMin: 0.25, basic: true },
      { item: 'water', perResidentPerMin: 0.15, basic: true },
      { item: 'medicine', perResidentPerMin: 0.03, basic: true },
      { item: 'tablet', perResidentPerMin: 0.01, basic: true },
      { item: 'gourmet', perResidentPerMin: 0.03, basic: false },
      { item: 'comfort', perResidentPerMin: 0.008, basic: false },
      { item: 'smart_clothes', perResidentPerMin: 0.006, basic: false },
      { service: 'academy', perResidentPerMin: 0, basic: false },
    ],
  },
  {
    tier: 5, name: 'Visionär', plural: 'Visionäre', color: '#00f5d4', tax: 12,
    needs: [
      { item: 'oxygen', perResidentPerMin: 0.25, basic: true },
      { item: 'water', perResidentPerMin: 0.15, basic: true },
      { item: 'gourmet', perResidentPerMin: 0.03, basic: true },
      { item: 'nanomedicine', perResidentPerMin: 0.01, basic: true },
      { item: 'neural_link', perResidentPerMin: 0.005, basic: false },
      { item: 'jewelry', perResidentPerMin: 0.004, basic: false },
      { item: 'comfort', perResidentPerMin: 0.008, basic: false },
      { service: 'garden', perResidentPerMin: 0, basic: false },
    ],
  },
];

export const popTier = (tier: number): PopTierDef => {
  const def = POP_TIERS[tier - 1];
  if (!def) {
    throw new Error(`Unknown population tier ${tier}`);
  }
  return def;
};
