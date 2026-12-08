import Phaser from 'phaser';
import type { App } from '../app';
import { t } from '../core/i18n';
import {
  bakeWorld, paintCampfire, paintCollector, paintLight, paintMarker, paintPlayer, paintRain, paintShelter, paintSoft,
} from '../art/paint';
import { RECIPES, type StructureKind } from '../data/items';
import { OWNER_CHECKPOINT, OWNER_FACTORY, T, TILE, type Lootable, type Pt } from '../world/gen';
import { findPath } from '../world/path';
import { rollLoot, tick, TIME_SCALE, type Env, type SimEvent } from '../sim/sim';
import { addItems, removeItems, type Structure } from '../sim/state';

interface Action {
  label: string;
  started: number;
  duration: number;
  minutes: number;
  env?: Partial<Env>;
  done: () => void;
}

const STRUCT_SIZE: Record<StructureKind, number> = { campfire: 1, collector: 1, shelter: 2 };

export class GameScene extends Phaser.Scene {
  app!: App;
  player!: Phaser.GameObjects.Image;
  private px = 0;
  private py = 0;
  private path: Pt[] = [];
  private onArrive: (() => void) | null = null;
  private action: Action | null = null;
  private markers: Phaser.GameObjects.Image[] = [];
  private structSprites = new Map<string, Phaser.GameObjects.Image>();
  private glows = new Map<string, Phaser.GameObjects.Image>();
  private downAt: { x: number; y: number } | null = null;
  private hudTimer = 0;
  private saveTimer = 0;
  private facing = 0;
  blocked = false;

  constructor() {
    super('game');
  }

