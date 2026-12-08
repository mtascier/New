import * as THREE from 'three';
import type { Assets, PropKey } from './assets';
import { addCutaway } from './cutaway';

interface Placement {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  tilt?: number;
}

/**
 * Collects placements of photo-scanned props and builds one InstancedMesh
 * per model part, so hundreds of barrels and lamps cost a handful of draw calls.
 */
export class PropScatter {
  private placements = new Map<PropKey, Placement[]>();

  constructor(private assets?: Assets) {}

  has(key: PropKey): boolean {
    return !!this.assets?.props[key];
  }

  add(key: PropKey, x: number, z: number, rot = 0, scale = 1, y = 0, tilt = 0): boolean {
    if (!this.has(key)) return false;
    let list = this.placements.get(key);
    if (!list) this.placements.set(key, (list = []));
    list.push({ x, y, z, rot, scale, tilt });
    return true;
  }

  build(): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (const [key, list] of this.placements) {
      const model = this.assets!.props[key]!;
      const parts: THREE.Mesh[] = [];
      model.traverse((o) => {
        if (o instanceof THREE.Mesh) parts.push(o);
      });
      for (const part of parts) {
        const mats = Array.isArray(part.material) ? part.material : [part.material];
        for (const mat of mats) addCutaway(mat);
        const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        list.forEach((pl, i) => {
          e.set(pl.tilt ?? 0, pl.rot, 0);
          q.setFromEuler(e);
          s.setScalar(pl.scale);
          p.set(pl.x, pl.y, pl.z);
          m.compose(p, q, s).multiply(part.matrixWorld);
          im.setMatrixAt(i, m);
        });
        im.castShadow = true;
        im.receiveShadow = true;
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.computeBoundingBox();
        out.push(im);
      }
    }
    return out;
  }
}
