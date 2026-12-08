/**
 * Procedural art. Every visual is painted with Canvas 2D at runtime:
 * muted palette, soft shadows, film grain. No image generation involved.
 */
import { Rng, mixSeed } from '../core/rng';
import { T, TILE, type Building, type Prop, type World } from '../world/gen';

const PAL = {
  grass: ['#323d2d', '#35412f', '#2f3a2b', '#384430'],
  dirt: ['#463f32', '#4a4234', '#433c30'],
  road: '#25272a',
  roadEdge: '#2d2f32',
  line: 'rgba(170,160,120,0.35)',
  sidewalk: '#4a4c4c',
  sidewalkLine: 'rgba(0,0,0,0.18)',
  water: '#1b2c33',
  waterHi: 'rgba(120,150,160,0.10)',
  concrete: '#424341',
  fence: '#77776f',
  roofs: ['#55382f', '#3b4044', '#4a4842', '#58503f', '#2e383d', '#64574a'],
};

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: w * h > 1e6 })!];
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `rgb(${r},${g},${b})`;
}

/** Bake the whole static world (ground, buildings, props) into one canvas. */
export function bakeWorld(world: World): HTMLCanvasElement {
  const W = world.w * TILE;
  const H = world.h * TILE;
  const [c, g] = canvas(W, H);
  const rng = new Rng(mixSeed(world.seed, 0xa47));
  const at = (x: number, y: number) => world.tiles[y * world.w + x];

  // Ground.
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const tt = at(x, y);
      const px = x * TILE;
      const py = y * TILE;
      switch (tt) {
        case T.GRASS:
        case T.FENCE:
          g.fillStyle = rng.pick(PAL.grass);
          break;
        case T.DIRT:
          g.fillStyle = rng.pick(PAL.dirt);
          break;
        case T.ROAD:
        case T.BRIDGE:
          g.fillStyle = PAL.road;
          break;
        case T.SIDEWALK:
          g.fillStyle = PAL.sidewalk;
          break;
        case T.WATER:
          g.fillStyle = PAL.water;
          break;
        case T.CONCRETE:
          g.fillStyle = PAL.concrete;
          break;
      }
      g.fillRect(px, py, TILE, TILE);
    }
  }

  // Organic grass/dirt blotches.
  for (let i = 0; i < world.w * world.h * 0.9; i++) {
    const x = rng.int(0, world.w - 1);
    const y = rng.int(0, world.h - 1);
    const tt = at(x, y);
    if (tt !== T.GRASS && tt !== T.DIRT) continue;
    g.fillStyle = tt === T.GRASS
      ? `rgba(${rng.int(40, 70)},${rng.int(55, 80)},${rng.int(35, 50)},0.35)`
      : `rgba(${rng.int(70, 90)},${rng.int(60, 75)},${rng.int(45, 55)},0.3)`;
    g.beginPath();
    g.ellipse(x * TILE + rng.float(0, TILE), y * TILE + rng.float(0, TILE), rng.float(3, 12), rng.float(2, 8), rng.float(0, 3), 0, Math.PI * 2);
    g.fill();
  }

  // Water shimmer & banks.
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      if (at(x, y) !== T.WATER) continue;
      g.strokeStyle = PAL.waterHi;
      g.lineWidth = 1;
      for (let k = 0; k < 2; k++) {
        const yy = y * TILE + rng.float(4, TILE - 4);
        const xx = x * TILE + rng.float(0, 16);
        g.beginPath();
        g.moveTo(xx, yy);
        g.quadraticCurveTo(xx + 6, yy - 2, xx + 14, yy);
        g.stroke();
      }
      for (const [dx] of [[-1], [1]]) {
        const nt = at(x + dx, y);
        if (nt !== T.WATER && nt !== T.BRIDGE) {
          const grad = g.createLinearGradient(x * TILE + (dx < 0 ? 0 : TILE), 0, x * TILE + (dx < 0 ? 8 : TILE - 8), 0);
          grad.addColorStop(0, 'rgba(60,55,40,0.7)');
          grad.addColorStop(1, 'rgba(60,55,40,0)');
          g.fillStyle = grad;
          g.fillRect(x * TILE + (dx < 0 ? 0 : TILE - 8), y * TILE, 8, TILE);
        }
      }
    }
  }

  // Roads: worn edges, cracks and faded lane markings.
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      const tt = at(x, y);
      if (tt !== T.ROAD && tt !== T.BRIDGE) continue;
      const i = y * world.w + x;
      const dir = world.roadDir[i];
      const px = x * TILE;
      const py = y * TILE;
      if (tt === T.BRIDGE) {
        g.fillStyle = '#2e2c29';
        g.fillRect(px, py, TILE, TILE);
        g.fillStyle = '#55524b';
        if (at(x, y - 1) !== T.BRIDGE) g.fillRect(px, py, TILE, 3);
        if (at(x, y + 1) !== T.BRIDGE) g.fillRect(px, py + TILE - 3, TILE, 3);
      }
      // Lane markings between the two lanes.
      g.fillStyle = PAL.line;
      if (dir === 1 && world.roadDir[i + world.w] === 1 && x % 2 === 0) g.fillRect(px + 4, py + TILE - 1, 18, 2);
      if (dir === 2 && world.roadDir[i + 1] === 2 && y % 2 === 0) g.fillRect(px + TILE - 1, py + 4, 2, 18);
      // Cracks.
      if (rng.chance(0.12)) {
        g.strokeStyle = 'rgba(0,0,0,0.35)';
        g.lineWidth = 1;
        g.beginPath();
        let cx = px + rng.float(4, 28);
        let cy = py + rng.float(4, 28);
        g.moveTo(cx, cy);
        for (let k = 0; k < 4; k++) {
          cx += rng.float(-7, 7);
          cy += rng.float(-7, 7);
          g.lineTo(cx, cy);
        }
        g.stroke();
      }
      if (rng.chance(0.05)) {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath();
        g.ellipse(px + 16, py + 16, rng.float(5, 12), rng.float(3, 7), rng.float(0, 3), 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // Sidewalk slabs.
  g.strokeStyle = PAL.sidewalkLine;
  g.lineWidth = 1;
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      if (at(x, y) !== T.SIDEWALK) continue;
      g.strokeRect(x * TILE + 0.5, y * TILE + 0.5, TILE - 1, TILE - 1);
      g.beginPath();
      g.moveTo(x * TILE + 16, y * TILE);
      g.lineTo(x * TILE + 16, y * TILE + TILE);
      g.moveTo(x * TILE, y * TILE + 16);
      g.lineTo(x * TILE + TILE, y * TILE + 16);
      g.stroke();
    }
  }

  // Factory yard stains — chemical runoff, sickly tint.
  const f = world.factory;
  for (let i = 0; i < 40; i++) {
    const x = (f.x - 2 + rng.float(0, f.w + 4)) * TILE;
    const y = (f.y - 2 + rng.float(0, f.h + 4)) * TILE;
    g.fillStyle = rng.chance(0.5) ? 'rgba(20,20,18,0.35)' : 'rgba(90,100,40,0.16)';
    g.beginPath();
    g.ellipse(x, y, rng.float(8, 30), rng.float(5, 18), rng.float(0, 3), 0, Math.PI * 2);
    g.fill();
  }

  // Fence along the border.
  drawFence(g, world);

  // Shadows first, then roofs.
  for (const b of world.buildings) drawShadow(g, b.x * TILE, b.y * TILE, b.w * TILE, b.h * TILE, 7);
  for (const p of world.props) if (p.kind === 'car' || p.kind === 'dumpster' || p.kind === 'crate')
    drawShadow(g, p.x * TILE + 3, p.y * TILE + 3, p.w * TILE - 6, p.h * TILE - 6, 4);
  for (const b of world.buildings) drawBuilding(g, b, rng);
  for (const p of world.props) drawProp(g, p, rng);

  grain(g, W, H, rng, 10);
  vignetteEdges(g, W, H);
  return c;
}

