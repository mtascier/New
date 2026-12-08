/**
 * The first hours, taught by doing: one short goal at a time, each with a
 * place in the world to go to. No reading - a line of text and an arrow.
 */
import { RECIPES, type ItemId } from '../data/items';
import { T, type Pt, type World } from '../world/gen';
import { dayOf, hourOf, type GameState, type Tutorial } from './state';

export type ObjectiveId = 'move' | 'search' | 'wood' | 'campfire' | 'fill' | 'boil' | 'shelter' | 'night';
export const OBJECTIVES: ObjectiveId[] = ['move', 'search', 'wood', 'campfire', 'fill', 'boil', 'shelter', 'night'];

const BUILDING_KINDS = new Set(['house', 'shop', 'pharmacy', 'clinic', 'garage']);

export function ensureTutorial(state: GameState): Tutorial {
  if (!state.tutorial) state.tutorial = { step: 0, flags: [], startX: state.player.x, startY: state.player.y };
  return state.tutorial;
}

export function currentObjective(state: GameState): ObjectiveId | null {
  const tut = ensureTutorial(state);
  return OBJECTIVES[tut.step] ?? null;
}

export function setFlag(state: GameState, flag: string): void {
  const tut = ensureTutorial(state);
  if (!tut.flags.includes(flag)) tut.flags.push(flag);
}

const has = (state: GameState, id: ItemId, n = 1) => (state.inventory[id] ?? 0) >= n;
const built = (state: GameState, kind: string) => state.structures.some((s) => s.kind === kind);

export function isDone(id: ObjectiveId, state: GameState, world: World): boolean {
  const tut = ensureTutorial(state);
  switch (id) {
    case 'move':
      return Math.hypot(state.player.x - tut.startX, state.player.y - tut.startY) >= 3;
    case 'search':
      return state.searched.some((sid) => world.lootables.some((l) => l.id === sid && BUILDING_KINDS.has(l.kind)));
    case 'wood':
      return has(state, 'wood', RECIPES.campfire.wood ?? 3) || built(state, 'campfire');
    case 'campfire':
      return built(state, 'campfire');
    case 'fill':
      return tut.flags.includes('filled') || has(state, 'dirty_water');
    case 'boil':
      return tut.flags.includes('boiled');
    case 'shelter':
      return built(state, 'shelter');
    case 'night':
      return tut.nightDay !== undefined && dayOf(state.time) > tut.nightDay && hourOf(state.time) >= 7;
  }
}

/** Moves past every finished goal. Returns the goals completed just now. */
export function advance(state: GameState, world: World): ObjectiveId[] {
  const tut = ensureTutorial(state);
  const done: ObjectiveId[] = [];
  for (;;) {
    const id = OBJECTIVES[tut.step];
    if (!id) break;
    if (id === 'night' && tut.nightDay === undefined) {
      // A night counts only once it is ahead of you, not one already half over.
      tut.nightDay = hourOf(state.time) < 7 ? dayOf(state.time) - 1 : dayOf(state.time);
    }
    if (!isDone(id, state, world)) break;
    done.push(id);
    tut.step++;
  }
  return done;
}

/** e.g. wood 1/3; null when the goal has no count. */
export function progressOf(id: ObjectiveId, state: GameState): [number, number] | null {
  if (id === 'wood') {
    const need = RECIPES.campfire.wood ?? 3;
    return [Math.min(need, state.inventory.wood ?? 0), need];
  }
  if (id === 'shelter') {
    const r = RECIPES.shelter;
    let have = 0;
    let need = 0;
    for (const [k, n] of Object.entries(r) as [ItemId, number][]) {
      need += n;
      have += Math.min(n, state.inventory[k] ?? 0);
    }
    return [have, need];
  }
  return null;
}

export function canAfford(state: GameState, recipe: Partial<Record<ItemId, number>>): boolean {
  return (Object.entries(recipe) as [ItemId, number][]).every(([k, n]) => (state.inventory[k] ?? 0) >= n);
}

/** Where to go for the goal; null when it can be done anywhere. */
export function targetOf(id: ObjectiveId, state: GameState, world: World, from: Pt): Pt | null {
  const nearest = (pts: Pt[]) => {
    let best: Pt | null = null;
    let bd = Infinity;
    for (const p of pts) {
      const d = Math.hypot(p.x - from.x, p.y - from.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  };
  const unsearched = (kinds: Set<string>) =>
    world.lootables.filter((l) => kinds.has(l.kind) && !state.searched.includes(l.id)).map((l) => l.access);
  switch (id) {
    case 'search':
      return nearest(unsearched(BUILDING_KINDS));
    case 'wood':
      return nearest(unsearched(new Set(['tree'])));
    case 'fill': {
      const pts: Pt[] = [];
      for (let y = 0; y < world.h; y++)
        for (let x = 0; x < world.w; x++) {
          if (world.tiles[y * world.w + x] !== T.WATER) continue;
          const shore = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
            const nx = x + dx;
            const ny = y + dy;
            return nx >= 0 && ny >= 0 && nx < world.w && ny < world.h && !world.blocked[ny * world.w + nx] && world.tiles[ny * world.w + nx] !== T.WATER;
          });
          if (shore) pts.push({ x, y });
        }
      return nearest(pts);
    }
    case 'boil': {
      if (!has(state, 'dirty_water')) return targetOf('fill', state, world, from);
      const fire = state.structures.find((s) => s.kind === 'campfire');
      return fire ? { x: fire.x, y: fire.y } : null;
    }
    case 'shelter': {
      // Point at whatever is still missing, nearest source first.
      const need = (id: ItemId) => (state.inventory[id] ?? 0) < (RECIPES.shelter[id] ?? 0);
      if (need('scrap')) return nearest(unsearched(new Set(['car', 'garage', 'crate', 'dumpster'])));
      if (need('cloth')) return nearest(unsearched(new Set(['house', 'clinic', 'garage', 'dumpster'])));
      if (need('wood')) return nearest(unsearched(new Set(['tree', 'crate'])));
      return null;
    }
    default:
      return null;
  }
}
