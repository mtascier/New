import { Rng, hashStr, mixSeed } from '../core/rng';
import { countryById } from '../data/countries';
import { LOOT_TABLES, type ItemId, type LootKind } from '../data/items';
import { dayOf, hourOf, removeItems, type GameState, type WeatherKind } from './state';

/** Game minutes that pass per real second while playing. A day lasts 12 real minutes. */
export const TIME_SCALE = 2;

export interface Env {
  nearFire: boolean;
  sheltered: boolean;
  resting: boolean;
}

export type SimEvent =
  | { type: 'newDay'; day: number }
  | { type: 'fireOut' }
  | { type: 'death' }
  | { type: 'warn'; need: 'water' | 'food' | 'warmth' };

const RATE = {
  water: 100 / (48 * 60),
  food: 100 / (96 * 60),
};

export function weatherFor(seed: number, country: string, day: number): WeatherKind {
  const rng = new Rng(mixSeed(seed, day * 7919 + 13));
  const c = countryById(country);
  const r = rng.next();
  if (r < c.rainChance) return 'rain';
  if (r < c.rainChance + 0.3) return 'cloudy';
  return 'clear';
}

/** Air temperature in °C. Every day is a little colder: winter is coming. */
export function temperature(state: GameState): number {
  const c = countryById(state.profile.country);
  const day = dayOf(state.time);
  const hour = hourOf(state.time);
  const w = weatherFor(state.seed, state.profile.country, day);
  const daily = c.dayAmp * Math.cos(((hour - 14) / 24) * Math.PI * 2);
  const wx = w === 'rain' ? -3 : w === 'cloudy' ? -1 : 0;
  return c.baseTemp - 0.35 * (day - 1) + daily + wx;
}

export function tick(state: GameState, minutes: number, env: Env, offline = false): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.dead) return events;
  const n = state.player.needs;
  let remaining = minutes;
  while (remaining > 0) {
    const dt = Math.min(5, remaining);
    remaining -= dt;
    const dayBefore = dayOf(state.time);
    state.time += dt;
    const day = dayOf(state.time);
    if (day !== dayBefore) events.push({ type: 'newDay', day });

    const temp = temperature(state);
    const weather = weatherFor(state.seed, state.profile.country, day);
    const before = { water: n.water, food: n.food, warmth: n.warmth };
    const slow = env.resting ? 0.7 : 1;

    n.water -= RATE.water * dt * slow;
    n.food -= RATE.food * dt * slow;

    if (env.nearFire) n.warmth += 0.2 * dt;
    else if (env.resting && env.sheltered) n.warmth += 0.12 * dt;
    else if (temp >= 16) n.warmth += 0.04 * dt;
    else n.warmth -= (16 - temp) * 0.0045 * dt * (env.sheltered ? 0.4 : 1) * (weather === 'rain' ? 1.3 : 1);

    if (state.player.sick > 0) {
      state.player.sick = Math.max(0, state.player.sick - dt);
      n.health -= 0.02 * dt;
    }

    const deficits = (n.water <= 0 ? 1 : 0) + (n.food <= 0 ? 1 : 0) + (n.warmth <= 0 ? 1 : 0);
    if (deficits) n.health -= 0.06 * dt * deficits;
    else if (n.water > 40 && n.food > 40 && n.warmth > 40 && state.player.sick <= 0)
      n.health += (env.resting ? 0.06 : 0.012) * dt;

    for (const k of ['water', 'food', 'warmth'] as const) {
      n[k] = clamp(n[k], offline ? 10 : 0, 100);
      if (!offline && before[k] > 20 && n[k] <= 20) events.push({ type: 'warn', need: k });
    }
    n.health = clamp(n.health, offline ? 15 : 0, 100);

    for (const s of state.structures) {
      if (s.kind === 'campfire' && (s.fuel ?? 0) > 0) {
        s.fuel = Math.max(0, (s.fuel ?? 0) - dt);
        if (s.fuel === 0) events.push({ type: 'fireOut' });
      } else if (s.kind === 'collector') {
        s.stored = Math.min(4, (s.stored ?? 0) + (weather === 'rain' ? 0.02 : 0.002) * dt);
      }
    }

    if (n.health <= 0) {
      state.dead = true;
      events.push({ type: 'death' });
      break;
    }
  }
  return events;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function rollLoot(seed: number, id: string, kind: LootKind, profession: string): Partial<Record<ItemId, number>> {
  const rng = new Rng(mixSeed(seed, hashStr(id)));
  const out: Partial<Record<ItemId, number>> = {};
  for (const [item, range] of Object.entries(LOOT_TABLES[kind]) as [ItemId, [number, number, number?]][]) {
    const [lo, hi, p] = range;
    if (p !== undefined && !rng.chance(p)) continue;
    const n = rng.int(lo, hi);
    if (n > 0) out[item] = n;
  }
  if (profession === 'mechanic' && (kind === 'garage' || kind === 'car')) out.scrap = (out.scrap ?? 0) + 1;
  return out;
}

export type UseResult = { ok: boolean; message?: string };

export function useItem(state: GameState, item: ItemId, rng: () => number = Math.random): UseResult {
  if (!removeItems(state, { [item]: 1 })) return { ok: false };
  const n = state.player.needs;
  const prof = state.profile.profession;
  const food = prof === 'cook' ? 1.4 : 1;
  switch (item) {
    case 'water':
      n.water = Math.min(100, n.water + 30);
      return { ok: true };
    case 'dirty_water':
      n.water = Math.min(100, n.water + 25);
      if (rng() < 0.55) {
        state.player.sick = Math.max(state.player.sick, prof === 'nurse' ? 180 : 360);
        return { ok: true, message: 'toast.sick' };
      }
      return { ok: true };
    case 'canned':
      n.food = Math.min(100, n.food + 30 * food);
      return { ok: true };
    case 'snack':
      n.food = Math.min(100, n.food + 14 * food);
      return { ok: true };
    case 'medkit': {
      n.health = Math.min(100, n.health + 35 * (prof === 'nurse' ? 1.5 : 1));
      const wasSick = state.player.sick > 0;
      state.player.sick = 0;
      return { ok: true, message: wasSick ? 'toast.cured' : undefined };
    }
    case 'pills': {
      const wasSick = state.player.sick > 0;
      state.player.sick = 0;
      n.health = Math.min(100, n.health + 5);
      return { ok: true, message: wasSick ? 'toast.cured' : undefined };
    }
    default:
      // Materials cannot be consumed; give them back.
      state.inventory[item] = (state.inventory[item] ?? 0) + 1;
      return { ok: false };
  }
}

/** Offline progress (option C): the world moves on slowly, but big moments wait for the player. */
export const OFFLINE_CAP_MS = 12 * 3600 * 1000;
/** One real minute away = one game minute. */
export function offlineMinutes(elapsedMs: number): number {
  const ms = Math.max(0, Math.min(elapsedMs, OFFLINE_CAP_MS));
  return Math.floor(ms / 60000);
}

export interface OfflineSummary {
  minutes: number;
  before: { water: number; food: number; warmth: number; health: number; collected: number };
  after: { water: number; food: number; warmth: number; health: number; collected: number };
}

export function applyOffline(state: GameState, now: number, env: Env): OfflineSummary | null {
  const minutes = offlineMinutes(now - state.lastSaved);
  if (minutes < 10 || state.dead) return null;
  const stored = () => state.structures.reduce((s, x) => s + (x.stored ?? 0), 0);
  const snap = () => ({ ...state.player.needs, collected: stored() });
  const before = snap();
  tick(state, minutes, env, true);
  return { minutes, before, after: snap() };
}