function drawShadow(g: Ctx, x: number, y: number, w: number, h: number, off: number) {
  g.fillStyle = 'rgba(0,0,0,0.38)';
  g.fillRect(x + off, y + off, w, h);
}

function drawFence(g: Ctx, world: World) {
  const W = world.w * TILE;
  const H = world.h * TILE;
  g.strokeStyle = 'rgba(150,150,140,0.55)';
  g.lineWidth = 1;
  const inset = 16;
  g.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  g.strokeStyle = 'rgba(150,150,140,0.25)';
  g.strokeRect(inset + 2, inset + 2, W - inset * 2 - 4, H - inset * 2 - 4);
  g.fillStyle = PAL.fence;
  for (let x = inset; x <= W - inset; x += 24) {
    g.fillRect(x - 1.5, inset - 1.5, 3, 3);
    g.fillRect(x - 1.5, H - inset - 1.5, 3, 3);
  }
  for (let y = inset; y <= H - inset; y += 24) {
    g.fillRect(inset - 1.5, y - 1.5, 3, 3);
    g.fillRect(W - inset - 1.5, y - 1.5, 3, 3);
  }
  // Darkness beyond the fence.
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, 0, W, inset - 2);
  g.fillRect(0, H - inset + 2, W, inset);
  g.fillRect(0, 0, inset - 2, H);
  g.fillRect(W - inset + 2, 0, inset, H);
}

