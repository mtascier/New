/**
 * Textures painted on canvas at startup. Where a photo-scanned CC0 texture
 * was loaded (see assets.ts) facades are composited on top of it, so walls
 * are real plaster and brick with painted-in windows, doors and grime.
 */
import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { PbrKey, PbrSet } from './assets';

type Ctx = CanvasRenderingContext2D;

function cv(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

let maxAniso = 4;
export function setMaxAnisotropy(n: number): void {
  maxAniso = Math.min(8, n);
}

function tex(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Per-pixel value noise, added to existing pixels. */
function noise(g: Ctx, w: number, h: number, amount: number, rng: Rng, mono = true) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rng.next() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += mono ? n : (rng.next() - 0.5) * amount;
    d[i + 2] += mono ? n : (rng.next() - 0.5) * amount;
  }
  g.putImageData(img, 0, 0);
}

/** Soft cloudy blotches — the main ingredient of "not clean CG" surfaces. */
function blotches(g: Ctx, w: number, h: number, count: number, rng: Rng, colors: string[], rMin: number, rMax: number) {
  for (let i = 0; i < count; i++) {
    const x = rng.float(0, w);
    const y = rng.float(0, h);
    const r = rng.float(rMin, rMax);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const col = rng.pick(colors);
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    // Draw wrapped so the texture tiles seamlessly.
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h) continue;
      g.save();
      g.translate(ox, oy);
      g.fillRect(x - r, y - r, r * 2, r * 2);
      g.restore();
    }
  }
}

export interface TextureSet {
  asphalt: THREE.Texture;
  pavers: THREE.Texture;
  grass: THREE.Texture;
  dirt: THREE.Texture;
  concrete: THREE.Texture;
  mud: THREE.Texture;
  paint: THREE.Texture;
  roofClay: THREE.Texture;
  roofSlate: THREE.Texture;
  roofFlat: THREE.Texture;
  metal: THREE.Texture;
  fence: THREE.Texture;
  facades: Record<FacadeStyle, Facade>;
  door: THREE.Texture;
  soft: THREE.Texture;
  smoke: THREE.Texture;
  flame: THREE.Texture;
  bark: THREE.Texture;
  leaves: THREE.Texture;
  waterNormal: THREE.Texture;
}

export interface Facade {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
}

export type FacadeStyle =
  | 'plasterA' | 'plasterB' | 'plasterC' | 'brick' | 'shop' | 'pharmacy' | 'clinic' | 'garage' | 'factory';

/** Photo used under each facade style, and how many meters one tile of it covers. */
const FACADE_PHOTO: Record<FacadeStyle, [PbrKey, number]> = {
  plasterA: ['plasterA', 2.5],
  plasterB: ['plasterB', 3],
  plasterC: ['plasterC', 2.5],
  brick: ['brick', 1.1],
  shop: ['plasterA', 2.5],
  pharmacy: ['plasterC', 2.5],
  clinic: ['plasterC', 2.5],
  garage: ['metal', 2],
  factory: ['factory', 1.1],
};

type Photos = Partial<Record<PbrKey, PbrSet>>;

export function makeTextures(seed: number, photos: Photos = {}): TextureSet {
  const rng = new Rng(seed ^ 0x7e57);
  const F = (style: FacadeStyle, kind: string, base: string) => {
    const [key, size] = FACADE_PHOTO[style];
    const ph = photos[key];
    return facade(rng, kind, base, ph ? { diff: ph.diffImg, nor: ph.norImg, size } : undefined);
  };
  return {
    asphalt: asphalt(rng),
    pavers: pavers(rng),
    grass: grass(rng),
    dirt: dirt(rng),
    concrete: concrete(rng),
    mud: mud(rng),
    paint: paint(rng),
    roofClay: roofTiles(rng, '#5e3a2e', '#4a2d24'),
    roofSlate: roofTiles(rng, '#3a3e42', '#2c3033'),
    roofFlat: roofFlat(rng),
    metal: corrugated(rng, '#5a5e60'),
    fence: chainLink(),
    facades: {
      plasterA: F('plasterA', 'plaster', '#8b847a'),
      plasterB: F('plasterB', 'plaster', '#717872'),
      plasterC: F('plasterC', 'plaster', '#968873'),
      brick: F('brick', 'brick', '#6b4034'),
      shop: F('shop', 'shop', '#6e6a64'),
      pharmacy: F('pharmacy', 'pharmacy', '#7d817c'),
      clinic: F('clinic', 'clinic', '#9a9b96'),
      garage: F('garage', 'garage', '#5d6163'),
      factory: F('factory', 'factory', '#4b4f51'),
    },
    door: door(rng),
    soft: soft(),
    smoke: smoke(rng),
    flame: flame(),
    bark: bark(rng),
    leaves: leaves(rng),
    waterNormal: waterNormal(rng),
  };
}

