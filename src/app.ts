import { getLang, setLang, t } from './core/i18n';
import { randomSeed } from './core/rng';
import { Ambience } from './audio';
import { Game3D } from './three/game3d';
import { Hud } from './ui/hud';
import { generateWorld, type World } from './world/gen';
import { applyOffline, temperature, useItem, weatherFor } from './sim/sim';
import type { ItemId } from './data/items';
import { clearGame, loadGame, loadSettings, saveGame, saveSettings } from './sim/save';
import { createProfile, createState, dayOf, type GameState } from './sim/state';

export class App {
  state!: GameState;
  world!: World;
  hud: Hud;
  audio = new Ambience();
  game: Game3D;

  constructor() {
    const settings = loadSettings();
    this.audio.muted = !!settings.muted;
    this.hud = new Hud(document.getElementById('ui')!, {
      useItem: (id) => this.useItem(id),
      build: (kind) => this.game.build(kind),
      newWorld: () => this.newWorld(),
      toggleLang: () => {
        setLang(getLang() === 'tr' ? 'en' : 'tr');
        this.persistSettings();
        this.hud.relabel();
      },
      toggleSound: () => {
        this.audio.start();
        this.audio.setMuted(!this.audio.muted);
        this.persistSettings();
        this.hud.relabel();
      },
      isMuted: () => this.audio.muted,
      setBlocked: () => {},
    });

    this.game = new Game3D(document.getElementById('game')!, this);
    const bar = document.querySelector<HTMLElement>('#loading .loading-bar i');
    void this.game
      .init((f) => {
        if (bar) bar.style.width = `${Math.round(f * 100)}%`;
      })
      .then(() => {
        this.load();
        document.getElementById('loading')?.remove();
      });

    const persist = () => this.save();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        persist();
        this.audio.suspend();
      } else {
        this.audio.resume();
        this.resume();
      }
    });
    window.addEventListener('pagehide', persist);
    // Browsers only allow sound after a gesture.
    document.addEventListener('pointerdown', () => this.audio.start(), { passive: true });
  }

  private persistSettings(): void {
    saveSettings({ lang: getLang(), muted: this.audio.muted });
  }

  private load(): void {
    const saved = loadGame();
    if (saved && !saved.dead) {
      this.state = saved;
      this.world = generateWorld(saved.seed, saved.profile.town);
      const sum = applyOffline(this.state, Date.now(), { nearFire: false, sheltered: false, resting: false });
      this.game.load(this.world, this.state, false);
      if (sum) this.hud.offline(sum);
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
    this.game.load(this.world, this.state, true);
    this.hud.intro(this.state, () => {
      this.audio.start();
      this.game.endIntro();
    });
  }

  /** Returning to a backgrounded tab/app: apply the time spent away. */
  private resume(): void {
    if (!this.state || this.state.dead || !this.world) return;
    const sum = applyOffline(this.state, Date.now(), this.game.env());
    if (sum) this.hud.offline(sum);
    this.save();
  }

  save(): void {
    if (this.state) saveGame(this.state);
  }

  newWorld(): void {
    clearGame();
    this.hud.closeAll();
    this.hud.closeModal();
    this.fresh();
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
