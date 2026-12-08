import { describe, expect, it } from 'vitest';
import { generateWorld, T } from '../src/world/gen';
import { advance, currentObjective, progressOf, setFlag, targetOf } from '../src/sim/objectives';
import { createProfile, createState } from '../src/sim/state';

function fresh(seed = 42) {
  const w = generateWorld(seed);
  const s = createState(seed, w.start, createProfile(seed));
  return { w, s };
}

describe('objectives', () => {
  it('starts with moving and does not skip ahead', () => {
    const { w, s } = fresh();
    expect(advance(s, w)).toEqual([]);
    expect(currentObjective(s)).toBe('move');
  });

  it('walks through the whole first day in order', () => {
    const { w, s } = fresh();
    expect(advance(s, w)).toEqual([]);
    s.player.x += 4;
    expect(advance(s, w)).toEqual(['move']);
    expect(currentObjective(s)).toBe('search');

    const house = w.lootables.find((l) => l.kind === 'house')!;
    expect(targetOf('search', s, w, s.player)).not.toBeNull();
    s.searched.push(house.id);
    expect(advance(s, w)).toEqual(['search']);

    expect(progressOf('wood', s)).toEqual([0, 3]);
    const tree = targetOf('wood', s, w, s.player)!;
    expect(w.lootables.some((l) => l.kind === 'tree' && l.access.x === tree.x && l.access.y === tree.y)).toBe(true);
    s.inventory.wood = 3;
    expect(advance(s, w)).toEqual(['wood']);
    expect(currentObjective(s)).toBe('campfire');

    s.inventory.wood = 0;
    s.structures.push({ id: 's1', kind: 'campfire', x: s.player.x + 1, y: s.player.y, fuel: 300 });
    expect(advance(s, w)).toEqual(['campfire']);

    const water = targetOf('fill', s, w, s.player)!;
    expect(w.tiles[water.y * w.w + water.x]).toBe(T.WATER);
    s.inventory.dirty_water = 2;
    expect(advance(s, w)).toEqual(['fill']);

    // Boil points at the fire while you carry dirty water.
    expect(targetOf('boil', s, w, s.player)).toEqual({ x: s.player.x + 1, y: s.player.y });
    setFlag(s, 'boiled');
    expect(advance(s, w)).toEqual(['boil']);

    // Shelter points at what is missing, then nowhere once affordable.
    expect(targetOf('shelter', s, w, s.player)).not.toBeNull();
    s.inventory = { wood: 4, cloth: 3, scrap: 1 };
    expect(progressOf('shelter', s)).toEqual([8, 8]);
    expect(targetOf('shelter', s, w, s.player)).toBeNull();
    s.structures.push({ id: 's2', kind: 'shelter', x: s.player.x, y: s.player.y + 2 });
    expect(advance(s, w)).toEqual(['shelter']);

    // The night only counts once the next morning comes.
    expect(currentObjective(s)).toBe('night');
    s.time += 60;
    expect(advance(s, w)).toEqual([]);
    s.time = 24 * 60 + 7 * 60 + 1;
    expect(advance(s, w)).toEqual(['night']);
    expect(currentObjective(s)).toBeNull();
  });

  it('skips goals that are already done in old saves', () => {
    const { w, s } = fresh(7);
    expect(advance(s, w)).toEqual([]);
    s.player.x += 5;
    s.searched.push(w.lootables.find((l) => l.kind === 'house')!.id);
    s.structures.push({ id: 's1', kind: 'campfire', x: 1, y: 1, fuel: 0 });
    expect(advance(s, w)).toEqual(['move', 'search', 'wood', 'campfire']);
  });
});
