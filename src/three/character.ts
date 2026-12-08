import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterAsset } from './assets';

export type Pose = 'idle' | 'walk' | 'run' | 'search' | 'rest';

/** What the game needs from the player's body. */
export interface Avatar {
  readonly root: THREE.Group;
  readonly flashlight: THREE.SpotLight;
  /** speed in m/s while moving. */
  update(dt: number, pose: Pose, speed: number): void;
}

const HEIGHT = 1.78;

function makeFlashlight(): THREE.SpotLight {
  const f = new THREE.SpotLight(0xfff1d6, 0, 26, 0.42, 0.55, 1.6);
  f.castShadow = true;
  f.shadow.mapSize.set(512, 512);
  f.shadow.bias = -0.0008;
  return f;
}

/** Silhouette material: only drawn where walls hide the body. */
function xrayMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0x5e5240, blending: THREE.AdditiveBlending, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false,
  });
}

/** Keeps a clip in place: drops root translation on the horizontal plane. */
function inPlace(clip: THREE.AnimationClip): THREE.AnimationClip {
  const c = clip.clone();
  c.tracks = c.tracks.filter((t) => !t.name.endsWith('.position') || /hips/i.test(t.name));
  for (const t of c.tracks) {
    if (!t.name.endsWith('.position')) continue;
    const v = t.values;
    const x0 = v[0];
    const z0 = v[2];
    for (let i = 0; i < v.length; i += 3) {
      v[i] = x0;
      v[i + 2] = z0;
    }
  }
  return c;
}

/**
 * Motion-captured character (Mixamo rig). Clips are cross-faded by pose:
 * idle, walk, run, search (crouch) and rest (sit). Where a clip is missing,
 * additive poses from the rig are layered over idle instead.
 */
export class AnimatedCharacter implements Avatar {
  readonly root = new THREE.Group();
  readonly flashlight = makeFlashlight();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current = '';
  private additive = new Map<string, THREE.AnimationAction>();

  constructor(asset: CharacterAsset) {
    const model = SkeletonUtils.clone(asset.scene);
    model.scale.setScalar(asset.scale);
    model.updateMatrixWorld(true);
    // Normalize height to a real adult.
    const box = new THREE.Box3().setFromObject(model);
    const h = box.max.y - box.min.y;
    if (h > 0.1) model.scale.multiplyScalar(HEIGHT / h);
    model.position.y = -box.min.y * (h > 0.1 ? HEIGHT / h : 1);
    this.root.add(model);

    const xray = xrayMaterial();
    const skinned: THREE.SkinnedMesh[] = [];
    model.traverse((o) => {
      if (o instanceof THREE.SkinnedMesh) skinned.push(o);
    });
    for (const m of skinned) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.renderOrder = 2;
      // The temporary mannequin gets plain, dark outdoor clothing colors.
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhongMaterial) {
          if (asset.scale === 1) {
            const joint = /joint/i.test(mat.name);
            mat.color.set(joint ? '#262724' : '#5d604f');
          }
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.roughness = 0.85;
            mat.metalness = 0;
          }
        }
      }
      const ghost = new THREE.SkinnedMesh(m.geometry, xray);
      ghost.bind(m.skeleton, m.bindMatrix);
      ghost.renderOrder = 1;
      ghost.frustumCulled = false;
      m.parent!.add(ghost);
    }

    this.flashlight.position.set(0.14, 1.28, 0.22);
    this.flashlight.target.position.set(0.3, -1, 7);
    this.root.add(this.flashlight, this.flashlight.target);

    this.mixer = new THREE.AnimationMixer(model);
    const clips = asset.clips;
    for (const name of ['idle', 'walk', 'run', 'search', 'rest']) {
      const clip = clips[name];
      if (!clip) continue;
      const a = this.mixer.clipAction(inPlace(clip));
      if (name === 'search') a.setLoop(THREE.LoopPingPong, Infinity);
      this.actions.set(name, a);
    }
    // Additive layers from the rig (the temporary Xbot ships these).
    for (const [name, key] of [['sneak_pose', 'search'], ['sad_pose', 'rest']] as const) {
      const clip = clips[name];
      if (!clip || this.actions.has(key)) continue;
      THREE.AnimationUtils.makeClipAdditive(clip);
      const sub = THREE.AnimationUtils.subclip(clip, name, 2, 3, 30);
      const a = this.mixer.clipAction(sub);
      a.blendMode = THREE.AdditiveAnimationBlendMode;
      a.setEffectiveWeight(0);
      a.play();
      this.additive.set(key, a);
    }
    this.play('idle', 0);
  }

  private play(name: string, fade = 0.25): void {
    const next = this.actions.get(name) ?? this.actions.get('idle');
    if (!next || this.current === name) return;
    const prev = this.actions.get(this.current);
    this.current = name;
    next.reset();
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
  }

  update(dt: number, pose: Pose, speed: number): void {
    // Clip choice; search/rest fall back to idle + additive layer.
    let clip: string = pose;
    if ((pose === 'search' || pose === 'rest') && !this.actions.has(pose)) clip = 'idle';
    if (pose === 'run' && !this.actions.has('run')) clip = 'walk';
    this.play(clip);
    const a = this.actions.get(this.current);
    if (a) {
      // Keep feet planted: match playback rate to ground speed.
      if (this.current === 'walk') a.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 1.45, 0.6, 1.6));
      else if (this.current === 'run') a.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / 3.3, 0.7, 1.4));
      else a.setEffectiveTimeScale(1);
    }
    for (const [key, add] of this.additive) {
      const target = pose === key ? 1 : 0;
      const w = add.getEffectiveWeight();
      add.setEffectiveWeight(w + (target - w) * Math.min(1, dt * 6));
    }
    this.mixer.update(dt);
  }
}

interface Look {
  jacket: string;
  pants: string;
  skin: string;
  hair: string;
}

/** Fallback when the character file cannot be loaded: a procedural human with a hand-written walk cycle. */
export class ProceduralCharacter implements Avatar {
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
    const walking = pose === 'walk' || pose === 'run';
    this.blend += ((walking ? 1 : 0) - this.blend) * Math.min(1, dt * 8);
    const crouchTarget = pose === 'search' ? 1 : pose === 'rest' ? 0.8 : 0;
    this.crouch += (crouchTarget - this.crouch) * Math.min(1, dt * 5);
    if (walking) this.phase += dt * (speed / 3.2) * 3.1;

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
