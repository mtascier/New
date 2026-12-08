import type { Pt } from './gen';

/** A* on an 8-connected grid without corner cutting. Returns tiles from start (excluded) to goal. */
export function findPath(
  w: number,
  h: number,
  isBlocked: (x: number, y: number) => boolean,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
): Pt[] | null {
  if (tx < 0 || ty < 0 || tx >= w || ty >= h || isBlocked(tx, ty)) return null;
  if (sx === tx && sy === ty) return [];
  const n = w * h;
  const g = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap: number[] = [];
  const f = new Float32Array(n);
  const start = sy * w + sx;
  const goal = ty * w + tx;
  const hFn = (i: number) => {
    const dx = Math.abs((i % w) - tx);
    const dy = Math.abs(((i / w) | 0) - ty);
    return Math.max(dx, dy) + 0.41421356 * Math.min(dx, dy);
  };
  const push = (i: number) => {
    heap.push(i);
    let c = heap.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (f[heap[p]] <= f[heap[c]]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1;
        const r = l + 1;
        let m = c;
        if (l < heap.length && f[heap[l]] < f[heap[m]]) m = l;
        if (r < heap.length && f[heap[r]] < f[heap[m]]) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };

  g[start] = 0;
  f[start] = hFn(start);
  push(start);
  while (heap.length) {
    const cur = pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || isBlocked(nx, ny)) continue;
        if (dx && dy && (isBlocked(cx + dx, cy) || isBlocked(cx, cy + dy))) continue;
        const ni = ny * w + nx;
        if (closed[ni]) continue;
        const ng = g[cur] + (dx && dy ? 1.41421356 : 1);
        if (ng < g[ni]) {
          g[ni] = ng;
          came[ni] = cur;
          f[ni] = ng + hFn(ni);
          push(ni);
        }
      }
    }
  }
  if (came[goal] === -1) return null;
  const out: Pt[] = [];
  for (let i = goal; i !== start; i = came[i]) out.push({ x: i % w, y: (i / w) | 0 });
  return out.reverse();
}
