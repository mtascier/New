import * as THREE from 'three';
import type { StructureKind } from '../data/items';

const mat = (color: string, roughness = 0.9, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });

/** Player-built structures, modelled from primitives. Origin = tile footprint center on the ground. */
export function makeStructure(kind: StructureKind, seed: number, firePit?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  if (kind === 'campfire') {
    const stone = mat('#5b5853', 1);
    if (firePit) {
      // Photo-scanned stone ring, fitted to about 1.3 m across.
      const pit = firePit.clone();
      const box = new THREE.Box3().setFromObject(pit);
      const w = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
      if (w > 0.01) pit.scale.setScalar(1.3 / w);
      pit.rotation.y = rnd() * Math.PI * 2;
      g.add(pit);
    }
    for (let i = 0; i < (firePit ? 0 : 9); i++) {
      const a = (i / 9) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + rnd() * 0.06, 0), stone);
      m.position.set(Math.cos(a) * 0.55, 0.08, Math.sin(a) * 0.55);
      m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      m.scale.y = 0.7;
      g.add(m);
    }
    const ash = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), mat('#171513', 1));
    ash.rotation.x = -Math.PI / 2;
    ash.position.y = 0.02;
    g.add(ash);
    const wood = mat('#3e2c1e', 1);
    for (let i = 0; i < 4; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.8, 6), wood);
      log.rotation.z = Math.PI / 2 - 0.5;
      log.rotation.y = (i / 4) * Math.PI * 2;
      log.position.y = 0.2;
      g.add(log);
    }
    const embers = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      mat('#000000', 1, { emissive: new THREE.Color('#ff5a1a'), emissiveIntensity: 1.5 }));
    embers.position.y = 0.03;
    embers.name = 'embers';
    g.add(embers);
  } else if (kind === 'collector') {
    const tarp = mat('#2f4250', 0.6, { side: THREE.DoubleSide });
    const pole = mat('#4a3b2c', 1);
    const funnel = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.7, 4, 1, true), tarp);
    funnel.rotation.x = Math.PI;
    funnel.rotation.y = Math.PI / 4;
    funnel.position.y = 1.35;
    g.add(funnel);
    for (const [x, z] of [[-0.62, -0.62], [0.62, -0.62], [0.62, 0.62], [-0.62, 0.62]]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 5), pole);
      p.position.set(x, 0.85, z);
      g.add(p);
    }
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 14), mat('#30454f', 0.55, { metalness: 0.4 }));
    barrel.position.y = 0.45;
    g.add(barrel);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.3, 14), mat('#0e1a20', 0.05));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.6;
    water.name = 'water';
    g.add(water);
  } else if (kind === 'shelter') {
    // A-frame tarp shelter, 4 m x 4 m footprint, ridge along Z.
    const tarp = mat('#454a38', 0.95, { side: THREE.DoubleSide });
    const pole = mat('#4a3b2c', 1);
    const ridgeH = 1.75;
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.9, 6), pole);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.y = ridgeH;
    g.add(ridge);
    for (const z of [-1.8, 1.8]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, ridgeH, 6), pole);
      p.position.set(0, ridgeH / 2, z);
      g.add(p);
    }
    const theta = 0.95;
    const slope = 2.15;
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(slope, 3.7, 4, 6);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getY(i) / 3.7 + 0.5) * Math.PI) * -0.05 + (Math.random() - 0.5) * 0.02);
      geo.rotateX(-Math.PI / 2);
      geo.computeVertexNormals();
      const sheet = new THREE.Mesh(geo, tarp);
      sheet.rotation.z = -side * theta;
      sheet.position.set(side * (slope / 2) * Math.cos(theta), ridgeH - (slope / 2) * Math.sin(theta), 0);
      g.add(sheet);
      // Pegs and guy line at the bottom edge.
      for (const z of [-1.7, 1.7]) {
        const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.25, 4), pole);
        peg.position.set(side * slope * Math.cos(theta) + side * 0.1, 0.1, z);
        g.add(peg);
      }
    }
    const pad = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 2.0), mat('#3a3328', 1));
    pad.position.y = 0.03;
    g.add(pad);
    const bag = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.1, 4, 8), mat('#2c3a46', 0.9));
    bag.rotation.x = Math.PI / 2;
    bag.position.set(0.05, 0.2, 0);
    g.add(bag);
  }
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return g;
}