function drawBuilding(g: Ctx, b: Building, rng: Rng) {
  const x = b.x * TILE;
  const y = b.y * TILE;
  const w = b.w * TILE;
  const h = b.h * TILE;

  if (b.kind === 'factory') {
    g.fillStyle = '#373939';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#2f3131';
    g.fillRect(x, y, w, 4);
    // Skylight rows.
    for (let yy = y + 12; yy < y + h - 12; yy += 22) {
      for (let xx = x + 10; xx < x + w - 20; xx += 26) {
        g.fillStyle = 'rgba(140,160,170,0.18)';
        g.fillRect(xx, yy, 18, 8);
      }
    }
    // Scorched blast mark.
    const bx = x + w * rng.float(0.3, 0.6);
    const by = y + h * rng.float(0.3, 0.6);
    const grad = g.createRadialGradient(bx, by, 4, bx, by, Math.min(w, h) * 0.55);
    grad.addColorStop(0, 'rgba(0,0,0,0.85)');
    grad.addColorStop(0.5, 'rgba(20,15,10,0.5)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    // Collapsed roof hole.
    g.fillStyle = '#0d0d0c';
    g.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const r = rng.float(8, 18);
      const px = bx + Math.cos(a) * r;
      const py = by + Math.sin(a) * r * 0.7;
      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
    // Hazard stripes along the north edge.
    for (let xx = x; xx < x + w; xx += 12) {
      g.fillStyle = (xx / 12) % 2 ? 'rgba(160,130,40,0.45)' : 'rgba(20,20,20,0.5)';
      g.fillRect(xx, y + h - 5, 12, 5);
    }
    edge(g, x, y, w, h);
    drawStacks(g, b);
    return;
  }

  let roof = PAL.roofs[b.roof];
  if (b.kind === 'shop') roof = '#4f5254';
  if (b.kind === 'garage') roof = '#55595b';
  if (b.kind === 'clinic') roof = '#6b6d6a';
  if (b.kind === 'pharmacy') roof = '#4d5350';

  g.fillStyle = roof;
  g.fillRect(x, y, w, h);

  if (b.kind === 'house') {
    // Gabled roof: ridge along the long axis, two shaded halves.
    const horizontal = w >= h;
    g.fillStyle = shade(roof, -14);
    if (horizontal) g.fillRect(x, y + h / 2, w, h / 2);
    else g.fillRect(x + w / 2, y, w / 2, h);
    // Tile rows.
    g.strokeStyle = 'rgba(0,0,0,0.16)';
    g.lineWidth = 1;
    if (horizontal) for (let yy = y + 5; yy < y + h; yy += 5) line(g, x, yy, x + w, yy);
    else for (let xx = x + 5; xx < x + w; xx += 5) line(g, xx, y, xx, y + h);
    g.strokeStyle = shade(roof, 18);
    g.lineWidth = 2;
    if (horizontal) line(g, x + 2, y + h / 2, x + w - 2, y + h / 2);
    else line(g, x + w / 2, y + 2, x + w / 2, y + h - 2);
    // Chimney.
    if (rng.chance(0.6)) {
      const cx = x + rng.float(8, w - 16);
      const cy = y + rng.float(6, h - 16);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(cx + 3, cy + 3, 8, 8);
      g.fillStyle = '#4a3d36';
      g.fillRect(cx, cy, 8, 8);
      g.fillStyle = '#1c1a18';
      g.fillRect(cx + 2, cy + 2, 4, 4);
    }
  } else if (b.kind === 'garage') {
    g.strokeStyle = 'rgba(0,0,0,0.22)';
    g.lineWidth = 1;
    for (let xx = x + 4; xx < x + w; xx += 4) line(g, xx, y, xx, y + h);
    if (rng.chance(0.5)) {
      g.fillStyle = 'rgba(120,70,40,0.25)';
      g.fillRect(x + rng.float(0, w / 2), y + rng.float(0, h / 2), w / 3, h / 3);
    }
  } else {
    // Flat roofs: parapet, gravel, AC units / vents.
    g.strokeStyle = shade(roof, 14);
    g.lineWidth = 3;
    g.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
    for (let k = 0; k < (w * h) / 300; k++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.04)';
      g.fillRect(x + rng.float(4, w - 6), y + rng.float(4, h - 6), 2, 2);
    }
    const units = rng.int(1, 3);
    for (let k = 0; k < units; k++) {
      const ux = x + rng.float(8, w - 22);
      const uy = y + rng.float(8, h - 20);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(ux + 3, uy + 3, 14, 12);
      g.fillStyle = '#6d7072';
      g.fillRect(ux, uy, 14, 12);
      g.strokeStyle = '#4a4c4e';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(ux + 7, uy + 6, 4, 0, Math.PI * 2);
      g.stroke();
    }
    if (b.kind === 'pharmacy' || b.kind === 'clinic') {
      const cx = x + w / 2;
      const cy = y + h / 2;
      g.fillStyle = b.kind === 'pharmacy' ? 'rgba(80,140,95,0.6)' : 'rgba(150,60,55,0.6)';
      g.fillRect(cx - 9, cy - 3, 18, 6);
      g.fillRect(cx - 3, cy - 9, 6, 18);
    }
  }

  // Door / awning on the street side.
  const dx = b.door.x * TILE;
  const front = b.door.side === 'n' ? y : y + h;
  if (b.kind === 'shop' || b.kind === 'pharmacy') {
    g.fillStyle = b.kind === 'shop' ? 'rgba(110,60,50,0.9)' : 'rgba(60,95,75,0.9)';
    const ay = b.door.side === 'n' ? front - 5 : front;
    g.fillRect(x + 4, ay, w - 8, 5);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    for (let xx = x + 4; xx < x + w - 8; xx += 8) g.fillRect(xx, ay, 4, 5);
  }
  if (b.kind === 'garage') {
    g.fillStyle = '#2b2d2f';
    const gy = b.door.side === 'n' ? front : front - 4;
    g.fillRect(dx - 8, gy, TILE + 16, 4);
  } else {
    g.fillStyle = '#2a211b';
    const dy = b.door.side === 'n' ? front - 3 : front;
    g.fillRect(dx + 10, dy, 12, 3);
  }
  edge(g, x, y, w, h);
}

