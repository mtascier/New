import * as THREE from 'three';

export type V3 = [number, number, number];

/**
 * Accumulates quads/boxes into one BufferGeometry so a whole town of
 * same-material surfaces is a single draw call.
 */
export class Geo {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private n = 0;
  colored = false;

  get empty(): boolean {
    return this.n === 0;
  }

  /** Vertices a,b,c,d counter-clockwise seen from the front. */
  quad(a: V3, b: V3, c: V3, d: V3, uvs: [number, number][], color?: THREE.Color): void {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1];
    let ny = e1[2] * e2[0] - e1[0] * e2[2];
    let nz = e1[0] * e2[1] - e1[1] * e2[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    for (const [i, p] of [a, b, c, d].entries()) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.uv.push(uvs[i][0], uvs[i][1]);
      if (this.colored) {
        const cc = color ?? WHITE;
        this.col.push(cc.r, cc.g, cc.b);
      }
    }
    const o = this.n;
    this.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    this.n += 4;
  }

  tri(a: V3, b: V3, c: V3, uvs: [number, number][], color?: THREE.Color): void {
    this.quad(a, b, c, c, [uvs[0], uvs[1], uvs[2], uvs[2]], color);
  }

  /** Horizontal rectangle facing up, UVs in world meters / scale. */
  floor(x0: number, z0: number, x1: number, z1: number, y: number, scale = 1, color?: THREE.Color): void {
    const u = (x: number) => x / scale;
    const v = (z: number) => -z / scale;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0],
      [[u(x0), v(z1)], [u(x1), v(z1)], [u(x1), v(z0)], [u(x0), v(z0)]], color);
  }

  /**
   * Vertical wall from (x0,z0) to (x1,z1), facing to the right of the direction of travel.
   * u runs along the wall in meters/uScale, v up in meters/vScale.
   */
  wall(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, uScale = 1, vScale = 1, uOff = 0, color?: THREE.Color): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ua = uOff / uScale;
    const ub = (uOff + len) / uScale;
    this.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0],
      [[ua, y0 / vScale], [ub, y0 / vScale], [ub, y1 / vScale], [ua, y1 / vScale]], color);
  }

  /** Box centered at (cx, y0..y0+h, cz), rotated around Y by rot. */
  box(cx: number, y0: number, cz: number, sx: number, h: number, sz: number, opts: { rot?: number; scale?: number; color?: THREE.Color; top?: boolean; bottom?: boolean } = {}): void {
    const rot = opts.rot ?? 0;
    const s = opts.scale ?? 1;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const P = (lx: number, lz: number): [number, number] => [cx + lx * c - lz * sn, cz + lx * sn + lz * c];
    const hx = sx / 2;
    const hz = sz / 2;
    const p00 = P(-hx, -hz);
    const p10 = P(hx, -hz);
    const p11 = P(hx, hz);
    const p01 = P(-hx, hz);
    const y1 = y0 + h;
    const col = opts.color;
    // Sides (outward facing): walk the perimeter counter-clockwise seen from above.
    this.wall(p01[0], p01[1], p11[0], p11[1], y0, y1, s, s, 0, col);
    this.wall(p11[0], p11[1], p10[0], p10[1], y0, y1, s, s, 0, col);
    this.wall(p10[0], p10[1], p00[0], p00[1], y0, y1, s, s, 0, col);
    this.wall(p00[0], p00[1], p01[0], p01[1], y0, y1, s, s, 0, col);
    if (opts.top !== false) {
      this.quad([p01[0], y1, p01[1]], [p11[0], y1, p11[1]], [p10[0], y1, p10[1]], [p00[0], y1, p00[1]],
        [[0, 0], [sx / s, 0], [sx / s, sz / s], [0, sz / s]], col);
    }
    if (opts.bottom) {
      this.quad([p00[0], y0, p00[1]], [p10[0], y0, p10[1]], [p11[0], y0, p11[1]], [p01[0], y0, p01[1]],
        [[0, 0], [1, 0], [1, 1], [0, 1]], col);
    }
  }

  /** Vertical cylinder approximated with n sides. */
  cylinder(cx: number, y0: number, cz: number, r: number, h: number, n = 8, color?: THREE.Color, top = true): void {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = ((i + 1) / n) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * r;
      const z0 = cz + Math.sin(a0) * r;
      const x1 = cx + Math.cos(a1) * r;
      const z1 = cz + Math.sin(a1) * r;
      this.quad([x1, y0, z1], [x0, y0, z0], [x0, y0 + h, z0], [x1, y0 + h, z1],
        [[(i + 1) / n, 0], [i / n, 0], [i / n, h], [(i + 1) / n, h]], color);
      if (top) this.tri([cx, y0 + h, cz], [x1, y0 + h, z1], [x0, y0 + h, z0], [[0.5, 0.5], [1, 0], [0, 0]], color);
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.colored) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const WHITE = new THREE.Color(1, 1, 1);