function asphalt(rng: Rng): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = '#2a2b2d';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 60, rng, ['rgba(60,60,60,0.25)', 'rgba(10,10,10,0.3)', 'rgba(45,42,38,0.25)'], 30, 120);
  // Aggregate.
  for (let i = 0; i < 9000; i++) {
    const v = rng.int(40, 95);
    g.fillStyle = `rgba(${v},${v},${v - 4},${rng.float(0.3, 0.8)})`;
    g.fillRect(rng.float(0, S), rng.float(0, S), rng.float(0.8, 2.2), rng.float(0.8, 2.2));
  }
  // Cracks.
  g.strokeStyle = 'rgba(8,8,8,0.7)';
  for (let k = 0; k < 14; k++) {
    g.lineWidth = rng.float(0.8, 2);
    g.beginPath();
    let x = rng.float(0, S);
    let y = rng.float(0, S);
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += rng.float(-14, 14);
      y += rng.float(-14, 14);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Oil stains / patches.
  blotches(g, S, S, 10, rng, ['rgba(5,5,5,0.45)', 'rgba(20,18,15,0.4)'], 15, 50);
  noise(g, S, S, 18, rng);
  return tex(c);
}

function pavers(rng: Rng): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = '#5c5d5b';
  g.fillRect(0, 0, S, S);
  const n = 2;
  const cell = S / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = rng.int(-10, 10);
    g.fillStyle = `rgb(${88 + v},${89 + v},${86 + v})`;
    g.fillRect(x * cell + 3, y * cell + 3, cell - 6, cell - 6);
  }
  blotches(g, S, S, 50, rng, ['rgba(30,30,28,0.25)', 'rgba(110,108,100,0.18)', 'rgba(50,55,40,0.2)'], 20, 90);
  g.strokeStyle = 'rgba(25,25,25,0.9)';
  g.lineWidth = 5;
  for (let i = 0; i <= n; i++) {
    g.beginPath();
    g.moveTo(i * cell, 0);
    g.lineTo(i * cell, S);
    g.moveTo(0, i * cell);
    g.lineTo(S, i * cell);
    g.stroke();
  }
  // Weeds in joints.
  for (let i = 0; i < 70; i++) {
    const onX = rng.chance(0.5);
    const k = rng.int(0, n) * cell;
    const p = rng.float(0, S);
    g.fillStyle = `rgba(${rng.int(40, 60)},${rng.int(60, 80)},${rng.int(30, 40)},0.8)`;
    g.fillRect(onX ? k - 3 : p, onX ? p : k - 3, rng.float(2, 6), rng.float(2, 6));
  }
  noise(g, S, S, 20, rng);
  return tex(c);
}

function grass(rng: Rng): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = '#323b29';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 90, rng, ['rgba(70,80,45,0.35)', 'rgba(25,30,20,0.4)', 'rgba(85,78,55,0.3)'], 20, 90);
  for (let i = 0; i < 26000; i++) {
    const x = rng.float(0, S);
    const y = rng.float(0, S);
    const l = rng.float(2, 6);
    const a = rng.float(-0.6, 0.6) - Math.PI / 2;
    g.strokeStyle = `rgba(${rng.int(35, 95)},${rng.int(50, 100)},${rng.int(25, 50)},${rng.float(0.35, 0.8)})`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  noise(g, S, S, 16, rng, false);
  return tex(c);
}

function dirt(rng: Rng): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = '#4b4235';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 80, rng, ['rgba(90,78,60,0.35)', 'rgba(35,30,24,0.4)', 'rgba(60,60,45,0.3)'], 15, 80);
  for (let i = 0; i < 5000; i++) {
    const v = rng.int(50, 120);
    g.fillStyle = `rgba(${v},${v - 8},${v - 20},0.6)`;
    g.beginPath();
    g.arc(rng.float(0, S), rng.float(0, S), rng.float(0.5, 2.5), 0, Math.PI * 2);
    g.fill();
  }
  noise(g, S, S, 22, rng);
  return tex(c);
}