function drawStacks(g: Ctx, b: Building) {
  const stacks = [
    { x: b.x + b.w - 1.2, y: b.y + 1.0 },
    { x: b.x + b.w - 2.6, y: b.y + 1.0 },
  ];
  if (b.w > 6) stacks.push({ x: b.x + 1.5, y: b.y + b.h - 1.2 });
  for (const s of stacks) {
    const cx = s.x * TILE;
    const cy = s.y * TILE;
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.ellipse(cx + 10, cy + 10, 12, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#5a5552';
    g.beginPath();
    g.arc(cx, cy, 12, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#7a3b30';
    g.beginPath();
    g.arc(cx, cy, 12, Math.PI * 1.1, Math.PI * 1.4);
    g.lineTo(cx, cy);
    g.fill();
    g.fillStyle = '#121110';
    g.beginPath();
    g.arc(cx, cy, 8, 0, Math.PI * 2);
    g.fill();
  }
}

function edge(g: Ctx, x: number, y: number, w: number, h: number) {
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineWidth = 2;
  g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 1;
  line(g, x + 2, y + 2, x + w - 2, y + 2);
  line(g, x + 2, y + 2, x + 2, y + h - 2);
}

function line(g: Ctx, x1: number, y1: number, x2: number, y2: number) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

const CAR_COLORS = ['#5b2a26', '#3c4247', '#1f2a38', '#8a8270', '#2d3a2e'];

function drawProp(g: Ctx, p: Prop, rng: Rng) {
  const x = p.x * TILE;
  const y = p.y * TILE;
  switch (p.kind) {
    case 'tree': {
      const cx = x + 16 + rng.float(-3, 3);
      const cy = y + 16 + rng.float(-3, 3);
      const r = rng.float(13, 19);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath();
      g.ellipse(cx + 7, cy + 7, r, r * 0.9, 0, 0, Math.PI * 2);
      g.fill();
      const base = ['#26331f', '#2c3a22', '#233020', '#33402a'][p.variant];
      for (let k = 0; k < 7; k++) {
        const a = rng.float(0, Math.PI * 2);
        const d = rng.float(0, r * 0.5);
        g.fillStyle = shade(base, rng.float(-8, 10));
        g.beginPath();
        g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * rng.float(0.45, 0.7), 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = 'rgba(200,210,160,0.06)';
      g.beginPath();
      g.arc(cx - r * 0.3, cy - r * 0.3, r * 0.45, 0, Math.PI * 2);
      g.fill();
      break;
    }
    case 'car': {
      const horizontal = p.w > p.h;
      const w = p.w * TILE - 8;
      const h = p.h * TILE - 8;
      g.save();
      g.translate(x + 4 + w / 2, y + 4 + h / 2);
      if (!horizontal) g.rotate(Math.PI / 2);
      const L = Math.max(w, h);
      const S = Math.min(w, h);
      const col = CAR_COLORS[p.variant];
      roundRect(g, -L / 2, -S / 2, L, S, 6);
      g.fillStyle = col;
      g.fill();
      // Windshields and roof.
      g.fillStyle = 'rgba(20,28,34,0.9)';
      roundRect(g, -L / 2 + L * 0.22, -S / 2 + 3, L * 0.14, S - 6, 2);
      g.fill();
      roundRect(g, L / 2 - L * 0.3, -S / 2 + 3, L * 0.1, S - 6, 2);
      g.fill();
      g.fillStyle = shade(col, 12);
      roundRect(g, -L / 2 + L * 0.37, -S / 2 + 3, L * 0.32, S - 6, 3);
      g.fill();
      // Dust.
      g.fillStyle = 'rgba(120,110,90,0.12)';
      g.fillRect(-L / 2, -S / 2, L, S);
      g.restore();
      break;
    }
    case 'dumpster': {
      g.fillStyle = '#2f3d33';
      g.fillRect(x + 3, y + 6, 26, 20);
      g.fillStyle = '#26322a';
      g.fillRect(x + 3, y + 6, 26, 5);
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 1;
      g.strokeRect(x + 3.5, y + 6.5, 25, 19);
      g.fillStyle = 'rgba(60,55,45,0.6)';
      for (let k = 0; k < 4; k++) g.fillRect(x + rng.float(0, 28), y + rng.float(24, 30), 4, 3);
      break;
    }
    case 'crate': {
      g.fillStyle = ['#5a4a35', '#4f4636', '#3f4a52'][p.variant];
      g.fillRect(x + 4, y + 4, 24, 24);
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 2;
      g.strokeRect(x + 5, y + 5, 22, 22);
      line(g, x + 5, y + 5, x + 27, y + 27);
      break;
    }
    case 'barrier': {
      g.fillStyle = '#5c5b55';
      g.fillRect(x + 2, y + 6, 28, 20);
      for (let k = 0; k < 4; k++) {
        g.fillStyle = k % 2 ? 'rgba(170,50,40,0.75)' : 'rgba(200,200,190,0.6)';
        g.fillRect(x + 2 + k * 7, y + 6, 7, 4);
      }
      break;
    }
    case 'floodlight': {
      g.fillStyle = 'rgba(0,0,0,0.4)';
      g.fillRect(x + 14, y + 14, 8, 8);
      g.fillStyle = '#7d7d76';
      g.fillRect(x + 11, y + 11, 10, 10);
      g.fillStyle = '#d9d4b8';
      g.fillRect(x + 13, y + 13, 6, 6);
      break;
    }
  }
}

function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function grain(g: Ctx, w: number, h: number, rng: Rng, amount: number) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  let s = rng.int(1, 1 << 30);
  for (let i = 0; i < d.length; i += 4) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const n = ((s & 255) / 255 - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function vignetteEdges(g: Ctx, w: number, h: number) {
  const grad = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
}

// ---------------------------------------------------------------------------
// Sprites

export function paintPlayer(): HTMLCanvasElement {
  const [c, g] = canvas(40, 40);
  g.translate(20, 20);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.beginPath();
  g.ellipse(3, 4, 13, 11, 0, 0, Math.PI * 2);
  g.fill();
  // Backpack.
  g.fillStyle = '#3d4130';
  roundRect(g, -7, 2, 14, 10, 3);
  g.fill();
  // Shoulders / jacket.
  g.fillStyle = '#2a2f35';
  g.beginPath();
  g.ellipse(0, 0, 12, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,0.06)';
  g.beginPath();
  g.ellipse(-3, -2, 7, 3, 0, 0, Math.PI * 2);
  g.fill();
  // Arms.
  g.fillStyle = '#262a30';
  g.beginPath();
  g.ellipse(-11, -3, 3, 5, 0.2, 0, Math.PI * 2);
  g.ellipse(11, -3, 3, 5, -0.2, 0, Math.PI * 2);
  g.fill();
  // Head (hair from above).
  g.fillStyle = '#b08467';
  g.beginPath();
  g.arc(0, -3, 5.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#231c17';
  g.beginPath();
  g.arc(0, -2, 5.5, Math.PI * 0.9, Math.PI * 2.1);
  g.fill();
  return c;
}

export function paintLight(size = 256): HTMLCanvasElement {
  const [c, g] = canvas(size, size);
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.4)');
  grad.addColorStop(0.85, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export function paintSoft(size = 32): HTMLCanvasElement {
  const [c, g] = canvas(size, size);
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

export function paintRain(): HTMLCanvasElement {
  const [c, g] = canvas(2, 16);
  const grad = g.createLinearGradient(0, 0, 0, 16);
  grad.addColorStop(0, 'rgba(180,200,215,0)');
  grad.addColorStop(1, 'rgba(180,200,215,0.55)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 16);
  return c;
}

export function paintMarker(): HTMLCanvasElement {
  const [c, g] = canvas(16, 16);
  g.strokeStyle = 'rgba(230,225,205,0.9)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(8, 2);
  g.lineTo(14, 8);
  g.lineTo(8, 14);
  g.lineTo(2, 8);
  g.closePath();
  g.stroke();
  return c;
}

export function paintCampfire(lit: boolean): HTMLCanvasElement {
  const [c, g] = canvas(32, 32);
  g.translate(16, 16);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.fillStyle = k % 2 ? '#5d5a55' : '#4d4a46';
    g.beginPath();
    g.ellipse(Math.cos(a) * 10, Math.sin(a) * 10, 4, 3.2, a, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = lit ? '#1a120d' : '#1d1b19';
  g.beginPath();
  g.arc(0, 0, 7, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#4a3423';
  g.lineWidth = 3;
  line(g, -6, -4, 6, 4);
  line(g, -6, 4, 6, -4);
  if (lit) {
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 7);
    grad.addColorStop(0, 'rgba(255,220,140,1)');
    grad.addColorStop(0.5, 'rgba(230,120,40,0.9)');
    grad.addColorStop(1, 'rgba(160,50,20,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 7, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export function paintCollector(): HTMLCanvasElement {
  const [c, g] = canvas(32, 32);
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(6, 6, 24, 24);
  g.fillStyle = '#3c5160';
  g.beginPath();
  g.moveTo(3, 3);
  g.lineTo(27, 3);
  g.lineTo(18, 14);
  g.lineTo(12, 14);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(3, 27);
  g.lineTo(27, 27);
  g.lineTo(18, 16);
  g.lineTo(12, 16);
  g.closePath();
  g.fillStyle = '#34495a';
  g.fill();
  g.fillStyle = '#2b2f31';
  g.beginPath();
  g.arc(15, 15, 6, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#25475a';
  g.beginPath();
  g.arc(15, 15, 4, 0, Math.PI * 2);
  g.fill();
  return c;
}

export function paintShelter(): HTMLCanvasElement {
  const [c, g] = canvas(64, 64);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(10, 12, 50, 46);
  g.fillStyle = '#4a4d3a';
  g.fillRect(4, 6, 48, 46);
  g.fillStyle = '#3f4232';
  g.fillRect(28, 6, 24, 46);
  g.strokeStyle = '#2a2c22';
  g.lineWidth = 2;
  line(g, 28, 6, 28, 52);
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 1;
  for (let y = 12; y < 52; y += 8) line(g, 6, y, 50, y);
  g.fillStyle = '#5e5d55';
  for (const [x, y] of [[4, 6], [50, 6], [4, 50], [50, 50]]) g.fillRect(x - 2, y - 2, 4, 4);
  return c;
}

/** Small item icons for the UI, returned as data URLs. */
export function paintItemIcon(item: string): string {
  const [c, g] = canvas(48, 48);
  g.translate(24, 24);
  switch (item) {
    case 'water':
    case 'dirty_water': {
      g.fillStyle = item === 'water' ? 'rgba(150,185,205,0.85)' : 'rgba(130,125,85,0.85)';
      roundRect(g, -7, -10, 14, 24, 4);
      g.fill();
      g.fillStyle = '#2e3a40';
      g.fillRect(-4, -15, 8, 6);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(-5, -6, 3, 14);
      break;
    }
    case 'canned': {
      g.fillStyle = '#8b8f92';
      roundRect(g, -10, -11, 20, 22, 3);
      g.fill();
      g.fillStyle = '#7a3a2f';
      g.fillRect(-10, -5, 20, 10);
      g.strokeStyle = 'rgba(0,0,0,0.3)';
      g.lineWidth = 1;
      line(g, -10, -8, 10, -8);
      break;
    }
    case 'snack': {
      g.fillStyle = '#9a7a3a';
      g.beginPath();
      g.moveTo(-12, -8);
      g.lineTo(12, -10);
      g.lineTo(12, 10);
      g.lineTo(-12, 8);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.2)';
      g.fillRect(-4, -9, 8, 18);
      break;
    }
    case 'medkit': {
      g.fillStyle = '#c9c7bf';
      roundRect(g, -12, -9, 24, 18, 3);
      g.fill();
      g.fillStyle = '#9a3b33';
      g.fillRect(-2, -6, 4, 12);
      g.fillRect(-6, -2, 12, 4);
      break;
    }
    case 'pills': {
      g.fillStyle = '#d4d0c4';
      roundRect(g, -6, -8, 12, 18, 3);
      g.fill();
      g.fillStyle = '#4f7a63';
      g.fillRect(-7, -12, 14, 5);
      break;
    }
    case 'wood': {
      for (const [dx, dy] of [[-5, 3], [5, 3], [0, -5]]) {
        g.fillStyle = '#6a4a30';
        g.beginPath();
        g.arc(dx, dy, 6, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#a0805a';
        g.beginPath();
        g.arc(dx, dy, 3.5, 0, Math.PI * 2);
        g.fill();
      }
      break;
    }
    case 'cloth': {
      g.fillStyle = '#6a6e75';
      g.beginPath();
      g.moveTo(-12, -6);
      g.quadraticCurveTo(0, -12, 12, -6);
      g.lineTo(10, 10);
      g.quadraticCurveTo(0, 6, -10, 10);
      g.closePath();
      g.fill();
      break;
    }
    case 'scrap': {
      g.fillStyle = '#7c7f80';
      g.beginPath();
      g.moveTo(-11, 6);
      g.lineTo(-4, -10);
      g.lineTo(6, -6);
      g.lineTo(11, 8);
      g.lineTo(0, 11);
      g.closePath();
      g.fill();
      g.fillStyle = '#8a5a3a';
      g.beginPath();
      g.arc(3, 2, 3, 0, Math.PI * 2);
      g.fill();
      break;
    }
  }
  return c.toDataURL();
}
