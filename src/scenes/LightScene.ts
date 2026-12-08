import Phaser from 'phaser';
import type { App } from '../app';
import { TILE } from '../world/gen';
import { hourOf } from '../sim/state';

/** 0 during the day, 1 at night, smooth at dusk/dawn. */
export function nightFactor(hour: number): number {
  if (hour >= 7 && hour < 18) return 0;
  if (hour >= 20 || hour < 5) return 1;
  if (hour >= 18) return (hour - 18) / 2;
  return 1 - (hour - 5) / 2;
}

/** Screen-space overlay: darkness with lights cut out of it, and rain. */
export class LightScene extends Phaser.Scene {
  private rt!: Phaser.GameObjects.RenderTexture;
  private lightImg!: Phaser.GameObjects.Image;
  private rain!: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor() {
    super('light');
  }

  create(): void {
    const { width, height } = this.scale;
    this.rt = this.add.renderTexture(0, 0, width, height).setOrigin(0);
    this.lightImg = this.make.image({ key: 'light', add: false });
    this.rain = this.add.particles(0, 0, 'rain', {
      x: { onEmit: () => Phaser.Math.Between(-60, this.scale.width + 60) },
      y: -20,
      lifespan: 1000,
      speedY: { min: 750, max: 950 },
      speedX: -110,
      rotate: 8,
      quantity: 3,
      frequency: 14,
      alpha: { start: 0.6, end: 0.2 },
      emitting: false,
    });
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.onResize, this));
  }

  private onResize(size: Phaser.Structs.Size): void {
    this.rt.resize(size.width, size.height);
  }

  update(): void {
    const app = this.registry.get('app') as App | undefined;
    const game = this.scene.get('game') as Phaser.Scene & { player?: Phaser.GameObjects.Image };
    if (!app || !game?.player || !game.scene.isActive()) return;
    const state = app.state;
    const cam = game.cameras.main;
    const weather = app.weather();
    const night = nightFactor(hourOf(state.time));
    const base = weather === 'rain' ? 0.2 : weather === 'cloudy' ? 0.08 : 0;
    const alpha = Math.max(0.88 * night, base);

    this.rain.emitting = weather === 'rain';

    this.rt.clear();
    if (alpha < 0.01) return;
    this.rt.fill(0x04070d, alpha);
    if (night < 0.05) return;

    const z = cam.zoom;
    const view = cam.worldView;
    const cut = (wx: number, wy: number, radius: number, strength = 1) => {
      const sx = (wx - view.x) * z;
      const sy = (wy - view.y) * z;
      const r = radius * z;
      if (sx < -r || sy < -r || sx > this.scale.width + r || sy > this.scale.height + r) return;
      this.lightImg.setPosition(sx, sy).setScale((r * 2) / 256).setAlpha(strength);
      this.rt.erase(this.lightImg);
    };

    cut(game.player.x, game.player.y, 4.6 * TILE);
    for (const s of state.structures) {
      if (s.kind === 'campfire' && (s.fuel ?? 0) > 0) {
        cut((s.x + 0.5) * TILE, (s.y + 0.5) * TILE, (4 + Math.random() * 0.3) * TILE);
      }
    }
    for (const f of app.world.floodlights) cut(f.x * TILE, f.y * TILE, 5.5 * TILE, 0.9);
  }
}
