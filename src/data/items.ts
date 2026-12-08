export type ItemId =
  | 'water'
  | 'dirty_water'
  | 'canned'
  | 'snack'
  | 'medkit'
  | 'pills'
  | 'wood'
  | 'cloth'
  | 'scrap';

export const ITEM_ORDER: ItemId[] = [
  'water', 'dirty_water', 'canned', 'snack', 'medkit', 'pills', 'wood', 'cloth', 'scrap',
];

export const CONSUMABLE: Partial<Record<ItemId, true>> = {
  water: true, dirty_water: true, canned: true, snack: true, medkit: true, pills: true,
};

export type StructureKind = 'campfire' | 'collector' | 'shelter';
export const STRUCTURE_ORDER: StructureKind[] = ['campfire', 'collector', 'shelter'];

export const RECIPES: Record<StructureKind, Partial<Record<ItemId, number>>> = {
  campfire: { wood: 3 },
  collector: { scrap: 2, cloth: 2 },
  shelter: { wood: 4, cloth: 3, scrap: 1 },
};

export type LootKind =
  | 'house' | 'shop' | 'pharmacy' | 'garage' | 'clinic'
  | 'car' | 'dumpster' | 'crate' | 'tree';

type Range = [min: number, max: number, chance?: number];

export const LOOT_TABLES: Record<LootKind, Partial<Record<ItemId, Range>>> = {
  house: { water: [0, 1], canned: [0, 2], snack: [0, 2], cloth: [0, 2], wood: [0, 1], pills: [1, 1, 0.2] },
  shop: { water: [1, 3], canned: [1, 2], snack: [1, 3] },
  pharmacy: { medkit: [1, 2], pills: [1, 3], water: [0, 1] },
  clinic: { medkit: [1, 2], pills: [0, 2], cloth: [1, 2] },
  garage: { scrap: [2, 4], wood: [0, 2], cloth: [0, 1] },
  car: { scrap: [1, 2], water: [1, 1, 0.35], snack: [1, 1, 0.3] },
  dumpster: { scrap: [0, 2], wood: [0, 1], cloth: [0, 1], snack: [1, 1, 0.1] },
  crate: { scrap: [1, 3], wood: [1, 2] },
  tree: { wood: [1, 2] },
};