function mud(rng: Rng): THREE.Texture {
  const S = 256;
  const [c, g] = cv(S, S);
  g.fillStyle = '#2b2620';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 40, rng, ['rgba(60,52,40,0.4)', 'rgba(15,12,10,0.5)'], 10, 50);
  noise(g, S, S, 20, rng);
  return tex(c);
}

function concrete(rng: Rng): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = '#4e4f4c';
  g.fillRect(0, 0, S, S);
  blotches(g, S, S, 70, rng, ['rgba(80,80,76,0.3)', 'rgba(25,25,22,0.35)', 'rgba(70,75,40,0.18)'], 25, 120);
  g.strokeStyle = 'rgba(20,20,20,0.6)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, S - 2, S - 2);
  g.beginPath();
  g.moveTo(S / 2, 0);
  g.lineTo(S / 2, S);
  g.stroke();
  noise(g, S, S, 22, rng);
  return tex(c);
}

function paint(rng: Rng): THREE.Texture {
  const W = 64;
  const H = 256;
  const [c, g] = cv(W, H);
  g.fillStyle = '#c9c1a0';
  g.fillRect(0, 0, W, H);
  // Wear: punch holes in alpha via dark spots (used as alphaMap too).
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(0,0,0,${rng.float(0.3, 1)})`;
    g.beginPath();
    g.arc(rng.float(0, W), rng.float(0, H), rng.float(1, 4), 0, Math.PI * 2);
    g.fill();
  }
  return tex(c, false);
}

function roofTiles(rng: Rng, base: string, dark: string): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const rows = 16;
  const rh = S / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 16;
    for (let x = -32; x < S; x += 32) {
      const v = rng.int(-14, 14);
      g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 220})` : `rgba(0,0,0,${-v / 120})`;
      g.fillRect(x + off + 1, r * rh + 1, 30, rh - 2);
    }
    const grad = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
    grad.addColorStop(0, 'rgba(255,255,255,0.05)');
    grad.addColorStop(0.85, 'rgba(0,0,0,0)');
    grad.addColorStop(1, dark);
    g.fillStyle = grad;
    g.fillRect(0, r * rh, S, rh);
  }
  blotches(g, S, S, 14, rng, ['rgba(40,45,30,0.2)', 'rgba(0,0,0,0.16)', 'rgba(120,120,110,0.1)'], 30, 110);
  noise(g, S, S, 16, rng);
  return tex(c);
}

function roofFlat(rng: Rng): THREE.Texture {
  const S = 512;
  const [c, g] = cv(S, S);
  g.fillStyle = '#3e3f3e';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 20000; i++) {
    const v = rng.int(35, 110);
    g.fillStyle = `rgba(${v},${v},${v},0.7)`;
    g.fillRect(rng.float(0, S), rng.float(0, S), rng.float(1, 3), rng.float(1, 3));
  }
  blotches(g, S, S, 30, rng, ['rgba(0,0,0,0.35)', 'rgba(30,35,30,0.3)'], 30, 110);
  noise(g, S, S, 12, rng);
  return tex(c);
}

function corrugated(rng: Rng, base: string): THREE.Texture {
  const S = 256;
  const [c, g] = cv(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 8) {
    const grad = g.createLinearGradient(x, 0, x + 8, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.35)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = grad;
    g.fillRect(x, 0, 8, S);
  }
  blotches(g, S, S, 25, rng, ['rgba(110,60,30,0.35)', 'rgba(0,0,0,0.3)'], 10, 60);
  noise(g, S, S, 14, rng);
  return tex(c);
}

function chainLink(): THREE.Texture {
  const S = 128;
  const [c, g] = cv(S, S);
  g.clearRect(0, 0, S, S);
  g.strokeStyle = 'rgba(160,160,150,1)';
  g.lineWidth = 2;
  const step = 16;
  for (let i = -S; i < S * 2; i += step) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + S, S);
    g.moveTo(i, S);
    g.lineTo(i + S, 0);
    g.stroke();
  }
  return tex(c);
}

/** Facade texture: 8 m wide x 3 m tall (one floor, four window bays). */
interface FacadePhoto {
  diff: HTMLImageElement;
  nor?: HTMLImageElement;
  /** Meters covered by one tile of the photo. */
  size: number;
}

/** Fills the canvas with an image tiled at the given pixel size. */
function tile(g: Ctx, img: CanvasImageSource, tilePx: number, W: number, H: number, ox = 0) {
  for (let x = -ox; x < W; x += tilePx) for (let y = H - tilePx; y > -tilePx; y -= tilePx) g.drawImage(img, x, y, tilePx, tilePx);
}

