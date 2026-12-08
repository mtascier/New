import * as THREE from 'three';

export type Pose = 'idle' | 'walk' | 'search' | 'rest';

interface Look {
  jacket: string;
  pants: string;
  skin: string;
  hair: string;
}

/** A procedural, realistically proportioned human (~1.78 m) with a hand-written walk cycle. */
export class Character {
  readonly root = new THREE.Group();
  readonly flashlight: THREE.SpotLight;
  private hips = new THREE.Group();
  private chest = new THREE.Group();
  private head = new THREE.Group();
  private sL = new THREE.Group();
  private sR = new THREE.Group();
  private eL = new THREE.Group();
  private eR = new THREE.Group();
  private lL = new THREE.Group();
  private lR = new THREE.Group();
  private kL = new THREE.Group();
  private kR = new THREE.Group();
  private phase = 0;
  private blend = 0;
  private crouch = 0;
  private t = 0;

  constructor(look: Look = { jacket: '#30352f', pants: '#272b33', skin: '#a27b62', hair: '#1c1611' }) {
    const mat = (c: string, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const jacket = mat(look.jacket, 0.9);
    const pants = mat(look.pants);
    const skin = mat(look.skin, 0.7);
    const hair = mat(look.hair, 1);
    const shoe = mat('#141414', 0.6);
    const pack = mat('#3b3b2f', 0.95);
    const strap = mat('#1e1f1c', 0.9);

    const cap = (r: number, len: number, m: THREE.Material, sx = 1, sz = 1) => {
      const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), m);
      mesh.scale.set(sx, 1, sz);
      return mesh;
    };

    this.root.add(this.hips);
    this.hips.position.y = 0.95;

    const pelvis = cap(0.15, 0.08, pants, 1.15, 0.8);
    pelvis.position.y = 0.02;
    this.hips.add(pelvis);

