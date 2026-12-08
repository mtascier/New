import { Rng, mixSeed } from '../core/rng';
import type { LootKind } from '../data/items';

export const TILE = 32;
export const MAP_W = 72;
export const MAP_H = 72;

export const T = {
  GRASS: 0,
  DIRT: 1,
  ROAD: 2,
  SIDEWALK: 3,
  WATER: 4,
  CONCRETE: 5,
  FENCE: 6,
  BRIDGE: 7,
} as const;

/** Special owner codes for tiles that react to taps but are not lootable. */
export const OWNER_NONE = -1;
export const OWNER_FACTORY = -2;
export const OWNER_CHECKPOINT = -3;

export interface Rect { x: number; y: number; w: number; h: number }
export interface Pt { x: number; y: number }

export type BuildingKind = 'house' | 'shop' | 'pharmacy' | 'garage' | 'clinic' | 'factory';
export type Side = 'n' | 's';

export interface Building extends Rect {
  id: string;
  kind: BuildingKind;
  door: Pt & { side: Side };
  roof: number;
}

export type PropKind = 'tree' | 'car' | 'dumpster' | 'crate' | 'barrier' | 'floodlight';
export interface Prop extends Rect {
  id: string;
  kind: PropKind;
  variant: number;
}

export interface Lootable {
  id: string;
  kind: LootKind;
  rect: Rect;
  access: Pt;
}

export interface World {
  seed: number;
  w: number;
  h: number;
  tiles: Uint8Array;
  /** 1 = static obstacle. Structures are tracked separately at runtime. */
  blocked: Uint8Array;
  /** Tile -> lootable index, or an OWNER_* code. */
  owner: Int16Array;
  /** 1 horizontal road, 2 vertical road, 3 intersection. */
  roadDir: Uint8Array;
  buildings: Building[];
  props: Prop[];
  lootables: Lootable[];
  start: Pt;
  factory: Building;
  /** Smokestack centers in tiles. */
  stacks: Pt[];
  floodlights: Pt[];
  town: string;
}

