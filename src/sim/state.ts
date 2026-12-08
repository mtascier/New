import { Rng, mixSeed } from '../core/rng';
import { COUNTRIES, PROFESSIONS, type Profession } from '../data/countries';
import type { ItemId, StructureKind } from '../data/items';

export type WeatherKind = 'clear' | 'cloudy' | 'rain';

export interface Needs {
  water: number;
  food: number;
  warmth: number;
  health: number;
}

export interface Structure {
  id: string;
  kind: StructureKind;
  x: number;
  y: number;
  /** Campfire: minutes of fuel left. */
  fuel?: number;
  /** Rain collector: stored clean water units (fractional). */
  stored?: number;
}

export interface Profile {
  name: string;
  age: number;
  country: string;
  profession: Profession;
  town: string;
}

export interface GameState {
  version: 1;
  seed: number;
  createdAt: number;
  lastSaved: number;
  profile: Profile;
  /** Game minutes since the world began (starts at day 1, 08:00). */
  time: number;
  player: { x: number; y: number; needs: Needs; sick: number };
  inventory: Partial<Record<ItemId, number>>;
  searched: string[];
  structures: Structure[];
  nextStructureId: number;
  dead: boolean;
  /** First-hours goals; absent in saves from before the tutorial existed. */
  tutorial?: Tutorial;
}

export interface Tutorial {
  step: number;
  /** One-off things the player did (filled, boiled, ...). */
  flags: string[];
  startX: number;
  startY: number;
  /** Day on which the "survive the night" goal began. */
  nightDay?: number;
}

export const START_MINUTE = 8 * 60;

export function createProfile(seed: number): Profile {
  const rng = new Rng(mixSeed(seed, 0xface));
  const c = rng.pick(COUNTRIES);
  return {
    name: `${rng.pick(c.first)} ${rng.pick(c.last)}`,
    age: rng.int(19, 34),
    country: c.id,
    profession: rng.pick(PROFESSIONS),
    town: rng.pick(c.towns),
  };
}

export function createState(seed: number, start: { x: number; y: number }, profile: Profile): GameState {
  const now = Date.now();
  return {
    version: 1,
    seed,
    createdAt: now,
    lastSaved: now,
    profile,
    time: START_MINUTE,
    player: {
      x: start.x,
      y: start.y,
      needs: { water: 80, food: 75, warmth: 85, health: 100 },
      sick: 0,
    },
    inventory: { water: 1, snack: 2 },
    searched: [],
    structures: [],
    nextStructureId: 1,
    dead: false,
  };
}

export function dayOf(time: number): number {
  return Math.floor(time / 1440) + 1;
}

export function hourOf(time: number): number {
  return (time % 1440) / 60;
}

export function addItems(state: GameState, items: Partial<Record<ItemId, number>>): void {
  for (const [k, v] of Object.entries(items) as [ItemId, number][]) {
    if (!v) continue;
    state.inventory[k] = (state.inventory[k] ?? 0) + v;
  }
}

export function hasItems(state: GameState, items: Partial<Record<ItemId, number>>): boolean {
  return (Object.entries(items) as [ItemId, number][]).every(([k, v]) => (state.inventory[k] ?? 0) >= v);
}

export function removeItems(state: GameState, items: Partial<Record<ItemId, number>>): boolean {
  if (!hasItems(state, items)) return false;
  for (const [k, v] of Object.entries(items) as [ItemId, number][]) {
    const left = (state.inventory[k] ?? 0) - v;
    if (left > 0) state.inventory[k] = left;
    else delete state.inventory[k];
  }
  return true;
}