    this.hips.add(this.chest);
    this.chest.position.y = 0.12;
    const torso = cap(0.17, 0.3, jacket, 1.12, 0.72);
    torso.position.y = 0.26;
    this.chest.add(torso);
    // Collar and backpack.
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.08, 10), jacket);
    collar.position.y = 0.52;
    this.chest.add(collar);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.16), pack);
    bag.position.set(0, 0.3, -0.19);
    this.chest.add(bag);
    const bagTop = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.2), pack);
    bagTop.position.set(0, 0.52, -0.18);
    this.chest.add(bagTop);
    for (const x of [-0.1, 0.1]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.02), strap);
      s.position.set(x, 0.32, 0.125);
      this.chest.add(s);
    }

    this.chest.add(this.head);
    this.head.position.y = 0.58;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 8), skin);
    neck.position.y = 0.02;
    this.head.add(neck);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), skin);
    skull.scale.set(0.92, 1.12, 1);
    skull.position.y = 0.15;
    this.head.add(skull);
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairCap.scale.set(0.95, 1.1, 1.05);
    hairCap.position.set(0, 0.165, -0.008);
    hairCap.rotation.x = -0.25;
    this.head.add(hairCap);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.04, 0.03), skin);
    nose.position.set(0, 0.14, 0.1);
    this.head.add(nose);

    const arm = (side: 1 | -1, sh: THREE.Group, el: THREE.Group) => {
      sh.position.set(0.21 * side, 0.45, 0);
      this.chest.add(sh);
      const upper = cap(0.055, 0.22, jacket);
      upper.position.y = -0.15;
      sh.add(upper);
      el.position.y = -0.3;
      sh.add(el);
      const fore = cap(0.047, 0.2, jacket);
      fore.position.y = -0.13;
      el.add(fore);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin);
      hand.scale.set(0.8, 1.2, 0.6);
      hand.position.y = -0.3;
      el.add(hand);
      sh.rotation.z = 0.08 * side;
    };
    arm(1, this.sL, this.eL);
    arm(-1, this.sR, this.eR);

    const leg = (side: 1 | -1, hip: THREE.Group, knee: THREE.Group) => {
      hip.position.set(0.095 * side, 0, 0);
      this.hips.add(hip);
      const thigh = cap(0.075, 0.3, pants);
      thigh.position.y = -0.22;
      hip.add(thigh);
      knee.position.y = -0.45;
      hip.add(knee);
      const shin = cap(0.06, 0.3, pants);
      shin.position.y = -0.21;
      knee.add(shin);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.26), shoe);
      foot.position.set(0, -0.45, 0.05);
      knee.add(foot);
    };
    leg(1, this.lL, this.kL);
    leg(-1, this.lR, this.kR);

    // Flashlight held at the chest.
    this.flashlight = new THREE.SpotLight(0xfff1d6, 0, 26, 0.42, 0.55, 1.6);
    this.flashlight.position.set(0.12, 0.35, 0.18);
    this.flashlight.target.position.set(0.3, -2.2, 7);
    this.flashlight.castShadow = true;
    this.flashlight.shadow.mapSize.set(512, 512);
    this.flashlight.shadow.bias = -0.0008;
    this.chest.add(this.flashlight, this.flashlight.target);

    // Silhouette: visible only where the character is hidden behind walls.
    // Opaque-list additive ghost, drawn after the world but before the body itself,
    // so it only appears where the world (not the body) hides the character.
    const xray = new THREE.MeshBasicMaterial({
      color: 0x5e5240, blending: THREE.AdditiveBlending, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false,
    });
    const meshes: THREE.Mesh[] = [];
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    for (const m of meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.renderOrder = 2;
      const ghost = new THREE.Mesh(m.geometry, xray);
      ghost.renderOrder = 1;
      ghost.position.copy(m.position);
      ghost.rotation.copy(m.rotation);
      ghost.scale.copy(m.scale);
      m.parent!.add(ghost);
    }
  }

  update(dt: number, pose: Pose, speed: number): void {
    this.t += dt;
    const walking = pose === 'walk';
    this.blend += ((walking ? 1 : 0) - this.blend) * Math.min(1, dt * 8);
    const crouchTarget = pose === 'search' ? 1 : pose === 'rest' ? 0.8 : 0;
    this.crouch += (crouchTarget - this.crouch) * Math.min(1, dt * 5);
    if (walking) this.phase += dt * speed * 3.1;

    const a = this.blend;
    const c = this.crouch;
    const s = Math.sin(this.phase);
    const breathe = Math.sin(this.t * 1.7) * 0.012;

    this.lL.rotation.x = -s * 0.55 * a - 1.15 * c;
    this.lR.rotation.x = s * 0.55 * a - 1.15 * c;
    this.kL.rotation.x = Math.max(0, Math.sin(this.phase + 1.9)) * 0.95 * a + 1.75 * c;
    this.kR.rotation.x = Math.max(0, Math.sin(this.phase + 1.9 + Math.PI)) * 0.95 * a + 1.75 * c;

    const reach = pose === 'search' ? Math.sin(this.t * 6) * 0.25 : 0;
    this.sL.rotation.x = s * 0.45 * a - (pose === 'search' ? 1.1 + reach : 0) - (pose === 'rest' ? 0.5 : 0);
    this.sR.rotation.x = -s * 0.45 * a - (pose === 'search' ? 0.9 - reach : 0) - (pose === 'rest' ? 0.5 : 0);
    this.eL.rotation.x = -0.2 - 0.25 * a - (pose === 'search' ? 0.5 : 0) - (pose === 'rest' ? 1.2 : 0);
    this.eR.rotation.x = -0.2 - 0.25 * a - (pose === 'search' ? 0.6 : 0) - (pose === 'rest' ? 1.2 : 0);

    this.hips.position.y = 0.95 - 0.36 * c + (Math.abs(s) * 0.035 - 0.02) * a;
    this.chest.rotation.x = 0.06 * a + 0.35 * c;
    this.chest.rotation.y = s * 0.08 * a;
    this.chest.scale.set(1 + breathe, 1 + breathe, 1 + breathe);
    this.head.rotation.x = -0.25 * c + (pose === 'idle' ? Math.sin(this.t * 0.4) * 0.06 : 0);
    this.head.rotation.y = pose === 'idle' ? Math.sin(this.t * 0.27) * 0.35 : 0;
  }
}