function facade(rng: Rng, kind: string, base: string, photo?: FacadePhoto): Facade {
  const W = 1024;
  const H = 384;
  const px = W / 8; // pixels per meter
  const [c, g] = cv(W, H);
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  /** Openings (windows, doors) that get a flat normal. */
  const holes: [number, number, number, number][] = [];
  const tilePx = photo ? Math.round(photo.size * px) : 0;
  const tileOff = photo ? rng.float(0, tilePx) : 0;

  if (photo) {
    tile(g, photo.diff, tilePx, W, H, tileOff);
    // Slight per-building tint so a street isn't one wall repeated.
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = `hsl(${rng.int(20, 50)}, ${rng.int(5, 20)}%, ${rng.int(78, 96)}%)`;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
    blotches(g, W, H, 24, rng, ['rgba(0,0,0,0.10)', 'rgba(40,45,30,0.08)'], 30, 140);
  } else if (kind === 'brick') {
    const bh = 0.075 * px;
    const bw = 0.23 * px;
    for (let y = 0, r = 0; y < H; y += bh, r++) {
      for (let x = -(r % 2) * bw / 2; x < W; x += bw) {
        const v = rng.int(-18, 18);
        g.fillStyle = `rgb(${107 + v},${64 + v * 0.6},${52 + v * 0.5})`;
        g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    }
  } else if (kind === 'garage' || kind === 'factory') {
    for (let x = 0; x < W; x += 10) {
      const grad = g.createLinearGradient(x, 0, x + 10, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0.3)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.1)');
      grad.addColorStop(1, 'rgba(0,0,0,0.3)');
      g.fillStyle = grad;
      g.fillRect(x, 0, 10, H);
    }
  } else {
    blotches(g, W, H, 60, rng, ['rgba(255,255,255,0.08)', 'rgba(0,0,0,0.12)', 'rgba(60,70,40,0.1)'], 20, 120);
  }

  const windowAt = (cx: number, variant: number, wM = 1.1, hM = 1.4, sillM = 0.95) => {
    const ww = wM * px;
    const wh = hM * px;
    const x = cx - ww / 2;
    const y = H - (sillM + hM) * px;
    holes.push([x - 4, y - 4, ww + 8, wh + 8]);
    // Recess shadow & frame.
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(x - 6, y - 6, ww + 12, wh + 14);
    g.fillStyle = '#d0ccc2';
    g.fillRect(x - 4, y - 4, ww + 8, wh + 8);
    if (variant === 1) {
      // Boarded up.
      g.fillStyle = '#1a1612';
      g.fillRect(x, y, ww, wh);
      for (let k = 0; k < 4; k++) {
        const v = rng.int(-15, 15);
        g.fillStyle = `rgb(${110 + v},${88 + v},${60 + v})`;
        g.save();
        g.translate(x + ww / 2, y + (k + 0.6) * (wh / 4.2));
        g.rotate(rng.float(-0.12, 0.12));
        g.fillRect(-ww * 0.6, -9, ww * 1.2, 18);
        g.restore();
      }
    } else {
      const grad = g.createLinearGradient(x, y, x + ww, y + wh);
      grad.addColorStop(0, '#2a3238');
      grad.addColorStop(0.5, '#151a1e');
      grad.addColorStop(1, '#22292e');
      g.fillStyle = grad;
      g.fillRect(x, y, ww, wh);
      if (variant === 2) {
        // Broken pane.
        g.strokeStyle = 'rgba(200,210,215,0.5)';
        g.lineWidth = 1.5;
        const bx = x + ww * rng.float(0.3, 0.7);
        const by = y + wh * rng.float(0.3, 0.7);
        for (let k = 0; k < 7; k++) {
          const a = rng.float(0, Math.PI * 2);
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(a) * ww * 0.6, by + Math.sin(a) * wh * 0.6);
          g.stroke();
        }
        g.fillStyle = '#07090a';
        g.beginPath();
        g.moveTo(bx - 10, by - 14);
        g.lineTo(bx + 16, by - 4);
        g.lineTo(bx + 4, by + 18);
        g.lineTo(bx - 14, by + 6);
        g.fill();
      } else if (variant === 3) {
        // Curtain.
        g.fillStyle = 'rgba(120,105,85,0.75)';
        g.fillRect(x, y, ww * 0.35, wh);
        g.fillRect(x + ww * 0.7, y, ww * 0.3, wh);
      }
      // Mullion.
      g.fillStyle = '#c4c0b6';
      g.fillRect(x + ww / 2 - 3, y, 6, wh);
      g.fillRect(x, y + wh * 0.38, ww, 5);
    }
    // Sill + dirt streak below.
    g.fillStyle = '#b5b0a5';
    g.fillRect(x - 10, y + wh + 4, ww + 20, 9);
    const streak = g.createLinearGradient(0, y + wh + 13, 0, y + wh + 13 + 0.9 * px);
    streak.addColorStop(0, 'rgba(0,0,0,0.3)');
    streak.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = streak;
    g.fillRect(x - 6, y + wh + 13, ww + 12, 0.9 * px);
  };

  if (kind === 'plaster' || kind === 'brick' || kind === 'clinic') {
    for (let b = 0; b < 4; b++) {
      const r = rng.next();
      windowAt((b + 0.5) * 2 * px, r < 0.18 ? 1 : r < 0.3 ? 2 : r < 0.5 ? 3 : 0);
    }
  } else if (kind === 'shop' || kind === 'pharmacy') {
    // Storefront: wide glass + sign band.
    const y = H - 2.55 * px;
    g.fillStyle = kind === 'pharmacy' ? '#2f4a3c' : '#4a2f2a';
    g.fillRect(0, y - 0.38 * px, W, 0.32 * px);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(0, y - 0.38 * px, W, 3);
    for (let b = 0; b < 2; b++) {
      const x = b * 4 * px + 0.25 * px;
      const ww = 3.5 * px;
      const wh = 2.1 * px;
      holes.push([x - 6, y - 4, ww + 12, wh + 10]);
      g.fillStyle = '#1b1d1f';
      g.fillRect(x - 6, y - 4, ww + 12, wh + 10);
      const grad = g.createLinearGradient(x, y, x + ww, y + wh);
      grad.addColorStop(0, '#2b343a');
      grad.addColorStop(1, '#101416');
      g.fillStyle = grad;
      g.fillRect(x, y, ww, wh);
      if (rng.chance(0.5)) {
        // Shattered storefront, glass on the floor.
        g.fillStyle = '#050607';
        g.beginPath();
        g.moveTo(x + ww * 0.2, y + wh);
        g.lineTo(x + ww * 0.35, y + wh * 0.25);
        g.lineTo(x + ww * 0.6, y + wh * 0.4);
        g.lineTo(x + ww * 0.75, y + wh);
        g.fill();
      }
      // Shelves inside.
      g.fillStyle = 'rgba(70,60,50,0.35)';
      for (let k = 1; k < 4; k++) g.fillRect(x + 8, y + k * wh / 4, ww - 16, 4);
    }
  } else if (kind === 'garage') {
    const ww = 3 * px;
    const wh = 2.4 * px;
    for (let b = 0; b < 2; b++) {
      const x = b * 4 * px + 0.5 * px;
      const y = H - wh;
      holes.push([x, y, ww, wh]);
      g.fillStyle = '#3c3f41';
      g.fillRect(x, y, ww, wh);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let yy = y; yy < H; yy += 14) g.fillRect(x, yy, ww, 3);
      g.fillStyle = 'rgba(120,70,40,0.3)';
      g.fillRect(x, H - 30, ww, 30);
    }
  } else if (kind === 'factory') {
    for (let b = 0; b < 4; b++) {
      g.fillStyle = 'rgba(150,170,175,0.15)';
      g.fillRect((b * 2 + 0.3) * px, 0.25 * px, 1.4 * px, 0.5 * px);
    }
  }

  // Grime: darker at the base (rain splash), streaks from the top.
  const base2 = g.createLinearGradient(0, H - 0.6 * px, 0, H);
  base2.addColorStop(0, 'rgba(20,18,14,0)');
  base2.addColorStop(1, 'rgba(20,18,14,0.55)');
  g.fillStyle = base2;
  g.fillRect(0, H - 0.6 * px, W, 0.6 * px);
  for (let i = 0; i < 26; i++) {
    const x = rng.float(0, W);
    const len = rng.float(0.3, 1.8) * px;
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, 'rgba(15,15,12,0.35)');
    grad.addColorStop(1, 'rgba(15,15,12,0)');
    g.fillStyle = grad;
    g.fillRect(x, 0, rng.float(4, 20), len);
  }
  noise(g, W, H, photo ? 6 : 16, rng);
  const map = tex(c);
  if (!photo?.nor) return { map };

  const [nc, ng] = cv(W, H);
  tile(ng, photo.nor, tilePx, W, H, tileOff);
  ng.fillStyle = 'rgb(128,128,255)';
  for (const [x, y, w, h] of holes) ng.fillRect(x, y, w, h);
  return { map, normalMap: tex(nc, false) };
}