  create(): void {
    this.app = this.registry.get('app') as App;
    const { world, state } = this.app;
    this.path = [];
    this.onArrive = null;
    this.action = null;
    this.markers = [];
    this.structSprites.clear();
    this.glows.clear();

    this.ensureTextures();
    this.add.image(0, 0, 'world').setOrigin(0).setDepth(0);

    world.lootables.forEach((l) => {
      const m = this.add.image((l.rect.x + l.rect.w / 2) * TILE, (l.rect.y + l.rect.h / 2) * TILE, 'marker');
      m.setDepth(6).setVisible(false);
      this.markers.push(m);
    });

    for (const s of state.structures) this.addStructureSprite(s);

    this.px = (state.player.x + 0.5) * TILE;
    this.py = (state.player.y + 0.5) * TILE;
    this.player = this.add.image(this.px, this.py, 'player').setDepth(10);

    for (const s of world.stacks) {
      this.add.particles(s.x * TILE, s.y * TILE, 'soft', {
        lifespan: 7000,
        speedX: { min: 6, max: 16 },
        speedY: { min: -20, max: -10 },
        scale: { start: 0.7, end: 3.4 },
        alpha: { start: 0.32, end: 0 },
        tint: 0x55524f,
        frequency: 240,
        rotate: { min: 0, max: 360 },
      }).setDepth(20);
    }

    const cam = this.cameras.main;
    cam.setBounds(0, 0, world.w * TILE, world.h * TILE);
    cam.startFollow(this.player, true, 0.12, 0.12);
    cam.setBackgroundColor('#0b0d10');
    this.applyZoom();
    this.scale.on('resize', this.applyZoom, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.applyZoom, this));

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.downAt = { x: p.x, y: p.y };
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!this.downAt) return;
      const moved = Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y);
      this.downAt = null;
      if (moved > 12) return;
      this.onTap(p.worldX, p.worldY);
    });

    if (!this.scene.isActive('light')) this.scene.launch('light');
    this.app.hud.update(state, this.app.temp(), this.app.weather());
  }

  private ensureTextures(): void {
    const tex = this.textures;
    if (tex.exists('world')) tex.remove('world');
    tex.addCanvas('world', bakeWorld(this.app.world));
    const once: [string, () => HTMLCanvasElement][] = [
      ['player', paintPlayer],
      ['light', () => paintLight(256)],
      ['soft', () => paintSoft(32)],
      ['rain', paintRain],
      ['marker', paintMarker],
      ['campfire_on', () => paintCampfire(true)],
      ['campfire_off', () => paintCampfire(false)],
      ['collector', paintCollector],
      ['shelter', paintShelter],
    ];
    for (const [key, fn] of once) if (!tex.exists(key)) tex.addCanvas(key, fn());
  }

  private applyZoom(): void {
    const { width, height } = this.scale;
    this.cameras.main.setZoom(Phaser.Math.Clamp(Math.min(width, height) / 440, 0.9, 1.6));
  }

  // --- World queries -------------------------------------------------------

  structureAt(x: number, y: number): Structure | undefined {
    return this.app.state.structures.find((s) => {
      const n = STRUCT_SIZE[s.kind];
      return x >= s.x && y >= s.y && x < s.x + n && y < s.y + n;
    });
  }

  isBlocked = (x: number, y: number): boolean => {
    const w = this.app.world;
    if (x < 0 || y < 0 || x >= w.w || y >= w.h) return true;
    return w.blocked[y * w.w + x] === 1 || this.structureAt(x, y) !== undefined;
  };

  playerTile(): Pt {
    return { x: Math.floor(this.px / TILE), y: Math.floor(this.py / TILE) };
  }

  env(): Env {
    const p = this.playerTile();
    let nearFire = false;
    let sheltered = false;
    for (const s of this.app.state.structures) {
      const cx = s.x + STRUCT_SIZE[s.kind] / 2;
      const cy = s.y + STRUCT_SIZE[s.kind] / 2;
      const d = Math.hypot(p.x + 0.5 - cx, p.y + 0.5 - cy);
      if (s.kind === 'campfire' && (s.fuel ?? 0) > 0 && d <= 3) nearFire = true;
      if (s.kind === 'shelter' && d <= 2.2) sheltered = true;
    }
    return { nearFire, sheltered, resting: false };
  }

  // --- Input ---------------------------------------------------------------

  private onTap(wx: number, wy: number): void {
    if (this.app.hud.hasModal() || this.action || this.app.state.dead) return;
    if (this.app.hud.isPanelOpen()) {
      this.app.hud.closeAll();
      return;
    }
    const world = this.app.world;
    const tx = Math.floor(wx / TILE);
    const ty = Math.floor(wy / TILE);
    if (tx < 0 || ty < 0 || tx >= world.w || ty >= world.h) return;

    const s = this.structureAt(tx, ty);
    if (s) {
      const n = STRUCT_SIZE[s.kind];
      this.goNear({ x: s.x, y: s.y, w: n, h: n }, () => this.openStructure(s));
      return;
    }
    const owner = world.owner[ty * world.w + tx];
    if (owner === OWNER_FACTORY) {
      this.app.hud.toast(t('toast.factory'));
      return;
    }
    if (owner === OWNER_CHECKPOINT) {
      this.app.hud.toast(t('toast.checkpoint'));
      return;
    }
    if (owner >= 0) {
      const l = world.lootables[owner];
      this.walkTo(l.access, () => this.search(l, owner));
      return;
    }
    if (world.tiles[ty * world.w + tx] === T.WATER) {
      this.goNear({ x: tx, y: ty, w: 1, h: 1 }, () =>
        this.startAction('act.fill', 1400, 10, () => {
          addItems(this.app.state, { dirty_water: 2 });
          this.app.hud.toastItems({ dirty_water: 2 });
        }),
      );
      return;
    }
    this.walkTo({ x: tx, y: ty });
  }

  private walkTo(target: Pt, onArrive?: () => void): boolean {
    const p = this.playerTile();
    const path = findPath(this.app.world.w, this.app.world.h, this.isBlocked, p.x, p.y, target.x, target.y);
    if (!path) {
      this.app.hud.toast(t('toast.cannotReach'));
      return false;
    }
    this.path = path;
    this.onArrive = onArrive ?? null;
    if (!path.length && onArrive) {
      this.onArrive = null;
      onArrive();
    }
    return true;
  }

  /** Walk to the closest free tile next to a rectangle, then act. */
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
    const world = this.app.world;
    for (const c of cands) {
      const path = findPath(world.w, world.h, this.isBlocked, p.x, p.y, c.x, c.y);
      if (path) {
        this.path = path;
        this.onArrive = onArrive;
        return;
      }
    }
    this.app.hud.toast(t('toast.cannotReach'));
  }

  // --- Actions ---------------------------------------------------------------

  private startAction(label: string, duration: number, minutes: number, done: () => void, env?: Partial<Env>): void {
    this.action = { label: t(label), started: this.time.now, duration, minutes, done, env };
  }

  private search(l: Lootable, index: number): void {
    const state = this.app.state;
    if (state.searched.includes(l.id)) {
      this.app.hud.toast(t('toast.nothing'));
      return;
    }
    const isTree = l.kind === 'tree';
    const fast = state.profile.profession === 'mechanic' ? 0.6 : 1;
    this.startAction(isTree ? 'act.chop' : 'act.search', (isTree ? 1800 : 2000) * fast, isTree ? 30 : 20, () => {
      const loot = rollLoot(state.seed, l.id, l.kind, state.profile.profession);
      state.searched.push(l.id);
      this.markers[index]?.setVisible(false);
      if (Object.keys(loot).length) {
        addItems(state, loot);
        this.app.hud.toastItems(loot);
      } else {
        this.app.hud.toast(t('toast.nothing'));
      }
    });
  }

  private openStructure(s: Structure): void {
    const state = this.app.state;
    const hud = this.app.hud;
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
            this.refreshStructure(s);
          },
        },
        {
          label: `${t('act.boilOpt')} (${t('item.dirty_water')} ${Math.min(3, dirty)})`,
          enabled: lit && dirty > 0,
          run: () => {
            const n = Math.min(3, dirty);
            this.startAction('act.boil', 1600, 15, () => {
              if (removeItems(state, { dirty_water: n })) {
                addItems(state, { water: n });
                hud.toastItems({ water: n });
              }
            });
          },
        },
      ]);
    } else if (s.kind === 'collector') {
      const n = Math.floor(s.stored ?? 0);
      if (n <= 0) {
        hud.toast(t('toast.collectorEmpty'));
        return;
      }
      hud.ctx(t('build.collector'), [{
        label: `${t('act.collectOpt')} (${n})`,
        enabled: true,
        run: () => {
          s.stored = (s.stored ?? 0) - n;
          addItems(state, { water: n });
          hud.toastItems({ water: n });
        },
      }]);
    } else if (s.kind === 'shelter') {
      hud.ctx(t('build.shelter'), [{
        label: t('act.restOpt'),
        enabled: true,
        run: () => this.startAction('act.rest', 2600, 240, () => {}, { resting: true, sheltered: true }),
      }]);
    }
  }

  build(kind: StructureKind): void {
    const state = this.app.state;
    const size = STRUCT_SIZE[kind];
    const p = this.playerTile();
    const world = this.app.world;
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
    for (let r = 1; r <= 3 && !spot; r++) {
      for (let dy = -r; dy <= r && !spot; dy++)
        for (let dx = -r; dx <= r && !spot; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (free(p.x + dx, p.y + dy)) spot = { x: p.x + dx, y: p.y + dy };
        }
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
    this.addStructureSprite(s);
    this.app.hud.toast(t('toast.built', { name: t(`build.${kind}`) }));
    this.app.save();
  }

  private addStructureSprite(s: Structure): void {
    const n = STRUCT_SIZE[s.kind];
    const key = s.kind === 'campfire' ? ((s.fuel ?? 0) > 0 ? 'campfire_on' : 'campfire_off') : s.kind;
    const img = this.add.image((s.x + n / 2) * TILE, (s.y + n / 2) * TILE, key).setDepth(5);
    this.structSprites.set(s.id, img);
    if (s.kind === 'campfire') {
      const glow = this.add.image(img.x, img.y, 'light').setDepth(11).setBlendMode(Phaser.BlendModes.ADD);
      glow.setTint(0xff9a4a).setScale(0.9).setAlpha(0.22);
      this.glows.set(s.id, glow);
      this.add.particles(img.x, img.y, 'soft', {
        lifespan: 700, speedY: { min: -40, max: -20 }, speedX: { min: -6, max: 6 },
        scale: { start: 0.35, end: 0.05 }, alpha: { start: 0.9, end: 0 }, tint: [0xffc070, 0xff7a30],
        frequency: 70, blendMode: Phaser.BlendModes.ADD,
        emitting: true,
      }).setDepth(12).setName(`fire-${s.id}`);
    }
    this.refreshStructure(s);
  }

  private refreshStructure(s: Structure): void {
    if (s.kind !== 'campfire') return;
    const lit = (s.fuel ?? 0) > 0;
    this.structSprites.get(s.id)?.setTexture(lit ? 'campfire_on' : 'campfire_off');
    this.glows.get(s.id)?.setVisible(lit);
    const em = this.children.getByName(`fire-${s.id}`) as Phaser.GameObjects.Particles.ParticleEmitter | null;
    if (em) em.emitting = lit;
  }

  // --- Loop ------------------------------------------------------------------

  update(time: number, delta: number): void {
    const app = this.app;
    const state = app.state;
    if (state.dead) return;
    const dt = Math.min(delta, 100);
    if (app.hud.hasModal()) return;

    if (this.action) {
      const a = this.action;
      const p = (time - a.started) / a.duration;
      app.hud.progress(Math.min(1, p), a.label);
      if (p >= 1) {
        this.action = null;
        app.hud.progress(null);
        const env = { ...this.env(), ...a.env };
        this.handle(tick(state, a.minutes, env));
        if (!state.dead) a.done();
      }
    } else {
      this.move(dt);
      if (!this.app.hud.hasModal()) this.handle(tick(state, (dt / 1000) * TIME_SCALE, this.env()));
    }

    // Markers: only nearby, unsearched spots hint at themselves.
    const pt = this.playerTile();
    const pulse = 0.45 + 0.35 * Math.sin(time / 380);
    app.world.lootables.forEach((l, i) => {
      const m = this.markers[i];
      if (!m) return;
      const near = Math.abs(l.access.x - pt.x) + Math.abs(l.access.y - pt.y) <= 6;
      const show = near && !state.searched.includes(l.id);
      m.setVisible(show);
      if (show) m.setAlpha(pulse);
    });

    // Fire flicker.
    for (const [id, g] of this.glows) {
      if (!g.visible) continue;
      g.setAlpha(0.18 + Math.random() * 0.08);
      const s = state.structures.find((x) => x.id === id);
      if (s && (s.fuel ?? 0) <= 0) this.refreshStructure(s);
    }

    this.hudTimer += delta;
    if (this.hudTimer > 250) {
      this.hudTimer = 0;
      app.hud.update(state, app.temp(), app.weather());
    }
    this.saveTimer += delta;
    if (this.saveTimer > 15000) {
      this.saveTimer = 0;
      app.save();
    }
  }

  private move(dt: number): void {
    if (!this.path.length) return;
    const speed = (this.app.state.profile.profession === 'courier' ? 4 : 3.3) * TILE;
    let budget = (speed * dt) / 1000;
    while (budget > 0 && this.path.length) {
      const next = this.path[0];
      const tx = (next.x + 0.5) * TILE;
      const ty = (next.y + 0.5) * TILE;
      const dx = tx - this.px;
      const dy = ty - this.py;
      const d = Math.hypot(dx, dy);
      if (d > 0.01) this.facing = Math.atan2(dy, dx) + Math.PI / 2;
      if (d <= budget) {
        this.px = tx;
        this.py = ty;
        budget -= d;
        this.path.shift();
      } else {
        this.px += (dx / d) * budget;
        this.py += (dy / d) * budget;
        budget = 0;
      }
    }
    this.player.setPosition(this.px, this.py);
    this.player.rotation = Phaser.Math.Angle.RotateTo(this.player.rotation, this.facing, 0.25);
    const bob = 1 + Math.sin(this.time.now / 90) * 0.03;
    this.player.setScale(bob);
    const p = this.playerTile();
    this.app.state.player.x = p.x;
    this.app.state.player.y = p.y;
    if (!this.path.length) {
      this.player.setScale(1);
      const cb = this.onArrive;
      this.onArrive = null;
      cb?.();
    }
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
          hud.death(this.app.state, () => this.app.newWorld());
          break;
      }
    }
  }
}
