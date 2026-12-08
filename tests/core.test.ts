import { describe, expect, it } from 'vitest';
import { dictKeys } from '../src/core/i18n';
import { generateWorld, floodFill, T } from '../src/world/gen';
import { findPath } from '../src/world/path';
import { applyOffline, offlineMinutes, rollLoot, tick, useItem, OFFLINE_CAP_MS } from '../src/sim/sim';
import { createProfile, createState, dayOf } from '../src/sim/state';

const calm = { nearFire: false, sheltered: false, resting: false };

describe('i18n', () => {
  it('has the same keys in Turkish and English', () => {
    expect(dictKeys('tr').sort()).toEqual(dictKeys('en').sort());
  });
});

describe('world generation', () => {
  it('is deterministic for a seed', () => {
    const a = generateWorld(1234);
    const b = generateWorld(1234);
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
    expect(a.lootables.map((l) => l.id)).toEqual(b.lootables.map((l) => l.id));
  });

  it('differs between seeds', () => {
    const a = generateWorld(1);
    const b = generateWorld(2);
    expect(Array.from(a.tiles)).not.toEqual(Array.from(b.tiles));
  });

  for (const seed of [1, 7, 42, 999, 123456, 0xdeadbeef]) {
    it(`seed ${seed}: everything lootable is reachable and essentials exist`, () => {
      const w = generateWorld(seed);
      const reach = floodFill(w.w, w.h, w.blocked, w.start);
      expect(w.blocked[w.start.y * w.w + w.start.x]).toBe(0);
      for (const l of w.lootables) expect(reach[l.access.y * w.w + l.access.x]).toBe(1);
      const kinds = new Set(w.lootables.map((l) => l.kind));
      for (const k of ['house', 'pharmacy', 'clinic', 'tree']) expect(kinds.has(k as never)).toBe(true);
      // River is reachable for water.
      let waterNear = false;
      for (let i = 0; i < w.tiles.length && !waterNear; i++) {
        if (w.tiles[i] !== T.WATER) continue;
        const x = i % w.w;
        const y = (i / w.w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
          if (reach[(y + dy) * w.w + x + dx]) waterNear = true;
      }
      expect(waterNear).toBe(true);
      expect(w.lootables.length).toBeGreaterThan(60);
    });
  }
});

describe('pathfinding', () => {
  it('finds a path to a reachable lootable', () => {
    const w = generateWorld(42);
    const target = w.lootables[w.lootables.length - 1].access;
    const path = findPath(w.w, w.h, (x, y) => w.blocked[y * w.w + x] === 1, w.start.x, w.start.y, target.x, target.y);
    expect(path).not.toBeNull();
    expect(path![path!.length - 1]).toEqual(target);
  });

  it('refuses blocked goals', () => {
    const w = generateWorld(42);
    const f = w.factory;
    expect(findPath(w.w, w.h, (x, y) => w.blocked[y * w.w + x] === 1, w.start.x, w.start.y, f.x + 1, f.y + 1)).toBeNull();
  });
});

function newState(seed = 5) {
  const w = generateWorld(seed);
  return createState(seed, w.start, createProfile(seed));
}

describe('simulation', () => {
  it('drains water and food over time', () => {
    const s = newState();
    tick(s, 600, calm);
    expect(s.player.needs.water).toBeLessThan(80);
    expect(s.player.needs.food).toBeLessThan(75);
  });

  it('kills a player who has nothing for long enough', () => {
    const s = newState();
    const events = tick(s, 60 * 24 * 10, calm);
    expect(s.dead).toBe(true);
    expect(events.some((e) => e.type === 'death')).toBe(true);
  });

  it('emits a new day event', () => {
    const s = newState();
    const events = tick(s, 24 * 60, calm);
    expect(events.some((e) => e.type === 'newDay' && e.day === 2)).toBe(true);
    expect(dayOf(s.time)).toBe(2);
  });

  it('fire keeps you warm', () => {
    const cold = newState();
    cold.profile.country = 'ca';
    const warm = structuredClone(cold);
    tick(cold, 300, calm);
    tick(warm, 300, { ...calm, nearFire: true });
    expect(warm.player.needs.warmth).toBeGreaterThan(cold.player.needs.warmth);
  });

  it('dirty water can make you sick, medkit cures', () => {
    const s = newState();
    s.inventory = { dirty_water: 1, medkit: 1 };
    useItem(s, 'dirty_water', () => 0);
    expect(s.player.sick).toBeGreaterThan(0);
    useItem(s, 'medkit');
    expect(s.player.sick).toBe(0);
  });

  it('materials are not consumed', () => {
    const s = newState();
    s.inventory = { wood: 2 };
    expect(useItem(s, 'wood').ok).toBe(false);
    expect(s.inventory.wood).toBe(2);
  });

  it('loot is deterministic per spot', () => {
    expect(rollLoot(9, 'b12', 'shop', 'cook')).toEqual(rollLoot(9, 'b12', 'shop', 'cook'));
  });
});

describe('offline progress (option C)', () => {
  it('caps time away at 12 hours', () => {
    expect(offlineMinutes(OFFLINE_CAP_MS * 5)).toBe(720);
    expect(offlineMinutes(30 * 60000)).toBe(30);
  });

  it('never kills the player while away and keeps collectors filling', () => {
    const s = newState();
    s.player.needs = { water: 5, food: 5, warmth: 5, health: 20 };
    s.structures.push({ id: 's1', kind: 'collector', x: 0, y: 0, stored: 0 });
    s.lastSaved = Date.now() - 48 * 3600 * 1000;
    const sum = applyOffline(s, Date.now(), calm);
    expect(sum).not.toBeNull();
    expect(sum!.minutes).toBe(720);
    expect(s.dead).toBe(false);
    expect(s.player.needs.health).toBeGreaterThanOrEqual(15);
    expect(s.structures[0].stored).toBeGreaterThan(0);
  });

  it('ignores short absences', () => {
    const s = newState();
    s.lastSaved = Date.now() - 5 * 60000;
    expect(applyOffline(s, Date.now(), calm)).toBeNull();
  });
});
