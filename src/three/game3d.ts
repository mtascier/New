import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { App } from '../app';
import { t } from '../core/i18n';
import { RECIPES, type StructureKind } from '../data/items';
import { OWNER_CHECKPOINT, OWNER_FACTORY, T, type Lootable, type Pt, type World } from '../world/gen';
import { findPath } from '../world/path';
import { rollLoot, tick, TIME_SCALE, type Env, type SimEvent } from '../sim/sim';
import { addItems, hourOf, removeItems, type GameState, type Structure } from '../sim/state';
import { buildWorld, TM, type BuiltWorld } from './builder';
import { AnimatedCharacter, ProceduralCharacter, type Avatar, type Pose } from './character';
import { loadAssets, setAssetAnisotropy, type Assets } from './assets';
import { advance, canAfford, currentObjective, progressOf, setFlag, targetOf, type ObjectiveId } from '../sim/objectives';
import { Fire, Rain, SmokeColumn, SpriteParticles } from './effects';
import { Post } from './post';
import { makeStructure } from './structures';
import { makeTextures, setMaxAnisotropy, type TextureSet } from './textures';
import { cutUniforms } from './cutaway';

const STRUCT_SIZE: Record<StructureKind, number> = { campfire: 1, collector: 1, shelter: 2 };

interface Action {
  label: string;
  started: number;
  duration: number;
  minutes: number;
  pose: Pose;
  env?: Partial<Env>;
  done: () => void;
}

interface StructView {
  group: THREE.Group;
  fire?: Fire;
}

export function nightFactor(hour: number): number {
  if (hour >= 7 && hour < 18) return 0;
  if (hour >= 20 || hour < 5) return 1;
  if (hour >= 18) return (hour - 18) / 2;
  return 1 - (hour - 5) / 2;
}

const lerpColor = (a: string, b: string, k: number) => new THREE.Color(a).lerp(new THREE.Color(b), k);

