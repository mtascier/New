import Phaser from 'phaser';
import { getLang, setLang, t } from './core/i18n';
import { randomSeed } from './core/rng';
import { GameScene } from './scenes/GameScene';
import { LightScene } from './scenes/LightScene';
import { Hud } from './ui/hud';
import { generateWorld, type World } from './world/gen';
import { applyOffline, temperature, useItem, weatherFor } from './sim/sim';
import type { ItemId } from './data/items';
import { clearGame, loadGame, saveGame, saveSettings } from './sim/save';
import { createProfile, createState, dayOf, type GameState } from './sim/state';

export class App {
  state!: GameState;
  world!: World;
  hud: Hud;
  game: Phaser.Game;

  constructor() {
    this.hud = new Hud(document.getElementById('ui')!, {
      useItem: (id) => this.useItem(id),
      build: (kind) => this.scene()?.build(kind),
      newWorld: () => this.newWorld(),
      toggleLang: () => {
        setLang(getLang() === 'tr' ? 'en' : 'tr');
        saveSettings({ lang: getLang() });
        this.hud.relabel();
      },
      setBlocked: (b) => {
        const s = this.scene();
        if (s) s.blocked = b;
      },
    });

    this.load();

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#0b0d10',
      scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
      render: { antialias: true, pixelArt: false },
      scene: [],
      callbacks: {
        preBoot: (game) => game.registry.set('app', this),
      },
    });
    this.game.scene.add('game', GameScene, false);
    this.game.scene.add('light', LightScene, false);
    this.game.scene.start('game');

    const persist = () => this.save();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) persist();
      else this.resume();
    });
    window.addEventListener('pagehide', persist);
  }

  private load(): void {
    const saved = loadGame();
    if (saved && !saved.dead) {
      this.state = saved;
      this.world = generateWorld(saved.seed, saved.profile.town);
      const sum = applyOffline(this.state, Date.now(), { nearFire: false, sheltered: false, resting: false });
      if (sum) queueMicrotask(() => this.hud.offline(sum));
      this.save();
    } else {
      this.fresh();
    }
  }

  private fresh(): void {
    const seed = randomSeed();
    const profile = createProfile(seed);
    this.world = generateWorld(seed, profile.town);
    this.state = createState(seed, this.world.start, profile);
    this.save();
    queueMicrotask(() => this.hud.intro(this.state, () => {}));
  }

  /** Returning to a backgrounded tab/app: apply the time spent away. */
  private resume(): void {
    if (!this.state || this.state.dead) return;
    const sum = applyOffline(this.state, Date.now(), this.scene()?.env() ?? { nearFire: false, sheltered: false, resting: false });
    if (sum) this.hud.offline(sum);
    this.save();
  }

  scene(): GameScene | undefined {
    return this.game?.scene.getScene('game') as GameScene | undefined;
  }

  save(): void {
    if (this.state) saveGame(this.state);
  }

  newWorld(): void {
    clearGame();
    this.hud.closeAll();
    this.hud.closeModal();
    this.fresh();
    this.game.scene.getScene('game')?.scene.restart();
  }

  useItem(id: ItemId): void {
    const r = useItem(this.state, id);
    if (r.message) this.hud.toast(t(r.message));
    this.hud.update(this.state, this.temp(), this.weather());
  }

  temp(): number {
    return temperature(this.state);
  }

  weather() {
    return weatherFor(this.state.seed, this.state.profile.country, dayOf(this.state.time));
  }
}