function door(rng: Rng): THREE.Texture {
  const W = 128;
  const H = 256;
  const [c, g] = cv(W, H);
  g.fillStyle = '#3a2b20';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 4;
  g.strokeRect(14, 14, W - 28, H * 0.42);
  g.strokeRect(14, H * 0.5, W - 28, H * 0.42);
  g.fillStyle = '#9a8a6a';
  g.fillRect(W - 26, H * 0.52, 8, 8);
  noise(g, W, H, 20, rng);
  return tex(c);
}

function soft(): THREE.Texture {
  const S = 64;
  const [c, g] = cv(S, S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return tex(c);
}

function smoke(rng: Rng): THREE.Texture {
  const S = 128;
  const [c, g] = cv(S, S);
  for (let i = 0; i < 26; i++) {
    const a = rng.float(0, Math.PI * 2);
    const d = rng.float(0, S * 0.22);
    const x = S / 2 + Math.cos(a) * d;
    const y = S / 2 + Math.sin(a) * d;
    const r = rng.float(S * 0.12, S * 0.3);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  return tex(c);
}

function flame(): THREE.Texture {
  const S = 64;
  const [c, g] = cv(S, S);
  const grad = g.createRadialGradient(S / 2, S * 0.6, 0, S / 2, S * 0.6, S / 2);
  grad.addColorStop(0, 'rgba(255,240,200,1)');
  grad.addColorStop(0.3, 'rgba(255,170,70,0.9)');
  grad.addColorStop(0.7, 'rgba(200,70,20,0.35)');
  grad.addColorStop(1, 'rgba(120,30,10,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  return tex(c);
}

function bark(rng: Rng): THREE.Texture {
  const S = 128;
  const [c, g] = cv(S, S);
  g.fillStyle = '#3a3128';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = `rgba(0,0,0,${rng.float(0.2, 0.5)})`;
    g.lineWidth = rng.float(1, 3);
    const x = rng.float(0, S);
    g.beginPath();
    g.moveTo(x, 0);
    g.bezierCurveTo(x + rng.float(-8, 8), S / 3, x + rng.float(-8, 8), (2 * S) / 3, x, S);
    g.stroke();
  }
  noise(g, S, S, 20, rng);
  return tex(c);
}

function leaves(rng: Rng): THREE.Texture {
  const S = 256;
  const [c, g] = cv(S, S);
  g.fillStyle = '#26301f';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = rng.int(-20, 25);
    g.fillStyle = `rgba(${45 + v},${60 + v},${32 + v * 0.6},0.9)`;
    g.beginPath();
    g.ellipse(rng.float(0, S), rng.float(0, S), rng.float(2, 5), rng.float(1, 3), rng.float(0, 3), 0, Math.PI * 2);
    g.fill();
  }
  noise(g, S, S, 18, rng, false);
  return tex(c);
}

/** Tileable ripple normal map from summed sine waves (no seams). */
function waterNormal(rng: Rng): THREE.Texture {
  const S = 256;
  const [c, g] = cv(S, S);
  const img = g.createImageData(S, S);
  const waves: [number, number, number, number][] = [];
  for (let i = 0; i < 9; i++) waves.push([rng.int(1, 6) * (rng.chance(0.5) ? 1 : -1), rng.int(1, 6), rng.float(0, 6.28), rng.float(0.3, 1)]);
  const h = (x: number, y: number) => {
    let v = 0;
    for (const [kx, ky, ph, a] of waves) v += a * Math.sin(((kx * x + ky * y) / S) * Math.PI * 2 + ph);
    return v;
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h(x + 1, y) - h(x - 1, y);
    const dy = h(x, y + 1) - h(x, y - 1);
    const nx = -dx * 0.6;
    const ny = -dy * 0.6;
    const l = Math.hypot(nx, ny, 1);
    const i = (y * S + x) * 4;
    img.data[i] = ((nx / l) * 0.5 + 0.5) * 255;
    img.data[i + 1] = ((ny / l) * 0.5 + 0.5) * 255;
    img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tex(c, false);
}
