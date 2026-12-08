/**
 * Loads the photo-scanned CC0 assets (Poly Haven textures, skies and props,
 * plus the character). Everything lives in public/res/ and ships with the game.
 * Any file that fails to load is skipped and the procedural fallback is used.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

const BASE = 'res/';

export const PBR_KEYS = [
  'asphalt', 'pavers', 'grass', 'dirt', 'concrete', 'plasterA', 'plasterB', 'plasterC',
  'brick', 'factory', 'roofClay', 'roofSlate', 'roofFlat', 'metal',
] as const;
export type PbrKey = (typeof PBR_KEYS)[number];

export const PROP_KEYS = [
  'Barrel_01', 'cardboard_box_01', 'wooden_crate_02', 'concrete_road_barrier', 'trashbag',
  'old_tyre', 'metal_jerrycan', 'street_lamp_01', 'stone_fire_pit', 'covered_car',
  'propane_tank', 'wooden_axe', 'painted_wooden_bench', 'utility_box_01', 'medical_box',
  'tree_stump_01', 'old_military_crate',
] as const;
export type PropKey = (typeof PROP_KEYS)[number];

/**
 * Our own Mixamo export, once it is committed under public/res/mixamo/.
 * Set to a file list to switch the character over; null keeps the temporary one.
 */
export const MIXAMO: null | {
  character: string;
  clips: Partial<Record<'idle' | 'walk' | 'run' | 'search' | 'rest', string>>;
} = null;

export interface PbrSet {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  /** Raw images, for compositing facades on canvas. */
  diffImg: HTMLImageElement;
  norImg?: HTMLImageElement;
}

export interface CharacterAsset {
  scene: THREE.Object3D;
  clips: Record<string, THREE.AnimationClip>;
  /** Mixamo exports are in centimeters. */
  scale: number;
}

export interface Assets {
  pbr: Partial<Record<PbrKey, PbrSet>>;
  sky: { day?: THREE.Texture; night?: THREE.Texture };
  props: Partial<Record<PropKey, THREE.Object3D>>;
  character?: CharacterAsset;
}

let maxAniso = 4;
export function setAssetAnisotropy(n: number): void {
  maxAniso = Math.min(8, n);
}

function loadImage(url: string, manager: THREE.LoadingManager): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    new THREE.ImageLoader(manager).load(url, (img) => resolve(img), undefined, () => resolve(undefined));
  });
}

function texFrom(img: HTMLImageElement, srgb: boolean): THREE.Texture {
  const t = new THREE.Texture(img);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

async function loadPbr(key: PbrKey, manager: THREE.LoadingManager): Promise<PbrSet | undefined> {
  const [d, n, r] = await Promise.all([
    loadImage(`${BASE}tex/${key}_diff.jpg`, manager),
    loadImage(`${BASE}tex/${key}_nor.jpg`, manager),
    loadImage(`${BASE}tex/${key}_rough.jpg`, manager),
  ]);
  if (!d) return undefined;
  return {
    map: texFrom(d, true),
    normalMap: n ? texFrom(n, false) : undefined,
    roughnessMap: r ? texFrom(r, false) : undefined,
    diffImg: d,
    norImg: n,
  };
}

async function loadSky(name: string, manager: THREE.LoadingManager): Promise<THREE.Texture | undefined> {
  const img = await loadImage(`${BASE}sky/${name}.jpg`, manager);
  if (!img) return undefined;
  const t = new THREE.Texture(img);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function loadGltf(url: string, manager: THREE.LoadingManager): Promise<GLTF | undefined> {
  return new Promise((resolve) => {
    new GLTFLoader(manager).load(url, (g) => resolve(g), undefined, () => resolve(undefined));
  });
}

function loadFbx(url: string, manager: THREE.LoadingManager): Promise<THREE.Group | undefined> {
  return new Promise((resolve) => {
    new FBXLoader(manager).load(url, (g) => resolve(g), undefined, () => resolve(undefined));
  });
}

async function loadProp(key: PropKey, manager: THREE.LoadingManager): Promise<THREE.Object3D | undefined> {
  const g = await loadGltf(`${BASE}props/${key}/${key}.gltf`, manager);
  if (!g) return undefined;
  g.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t) t.anisotropy = maxAniso;
          m.envMapIntensity = 0.8;
        }
      }
    }
  });
  g.scene.updateMatrixWorld(true);
  return g.scene;
}

async function loadCharacter(manager: THREE.LoadingManager): Promise<CharacterAsset | undefined> {
  if (MIXAMO) {
    const m = MIXAMO;
    const base = await loadFbx(`${BASE}mixamo/${m.character}`, manager);
    if (base) {
      const clips: Record<string, THREE.AnimationClip> = {};
      await Promise.all(
        Object.entries(m.clips).map(async ([name, file]) => {
          const f = await loadFbx(`${BASE}mixamo/${file}`, manager);
          if (f?.animations[0]) clips[name] = f.animations[0];
        }),
      );
      return { scene: base, clips, scale: 0.01 };
    }
  }
  const g = await loadGltf(`${BASE}character/xbot.glb`, manager);
  if (!g) return undefined;
  const clips: Record<string, THREE.AnimationClip> = {};
  for (const c of g.animations) clips[c.name] = c;
  return { scene: g.scene, clips, scale: 1 };
}

/** Loads everything in parallel; onProgress gets 0..1. Never rejects. */
export async function loadAssets(onProgress: (f: number) => void): Promise<Assets> {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress(total ? loaded / total : 0);
  const pbr: Assets['pbr'] = {};
  const props: Assets['props'] = {};
  const sky: Assets['sky'] = {};
  let character: CharacterAsset | undefined;
  await Promise.all([
    ...PBR_KEYS.map(async (k) => {
      const s = await loadPbr(k, manager);
      if (s) pbr[k] = s;
    }),
    ...PROP_KEYS.map(async (k) => {
      const p = await loadProp(k, manager);
      if (p) props[k] = p;
    }),
    loadSky('day', manager).then((t) => (sky.day = t)),
    loadSky('night', manager).then((t) => (sky.night = t)),
    loadCharacter(manager).then((c) => (character = c)),
  ]);
  return { pbr, sky, props, character };
}
