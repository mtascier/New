import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng, hashStr, mixSeed } from '../core/rng';
import { OWNER_NONE, T, type Building, type Prop, type World } from '../world/gen';
import { Geo } from './geo';
import type { FacadeStyle, TextureSet } from './textures';
import { addCutaway } from './cutaway';
import type { Assets, PbrKey } from './assets';
import { PropScatter } from './props';

/** Meters per map tile. */
export const TM = 2;

export interface BuiltWorld {
  group: THREE.Group;
  /** Meshes a tap can hit; the tapped tile is derived from the hit point. */
  pickables: THREE.Object3D[];
  litWindows: THREE.MeshStandardMaterial;
  signs: THREE.MeshStandardMaterial[];
  water: THREE.MeshStandardMaterial;
  /** Where smoke columns start (world space). */
  smokeSources: THREE.Vector3[];
  /** The burning hole in the factory roof. */
  fireSource: THREE.Vector3;
  floodlights: { pos: THREE.Vector3; target: THREE.Vector3 }[];
  bounds: { w: number; h: number };
}

const C = (hex: string) => new THREE.Color(hex);

/** World-space low-frequency tint so tiled photo textures don't visibly repeat. */
function addMacroVariation(m: THREE.MeshStandardMaterial, macro: THREE.Texture, strength = 0.35): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uMacro = { value: macro };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMacroPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMacroPos = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMacroPos;\nuniform sampler2D uMacro;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float mv = texture2D(uMacro, vMacroPos / 41.0).r * 0.6 + texture2D(uMacro, vMacroPos / 13.0 + 0.37).g * 0.4;
        diffuseColor.rgb *= mix(1.0 - ${strength.toFixed(2)}, 1.0 + ${(strength * 0.6).toFixed(2)}, mv);`,
      );
  };
  m.customProgramCacheKey = () => 'macro';
}

function macroTexture(seed: number): THREE.Texture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  const r = new Rng(seed ^ 0x3ac0);
  for (let i = 0; i < 70; i++) {
    const x = r.float(0, S);
    const y = r.float(0, S);
    const rad = r.float(15, 70);
    const v = r.chance(0.5) ? 255 : 0;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      gr.addColorStop(0, `rgba(${v},${255 - v},${v},0.25)`);
      gr.addColorStop(1, 'rgba(128,128,128,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function buildWorld(world: World, tx: TextureSet, assets?: Assets): BuiltWorld {
  resetBuildOutputs();
  const rng = new Rng(mixSeed(world.seed, 0xb17d));
  const group = new THREE.Group();
  const pickables: THREE.Object3D[] = [];
  const W = world.w * TM;
  const H = world.h * TM;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= world.w || y >= world.h ? T.GRASS : world.tiles[y * world.w + x];

  // ---------------------------------------------------------------- materials
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, ...o });
  const pbr = assets?.pbr ?? {};
  /**
   * Photo-scanned material when loaded, procedural fallback otherwise.
   * repeat = how many photo tiles per UV unit (UVs are meters / scale).
   */
  const photo = (key: PbrKey, repeat: number, fallback: THREE.MeshStandardMaterialParameters, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const p = pbr[key];
    if (!p) return std({ ...fallback, ...extra });
    const rep = (t?: THREE.Texture) => {
      if (!t) return undefined;
      const c = t.clone();
      c.repeat.set(repeat, repeat);
      c.needsUpdate = true;
      return c;
    };
    return std({ map: rep(p.map), normalMap: rep(p.normalMap), roughnessMap: rep(p.roughnessMap), roughness: 1, ...extra });
  };
  const macro = macroTexture(world.seed);
  const M = {
    grass: photo('grass', 2.5, { map: tx.grass }),
    dirt: photo('dirt', 2.5, { map: tx.dirt }),
    road: photo('asphalt', 2, { map: tx.asphalt, bumpMap: tx.asphalt, bumpScale: 1.2, roughness: 0.88 }),
    pavers: photo('pavers', 1.6, { map: tx.pavers, bumpMap: tx.pavers, bumpScale: 2 }),
    curb: photo('concrete', 0.4, { map: tx.concrete }, { color: C('#b4b2aa') }),
    concrete: photo('concrete', 2, { map: tx.concrete, bumpMap: tx.concrete, bumpScale: 1 }),
    mud: photo('dirt', 1.5, { map: tx.mud }, { color: C('#6e6455') }),
    paint: std({ color: C('#bdb595'), alphaMap: tx.paint, alphaTest: 0.45, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    roofClay: photo('roofClay', 2, { map: tx.roofClay, bumpMap: tx.roofClay, bumpScale: 2, roughness: 0.85 }, { color: C('#c9b2a6') }),
    roofSlate: photo('roofSlate', 2, { map: tx.roofSlate, bumpMap: tx.roofSlate, bumpScale: 2, roughness: 0.75 }, { color: C('#9a9a9a') }),
    roofFlat: photo('roofFlat', 1.2, { map: tx.roofFlat, bumpMap: tx.roofFlat, bumpScale: 1.5 }),
    metal: photo('metal', 1.4, { map: tx.metal, bumpMap: tx.metal, bumpScale: 1.5, roughness: 0.6, metalness: 0.35 }, { metalness: 0.3, color: C('#9b938c') }),
    door: std({ map: tx.door, roughness: 0.8 }),
    fence: std({ map: tx.fence, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5, color: C('#8d8d86') }),
    props: std({ vertexColors: true, roughness: 0.7 }),
    charred: std({ color: C('#141210'), roughness: 1 }),
    chimney: std({ map: tx.concrete, color: C('#7a5446'), roughness: 1 }),
  };
  const facadeMat = new Map<FacadeStyle, THREE.MeshStandardMaterial>();
  for (const [k, f] of Object.entries(tx.facades) as [FacadeStyle, (typeof tx.facades)[FacadeStyle]][])
    facadeMat.set(k, f.normalMap ? std({ map: f.map, normalMap: f.normalMap, roughness: 0.92 }) : std({ map: f.map, bumpMap: f.map, bumpScale: 0.8, roughness: 0.9 }));
  for (const m of [M.grass, M.dirt, M.road, M.pavers, M.concrete, M.mud]) addMacroVariation(m, macro);
  const water = new THREE.MeshStandardMaterial({
    color: C('#0d1517'), roughness: 0.06, metalness: 0.1, normalMap: tx.waterNormal,
    normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.93,
  });
  tx.waterNormal.repeat.set(1 / 6, 1 / 6);
  const litWindows = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: C('#ffad5c'), emissiveIntensity: 0 });
  const signs: THREE.MeshStandardMaterial[] = [];

  // Geometry accumulators, one per material.
  const geos = new Map<THREE.Material, Geo>();
  const G = (m: THREE.Material) => {
    let g = geos.get(m);
    if (!g) {
      g = new Geo();
      if (m === M.props) g.colored = true;
      geos.set(m, g);
    }
    return g;
  };

  // ---------------------------------------------------------------- ground
  const SW = 0.15; // sidewalk height
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const tt = at(x, y);
      const x0 = x * TM;
      const z0 = y * TM;
      const x1 = x0 + TM;
      const z1 = z0 + TM;
      switch (tt) {
        case T.GRASS:
        case T.FENCE:
          G(M.grass).floor(x0, z0, x1, z1, 0, 5);
          break;
        case T.DIRT:
          G(M.dirt).floor(x0, z0, x1, z1, 0, 5);
          break;
        case T.ROAD:
          G(M.road).floor(x0, z0, x1, z1, 0, 6);
          break;
        case T.CONCRETE:
          G(M.concrete).floor(x0, z0, x1, z1, 0.02, 6);
          break;
        case T.SIDEWALK: {
          G(M.pavers).floor(x0, z0, x1, z1, SW, 2);
          const curb = (nx: number, ny: number) => at(nx, ny) !== T.SIDEWALK;
          if (curb(x, y - 1)) G(M.curb).wall(x1, z0, x0, z0, 0, SW, 1, 1);
          if (curb(x, y + 1)) G(M.curb).wall(x0, z1, x1, z1, 0, SW, 1, 1);
          if (curb(x - 1, y)) G(M.curb).wall(x0, z0, x0, z1, 0, SW, 1, 1);
          if (curb(x + 1, y)) G(M.curb).wall(x1, z1, x1, z0, 0, SW, 1, 1);
          break;
        }
        case T.WATER: {
          G(M.mud).floor(x0, z0, x1, z1, -1.1, 3);
          const bank = (nx: number, ny: number) => {
            const n = at(nx, ny);
            return n !== T.WATER && n !== T.BRIDGE;
          };
          // Banks face into the river.
          if (bank(x, y - 1)) G(M.mud).wall(x0, z0, x1, z0, -1.1, 0, 3, 3);
          if (bank(x, y + 1)) G(M.mud).wall(x1, z1, x0, z1, -1.1, 0, 3, 3);
          if (bank(x - 1, y)) G(M.mud).wall(x0, z1, x0, z0, -1.1, 0, 3, 3);
          if (bank(x + 1, y)) G(M.mud).wall(x1, z0, x1, z1, -1.1, 0, 3, 3);
          G(water).floor(x0, z0, x1, z1, -0.4, 6);
          break;
        }
        case T.BRIDGE: {
          G(M.mud).floor(x0, z0, x1, z1, -1.1, 3);
          G(water).floor(x0, z0, x1, z1, -0.4, 6);
          G(M.road).floor(x0, z0, x1, z1, 0.12, 6);
          G(M.concrete).floor(x0, z0, x1, z1, -0.35, 4);
          const edgeN = at(x, y - 1) !== T.BRIDGE;
          const edgeS = at(x, y + 1) !== T.BRIDGE;
          if (edgeN) {
            G(M.concrete).wall(x1, z0, x0, z0, -0.35, 0.12, 3, 3);
            G(M.metal).box(x0 + 1, 0.12, z0 + 0.08, 2, 0.95, 0.08, { scale: 1 });
          }
          if (edgeS) {
            G(M.concrete).wall(x0, z1, x1, z1, -0.35, 0.12, 3, 3);
            G(M.metal).box(x0 + 1, 0.12, z1 - 0.08, 2, 0.95, 0.08, { scale: 1 });
          }
          break;
        }
      }
    }
  }

  // Land outside the fence, fading into fog.
  const OUT = 160;
  const og = G(M.dirt);
  og.floor(-OUT, -OUT, W + OUT, 0, -0.02, 6);
  og.floor(-OUT, H, W + OUT, H + OUT, -0.02, 6);
  og.floor(-OUT, 0, 0, H, -0.02, 6);
  og.floor(W, 0, W + OUT, H, -0.02, 6);

  // Lane markings and crosswalks.
  const P = G(M.paint);
  for (let y = 0; y < world.h - 1; y++) {
    for (let x = 0; x < world.w - 1; x++) {
      const i = y * world.w + x;
      const tt = at(x, y);
      if (tt !== T.ROAD && tt !== T.BRIDGE) continue;
      const lift = tt === T.BRIDGE ? 0.13 : 0.012;
      const d = world.roadDir[i];
      if (d === 1 && world.roadDir[i + world.w] === 1 && world.roadDir[i - world.w] !== 1) {
        const z = (y + 1) * TM;
        P.floor(x * TM + 0.4, z - 0.06, x * TM + 1.6, z + 0.06, lift, 1);
      }
      if (d === 2 && world.roadDir[i + 1] === 2 && world.roadDir[i - 1] !== 2) {
        const xx = (x + 1) * TM;
        P.floor(xx - 0.06, y * TM + 0.4, xx + 0.06, y * TM + 1.6, lift, 1);
      }
      // Zebra crossing next to an intersection.
      if (d === 1 && (world.roadDir[i + 1] === 3 || world.roadDir[i - 1] === 3)) {
        for (let k = 0; k < 4; k++) {
          const z0 = y * TM + 0.15 + k * 0.48;
          P.floor(x * TM + 0.3, z0, x * TM + 1.7, z0 + 0.28, lift, 1);
        }
      }
      if (d === 2 && (world.roadDir[i + world.w] === 3 || world.roadDir[i - world.w] === 3)) {
        for (let k = 0; k < 4; k++) {
          const x0 = x * TM + 0.15 + k * 0.48;
          P.floor(x0, y * TM + 0.3, x0 + 0.28, y * TM + 1.7, lift, 1);
        }
      }
    }
  }

  // ---------------------------------------------------------------- buildings
  for (const b of world.buildings) buildBuilding(b);

  function buildBuilding(b: Building): void {
    const br = new Rng(mixSeed(world.seed, hashStr(b.id)));
    const x0 = b.x * TM + 0.15;
    const z0 = b.y * TM + 0.15;
    const x1 = (b.x + b.w) * TM - 0.15;
    const z1 = (b.y + b.h) * TM - 0.15;
    let floors = 1;
    let style: FacadeStyle = 'plasterA';
    let roof: 'gable' | 'flat' | 'metal' | 'factory' = 'flat';
    let fh = 3;
    switch (b.kind) {
      case 'house':
        floors = br.chance(0.55) ? 2 : 1;
        style = br.pick(['plasterA', 'plasterB', 'plasterC', 'brick', 'brick'] as FacadeStyle[]);
        roof = 'gable';
        break;
      case 'shop':
        style = 'shop';
        fh = 3.6;
        floors = br.chance(0.4) ? 2 : 1;
        break;
      case 'pharmacy':
        style = 'pharmacy';
        fh = 3.6;
        break;
      case 'clinic':
        style = 'clinic';
        floors = 2;
        break;
      case 'garage':
        style = 'garage';
        roof = 'metal';
        fh = 3.4;
        break;
      case 'factory':
        style = 'factory';
        roof = 'factory';
        floors = 3;
        break;
    }
    const Hh = floors * fh;
    const parapet = roof === 'flat' ? 0.5 : 0;
    const fm = facadeMat.get(style)!;
    // Upper floors of a shop look like flats.
    const upper = b.kind === 'shop' && floors > 1 ? facadeMat.get(br.pick(['plasterA', 'plasterB', 'brick'] as FacadeStyle[]))! : fm;
    const uOff = br.float(0, 8);
    const walls: [number, number, number, number][] = [
      [x1, z0, x0, z0],
      [x1, z1, x1, z0],
      [x0, z1, x1, z1],
      [x0, z0, x0, z1],
    ];
    for (const [ax, az, bx, bz] of walls) {
      G(fm).wall(ax, az, bx, bz, 0, fh, 8, fh, uOff);
      if (Hh + parapet > fh) G(upper).wall(ax, az, bx, bz, fh, Hh + parapet, 8, fh, uOff);
    }

    // Door on the street side.
    const dcx = (b.door.x + 0.5) * TM;
    if (b.kind !== 'garage' && b.kind !== 'factory') {
      if (b.door.side === 'n') G(M.door).quad([dcx + 0.55, 0, z0 - 0.03], [dcx - 0.55, 0, z0 - 0.03], [dcx - 0.55, 2.15, z0 - 0.03], [dcx + 0.55, 2.15, z0 - 0.03], [[1, 0], [0, 0], [0, 1], [1, 1]]);
      else G(M.door).quad([dcx - 0.55, 0, z1 + 0.03], [dcx + 0.55, 0, z1 + 0.03], [dcx + 0.55, 2.15, z1 + 0.03], [dcx - 0.55, 2.15, z1 + 0.03], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      // Step.
      const sz = b.door.side === 'n' ? z0 - 0.35 : z1 + 0.35;
      G(M.concrete).box(dcx, 0, sz, 1.6, 0.18, 0.7, { scale: 2 });
    }

    // Candle-lit windows: some people are still here.
    if ((b.kind === 'house' || b.kind === 'shop' || b.kind === 'clinic') && br.chance(0.22)) {
      const f = br.int(0, floors - 1);
      const along = b.door.side === 'n';
      const zf = along ? z0 - 0.025 : z1 + 0.025;
      const len = x1 - x0;
      const k0 = Math.ceil((uOff - 1) / 2);
      const bays: number[] = [];
      for (let k = k0; ; k++) {
        const u = 1 + 2 * k - uOff;
        if (u > len - 0.7) break;
        if (u > 0.7) bays.push(u);
      }
      if (bays.length && !(b.kind === 'shop' && f === 0)) {
        const u = br.pick(bays);
        // Wall travels from x1 to x0 on the north side; u measured from wall start.
        const cx = along ? x1 - u : x0 + u;
        const yb = f * fh + 0.95;
        const sgn = along ? -1 : 1;
        G(litWindows).quad([cx - 0.5 * sgn, yb, zf], [cx + 0.5 * sgn, yb, zf], [cx + 0.5 * sgn, yb + 1.35, zf], [cx - 0.5 * sgn, yb + 1.35, zf], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }

    // Roofs.
    if (roof === 'gable') {
      const o = 0.35;
      const longX = x1 - x0 >= z1 - z0;
      const rm = br.chance(0.5) ? M.roofClay : M.roofSlate;
      if (longX) {
        const zm = (z0 + z1) / 2;
        const rh = Math.min(2.4, (z1 - z0) * 0.32);
        const slope = Math.hypot(rh, zm - z0 + o);
        G(rm).quad([x1 + o, Hh, z0 - o], [x0 - o, Hh, z0 - o], [x0 - o, Hh + rh, zm], [x1 + o, Hh + rh, zm], [[(x1 + o) / 3, 0], [(x0 - o) / 3, 0], [(x0 - o) / 3, slope / 3], [(x1 + o) / 3, slope / 3]]);
        G(rm).quad([x0 - o, Hh, z1 + o], [x1 + o, Hh, z1 + o], [x1 + o, Hh + rh, zm], [x0 - o, Hh + rh, zm], [[x0 / 3, 0], [x1 / 3, 0], [x1 / 3, slope / 3], [x0 / 3, slope / 3]]);
        G(upper).tri([x0, Hh, z0], [x0, Hh, z1], [x0, Hh + rh, zm], [[z0 / 8, Hh / fh], [z1 / 8, Hh / fh], [zm / 8, (Hh + rh) / fh]]);
        G(upper).tri([x1, Hh, z1], [x1, Hh, z0], [x1, Hh + rh, zm], [[z1 / 8, Hh / fh], [z0 / 8, Hh / fh], [zm / 8, (Hh + rh) / fh]]);
        // Underside of the eaves so nothing looks hollow.
        G(M.charred).quad([x0 - o, Hh, z0 - o], [x1 + o, Hh, z0 - o], [x1 + o, Hh, z1 + o], [x0 - o, Hh, z1 + o], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      } else {
        const xm = (x0 + x1) / 2;
        const rh = Math.min(2.4, (x1 - x0) * 0.32);
        const slope = Math.hypot(rh, xm - x0 + o);
        G(rm).quad([x0 - o, Hh, z0 - o], [x0 - o, Hh, z1 + o], [xm, Hh + rh, z1 + o], [xm, Hh + rh, z0 - o], [[z0 / 3, 0], [z1 / 3, 0], [z1 / 3, slope / 3], [z0 / 3, slope / 3]]);
        G(rm).quad([x1 + o, Hh, z1 + o], [x1 + o, Hh, z0 - o], [xm, Hh + rh, z0 - o], [xm, Hh + rh, z1 + o], [[z1 / 3, 0], [z0 / 3, 0], [z0 / 3, slope / 3], [z1 / 3, slope / 3]]);
        G(upper).tri([x1, Hh, z0], [x0, Hh, z0], [xm, Hh + rh, z0], [[x1 / 8, Hh / fh], [x0 / 8, Hh / fh], [xm / 8, (Hh + rh) / fh]]);
        G(upper).tri([x0, Hh, z1], [x1, Hh, z1], [xm, Hh + rh, z1], [[x0 / 8, Hh / fh], [x1 / 8, Hh / fh], [xm / 8, (Hh + rh) / fh]]);
        G(M.charred).quad([x0 - o, Hh, z0 - o], [x1 + o, Hh, z0 - o], [x1 + o, Hh, z1 + o], [x0 - o, Hh, z1 + o], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      if (br.chance(0.6)) {
        const cx = br.float(x0 + 1, x1 - 1);
        const cz = br.float(z0 + 1, z1 - 1);
        G(M.chimney).box(cx, Hh, cz, 0.55, 2.3, 0.55, { scale: 2 });
        G(M.charred).box(cx, Hh + 2.3, cz, 0.6, 0.08, 0.6, { scale: 1 });
      }
    } else if (roof === 'flat') {
      G(M.roofFlat).floor(x0, z0, x1, z1, Hh, 5);
      // Inner parapet faces + caps.
      const p = 0.18;
      G(M.curb).wall(x0 + p, z0 + p, x1 - p, z0 + p, Hh, Hh + parapet, 2, 2);
      G(M.curb).wall(x1 - p, z0 + p, x1 - p, z1 - p, Hh, Hh + parapet, 2, 2);
      G(M.curb).wall(x1 - p, z1 - p, x0 + p, z1 - p, Hh, Hh + parapet, 2, 2);
      G(M.curb).wall(x0 + p, z1 - p, x0 + p, z0 + p, Hh, Hh + parapet, 2, 2);
      const top = Hh + parapet;
      G(M.curb).floor(x0, z0, x1, z0 + p, top, 2);
      G(M.curb).floor(x0, z1 - p, x1, z1, top, 2);
      G(M.curb).floor(x0, z0 + p, x0 + p, z1 - p, top, 2);
      G(M.curb).floor(x1 - p, z0 + p, x1, z1 - p, top, 2);
      const units = br.int(1, 3);
      for (let k = 0; k < units; k++) {
        G(M.metal).box(br.float(x0 + 1.2, x1 - 1.2), Hh, br.float(z0 + 1.2, z1 - 1.2), 1.1, 0.8, 0.9, { scale: 1, rot: br.pick([0, Math.PI / 2]) });
      }
      if (b.kind === 'pharmacy' || b.kind === 'clinic') {
        // Cross sign on the front, battery powered and flickering.
        const sm = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: C(b.kind === 'pharmacy' ? '#3fbf6a' : '#d0453a'), emissiveIntensity: 0.6 });
        signs.push(sm);
        const zf = b.door.side === 'n' ? z0 - 0.45 : z1 + 0.45;
        const yc = fh * floors - 0.9;
        const sg = G(sm);
        sg.box(dcx + 1.6, yc - 0.12, zf, 0.8, 0.24, 0.12, { scale: 1 });
        sg.box(dcx + 1.6, yc - 0.4, zf, 0.24, 0.8, 0.12, { scale: 1 });
      }
    } else if (roof === 'metal') {
      G(M.metal).floor(x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2, Hh, 2.5);
      // Roller door.
      const zf = b.door.side === 'n' ? z0 - 0.02 : z1 + 0.02;
      const s = b.door.side === 'n' ? -1 : 1;
      G(M.metal).quad([dcx - 1.6 * s, 0, zf], [dcx + 1.6 * s, 0, zf], [dcx + 1.6 * s, 2.6, zf], [dcx - 1.6 * s, 2.6, zf], [[0, 0], [1.3, 0], [1.3, 1], [0, 1]]);
    } else if (roof === 'factory') {
      // Roof with a blown-out hole.
      const hx = (x0 + x1) / 2 + br.float(-1.5, 1.5);
      const hz = (z0 + z1) / 2 + br.float(-1, 1);
      const hr = 2.6;
      const R = G(M.roofFlat);
      R.floor(x0, z0, x1, hz - hr, Hh, 5);
      R.floor(x0, hz + hr, x1, z1, Hh, 5);
      R.floor(x0, hz - hr, hx - hr, hz + hr, Hh, 5);
      R.floor(hx + hr, hz - hr, x1, hz + hr, Hh, 5);
      // Burnt rim and the charred interior below.
      G(M.charred).floor(hx - hr - 1.2, hz - hr - 1.2, hx + hr + 1.2, hz + hr + 1.2, Hh + 0.02, 1);
      G(M.charred).floor(x0, z0, x1, z1, 0.3, 1);
      G(M.charred).wall(hx - hr, hz - hr, hx + hr, hz - hr, Hh - 1.5, Hh, 1, 1);
      G(M.charred).wall(hx + hr, hz + hr, hx - hr, hz + hr, Hh - 1.5, Hh, 1, 1);
      // Bent roof beams over the hole.
      G(M.metal).box(hx, Hh - 0.1, hz, hr * 2.2, 0.2, 0.25, { rot: 0.35, scale: 1 });
      G(M.metal).box(hx + 0.5, Hh - 0.3, hz - 0.8, hr * 1.8, 0.2, 0.25, { rot: -0.6, scale: 1 });
      fireSource.set(hx, Hh - 1, hz);
      // Smokestacks.
      for (const s of world.stacks) {
        const sx = s.x * TM;
        const sz = s.y * TM;
        G(M.concrete).cylinder(sx, Hh, sz, 1.1, 14, 14, undefined, false);
        G(M.charred).cylinder(sx, Hh + 14, sz, 1.1, 0.2, 14, undefined, true);
        G(M.metal).cylinder(sx, Hh + 11.5, sz, 1.16, 0.7, 14, undefined, false);
        smokeSources.push(new THREE.Vector3(sx, Hh + 14.3, sz));
      }
      smokeSources.push(new THREE.Vector3(hx, Hh, hz));
      // Pipes along the front wall.
      G(M.metal).box((x0 + x1) / 2, 5.2, z0 - 0.35, x1 - x0 - 1, 0.45, 0.45, { scale: 1 });
      G(M.metal).box((x0 + x1) / 2, 6.0, z0 - 0.35, x1 - x0 - 3, 0.3, 0.3, { scale: 1 });
    }
  }

  // ---------------------------------------------------------------- props (one vertex-colored mesh)
  const PG = G(M.props);
  const CAR = ['#4a2622', '#3a3f43', '#1e2733', '#7d7666', '#2c362c', '#55504a'].map(C);
  const dark = C('#141617');
  const glass = C('#1b2328');
  const tire = C('#0e0e0e');
  const shade = (c: THREE.Color, k: number) => c.clone().multiplyScalar(k);

  const PS = new PropScatter(assets);
  for (const p of world.props) buildProp(p);

  function buildProp(p: Prop): void {
    const pr = new Rng(mixSeed(world.seed, hashStr(p.id)));
    const cx = (p.x + p.w / 2) * TM;
    const cz = (p.y + p.h / 2) * TM;
    switch (p.kind) {
      case 'car': {
        const horizontal = p.w > p.h;
        const rot = (horizontal ? 0 : Math.PI / 2) + (pr.chance(0.5) ? Math.PI : 0) + pr.float(-0.07, 0.07);
        // Photo-scanned car under a dusty cover: cars here have been parked for weeks.
        if (PS.add('covered_car', cx, cz, -rot + Math.PI / 2)) break;
        const col = CAR[p.variant % CAR.length].clone().lerp(C('#6b675e'), pr.float(0.05, 0.3));
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const L = (lx: number, lz: number): [number, number] => [cx + lx * c - lz * s, cz + lx * s + lz * c];
        const at2 = (lx: number, lz: number) => L(lx, lz);
        // Wheels.
        for (const [wx, wz] of [[1.25, 0.78], [1.25, -0.78], [-1.3, 0.78], [-1.3, -0.78]]) {
          const [px, pz] = at2(wx, wz);
          PG.box(px, 0, pz, 0.68, 0.62, 0.24, { rot, color: tire });
        }
        const [bx, bz] = at2(0, 0);
        PG.box(bx, 0.28, bz, 4.25, 0.62, 1.78, { rot, color: col });
        const [kx, kz] = at2(-0.25, 0);
        PG.box(kx, 0.9, kz, 2.2, 0.52, 1.6, { rot, color: glass });
        PG.box(kx, 1.42, kz, 1.9, 0.06, 1.5, { rot, color: shade(col, 1.08) });
        // Lights.
        for (const lz of [0.6, -0.6]) {
          const [hx, hz] = at2(2.12, lz);
          PG.box(hx, 0.6, hz, 0.06, 0.16, 0.36, { rot, color: C('#8f8b7c') });
          const [rx, rz] = at2(-2.12, lz);
          PG.box(rx, 0.62, rz, 0.06, 0.14, 0.36, { rot, color: C('#4a1612') });
        }
        // Some doors left open, a lot of dust.
        if (pr.chance(0.3)) {
          const [dx, dz] = at2(0.4, 0.95 + 0.45);
          PG.box(dx, 0.35, dz, 1.0, 0.85, 0.06, { rot: rot + 1.0, color: col });
        }
        break;
      }
      case 'dumpster': {
        const rot = pr.float(-0.2, 0.2);
        PG.box(cx, 0.1, cz, 1.8, 1.05, 1.1, { rot, color: C('#2b3a2f') });
        PG.box(cx, 1.15, cz - 0.05, 1.85, 0.07, 1.15, { rot: rot + pr.float(-0.05, 0.05), color: C('#222c25') });
        for (const dx of [-0.7, 0.7]) PG.box(cx + dx * Math.cos(rot), 0, cz + dx * Math.sin(rot), 0.15, 0.12, 1.0, { rot, color: dark });
        // Spilled bags.
        for (let k = 0; k < pr.int(1, 4); k++)
          if (!PS.add('trashbag', cx + pr.float(-1.1, 1.1), cz + pr.float(0.7, 1.2), pr.float(0, 6.28), pr.float(0.8, 1.1)))
            PG.box(cx + pr.float(-1.2, 1.2), 0, cz + pr.float(0.6, 1.2), 0.5, 0.35, 0.45, { rot: pr.float(0, 3), color: C('#15171a') });
        break;
      }
      case 'crate': {
        const key = (['wooden_crate_02', 'old_military_crate', 'cardboard_box_01'] as const)[p.variant % 3];
        if (PS.add(key, cx, cz, pr.float(-0.4, 0.4), key === 'old_military_crate' ? 0.8 : key === 'cardboard_box_01' ? 1.6 : 1.3)) {
          if (key !== 'old_military_crate' && pr.chance(0.5)) PS.add('cardboard_box_01', cx + 0.1, cz - 0.05, pr.float(0, 3), 1.2, key === 'wooden_crate_02' ? 1.1 : 0.55);
          break;
        }
        const col = [C('#5c4a33'), C('#4d4434'), C('#3b4650')][p.variant];
        PG.box(cx, 0, cz, 1.2, 1.1, 1.2, { rot: pr.float(-0.3, 0.3), color: col });
        if (pr.chance(0.5)) PG.box(cx + 0.1, 1.1, cz - 0.05, 0.9, 0.8, 0.9, { rot: pr.float(-0.4, 0.4), color: shade(col, 0.85) });
        break;
      }
      case 'barrier': {
        // Concrete jersey barrier.
        if (PS.add('concrete_road_barrier', cx, cz, Math.PI / 2 + pr.float(-0.08, 0.08))) break;
        PG.box(cx, 0, cz, 1.2, 0.85, 1.9, { color: C('#7c7b75') });
        PG.box(cx, 0.85, cz, 0.6, 0.12, 1.9, { color: C('#86857f') });
        break;
      }
      case 'floodlight': {
        PG.box(cx, 0, cz, 0.18, 6.5, 0.18, { color: C('#55575a') });
        PG.box(cx - 0.35, 6.3, cz, 0.6, 0.35, 0.5, { color: C('#3a3c3e') });
        floodlights.push({ pos: new THREE.Vector3(cx - 0.4, 6.4, cz), target: new THREE.Vector3(cx - 12, 0, cz) });
        break;
      }
    }
  }

  // Checkpoint dressing outside the fence: an army truck and a tent.
  {
    const ys = world.floodlights.map((f) => f.y);
    const cz = ((Math.min(...ys) + Math.max(...ys)) / 2) * TM;
    const tx0 = W + 6;
    const olive = C('#3b4130');
    PG.box(tx0 + 2, 0.5, cz - 4, 7.5, 1.0, 2.4, { color: shade(olive, 0.8) });
    PG.box(tx0 + 0, 1.5, cz - 4, 4.6, 2.2, 2.4, { color: olive });
    PG.box(tx0 + 4.4, 1.5, cz - 4, 2.0, 1.5, 2.3, { color: shade(olive, 1.1) });
    for (const [wx, wz] of [[-1.5, -1.25], [-1.5, 1.25], [1.4, -1.25], [1.4, 1.25], [4.6, -1.25], [4.6, 1.25]])
      PG.box(tx0 + 2 + wx, 0, cz - 4 + wz, 1.0, 1.0, 0.35, { color: tire });
    PG.box(tx0 + 3, 0, cz + 5, 5, 2.4, 4, { color: C('#4a4a3c') });
  }

  // Dead street lamps along sidewalks: the grid is down.
  for (let y = 2; y < world.h - 2; y += 1) {
    for (let x = 2; x < world.w - 2; x += 1) {
      if (at(x, y) !== T.SIDEWALK || world.blocked[y * world.w + x]) continue;
      if ((x * 7 + y * 13) % 11 !== 0) continue;
      const lx = (x + 0.5) * TM;
      const lz = (y + 0.5) * TM;
      // Arm points toward the road.
      let dx = 0;
      let dz = 0;
      if (at(x + 1, y) === T.ROAD) dx = 1;
      else if (at(x - 1, y) === T.ROAD) dx = -1;
      else if (at(x, y + 1) === T.ROAD) dz = 1;
      else if (at(x, y - 1) === T.ROAD) dz = -1;
      if (PS.add('street_lamp_01', lx, lz, Math.atan2(dx, dz), 1, SW)) continue;
      PG.cylinder(lx, SW, lz, 0.07, 5.6, 6, C('#4b4d4f'));
      PG.box(lx + dx * 0.6, 5.6, lz + dz * 0.6, dx ? 1.3 : 0.1, 0.1, dz ? 1.3 : 0.1, { color: C('#4b4d4f') });
      PG.box(lx + dx * 1.2, 5.45, lz + dz * 1.2, 0.5, 0.15, 0.3, { rot: dz ? Math.PI / 2 : 0, color: C('#2d2f30') });
    }
  }

  // ---------------------------------------------------------------- clutter
  // Things people left behind, scattered with a per-world seed.
  {
    const cr = new Rng(mixSeed(world.seed, 0xc1077e));
    const sx = world.start.x;
    const sy = world.start.y;
    for (let y = 1; y < world.h - 1; y++) {
      for (let x = 1; x < world.w - 1; x++) {
        const i = y * world.w + x;
        if (world.blocked[i] || world.owner[i] !== OWNER_NONE) continue;
        if (Math.abs(x - sx) < 2 && Math.abs(y - sy) < 2) continue;
        const tt = at(x, y);
        const r = cr.next();
        const px = (x + cr.float(0.2, 0.8)) * TM;
        const pz = (y + cr.float(0.2, 0.8)) * TM;
        const rot = cr.float(0, Math.PI * 2);
        if (tt === T.SIDEWALK) {
          if (r < 0.012) PS.add('trashbag', px, pz, rot, cr.float(0.8, 1.1), SW);
          else if (r < 0.018) PS.add('cardboard_box_01', px, pz, rot, 1.4, SW);
          else if (r < 0.022) PS.add('old_tyre', px, pz, rot, 1, SW, Math.PI / 2);
          else if (r < 0.026) PS.add('utility_box_01', px, pz, rot, 1, SW);
        } else if (tt === T.CONCRETE) {
          if (r < 0.02) PS.add('Barrel_01', px, pz, rot, 1);
          else if (r < 0.03) PS.add('propane_tank', px, pz, rot, 1);
          else if (r < 0.04) PS.add('metal_jerrycan', px, pz, rot, 1);
          else if (r < 0.055) PS.add('old_tyre', px, pz, rot, 1, 0, Math.PI / 2);
          else if (r < 0.065) PS.add('wooden_crate_02', px, pz, rot, 1.2);
        } else if (tt === T.GRASS) {
          if (r < 0.01) PS.add('tree_stump_01', px, pz, rot, cr.float(0.7, 1));
          else if (r < 0.014) PS.add('old_tyre', px, pz, rot, 1, 0, Math.PI / 2);
          // Benches face the park paths.
          else if (r < 0.06) {
            const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (const [ddx, ddy] of dirs) {
              if (at(x + ddx, y + ddy) !== T.DIRT) continue;
              PS.add('painted_wooden_bench', (x + 0.5 + ddx * 0.3) * TM, (y + 0.5 + ddy * 0.3) * TM, Math.atan2(ddx, ddy));
              break;
            }
          }
        }
      }
    }
    // Supplies stacked at the checkpoint.
    const ys = world.floodlights.map((f) => f.y);
    const ccz = ((Math.min(...ys) + Math.max(...ys)) / 2) * TM;
    PS.add('old_military_crate', W + 9, ccz + 1.5, 0.2, 1);
    PS.add('old_military_crate', W + 9.3, ccz + 1.5, 0.1, 1, 0.5);
    PS.add('medical_box', W + 9.2, ccz + 1.4, 0.4, 1.4, 1.0);
    for (let k = 0; k < 4; k++) PS.add('Barrel_01', W + 4 + k * 0.7, ccz - 7.5, k, 1);
  }

  // ---------------------------------------------------------------- fence
  {
    const fg = G(M.fence);
    const posts = G(M.props);
    const y0 = 0;
    const hgt = 2.6;
    const f0 = TM * 0.5;
    const fx1 = W - TM * 0.5;
    const fz1 = H - TM * 0.5;
    const run = (ax: number, az: number, bx: number, bz: number) => {
      fg.wall(ax, az, bx, bz, y0, hgt, 2, 2);
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.ceil(len / 3);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        posts.cylinder(ax + (bx - ax) * t, 0, az + (bz - az) * t, 0.05, hgt + 0.35, 6, C('#6a6b66'));
      }
      // Barbed wire strands.
      for (const yy of [hgt + 0.12, hgt + 0.3]) {
        const cx = (ax + bx) / 2;
        const cz = (az + bz) / 2;
        posts.box(cx, yy, cz, Math.abs(bx - ax) + 0.02, 0.02, Math.abs(bz - az) + 0.02, { color: C('#5d5e5a') });
      }
    };
    run(f0, f0, fx1, f0);
    run(fx1, f0, fx1, fz1);
    run(fx1, fz1, f0, fz1);
    run(f0, fz1, f0, f0);
  }

  // ---------------------------------------------------------------- meshes
  const ground = new Set<THREE.Material>([M.grass, M.dirt, M.road, M.pavers, M.mud, M.paint, M.concrete, water]);
  for (const [mat] of geos) if (!ground.has(mat)) addCutaway(mat);
  for (const [mat, geo] of geos) {
    if (geo.empty) continue;
    const mesh = new THREE.Mesh(geo.build(), mat);
    mesh.receiveShadow = true;
    mesh.castShadow = mat !== water && mat !== M.paint && mat !== M.grass && mat !== M.dirt && mat !== M.road && mat !== M.mud && mat !== M.pavers && mat !== M.concrete;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
    if (mat !== water && mat !== M.paint && mat !== litWindows && mat !== M.fence) pickables.push(mesh);
  }

  for (const im of PS.build()) {
    group.add(im);
    pickables.push(im);
  }

  // ---------------------------------------------------------------- trees (instanced)
  const trees = world.props.filter((p) => p.kind === 'tree');
  group.add(...buildTrees(trees, world, tx, rng));

  return {
    group, pickables, litWindows, signs, water,
    smokeSources: [...smokeSources], fireSource: fireSource.clone(), floodlights: [...floodlights],
    bounds: { w: W, h: H },
  };
}

// Hoisted mutable outputs used inside buildBuilding/buildProp.
const smokeSources: THREE.Vector3[] = [];
const fireSource = new THREE.Vector3();
const floodlights: { pos: THREE.Vector3; target: THREE.Vector3 }[] = [];

export function resetBuildOutputs(): void {
  smokeSources.length = 0;
  floodlights.length = 0;
  fireSource.set(0, 0, 0);
}

function buildTrees(trees: Prop[], world: World, tx: TextureSet, rng: Rng): THREE.Object3D[] {
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.2, 3.2, 7, 1);
  trunkGeo.translate(0, 1.6, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ map: tx.bark, roughness: 1 });
  const leafMat = new THREE.MeshStandardMaterial({ map: tx.leaves, roughness: 0.95, flatShading: false });
  addCutaway(trunkMat);
  addCutaway(leafMat);
  const crowns: THREE.BufferGeometry[] = [];
  for (let v = 0; v < 3; v++) {
    const parts: THREE.BufferGeometry[] = [];
    const n = 5 + v;
    for (let i = 0; i < n; i++) {
      const g = new THREE.IcosahedronGeometry(rng.float(0.9, 1.4), 2);
      const pos = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < pos.count; k++) {
        const f = 1 + rng.float(-0.1, 0.1);
        pos.setXYZ(k, pos.getX(k) * f, pos.getY(k) * f * 0.85, pos.getZ(k) * f);
      }
      const a = (i / n) * Math.PI * 2;
      const d = i === 0 ? 0 : rng.float(0.6, 1.1);
      g.translate(Math.cos(a) * d, 3.3 + rng.float(-0.3, 0.9), Math.sin(a) * d);
      parts.push(g.toNonIndexed());
    }
    const merged = mergeGeometries(parts)!;
    merged.computeVertexNormals();
    crowns.push(merged);
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const crownMeshes = crowns.map((g) => new THREE.InstancedMesh(g, leafMat, trees.length));
  const counts = [0, 0, 0];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const tint = new THREE.Color();
  const fx = (world.factory.x + world.factory.w / 2) * TM;
  const fz = (world.factory.y + world.factory.h / 2) * TM;
  trees.forEach((t, i) => {
    const tr = new Rng(mixSeed(world.seed, hashStr(t.id)));
    const x = (t.x + 0.5) * TM + tr.float(-0.3, 0.3);
    const z = (t.y + 0.5) * TM + tr.float(-0.3, 0.3);
    const sc = tr.float(0.8, 1.35);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tr.float(0, Math.PI * 2));
    s.set(sc, sc * tr.float(0.9, 1.15), sc);
    p.set(x, 0, z);
    m.compose(p, q, s);
    trunks.setMatrixAt(i, m);
    const nearPlant = Math.hypot(x - fx, z - fz) < 30;
    if (nearPlant && tr.chance(0.7)) return; // Dead, leafless trees near the plant.
    const v = tr.int(0, 2);
    crownMeshes[v].setMatrixAt(counts[v], m);
    tint.setHSL(0.22 + tr.float(-0.04, 0.03), tr.float(0.15, 0.35), tr.float(0.55, 0.8));
    if (nearPlant) tint.setHSL(0.12, 0.25, 0.45);
    crownMeshes[v].setColorAt(counts[v], tint);
    counts[v]++;
  });
  crownMeshes.forEach((cm, v) => {
    cm.count = counts[v];
    if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
  });
  for (const o of [trunks, ...crownMeshes]) {
    o.castShadow = true;
    o.receiveShadow = true;
    o.instanceMatrix.needsUpdate = true;
    o.computeBoundingSphere();
  }
  return [trunks, ...crownMeshes];
}