export class Game3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private post: Post;
  private clock = new THREE.Clock();
  private tx: TextureSet;
  private lowEnd: boolean;

  private app: App;
  private world!: World;
  private built: BuiltWorld | null = null;
  private pickables: THREE.Object3D[] = [];

  character: Avatar = new ProceduralCharacter();
  private assets: Assets | undefined;
  private sky: THREE.Mesh | null = null;
  /** The photo sky lights the scene more softly than the studio fallback. */
  private envBoost = 1;
  private coarse: boolean;
  private pos = new THREE.Vector3();
  private yawChar = 0;
  private path: Pt[] = [];
  private onArrive: (() => void) | null = null;
  private action: Action | null = null;

  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private smoke: SpriteParticles;
  private flames: SpriteParticles;
  private columns: SmokeColumn[] = [];
  private plantFire: Fire | null = null;
  private rain: Rain;
  private floodlights: THREE.SpotLight[] = [];
  private floodGlows: THREE.Sprite[] = [];
  private structViews = new Map<string, StructView>();
  private rings: THREE.Mesh[] = [];
  private destRing: THREE.Mesh;
  private wind = new THREE.Vector3(0.9, 0, 0.35);

  // Camera rig.
  private target = new THREE.Vector3();
  private yaw = 0.7;
  private pitch = 0.95;
  private dist = 15;
  private intro = 0; // 1 while the opening shot plays, eases to 0
  private introActive = false;
  private introT = 0;

  // Input.
  private pointers = new Map<number, PointerInfo>();
  private pinchDist = 0;
  private keys = new Set<string>();
  /** Virtual joystick output, -1..1 on each axis (screen space). */
  private stickVec = new THREE.Vector2();
  private movedOnce = false;

  // Goals.
  private objective: ObjectiveId | null = null;
  private objTarget: Pt | null = null;
  private objTimer = 0;
  private freeUntil = 0;
  private beacon: THREE.Group;
  private beaconMat: THREE.ShaderMaterial;

  private hudTimer = 0;
  private saveTimer = 0;
  private time = 0;
  // Adaptive quality: measured over short windows, steps down when slow.
  private perfFrames = 0;
  private perfTime = 0;
  private qualityLevel = 0;

  constructor(container: HTMLElement, app: App) {
    this.app = app;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.coarse = coarse;
    this.lowEnd = coarse && ((navigator.hardwareConcurrency ?? 4) <= 4 || window.devicePixelRatio > 2.5);

    this.renderer = new THREE.WebGLRenderer({ antialias: !this.lowEnd, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.lowEnd ? 1.25 : 1.75));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    container.appendChild(this.renderer.domElement);
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.3, 400);
    this.fog = new THREE.FogExp2(0x8b9196, 0.012);
    this.scene.fog = this.fog;

    this.hemi = new THREE.HemisphereLight(0x9aa4ad, 0x3a3530, 0.8);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffe9cf, 2);
    this.sun.castShadow = true;
    const sm = this.lowEnd ? 1024 : 2048;
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = -34;
    sc.right = 34;
    sc.top = 34;
    sc.bottom = -34;
    sc.near = 1;
    sc.far = 220;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.tx = makeTextures(1);
    this.smoke = new SpriteParticles(this.scene, this.tx.smoke, this.lowEnd ? 110 : 190, { color: 0x4a4744 });
    this.flames = new SpriteParticles(this.scene, this.tx.flame, 160, { additive: true });
    this.rain = new Rain(this.scene);

    this.scene.add(this.character.root);

    const ringGeo = new THREE.RingGeometry(0.42, 0.5, 40);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xe8dfc6, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.renderOrder = 4;
      m.visible = false;
      this.scene.add(m);
      this.rings.push(m);
    }
    this.destRing = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.32, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xc9a96a, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.destRing.renderOrder = 4;
    this.scene.add(this.destRing);

    // Goal beacon: a soft column of light over where to go next.
    this.beaconMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xd9b46a) }, uAlpha: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform vec3 uColor; uniform float uAlpha;
        void main(){
          float fade = pow(1.0 - vUv.y, 2.2);
          float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
          float band = 0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 3.0);
          gl_FragColor = vec4(uColor, fade * band * uAlpha * (0.55 + 0.45 * edge));
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.beacon = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 26, 20, 1, true).translate(0, 13, 0), this.beaconMat);
    const bring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xd9b46a, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    bring.position.y = 0.05;
    bring.name = 'ring';
    this.beacon.add(beam, bring);
    this.beacon.renderOrder = 5;
    this.beacon.visible = false;
    this.scene.add(this.beacon);

    this.post = new Post(this.renderer, this.scene, this.camera, this.lowEnd);
    this.onResize();
    window.addEventListener('resize', () => this.onResize());
    this.bindInput(this.renderer.domElement);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------------ setup

  /** Loads photo textures, skies, props and the character. Never rejects. */
  async init(onProgress: (f: number) => void): Promise<void> {
    setAssetAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    const a = await loadAssets(onProgress);
    this.assets = a;
    if (Object.keys(a.pbr).length) this.tx = makeTextures(1, a.pbr);
    if (a.sky.day) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromEquirectangular(a.sky.day).texture;
      this.envBoost = 2.2;
      pmrem.dispose();
      this.sky = makeSkyDome(a.sky.day, a.sky.night ?? a.sky.day);
      this.scene.add(this.sky);
    }
    if (a.character) {
      try {
        const c = new AnimatedCharacter(a.character);
        this.scene.remove(this.character.root);
        this.character = c;
        this.scene.add(c.root);
      } catch (e) {
        console.warn('character', e);
      }
    }
  }

  load(world: World, state: GameState, playIntro: boolean): void {
    this.dispose();
    this.world = world;
    this.built = buildWorld(world, this.tx, this.assets);
    this.scene.add(this.built.group);
    this.pickables = [...this.built.pickables, ...this.built.group.children.filter((o) => o instanceof THREE.InstancedMesh)];

    for (const p of this.built.smokeSources) {
      const isHole = p.y < 12;
      this.columns.push(new SmokeColumn(this.smoke, p, isHole ? 3.2 : 2.2, isHole ? 1.5 : 1.1, isHole ? 1.25 : 0.9));
    }
    this.plantFire = new Fire(this.scene, this.flames, this.built.fireSource, 2.6, 90);

    for (const f of this.built.floodlights) {
      const l = new THREE.SpotLight(0xf2f0e6, 0, 45, 0.62, 0.45, 1.4);
      l.position.copy(f.pos);
      l.target.position.copy(f.target);
      this.scene.add(l, l.target);
      this.floodlights.push(l);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tx.soft, color: 0xfff6dd, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
      glow.position.copy(f.pos);
      glow.scale.set(2.4, 2.4, 2.4);
      this.scene.add(glow);
      this.floodGlows.push(glow);
    }

    for (const s of state.structures) this.addStructureView(s);

    this.pos.set((state.player.x + 0.5) * TM, 0, (state.player.y + 0.5) * TM);
    this.character.root.position.copy(this.pos);
    this.target.copy(this.pos).add(new THREE.Vector3(0, 1.2, 0));
    const home = world.buildings.find((b) => b.door.x === world.start.x && Math.abs(b.door.y - world.start.y) === 1);
    this.yaw = home?.door.side === 'n' ? Math.PI + 0.5 : 0.5;
    this.path = [];
    this.onArrive = null;
    this.action = null;
    this.introActive = playIntro;
    this.intro = playIntro ? 1 : 0;
    this.introT = 0;
    this.objective = null;
    this.objTarget = null;
    this.objTimer = 99;
    this.movedOnce = false;
  }

  /** Called when the player presses Start: fly down from the opening shot. */
  endIntro(): void {
    this.introActive = false;
  }

  private dispose(): void {
    if (this.built) {
      this.scene.remove(this.built.group);
      this.built.group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const m = o.material as THREE.Material;
          if (!Object.values(this.tx).includes(m as never)) m.dispose();
        }
      });
      this.built = null;
    }
    this.columns = [];
    this.plantFire?.dispose();
    this.plantFire = null;
    for (const l of this.floodlights) {
      this.scene.remove(l, l.target);
      l.dispose();
    }
    this.floodlights = [];
    for (const g of this.floodGlows) this.scene.remove(g);
    this.floodGlows = [];
    for (const v of this.structViews.values()) this.removeView(v);
    this.structViews.clear();
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Narrow screens: pull back so the view is not cramped.
    this.camera.fov = w < h ? 52 : 42;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.renderer.getPixelRatio());
  }

  // ------------------------------------------------------------------ queries

  get state(): GameState {
    return this.app.state;
  }

  structureAt(x: number, y: number): Structure | undefined {
    return this.state.structures.find((s) => {
      const n = STRUCT_SIZE[s.kind];
      return x >= s.x && y >= s.y && x < s.x + n && y < s.y + n;
    });
  }

  isBlocked = (x: number, y: number): boolean => {
    const w = this.world;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) return true;
    return w.blocked[y * w.w + x] === 1 || this.structureAt(x, y) !== undefined;
  };

  playerTile(): Pt {
    return { x: Math.floor(this.pos.x / TM), y: Math.floor(this.pos.z / TM) };
  }

  env(): Env {
    const p = this.playerTile();
    let nearFire = false;
    let sheltered = false;
    for (const s of this.state.structures) {
      const n = STRUCT_SIZE[s.kind];
      const d = Math.hypot(p.x + 0.5 - (s.x + n / 2), p.y + 0.5 - (s.y + n / 2));
      if (s.kind === 'campfire' && (s.fuel ?? 0) > 0 && d <= 3) nearFire = true;
      if (s.kind === 'shelter' && d <= 2.2) sheltered = true;
    }
    return { nearFire, sheltered, resting: false };
  }

  // ------------------------------------------------------------------ input

  private bindInput(el: HTMLCanvasElement): void {
    el.style.touchAction = 'none';
    const STICK_R = 50;
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      const touch = e.pointerType !== 'mouse';
      // Touch on the lower left is the thumbstick; anywhere else drags the camera.
      const stickZone = touch && e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.3;
      const hasStick = [...this.pointers.values()].some((p) => p.role === 'stick' || p.zone === 'stick');
      this.pointers.set(e.pointerId, {
        x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(),
        zone: stickZone && !hasStick ? 'stick' : 'look', role: 'pending',
      });
      const looks = [...this.pointers.values()].filter((p) => p.zone === 'look');
      if (looks.length === 2) {
        this.pinchDist = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y);
        for (const p of looks) p.role = 'pinch';
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (p.role === 'pinch') {
        const looks = [...this.pointers.values()].filter((q) => q.role === 'pinch');
        if (looks.length === 2) {
          const d = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y);
          if (this.pinchDist > 0) this.dist = THREE.MathUtils.clamp(this.dist * (this.pinchDist / d), 7, 32);
          this.pinchDist = d;
        }
        return;
      }
      if (p.role === 'pending' && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 9) p.role = p.zone;
      if (p.role === 'stick') {
        let vx = e.clientX - p.sx;
        let vy = e.clientY - p.sy;
        const l = Math.hypot(vx, vy);
        if (l > STICK_R) {
          vx *= STICK_R / l;
          vy *= STICK_R / l;
        }
        this.stickVec.set(vx / STICK_R, vy / STICK_R);
        this.app.hud.stick(true, p.sx, p.sy, vx * 0.72, vy * 0.72);
      } else if (p.role === 'look') {
        this.yaw -= dx * 0.006;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.004, 0.5, 1.32);
      }
    });
    const end = (e: PointerEvent, canTap: boolean) => {
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (!p) return;
      if (p.zone === 'stick') {
        this.stickVec.set(0, 0);
        this.app.hud.stick(false);
      }
      if (p.role === 'pinch') this.pinchDist = 0;
      if (canTap && p.role === 'pending' && performance.now() - p.t < 600) this.onTap(e.clientX, e.clientY);
    };
    el.addEventListener('pointerup', (e) => end(e, true));
    el.addEventListener('pointercancel', (e) => end(e, false));
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dist = THREE.MathUtils.clamp(this.dist * (1 + Math.sign(e.deltaY) * 0.1), 7, 32);
    }, { passive: false });
    window.addEventListener('keydown', (e) => this.keys.add(e.key.toLowerCase()));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.stickVec.set(0, 0);
    });
  }

  private raycaster = new THREE.Raycaster();

  /** Screen point -> map tile under it. */
  pickTile(clientX: number, clientY: number): Pt | null {
    const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const objs = [...this.pickables, ...[...this.structViews.values()].map((v) => v.group)];
    const hits = this.raycaster.intersectObjects(objs, true);
    let point: THREE.Vector3 | null = null;
    for (const h of hits) {
      const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
      point = h.point.clone().addScaledVector(n, -0.05);
      break;
    }
    if (!point) {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      point = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    }
    if (!point) return null;
    return { x: Math.floor(point.x / TM), y: Math.floor(point.z / TM) };
  }

  private onTap(cx: number, cy: number): void {
    const hud = this.app.hud;
    if (hud.hasModal() || this.introActive || this.action || this.state.dead) return;
    if (hud.isPanelOpen()) {
      hud.closeAll();
      return;
    }
    const tile = this.pickTile(cx, cy);
    if (!tile) return;
    this.tapTile(tile.x, tile.y);
  }

  /** Public so tests/automation can drive the game. */
  tapTile(tx: number, ty: number): void {
    const world = this.world;
    const hud = this.app.hud;
    if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return;
    const s = this.structureAt(tx, ty);
    if (s) {
      const n = STRUCT_SIZE[s.kind];
      this.goNear({ x: s.x, y: s.y, w: n, h: n }, () => this.openStructure(s));
      return;
    }
    const owner = world.owner[ty * world.w + tx];
    if (owner === OWNER_FACTORY) {
      hud.toast(t('toast.factory'));
      return;
    }
    if (owner === OWNER_CHECKPOINT) {
      hud.toast(t('toast.checkpoint'));
      return;
    }
    if (owner >= 0) {
      const l = world.lootables[owner];
      this.walkTo(l.access, () => this.search(l));
      return;
    }
    const tt = world.tiles[ty * world.w + tx];
    if (tt === T.WATER) {
      this.goNear({ x: tx, y: ty, w: 1, h: 1 }, () =>
        this.startAction('act.fill', 1500, 10, 'search', () => {
          addItems(this.state, { dirty_water: 2 });
          setFlag(this.state, 'filled');
          hud.toastItems({ dirty_water: 2 });
        }),
      );
      return;
    }
    this.walkTo({ x: tx, y: ty });
  }

  private walkTo(target: Pt, onArrive?: () => void): boolean {
    const p = this.playerTile();
    const path = findPath(this.world.w, this.world.h, this.isBlocked, p.x, p.y, target.x, target.y);
    if (!path) {
      this.app.hud.toast(t('toast.cannotReach'));
      return false;
    }
    this.setPath(path, onArrive ?? null);
    return true;
  }

  private setPath(path: Pt[], onArrive: (() => void) | null): void {
    this.path = path;
    this.onArrive = onArrive;
    const last = path[path.length - 1];
    if (last) {
      this.destRing.position.set((last.x + 0.5) * TM, 0.2, (last.y + 0.5) * TM);
      (this.destRing.material as THREE.MeshBasicMaterial).opacity = 0.9;
    }
    if (!path.length && onArrive) {
      this.onArrive = null;
      onArrive();
    }
  }

  private goNear(r: { x: number; y: number; w: number; h: number }, onArrive: () => void): void {
    const p = this.playerTile();
    if (p.x >= r.x - 1 && p.x <= r.x + r.w && p.y >= r.y - 1 && p.y <= r.y + r.h) {
      this.path = [];
      onArrive();
      return;
    }
    const cands: Pt[] = [];
    for (let y = r.y - 1; y <= r.y + r.h; y++)
      for (let x = r.x - 1; x <= r.x + r.w; x++)
        if (!(x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) && !this.isBlocked(x, y)) cands.push({ x, y });
    cands.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    for (const c of cands) {
      const path = findPath(this.world.w, this.world.h, this.isBlocked, p.x, p.y, c.x, c.y);
      if (path) {
        this.setPath(path, onArrive);
        return;
      }
    }
    this.app.hud.toast(t('toast.cannotReach'));
  }

  // ------------------------------------------------------------------ actions

  private startAction(label: string, duration: number, minutes: number, pose: Pose, done: () => void, env?: Partial<Env>): void {
    this.action = { label: t(label), started: this.time, duration: duration / 1000, minutes, pose, done, env };
  }

  private faceTile(x: number, y: number): void {
    const dx = (x + 0.5) * TM - this.pos.x;
    const dz = (y + 0.5) * TM - this.pos.z;
    if (Math.hypot(dx, dz) > 0.1) this.yawChar = Math.atan2(dx, dz);
  }

  private search(l: Lootable): void {
    const state = this.state;
    this.faceTile(l.rect.x + (l.rect.w - 1) / 2, l.rect.y + (l.rect.h - 1) / 2);
    if (state.searched.includes(l.id)) {
      this.app.hud.toast(t('toast.nothing'));
      return;
    }
    const tree = l.kind === 'tree';
    const fast = state.profile.profession === 'mechanic' ? 0.6 : 1;
    this.startAction(tree ? 'act.chop' : 'act.search', (tree ? 1900 : 2200) * fast, tree ? 30 : 20, 'search', () => {
      const loot = rollLoot(state.seed, l.id, l.kind, state.profile.profession);
      state.searched.push(l.id);
      if (Object.keys(loot).length) {
        addItems(state, loot);
        this.app.hud.toastItems(loot);
      } else {
        this.app.hud.toast(t('toast.nothing'));
      }
    });
  }

  private openStructure(s: Structure): void {
    const state = this.state;
    const hud = this.app.hud;
    const n = STRUCT_SIZE[s.kind];
    this.faceTile(s.x + (n - 1) / 2, s.y + (n - 1) / 2);
    const wood = state.inventory.wood ?? 0;
    const dirty = state.inventory.dirty_water ?? 0;
    if (s.kind === 'campfire') {
      const lit = (s.fuel ?? 0) > 0;
      hud.ctx(t('build.campfire'), [
        {
          label: `${t(lit ? 'act.refuelOpt' : 'act.lightOpt')} (${t('item.wood')} 1)`,
          enabled: wood > 0 && (s.fuel ?? 0) < 600,
          run: () => {
            removeItems(state, { wood: 1 });
            s.fuel = Math.min(720, (s.fuel ?? 0) + 240);
          },
        },
        {
          label: `${t('act.boilOpt')} (${t('item.dirty_water')} ${Math.min(3, dirty)})`,
          enabled: lit && dirty > 0,
          run: () => {
            const k = Math.min(3, dirty);
            this.startAction('act.boil', 1700, 15, 'search', () => {
              if (removeItems(state, { dirty_water: k })) {
                addItems(state, { water: k });
                setFlag(state, 'boiled');
                hud.toastItems({ water: k });
              }
            });
          },
        },
      ]);
    } else if (s.kind === 'collector') {
      const k = Math.floor(s.stored ?? 0);
      if (k <= 0) {
        hud.toast(t('toast.collectorEmpty'));
        return;
      }
      hud.ctx(t('build.collector'), [{
        label: `${t('act.collectOpt')} (${k})`,
        enabled: true,
        run: () => {
          s.stored = (s.stored ?? 0) - k;
          addItems(state, { water: k });
          hud.toastItems({ water: k });
        },
      }]);
    } else {
      hud.ctx(t('build.shelter'), [{
        label: t('act.restOpt'),
        enabled: true,
        run: () => this.startAction('act.rest', 2800, 240, 'rest', () => {}, { resting: true, sheltered: true }),
      }]);
    }
  }

  build(kind: StructureKind): void {
    const state = this.state;
    const size = STRUCT_SIZE[kind];
    const p = this.playerTile();
    const world = this.world;
    const free = (x: number, y: number) => {
      for (let dy = 0; dy < size; dy++)
        for (let dx = 0; dx < size; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (this.isBlocked(xx, yy) || (xx === p.x && yy === p.y)) return false;
          const tt = world.tiles[yy * world.w + xx];
          if (tt === T.WATER || tt === T.BRIDGE) return false;
        }
      return true;
    };
    let spot: Pt | null = null;
    for (let r = 1; r <= 3 && !spot; r++)
      for (let dy = -r; dy <= r && !spot; dy++)
        for (let dx = -r; dx <= r && !spot; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (free(p.x + dx, p.y + dy)) spot = { x: p.x + dx, y: p.y + dy };
        }
    if (!spot) {
      this.app.hud.toast(t('toast.noRoom'));
      return;
    }
    if (!removeItems(state, RECIPES[kind])) {
      this.app.hud.toast(t('toast.missing'));
      return;
    }
    const s: Structure = { id: `s${state.nextStructureId++}`, kind, x: spot.x, y: spot.y };
    if (kind === 'campfire') s.fuel = 360;
    if (kind === 'collector') s.stored = 0;
    state.structures.push(s);
    this.addStructureView(s);
    this.faceTile(spot.x, spot.y);
    this.app.hud.toast(t('toast.built', { name: t(`build.${kind}`) }));
    this.app.save();
  }

  private addStructureView(s: Structure): void {
    const n = STRUCT_SIZE[s.kind];
    const group = makeStructure(s.kind, s.x * 131 + s.y * 17, this.assets?.props.stone_fire_pit);
    const cx = (s.x + n / 2) * TM;
    const cz = (s.y + n / 2) * TM;
    const tt = this.world.tiles[s.y * this.world.w + s.x];
    const y = tt === T.SIDEWALK ? 0.15 : tt === T.CONCRETE ? 0.02 : 0;
    group.position.set(cx, y, cz);
    this.scene.add(group);
    const view: StructView = { group };
    if (s.kind === 'campfire') view.fire = new Fire(this.scene, this.flames, new THREE.Vector3(cx, y + 0.12, cz), 0.55, 9);
    this.structViews.set(s.id, view);
  }

  private removeView(v: StructView): void {
    this.scene.remove(v.group);
    v.fire?.dispose();
  }

  // ------------------------------------------------------------------ loop

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.time += dt;
    if (!this.built) {
      this.post.render(this.time);
      return;
    }
    const app = this.app;
    const state = this.state;
    const paused = app.hud.hasModal() || this.introActive;

    let pose: Pose = 'idle';
    if (!state.dead && !paused) {
      if (this.action) {
        const a = this.action;
        const p = (this.time - a.started) / a.duration;
        pose = a.pose;
        app.hud.progress(Math.min(1, p), a.label);
        if (p >= 1) {
          this.action = null;
          app.hud.progress(null);
          this.handle(tick(state, a.minutes, { ...this.env(), ...a.env }));
          if (!state.dead) a.done();
        }
      } else {
        const moved = this.moveInput(dt) || (this.movePath(dt) ? this.walkSpeed() : 0);
        if (moved) {
          pose = moved < 2.2 ? 'walk' : 'run';
          this.moveSpeed = moved;
          this.movedOnce = true;
        }
        this.handle(tick(state, dt * TIME_SCALE, this.env()));
      }
    }
    this.character.root.position.copy(this.pos);
    this.character.root.rotation.y = rotateTowards(this.character.root.rotation.y, this.yawChar, dt * 10);
    this.character.update(dt, pose, this.moveSpeed);
    if (this.sky) this.sky.position.copy(this.camera.position);
    this.updateObjectives(dt);

    this.updateLighting(dt);
    this.updateEffects(dt);
    this.updateMarkers();
    this.updateCamera(dt);

    this.hudTimer += dt;
    if (this.hudTimer > 0.25) {
      this.hudTimer = 0;
      app.hud.update(state, app.temp(), app.weather());
    }
    this.saveTimer += dt;
    if (this.saveTimer > 15) {
      this.saveTimer = 0;
      app.save();
    }
    this.post.render(this.time);
    this.adaptQuality(dt);
  }

  private adaptQuality(dt: number): void {
    if (this.introActive || this.app.hud.hasModal()) return;
    this.perfFrames++;
    this.perfTime += dt;
    if (this.perfTime < 3) return;
    const fps = this.perfFrames / this.perfTime;
    this.perfFrames = 0;
    this.perfTime = 0;
    if (fps >= 40 || this.qualityLevel >= 3) return;
    this.qualityLevel++;
    const pr = this.renderer.getPixelRatio();
    if (this.qualityLevel === 1) {
      this.post.bloom.enabled = false;
      this.renderer.setPixelRatio(Math.max(1, pr * 0.8));
    } else if (this.qualityLevel === 2) {
      this.renderer.setPixelRatio(Math.max(0.85, pr * 0.8));
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    } else {
      this.renderer.setPixelRatio(0.75);
      this.character.flashlight.castShadow = false;
    }
    this.onResize();
  }

  private walkSpeed(): number {
    return this.state.profile.profession === 'courier' ? 3.8 : 3.2;
  }

  private movePath(dt: number): boolean {
    if (!this.path.length) return false;
    let budget = this.walkSpeed() * dt;
    while (budget > 0 && this.path.length) {
      const next = this.path[0];
      const tx = (next.x + 0.5) * TM;
      const tz = (next.y + 0.5) * TM;
      const dx = tx - this.pos.x;
      const dz = tz - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.01) this.yawChar = Math.atan2(dx, dz);
      if (d <= budget) {
        this.pos.x = tx;
        this.pos.z = tz;
        budget -= d;
        this.path.shift();
      } else {
        this.pos.x += (dx / d) * budget;
        this.pos.z += (dz / d) * budget;
        budget = 0;
      }
    }
    this.syncTile();
    if (!this.path.length) {
      const cb = this.onArrive;
      this.onArrive = null;
      cb?.();
    }
    return true;
  }

  private moveSpeed = 0;

  /** Thumbstick or keyboard. Returns the speed moved (m/s), 0 when idle. */
  private moveInput(dt: number): number {
    const k = this.keys;
    let fx = 0;
    let fz = 0;
    let speed = this.walkSpeed();
    if (k.has('w') || k.has('arrowup')) fz -= 1;
    if (k.has('s') || k.has('arrowdown')) fz += 1;
    if (k.has('a') || k.has('arrowleft')) fx -= 1;
    if (k.has('d') || k.has('arrowright')) fx += 1;
    if (k.has('shift')) speed = 1.6;
    const sl = this.stickVec.length();
    if (!fx && !fz && sl > 0.18) {
      fx = this.stickVec.x;
      fz = this.stickVec.y;
      // Light push walks, full push runs.
      speed = sl < 0.7 ? 1.6 : this.walkSpeed();
    }
    if (!fx && !fz) return 0;
    this.moveDir(dt, fx, fz, speed);
    return speed;
  }

  private moveDir(dt: number, fx: number, fz: number, speed: number): void {
    this.path = [];
    this.onArrive = null;
    // Camera-relative directions.
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    let dx = fx * cy + fz * sy;
    let dz = -fx * sy + fz * cy;
    const l = Math.hypot(dx, dz);
    dx /= l;
    dz /= l;
    this.yawChar = Math.atan2(dx, dz);
    const step = speed * dt;
    const r = 0.35;
    const freeAt = (x: number, z: number) =>
      !this.isBlocked(Math.floor((x + Math.sign(dx) * r) / TM), Math.floor(z / TM)) &&
      !this.isBlocked(Math.floor(x / TM), Math.floor((z + Math.sign(dz) * r) / TM));
    const nx = this.pos.x + dx * step;
    const nz = this.pos.z + dz * step;
    if (freeAt(nx, nz)) {
      this.pos.x = nx;
      this.pos.z = nz;
    } else if (freeAt(nx, this.pos.z)) this.pos.x = nx;
    else if (freeAt(this.pos.x, nz)) this.pos.z = nz;
    this.syncTile();
  }

  // ------------------------------------------------------------------ goals

  private updateObjectives(dt: number): void {
    const hud = this.app.hud;
    const state = this.state;
    const blocked = this.introActive || hud.hasModal() || state.dead;
    this.objTimer += dt;
    if (this.objTimer > 0.4 && !blocked) {
      this.objTimer = 0;
      const done = advance(state, this.world);
      if (done.length) {
        hud.objectiveDone();
        this.app.save();
      }
      const id = currentObjective(state);
      if (id === null && this.objective !== null) this.freeUntil = this.time + 7;
      this.objective = id;
      if (id) {
        const hintKey = id === 'move' ? (this.coarse ? 'obj.moveHint.touch' : 'obj.moveHint.mouse') : `obj.${id}Hint`;
        hud.objective(t(`obj.${id}`), t(hintKey), progressOf(id, state));
        this.objTarget = targetOf(id, state, this.world, this.playerTile());
      } else {
        hud.objective(this.time < this.freeUntil ? t('obj.free') : null);
        this.objTarget = null;
      }
      hud.highlightBuild(
        (id === 'campfire' && canAfford(state, RECIPES.campfire)) || (id === 'shelter' && canAfford(state, RECIPES.shelter)),
      );
    }
    hud.controlsHint(!blocked && this.coarse && this.objective === 'move' && !this.movedOnce);

    // Beacon in the world, arrow at the screen edge when it is out of view.
    const tgt = this.objTarget;
    const p = this.playerTile();
    const far = tgt ? Math.hypot(tgt.x - p.x, tgt.y - p.y) > 1.5 : false;
    const show = !!tgt && far && !blocked;
    this.beaconMat.uniforms.uTime.value = this.time;
    const a = this.beaconMat.uniforms.uAlpha;
    a.value += ((show ? 1 : 0) - a.value) * Math.min(1, dt * 4);
    this.beacon.visible = a.value > 0.02;
    if (!tgt || !show) {
      hud.arrow(false);
      return;
    }
    const tt = this.world.tiles[tgt.y * this.world.w + tgt.x];
    const wp = new THREE.Vector3((tgt.x + 0.5) * TM, tt === T.SIDEWALK ? 0.15 : tt === T.WATER ? -0.4 : 0, (tgt.y + 0.5) * TM);
    this.beacon.position.copy(wp);
    const ring = this.beacon.getObjectByName('ring')!;
    ring.scale.setScalar(1 + 0.15 * Math.sin(this.time * 3));
    const v = wp.clone().add(new THREE.Vector3(0, 1, 0)).project(this.camera);
    const W = window.innerWidth;
    const H = window.innerHeight;
    const behind = v.z > 1;
    const onScreen = !behind && Math.abs(v.x) < 0.88 && Math.abs(v.y) < 0.8;
    if (onScreen) {
      hud.arrow(false);
      return;
    }
    let dx = v.x;
    let dy = -v.y;
    if (behind) {
      dx = -dx;
      dy = -dy;
    }
    const ang = Math.atan2(dy * H, dx * W);
    const m = 46;
    const cx = W / 2;
    const cy = H / 2;
    const k = Math.min((cx - m) / Math.abs(Math.cos(ang) || 1e-6), (cy - m) / Math.abs(Math.sin(ang) || 1e-6));
    hud.arrow(true, cx + Math.cos(ang) * k, cy + Math.sin(ang) * k, ang);
  }

  private syncTile(): void {
    const p = this.playerTile();
    this.state.player.x = p.x;
    this.state.player.y = p.y;
    const tt = this.world.tiles[p.y * this.world.w + p.x];
    const targetY = tt === T.SIDEWALK ? 0.15 : tt === T.BRIDGE ? 0.12 : 0;
    this.pos.y += (targetY - this.pos.y) * 0.3;
  }

  private updateLighting(dt: number): void {
    const state = this.state;
    const hour = hourOf(state.time);
    const night = nightFactor(hour);
    const weather = this.app.weather();
    const overcast = weather === 'rain' ? 0.45 : weather === 'cloudy' ? 0.68 : 1;
    const elev = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI));
    const dusk = Math.max(0, 1 - Math.abs(hour - 18.5) / 1.6) + Math.max(0, 1 - Math.abs(hour - 6) / 1.4);

    // Sun by day, a cold moon by night.
    const az = ((hour - 6) / 12) * Math.PI;
    const dir = night < 0.5
      ? new THREE.Vector3(Math.cos(az) * 70, 25 + elev * 85, 45)
      : new THREE.Vector3(-40, 90, -30);
    this.sun.position.copy(this.target).add(dir);
    this.sun.target.position.copy(this.target);
    // Snap the shadow camera to texels to stop shimmering.
    const texel = 68 / this.sun.shadow.mapSize.x;
    this.sun.position.x = Math.round(this.sun.position.x / texel) * texel;
    this.sun.position.z = Math.round(this.sun.position.z / texel) * texel;
    this.sun.target.position.x = Math.round(this.sun.target.position.x / texel) * texel;
    this.sun.target.position.z = Math.round(this.sun.target.position.z / texel) * texel;

    const dayI = (0.35 + elev * 2.4) * overcast;
    this.sun.intensity = THREE.MathUtils.lerp(dayI, 0.38, night);
    this.sun.color.copy(night > 0.5 ? new THREE.Color('#8ea3c7') : lerpColor('#fff0dc', '#ff9a5e', Math.min(1, dusk)));
    this.hemi.intensity = THREE.MathUtils.lerp(0.85 * (0.6 + 0.4 * overcast), 0.3, night);
    this.hemi.color.copy(lerpColor(weather === 'rain' ? '#7d858c' : '#a3abb2', '#3a4a6a', night));
    this.hemi.groundColor.copy(lerpColor('#3b352e', '#0b0c10', night));
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.55 * overcast + 0.25, 0.05, night) * this.envBoost;

    let fogCol = weather === 'rain' ? lerpColor('#5f666c', '#0a0d12', night) : lerpColor('#8c9297', '#0a0d12', night);
    fogCol = fogCol.lerp(new THREE.Color('#5a4a40'), Math.min(1, dusk) * 0.45 * (1 - night));
    this.fog.color.copy(fogCol);
    this.scene.background = fogCol;
    if (this.sky) {
      const u = (this.sky.material as THREE.ShaderMaterial).uniforms;
      u.uNightK.value = night;
      u.uFog.value.copy(fogCol);
      u.uBright.value = (weather === 'rain' ? 0.55 : weather === 'cloudy' ? 0.8 : 1) * (1 - 0.35 * Math.min(1, dusk));
    }
    const fogTarget = ((weather === 'rain' ? 0.02 : weather === 'cloudy' ? 0.014 : 0.011) + night * 0.01) * (1 - 0.6 * this.intro);
    this.fog.density += (fogTarget - this.fog.density) * Math.min(1, dt);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.12, 1.6, night);

    // Practical lights only matter in the dark.
    const flicker = 0.85 + Math.sin(this.time * 9) * 0.07 + Math.sin(this.time * 23) * 0.05;
    this.character.flashlight.intensity = night > 0.25 ? 90 * night : 0;
    if (this.built) {
      this.built.litWindows.emissiveIntensity = (0.15 + night * 2.4) * flicker;
      for (const [i, sgn] of this.built.signs.entries()) {
        const on = Math.sin(this.time * (1.3 + i * 0.7)) > -0.75 || Math.random() > 0.97;
        sgn.emissiveIntensity = on ? 0.4 + night * 2.2 : 0.05;
      }
      this.built.water.normalMap!.offset.set(this.time * 0.008, this.time * 0.013);
    }
    for (const l of this.floodlights) l.intensity = night > 0.2 ? 340 * night : 0;
    for (const g of this.floodGlows) (g.material as THREE.SpriteMaterial).opacity = night * 0.9;
    this.rain.intensity += ((weather === 'rain' ? 1 : 0) - this.rain.intensity) * Math.min(1, dt * 0.8);
    this.app.audio.setWeather(weather === 'rain' ? 1 : 0, night);
  }

  private updateEffects(dt: number): void {
    const night = nightFactor(hourOf(this.state.time));
    for (const c of this.columns) c.update(dt);
    this.smoke.update(dt, this.wind, THREE.MathUtils.lerp(1, 0.18, night));
    this.flames.update(dt, this.wind.clone().multiplyScalar(0.2));
    this.plantFire?.update(dt);
    let fireNear = 0;
    for (const [id, v] of this.structViews) {
      const s = this.state.structures.find((x) => x.id === id);
      if (!s || !v.fire) continue;
      v.fire.active = (s.fuel ?? 0) > 0;
      v.fire.update(dt);
      const embers = v.group.getObjectByName('embers') as THREE.Mesh | undefined;
      if (embers) (embers.material as THREE.MeshStandardMaterial).emissiveIntensity = v.fire.active ? 1.2 + Math.random() * 0.6 : 0;
      if (v.fire.active) fireNear = Math.max(fireNear, 1 - Math.min(1, v.group.position.distanceTo(this.pos) / 12));
    }
    this.app.audio.setFire(fireNear);
    this.rain.update(dt, this.target);
    const dm = this.destRing.material as THREE.MeshBasicMaterial;
    dm.opacity = this.path.length ? 0.55 + Math.sin(this.time * 6) * 0.25 : Math.max(0, dm.opacity - dt * 2);
  }

  private updateMarkers(): void {
    const pt = this.playerTile();
    const near: Lootable[] = [];
    for (const l of this.world.lootables) {
      if (Math.abs(l.access.x - pt.x) + Math.abs(l.access.y - pt.y) > 7) continue;
      if (this.state.searched.includes(l.id)) continue;
      near.push(l);
    }
    near.sort((a, b) => Math.hypot(a.access.x - pt.x, a.access.y - pt.y) - Math.hypot(b.access.x - pt.x, b.access.y - pt.y));
    const pulse = 0.35 + 0.25 * Math.sin(this.time * 3);
    this.rings.forEach((r, i) => {
      const l = near[i];
      r.visible = !!l && !this.introActive;
      if (!l) return;
      const tt = this.world.tiles[l.access.y * this.world.w + l.access.x];
      r.position.set((l.access.x + 0.5) * TM, (tt === T.SIDEWALK ? 0.15 : 0) + 0.03, (l.access.y + 0.5) * TM);
      (r.material as THREE.MeshBasicMaterial).opacity = pulse;
    });
  }

  private updateCamera(dt: number): void {
    const desired = this.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
    this.target.lerp(desired, Math.min(1, dt * 6));
    const rig = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist,
      Math.sin(this.pitch) * this.dist,
      Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist,
    ).add(this.target);

    if (this.introActive || this.intro > 0) {
      this.introT += dt;
      if (!this.introActive) this.intro = Math.max(0, this.intro - dt / 3.2);
      const f = this.world.factory;
      const c = new THREE.Vector3((f.x + f.w / 2) * TM, 0, (f.y + f.h / 2) * TM);
      const a = this.introT * 0.05 + 0.6;
      const shot = new THREE.Vector3(c.x + Math.sin(a) * 42, 30, c.z + Math.cos(a) * 42);
      const look = c.clone().lerp(this.target, 0.25).add(new THREE.Vector3(0, 8, 0));
      const k = easeInOut(this.intro);
      this.camera.position.copy(rig).lerp(shot, k);
      const lookAt = this.target.clone().lerp(look, k);
      this.camera.lookAt(lookAt);
      cutUniforms.uCutOn.value = k > 0.5 ? 0 : 1;
      cutUniforms.uCutA.value.copy(this.camera.position);
      cutUniforms.uCutB.value.copy(this.pos).add(new THREE.Vector3(0, 1.0, 0));
      return;
    }
    this.camera.position.copy(rig);
    this.camera.lookAt(this.target);
    cutUniforms.uCutOn.value = 1;
    cutUniforms.uCutA.value.copy(this.camera.position);
    cutUniforms.uCutB.value.copy(this.pos).add(new THREE.Vector3(0, 1.0, 0));
  }

  private handle(events: SimEvent[]): void {
    const hud = this.app.hud;
    for (const e of events) {
      switch (e.type) {
        case 'newDay':
          hud.toast(t('toast.newDay', { n: e.day }));
          this.app.save();
          break;
        case 'fireOut':
          hud.toast(t('toast.fireOut'));
          break;
        case 'warn':
          hud.toast(t(e.need === 'water' ? 'toast.thirsty' : e.need === 'food' ? 'toast.hungry' : 'toast.cold'));
          break;
        case 'death':
          this.path = [];
          this.app.save();
          hud.closeAll();
          hud.death(this.state, () => this.app.newWorld());
          break;
      }
    }
  }
}