function valueNoise(rng: Rng, w: number, h: number, cell: number) {
  const gw = Math.ceil(w / cell) + 2;
  const gh = Math.ceil(h / cell) + 2;
  const g = new Float32Array(gw * gh);
  for (let i = 0; i < g.length; i++) g[i] = rng.next();
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number): number => {
    const fx = x / cell;
    const fy = y / cell;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = smooth(fx - x0);
    const ty = smooth(fy - y0);
    const a = g[y0 * gw + x0];
    const b = g[y0 * gw + x0 + 1];
    const c = g[(y0 + 1) * gw + x0];
    const d = g[(y0 + 1) * gw + x0 + 1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

export function generateWorld(seed: number, town = ''): World {
  const rng = new Rng(mixSeed(seed, 0x51ed));
  const w = MAP_W;
  const h = MAP_H;
  const tiles = new Uint8Array(w * h).fill(T.GRASS);
  const blocked = new Uint8Array(w * h);
  const roadDir = new Uint8Array(w * h);
  const idx = (x: number, y: number) => y * w + x;
  const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h;

  const buildings: Building[] = [];
  const props: Prop[] = [];
  const lootables: Lootable[] = [];
  let nextId = 0;
  const uid = (p: string) => `${p}${nextId++}`;

  // --- Ground variation -------------------------------------------------
  const noise = valueNoise(rng, w, h, 7);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if (noise(x, y) > 0.7) tiles[idx(x, y)] = T.DIRT;

  // --- River (west side, flows past the plant's outflow) ----------------
  const riverBase = 7 + rng.int(0, 2);
  const phase = rng.float(0, Math.PI * 2);
  for (let y = 0; y < h; y++) {
    const cx = Math.round(riverBase + Math.sin(y / 9 + phase) * 2.2 + Math.sin(y / 3.7 + phase * 2) * 0.6);
    for (let dx = -1; dx <= 1; dx++) tiles[idx(cx + dx, y)] = T.WATER;
  }

  // --- Road grid --------------------------------------------------------
  const roadStartX = riverBase + 7;
  const vRoads: number[] = [];
  for (let x = roadStartX; x < w - 9; x += rng.int(13, 16)) vRoads.push(x);
  const hRoads: number[] = [];
  for (let y = 6; y < h - 9; y += rng.int(13, 16)) hRoads.push(y);

  for (const ry of hRoads) {
    for (let x = 1; x < w - 1; x++) {
      for (const y of [ry, ry + 1]) {
        const i = idx(x, y);
        tiles[i] = tiles[i] === T.WATER ? T.BRIDGE : T.ROAD;
        roadDir[i] |= 1;
      }
    }
  }
  for (const rx of vRoads) {
    for (let y = 1; y < h - 1; y++) {
      for (const x of [rx, rx + 1]) {
        const i = idx(x, y);
        tiles[i] = T.ROAD;
        roadDir[i] |= 2;
      }
    }
  }
  // Sidewalks along roads.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (tiles[idx(x, y)] !== T.ROAD) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = idx(x + dx, y + dy);
        if (tiles[j] === T.GRASS || tiles[j] === T.DIRT) tiles[j] = T.SIDEWALK;
      }
    }
  }
  // Quarantine fence around the whole map.
  for (let x = 0; x < w; x++) {
    tiles[idx(x, 0)] = T.FENCE;
    tiles[idx(x, h - 1)] = T.FENCE;
  }
  for (let y = 0; y < h; y++) {
    tiles[idx(0, y)] = T.FENCE;
    tiles[idx(w - 1, y)] = T.FENCE;
  }

  // --- Blocks -----------------------------------------------------------
  interface Block extends Rect { north: boolean; south: boolean; col: number; row: number }
  const blocks: Block[] = [];
  const ySegs: [number, number, boolean, boolean][] = [];
  for (let s = 0; s <= hRoads.length; s++) {
    const y0 = s === 0 ? 2 : hRoads[s - 1] + 3;
    const y1 = s === hRoads.length ? h - 2 : hRoads[s] - 1;
    ySegs.push([y0, y1, s > 0, s < hRoads.length]);
  }
  for (let i = 0; i < vRoads.length; i++) {
    const x0 = vRoads[i] + 3;
    const x1 = i + 1 < vRoads.length ? vRoads[i + 1] - 1 : w - 2;
    ySegs.forEach(([y0, y1, north, south], row) => {
      if (x1 - x0 >= 4 && y1 - y0 >= 4) {
        blocks.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, north, south, col: i, row });
      }
    });
  }

  const addTree = (x: number, y: number) => {
    if (!inMap(x, y) || blocked[idx(x, y)]) return;
    const tt = tiles[idx(x, y)];
    if (tt !== T.GRASS && tt !== T.DIRT) return;
    const id = uid('t');
    props.push({ id, kind: 'tree', x, y, w: 1, h: 1, variant: rng.int(0, 3) });
    blocked[idx(x, y)] = 1;
    lootables.push({ id, kind: 'tree', rect: { x, y, w: 1, h: 1 }, access: { x: -1, y: -1 } });
  };

  const fillTrees = (r: Rect, density: number) => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) if (rng.chance(density)) addTree(x, y);
  };

  // Factory: the south-east block.
  const factoryBlock = blocks.reduce((a, b) => (b.col + b.row > a.col + a.row ? b : a));
  // Park: a random other block.
  const others = blocks.filter((b) => b !== factoryBlock);
  const park = rng.pick(others);

  // Factory yard + building.
  for (let y = factoryBlock.y; y < factoryBlock.y + factoryBlock.h; y++)
    for (let x = factoryBlock.x; x < factoryBlock.x + factoryBlock.w; x++) tiles[idx(x, y)] = T.CONCRETE;
  const fx = factoryBlock.x + 2;
  const fy = factoryBlock.y + 2;
  const fw = Math.max(4, factoryBlock.w - 4);
  const fh = Math.max(3, factoryBlock.h - 4);
  const factory: Building = {
    id: 'factory', kind: 'factory', x: fx, y: fy, w: fw, h: fh,
    door: { x: fx + Math.floor(fw / 2), y: fy, side: 'n' }, roof: 0,
  };
  buildings.push(factory);
  for (let y = fy; y < fy + fh; y++) for (let x = fx; x < fx + fw; x++) blocked[idx(x, y)] = 1;
  const stacks: Pt[] = [
    { x: fx + fw - 1.2, y: fy + 1.0 },
    { x: fx + fw - 2.6, y: fy + 1.0 },
  ];
  if (fw > 6) stacks.push({ x: fx + 1.5, y: fy + fh - 1.2 });
  // Crates in the yard.
  for (let k = 0; k < 6; k++) {
    const cx = rng.int(factoryBlock.x, factoryBlock.x + factoryBlock.w - 1);
    const cy = rng.int(factoryBlock.y, factoryBlock.y + factoryBlock.h - 1);
    if (blocked[idx(cx, cy)]) continue;
    const id = uid('c');
    props.push({ id, kind: 'crate', x: cx, y: cy, w: 1, h: 1, variant: rng.int(0, 2) });
    blocked[idx(cx, cy)] = 1;
    lootables.push({ id, kind: 'crate', rect: { x: cx, y: cy, w: 1, h: 1 }, access: { x: -1, y: -1 } });
  }

  // Park.
  for (let y = park.y; y < park.y + park.h; y++)
    for (let x = park.x; x < park.x + park.w; x++)
      tiles[idx(x, y)] = (x === park.x + (park.w >> 1) || y === park.y + (park.h >> 1)) ? T.DIRT : T.GRASS;
  fillTrees(park, 0.22);

  // Residential / commercial blocks.
  const ROOFS = 6;
  const placeRow = (b: Block, y0: number, depth: number, side: Side) => {
    let x = b.x;
    while (x < b.x + b.w) {
      let lw = rng.int(5, 7);
      if (b.x + b.w - (x + lw) < 4) lw = b.x + b.w - x;
      const lot: Rect = { x, y: y0, w: lw, h: depth };
      x += lw;
      if (lw < 4 || depth < 4 || rng.chance(0.12)) {
        fillTrees(lot, 0.25);
        continue;
      }
      const bw = lw - 1;
      const bh = depth - 2;
      const by = side === 'n' ? lot.y + 1 : lot.y + 1;
      const kind = rng.weighted({ house: 60, shop: 14, garage: 11, pharmacy: 6, clinic: 4 }) as BuildingKind;
      const doorX = lot.x + Math.floor(bw / 2);
      const doorY = side === 'n' ? by : by + bh - 1;
      const bld: Building = {
        id: uid('b'), kind, x: lot.x, y: by, w: bw, h: bh,
        door: { x: doorX, y: doorY, side }, roof: rng.int(0, ROOFS - 1),
      };
      buildings.push(bld);
      for (let yy = by; yy < by + bh; yy++) for (let xx = lot.x; xx < lot.x + bw; xx++) blocked[idx(xx, yy)] = 1;
      // Back yard trees.
      const backY = side === 'n' ? by + bh : lot.y;
      if (rng.chance(0.5)) fillTrees({ x: lot.x, y: backY, w: lw, h: 1 }, 0.35);
    }
  };

  for (const b of blocks) {
    if (b === factoryBlock || b === park) continue;
    if (b.north && b.south && b.h >= 9) {
      const top = Math.floor(b.h / 2);
      placeRow(b, b.y, top, 'n');
      placeRow(b, b.y + top, b.h - top, 's');
    } else if (b.north || b.south) {
      const depth = Math.min(b.h, 7);
      if (b.north) {
        placeRow(b, b.y, depth, 'n');
        fillTrees({ x: b.x, y: b.y + depth, w: b.w, h: b.h - depth }, 0.3);
      } else {
        placeRow(b, b.y + b.h - depth, depth, 's');
        fillTrees({ x: b.x, y: b.y, w: b.w, h: b.h - depth }, 0.3);
      }
    } else {
      fillTrees(b, 0.3);
    }
  }

  // Guarantee at least one pharmacy and one clinic.
  for (const need of ['pharmacy', 'clinic'] as const) {
    if (!buildings.some((b) => b.kind === need)) {
      const houses = buildings.filter((b) => b.kind === 'house');
      if (houses.length) rng.pick(houses).kind = need;
    }
  }
  for (const b of buildings) {
    if (b.kind === 'factory') continue;
    const access = { x: b.door.x, y: b.door.side === 'n' ? b.door.y - 1 : b.door.y + 1 };
    lootables.push({ id: b.id, kind: b.kind as LootKind, rect: { x: b.x, y: b.y, w: b.w, h: b.h }, access });
  }

  // West bank forest and strip between river and first road.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < roadStartX - 1; x++) {
      const tt = tiles[idx(x, y)];
      if (tt !== T.GRASS && tt !== T.DIRT) continue;
      const nearRoad = roadDir[idx(x, y - 1)] || roadDir[idx(x, y + 1)];
      if (!nearRoad && rng.chance(0.28)) addTree(x, y);
    }
  }

  // --- Cars on roads ----------------------------------------------------
  const roadFree = (x: number, y: number) =>
    inMap(x, y) && tiles[idx(x, y)] === T.ROAD && roadDir[idx(x, y)] !== 3 && !blocked[idx(x, y)];
  const nearCar = (x: number, y: number) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      if (inMap(x + dx, y + dy) && blocked[idx(x + dx, y + dy)] && tiles[idx(x + dx, y + dy)] === T.ROAD) return true;
    return false;
  };
  for (const ry of hRoads) {
    for (let x = roadStartX - 2; x < w - 4; x++) {
      if (!rng.chance(0.045)) continue;
      const y = ry + rng.int(0, 1);
      if (!roadFree(x, y) || !roadFree(x + 1, y) || nearCar(x, y)) continue;
      const id = uid('v');
      props.push({ id, kind: 'car', x, y, w: 2, h: 1, variant: rng.int(0, 4) });
      blocked[idx(x, y)] = blocked[idx(x + 1, y)] = 1;
      if (rng.chance(0.75)) lootables.push({ id, kind: 'car', rect: { x, y, w: 2, h: 1 }, access: { x: -1, y: -1 } });
    }
  }
  for (const rx of vRoads) {
    for (let y = 2; y < h - 3; y++) {
      if (!rng.chance(0.045)) continue;
      const x = rx + rng.int(0, 1);
      if (!roadFree(x, y) || !roadFree(x, y + 1) || nearCar(x, y)) continue;
      const id = uid('v');
      props.push({ id, kind: 'car', x, y, w: 1, h: 2, variant: rng.int(0, 4) });
      blocked[idx(x, y)] = blocked[idx(x, y + 1)] = 1;
      if (rng.chance(0.75)) lootables.push({ id, kind: 'car', rect: { x, y, w: 1, h: 2 }, access: { x: -1, y: -1 } });
    }
  }

  // --- Dumpsters near shops & garages -------------------------------------
  for (const b of buildings) {
    if (b.kind !== 'shop' && b.kind !== 'garage' && !(b.kind === 'house' && rng.chance(0.15))) continue;
    const dx = b.door.x + (rng.chance(0.5) ? -2 : 2);
    const dy = b.door.side === 'n' ? b.door.y - 1 : b.door.y + 1;
    if (!inMap(dx, dy) || blocked[idx(dx, dy)]) continue;
    const tt = tiles[idx(dx, dy)];
    if (tt !== T.GRASS && tt !== T.DIRT && tt !== T.SIDEWALK) continue;
    const id = uid('d');
    props.push({ id, kind: 'dumpster', x: dx, y: dy, w: 1, h: 1, variant: 0 });
    blocked[idx(dx, dy)] = 1;
    lootables.push({ id, kind: 'dumpster', rect: { x: dx, y: dy, w: 1, h: 1 }, access: { x: -1, y: -1 } });
  }

  // --- Checkpoint at the east end of the middle road ----------------------
  const cpRoad = hRoads[Math.floor(hRoads.length / 2)];
  const owner = new Int16Array(w * h).fill(OWNER_NONE);
  const floodlights: Pt[] = [];
  for (const y of [cpRoad, cpRoad + 1]) {
    const x = w - 3;
    // Clear any car that happens to be there.
    blocked[idx(x, y)] = 1;
    owner[idx(x, y)] = OWNER_CHECKPOINT;
    props.push({ id: uid('x'), kind: 'barrier', x, y, w: 1, h: 1, variant: 0 });
  }
  for (const y of [cpRoad - 1, cpRoad + 2]) {
    const x = w - 3;
    blocked[idx(x, y)] = 1;
    owner[idx(x, y)] = OWNER_CHECKPOINT;
    props.push({ id: uid('x'), kind: 'floodlight', x, y, w: 1, h: 1, variant: 0 });
    floodlights.push({ x: x + 0.5, y: y + 0.5 });
  }
  for (let y = factory.y; y < factory.y + factory.h; y++)
    for (let x = factory.x; x < factory.x + factory.w; x++) owner[idx(x, y)] = OWNER_FACTORY;

  // Static blocking from terrain.
  for (let i = 0; i < w * h; i++) if (tiles[i] === T.WATER || tiles[i] === T.FENCE) blocked[i] = 1;

  // --- Access tiles for props --------------------------------------------
  const walkable = (x: number, y: number) => inMap(x, y) && !blocked[idx(x, y)];
  for (const l of lootables) {
    if (l.access.x >= 0) continue;
    const r = l.rect;
    const candidates: Pt[] = [];
    for (let x = r.x; x < r.x + r.w; x++) candidates.push({ x, y: r.y - 1 }, { x, y: r.y + r.h });
    for (let y = r.y; y < r.y + r.h; y++) candidates.push({ x: r.x - 1, y }, { x: r.x + r.w, y });
    const ok = candidates.filter((c) => walkable(c.x, c.y));
    l.access = ok.length ? ok[0] : { x: -1, y: -1 };
  }

  // --- Start position: a house near the middle -----------------------------
  const houses = lootables.filter((l) => l.kind === 'house' && walkable(l.access.x, l.access.y));
  const mid = { x: w / 2, y: h / 2 };
  houses.sort((a, b) => dist2(a.access, mid) - dist2(b.access, mid));
  const startLoot = houses[Math.min(houses.length - 1, rng.int(0, 3))] ?? lootables[0];
  const start = { ...startLoot.access };

  // --- Reachability: drop lootables nobody can reach -----------------------
  const reach = floodFill(w, h, blocked, start);
  const reachable = lootables.filter((l) => l.access.x >= 0 && reach[idx(l.access.x, l.access.y)]);
  reachable.forEach((l, i) => {
    for (let y = l.rect.y; y < l.rect.y + l.rect.h; y++)
      for (let x = l.rect.x; x < l.rect.x + l.rect.w; x++) owner[idx(x, y)] = i;
  });

  return {
    seed, w, h, tiles, blocked, owner, roadDir, buildings, props,
    lootables: reachable, start, factory, stacks, floodlights, town,
  };
}

function dist2(a: Pt, b: Pt): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export function floodFill(w: number, h: number, blocked: Uint8Array, from: Pt): Uint8Array {
  const seen = new Uint8Array(w * h);
  const q: number[] = [from.y * w + from.x];
  seen[q[0]] = 1;
  while (q.length) {
    const i = q.pop()!;
    const x = i % w;
    const y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j] || blocked[j]) continue;
      seen[j] = 1;
      q.push(j);
    }
  }
  return seen;
}
