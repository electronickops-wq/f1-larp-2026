import type { PropertyOffer } from '../types.js';

/**
 * Что пилот может купить на заработанное. Репутация растёт: статус в паддоке — валюта.
 */
export const PROPERTY_OFFERS: PropertyOffer[] = [
  /* --- Недвижимость --- */
  { id: 'flat_monaco', kind: 'REAL_ESTATE', nameKey: 'prop.flat_monaco', price: 6_000_000, reputation: 3, tier: 1 },
  { id: 'villa_ibiza', kind: 'REAL_ESTATE', nameKey: 'prop.villa_ibiza', price: 18_000_000, reputation: 7, tier: 2 },
  { id: 'estate_dubai', kind: 'REAL_ESTATE', nameKey: 'prop.estate_dubai', price: 45_000_000, reputation: 14, tier: 3 },

  /* --- Автомобили --- */
  { id: 'car_gt', kind: 'CAR', nameKey: 'prop.car_gt', price: 2_500_000, reputation: 2, tier: 1 },
  { id: 'car_hyper', kind: 'CAR', nameKey: 'prop.car_hyper', price: 9_000_000, reputation: 5, tier: 2 },
  { id: 'car_collection', kind: 'CAR', nameKey: 'prop.car_collection', price: 28_000_000, reputation: 11, tier: 3 },

  /* --- Яхты --- */
  { id: 'yacht_small', kind: 'YACHT', nameKey: 'prop.yacht_small', price: 8_000_000, reputation: 4, tier: 1 },
  { id: 'yacht_mid', kind: 'YACHT', nameKey: 'prop.yacht_mid', price: 24_000_000, reputation: 9, tier: 2 },
  { id: 'yacht_mega', kind: 'YACHT', nameKey: 'prop.yacht_mega', price: 60_000_000, reputation: 18, tier: 3 },
];

export function getPropertyOffer(id: string): PropertyOffer | undefined {
  return PROPERTY_OFFERS.find((o) => o.id === id);
}