interface PointerInfo {
  x: number;
  y: number;
  sx: number;
  sy: number;
  t: number;
  /** Where it started: the thumbstick zone or the camera zone. */
  zone: 'stick' | 'look';
  /** What it turned into once it moved. */
  role: 'pending' | 'stick' | 'look' | 'pinch';
}

/** Sky sphere blending a day and a night photo sky, tinted toward the fog at the horizon. */
function makeSkyDome(day: THREE.Texture, night: THREE.Texture): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: day },
      uNight: { value: night },
      uNightK: { value: 0 },
      uFog: { value: new THREE.Color() },
      uBright: { value: 1 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vDir; uniform sampler2D uDay; uniform sampler2D uNight; uniform float uNightK; uniform vec3 uFog; uniform float uBright;
      void main(){
        vec3 d = normalize(vDir);
        vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415926 + 0.5);
        vec3 dayC = texture2D(uDay, uv).rgb;
        vec3 nightC = texture2D(uNight, uv).rgb * vec3(0.12, 0.15, 0.24);
        vec3 c = mix(dayC, nightC, uNightK) * uBright;
        float h = smoothstep(-0.02, 0.28, d.y);
        gl_FragColor = vec4(mix(uFog, c, h), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(320, 40, 20), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

function rotateTowards(from: number, to: number, maxStep: number): number {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + THREE.MathUtils.clamp(d, -maxStep, maxStep);
}

function easeInOut(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}
