import { t } from '../core/i18n';
import { ITEM_ORDER, CONSUMABLE, RECIPES, STRUCTURE_ORDER, type ItemId, type StructureKind } from '../data/items';
import { dayOf, hasItems, hourOf, type GameState, type WeatherKind } from '../sim/state';
import type { OfflineSummary } from '../sim/sim';

const ICONS = {
  water: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
  food: '<path d="M4 12h16a8 8 0 0 1-16 0z"/><path d="M9 8c0-2 2-2 2-4M14 8c0-2 2-2 2-4"/>',
  warmth: '<path d="M10 4a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>',
  health: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  bag: '<path d="M5 9h14l-1 11H6z"/><path d="M9 9V7a3 3 0 0 1 6 0v2"/>',
  build: '<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7L4 17l3 3 10-7"/>',
  menu: '<path d="M4 8h16M4 16h16"/>',
  clear: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
  cloudy: '<path d="M7 18h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2A3 3 0 0 0 7 18z"/>',
  rain: '<path d="M7 15h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 2A3 3 0 0 0 7 15z"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/>',
};

export function svg(name: keyof typeof ICONS, color = 'currentColor'): string {
  return `<svg class="i" viewBox="0 0 24 24" style="color:${color}">${ICONS[name]}</svg>`;
}

const NEED_COLORS = { water: 'var(--water)', food: 'var(--food)', warmth: 'var(--warmth)', health: 'var(--health)' };
type NeedKey = keyof typeof NEED_COLORS;

/** Monochrome line icons for items, drawn as SVG. */
const ITEM_SVG: Record<string, string> = {
  water: '<path d="M10 3h4v3l2 2v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8l2-2z"/><path d="M8 12h8"/>',
  dirty_water: '<path d="M10 3h4v3l2 2v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V8l2-2z"/><path d="M8 13c1.5-1 2.5 1 4 0s2.5 1 4 0"/><circle cx="11" cy="17" r=".6"/><circle cx="13.5" cy="16" r=".6"/>',
  canned: '<ellipse cx="12" cy="6" rx="5" ry="2"/><path d="M7 6v12c0 1.1 2.2 2 5 2s5-.9 5-2V6"/><path d="M7 10c0 1.1 2.2 2 5 2s5-.9 5-2"/>',
  snack: '<path d="M6 5l12 1-1 13-11 0z"/><path d="M6 5l-1-2M18 6l1-2M9 10h6M9 13h5"/>',
  medkit: '<rect x="4" y="7" width="16" height="12" rx="1.5"/><path d="M9 7V5h6v2M12 10v6M9 13h6"/>',
  pills: '<rect x="8" y="6" width="8" height="14" rx="1.5"/><path d="M7 3h10v3H7zM8 11h8"/>',
  wood: '<circle cx="7" cy="16" r="3"/><circle cx="17" cy="16" r="3"/><circle cx="12" cy="8" r="3"/><circle cx="7" cy="16" r="1"/><circle cx="17" cy="16" r="1"/><circle cx="12" cy="8" r="1"/>',
  cloth: '<path d="M4 7c3-2 13-2 16 0l-2 12c-3-1.5-9-1.5-12 0z"/><path d="M8 7l-1 11M16 7l1 11"/>',
  scrap: '<path d="M4 15l5-9 6 2 5 9-8 3z"/><path d="M9 6l3 7 8 4M12 13l-8 2"/>',
};
const iconCache = new Map<string, string>();
export function itemIcon(id: string): string {
  let url = iconCache.get(id);
  if (!url) {
    const body = ITEM_SVG[id] ?? '<circle cx="12" cy="12" r="6"/>';
    const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#d9d5c9" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;
    iconCache.set(id, url);
  }
  return url;
}

export interface HudCallbacks {
  useItem(id: ItemId): void;
  build(kind: StructureKind): void;
  newWorld(): void;
  toggleLang(): void;
  toggleSound(): void;
  isMuted(): boolean;
  /** Called when a modal or panel opens/closes so the game can ignore taps. */
  setBlocked(blocked: boolean): void;
}

export interface CtxAction {
  label: string;
  enabled: boolean;
  run(): void;
}

export class Hud {
  private root: HTMLElement;
  private cb: HudCallbacks;
  private clockEl!: HTMLElement;
  private needEls = new Map<NeedKey, { wrap: HTMLElement; bar: HTMLElement }>();
  private toastsEl!: HTMLElement;
  private progressEl!: HTMLElement;
  private panelEl: HTMLElement | null = null;
  private panelKind: 'inventory' | 'build' | 'menu' | null = null;
  private ctxEl: HTMLElement | null = null;
  private modalEl: HTMLElement | null = null;
  private state: GameState | null = null;
  private objEl!: HTMLElement;
  private arrowEl!: HTMLElement;
  private stickEl!: HTMLElement;
  private knobEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private buildBtn!: HTMLElement;
  private lastObjective: { title: string; hint: string; progress: [number, number] | null } | null = null;

  constructor(root: HTMLElement, cb: HudCallbacks) {
    this.root = root;
    this.cb = cb;
    this.build();
  }

  private build(): void {
    this.root.innerHTML = '';
    const top = el('div', 'hud-top');
    const left = el('div', 'hud-left');
    this.clockEl = el('div', 'clock');
    const menuBtn = iconButton(svg('menu'), () => this.toggle('menu'));
    this.objEl = el('div', 'objective');
    this.objEl.style.display = 'none';

    const bottom = el('div', 'hud-bottom');
    const needs = el('div', 'needs');
    for (const k of ['water', 'food', 'warmth', 'health'] as NeedKey[]) {
      const wrap = el('div', 'need');
      wrap.title = t(`need.${k}`);
      wrap.innerHTML = svg(k as keyof typeof ICONS, NEED_COLORS[k]);
      const barWrap = el('div', 'bar');
      const bar = el('i');
      bar.style.background = NEED_COLORS[k];
      barWrap.append(bar);
      wrap.append(barWrap);
      needs.append(wrap);
      this.needEls.set(k, { wrap, bar });
    }
    left.append(this.clockEl, needs, this.objEl);
    top.append(left, menuBtn);
    const row = el('div', 'actions-row');
    this.buildBtn = iconButton(svg('build'), () => this.toggle('build'), t('ui.build'));
    row.append(this.buildBtn, iconButton(svg('bag'), () => this.toggle('inventory'), t('ui.inventory')));
    bottom.append(row);

    this.toastsEl = el('div', 'toasts');
    this.progressEl = el('div', 'progress');
    this.progressEl.style.display = 'none';

    // Overlays drawn by the game each frame; never catch touches.
    this.arrowEl = el('div', 'edge-arrow overlay');
    this.arrowEl.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12h12M12 6l6 6-6 6"/></svg>';
    this.stickEl = el('div', 'stick overlay');
    this.knobEl = el('div', 'knob');
    this.stickEl.append(this.knobEl);
    this.hintEl = el('div', 'ctrl-hint overlay');
    this.hintEl.innerHTML = `
      <div class="zone left"><div class="thumb"></div><span>${t('ctrl.move')}</span></div>
      <div class="zone right"><div class="swipe"></div><span>${t('ctrl.look')}</span></div>`;
    this.hintEl.style.display = 'none';
    this.root.append(top, bottom, this.toastsEl, this.progressEl, this.arrowEl, this.stickEl, this.hintEl);
    if (this.lastObjective) {
      const o = this.lastObjective;
      this.lastObjective = null;
      this.objective(o.title, o.hint, o.progress);
    }
  }

  // --- Goals & on-screen guidance ------------------------------------------

  /** The single current goal: one line, a short hint, an optional count. Null hides it. */
  objective(title: string | null, hint = '', progress: [number, number] | null = null): void {
    if (title === null) {
      this.objEl.style.display = 'none';
      this.lastObjective = null;
      return;
    }
    const prev = this.lastObjective;
    if (prev && prev.title === title && prev.hint === hint && prev.progress?.[0] === progress?.[0]) return;
    this.lastObjective = { title, hint, progress };
    this.objEl.style.display = 'block';
    this.objEl.innerHTML =
      `<div class="obj-title"><i></i>${esc(title)}${progress ? ` <span class="obj-n">${progress[0]}/${progress[1]}</span>` : ''}</div>` +
      (hint ? `<div class="obj-hint">${esc(hint)}</div>` : '');
    if (!prev || prev.title !== title) {
      this.objEl.classList.remove('new');
      void this.objEl.offsetWidth;
      this.objEl.classList.add('new');
    }
  }

  objectiveDone(): void {
    const tEl = el('div', 'toast done');
    tEl.innerHTML = `<svg class="i" viewBox="0 0 24 24" width="18" height="18"><path d="M5 12l5 5 9-10"/></svg>${esc(t('obj.done'))}`;
    this.pushToast(tEl);
  }

  /** Screen-edge arrow toward an off-screen goal. */
  arrow(show: boolean, x = 0, y = 0, angle = 0): void {
    this.arrowEl.style.display = show ? 'grid' : 'none';
    if (show) this.arrowEl.style.transform = `translate(${x - 22}px, ${y - 22}px) rotate(${angle}rad)`;
  }

  /** Virtual joystick at (x, y) with knob offset (kx, ky) in pixels. */
  stick(show: boolean, x = 0, y = 0, kx = 0, ky = 0): void {
    this.stickEl.style.display = show ? 'block' : 'none';
    if (!show) return;
    this.stickEl.style.transform = `translate(${x - 60}px, ${y - 60}px)`;
    this.knobEl.style.transform = `translate(${kx}px, ${ky}px)`;
  }

  controlsHint(show: boolean): void {
    this.hintEl.style.display = show ? 'flex' : 'none';
  }

  highlightBuild(on: boolean): void {
    this.buildBtn.classList.toggle('glow', on);
  }

  /** Rebuild after a language change. */
  relabel(): void {
    const reopen = this.panelKind;
    this.closePanel();
    this.needEls.clear();
    this.build();
    if (this.state) this.update(this.state, 0, 'clear');
    if (reopen) this.toggle(reopen);
  }

  update(state: GameState, temp: number, weather: WeatherKind): void {
    this.state = state;
    const hour = hourOf(state.time);
    const hh = String(Math.floor(hour)).padStart(2, '0');
    const mm = String(Math.floor((hour % 1) * 6) * 10).padStart(2, '0');
    this.clockEl.innerHTML =
      `<b>${t('ui.day', { n: dayOf(state.time) })} · ${hh}:${mm}</b><br>` +
      `<span style="display:inline-flex;align-items:center;gap:4px">${svg(weather).replace('class="i"', 'class="i" width="14" height="14"')}${Math.round(temp)}°C · ${state.profile.town}</span>`;
    for (const [k, { wrap, bar }] of this.needEls) {
      const v = state.player.needs[k];
      bar.style.width = `${Math.max(0, v)}%`;
      wrap.classList.toggle('low', v < 20);
    }
    if (this.panelKind === 'inventory' || this.panelKind === 'build') this.refreshPanel();
  }

  // --- Toasts & progress ---------------------------------------------------

  toast(text: string): void {
    const tEl = el('div', 'toast');
    tEl.textContent = text;
    this.pushToast(tEl);
  }

  toastItems(items: Partial<Record<ItemId, number>>): void {
    const tEl = el('div', 'toast');
    for (const [id, n] of Object.entries(items)) {
      const s = el('span', 'gain');
      s.innerHTML = `<img src="${itemIcon(id)}" alt="">+${n}`;
      s.title = t(`item.${id}`);
      tEl.append(s);
    }
    this.pushToast(tEl);
  }

  private pushToast(node: HTMLElement): void {
    this.toastsEl.append(node);
    while (this.toastsEl.children.length > 3) this.toastsEl.firstChild?.remove();
    setTimeout(() => node.remove(), 3300);
  }

  progress(p: number | null, label = ''): void {
    if (p === null) {
      this.progressEl.style.display = 'none';
      return;
    }
    this.progressEl.style.display = 'block';
    this.progressEl.innerHTML = `${label}<div class="track"><i style="width:${Math.round(p * 100)}%"></i></div>`;
  }

  // --- Panels -------------------------------------------------------------

  private toggle(kind: 'inventory' | 'build' | 'menu'): void {
    this.closeCtx();
    if (this.panelKind === kind) {
      this.closePanel();
      return;
    }
    this.closePanel();
    this.panelKind = kind;
    this.panelEl = el('div', 'panel');
    this.root.append(this.panelEl);
    this.refreshPanel();
  }

  closePanel(): void {
    this.panelEl?.remove();
    this.panelEl = null;
    this.panelKind = null;
  }

  isPanelOpen(): boolean {
    return this.panelKind !== null || this.ctxEl !== null;
  }

  closeAll(): void {
    this.closePanel();
    this.closeCtx();
  }

  private refreshPanel(): void {
    const p = this.panelEl;
    const s = this.state;
    if (!p || !s) return;
    const head = (title: string) => {
      const h = el('h3');
      h.textContent = title;
      const x = el('button');
      x.textContent = '×';
      x.onclick = () => this.closePanel();
      h.append(x);
      return h;
    };
    // Avoid rebuilding DOM under the user's finger when nothing changed.
    const sig = JSON.stringify([this.panelKind, s.inventory]);
    if (p.dataset.sig === sig) return;
    p.dataset.sig = sig;
    p.innerHTML = '';

    if (this.panelKind === 'inventory') {
      p.append(head(t('ui.inventory')));
      const ids = ITEM_ORDER.filter((id) => (s.inventory[id] ?? 0) > 0);
      if (!ids.length) {
        const e = el('div', 'empty');
        e.textContent = t('ui.empty');
        p.append(e);
        return;
      }
      const grid = el('div', 'grid labels');
      for (const id of ids) {
        const slot = el('div', CONSUMABLE[id] ? 'slot use' : 'slot');
        slot.innerHTML = `<img src="${itemIcon(id)}" alt=""><span class="n">${s.inventory[id]}</span><span class="lbl">${t(`item.${id}`)}</span>`;
        slot.title = t(`item.${id}`);
        if (CONSUMABLE[id]) slot.onclick = () => this.cb.useItem(id);
        grid.append(slot);
      }
      p.append(grid);
    } else if (this.panelKind === 'build') {
      p.append(head(t('ui.build')));
      for (const kind of STRUCTURE_ORDER) {
        const r = el('div', 'recipe');
        const info = el('div');
        const name = el('div', 'name');
        name.textContent = t(`build.${kind}`);
        const cost = el('div', 'cost');
        for (const [id, n] of Object.entries(RECIPES[kind]) as [ItemId, number][]) {
          const have = s.inventory[id] ?? 0;
          const sp = el('span', have >= n ? '' : 'miss');
          sp.innerHTML = `<img src="${itemIcon(id)}" alt="">${have}/${n}`;
          sp.title = t(`item.${id}`);
          cost.append(sp);
        }
        info.append(name, cost);
        const b = el('button', 'btn primary') as HTMLButtonElement;
        b.innerHTML = svg('build');
        b.style.padding = '6px 10px';
        b.disabled = !hasItems(s, RECIPES[kind]);
        b.onclick = () => {
          this.cb.build(kind);
          this.closePanel();
        };
        r.append(info, b);
        p.append(r);
      }
    } else if (this.panelKind === 'menu') {
      p.append(head(t('ui.menu')));
      const prof = s.profile;
      const who = el('div', 'empty');
      who.textContent = `${prof.name} · ${t('ui.age', { n: prof.age })} · ${t(`prof.${prof.profession}`)} · ${t(`country.${prof.country}`)}`;
      p.append(who);
      const lang = el('button', 'btn block');
      lang.textContent = t('ui.language');
      lang.onclick = () => this.cb.toggleLang();
      const reset = el('button', 'btn block danger');
      reset.textContent = t('ui.newWorld');
      reset.onclick = () => {
        this.closePanel();
        this.confirm(t('ui.confirmReset'), () => this.cb.newWorld());
      };
      const snd = el('button', 'btn block');
      snd.textContent = this.cb.isMuted() ? t('ui.soundOff') : t('ui.soundOn');
      snd.onclick = () => this.cb.toggleSound();
      p.append(lang, snd, reset);
    }
  }

  // --- Context menu (tap on a structure) -----------------------------------

  ctx(title: string, actions: CtxAction[]): void {
    this.closeAll();
    const c = el('div', 'ctx');
    const tt = el('div', 'title');
    tt.textContent = title;
    c.append(tt);
    for (const a of actions) {
      const b = el('button', 'btn block') as HTMLButtonElement;
      b.textContent = a.label;
      b.disabled = !a.enabled;
      b.onclick = () => {
        this.closeCtx();
        a.run();
      };
      c.append(b);
    }
    const close = el('button', 'btn block');
    close.textContent = t('ui.close');
    close.style.color = 'var(--fg-dim)';
    close.onclick = () => this.closeCtx();
    c.append(close);
    this.ctxEl = c;
    this.root.append(c);
  }

  closeCtx(): void {
    this.ctxEl?.remove();
    this.ctxEl = null;
  }

  // --- Modals -------------------------------------------------------------

  private modal(inner: HTMLElement): void {
    this.closeModal();
    const wrap = el('div', 'modal-wrap');
    wrap.append(inner);
    this.modalEl = wrap;
    this.root.append(wrap);
    this.cb.setBlocked(true);
  }

  hasModal(): boolean {
    return this.modalEl !== null;
  }

  closeModal(): void {
    if (!this.modalEl) return;
    this.modalEl.remove();
    this.modalEl = null;
    this.cb.setBlocked(false);
  }

  confirm(text: string, onYes: () => void): void {
    const card = el('div', 'card');
    const p = el('p');
    p.textContent = text;
    const row = el('div', 'row');
    const no = el('button', 'btn');
    no.textContent = t('ui.no');
    no.onclick = () => this.closeModal();
    const yes = el('button', 'btn danger');
    yes.textContent = t('ui.yes');
    yes.onclick = () => {
      this.closeModal();
      onYes();
    };
    row.append(no, yes);
    card.append(p, row);
    this.modal(card);
  }

  intro(state: GameState, onStart: () => void): void {
    const pr = state.profile;
    const wrap = el('div', 'intro');
    wrap.innerHTML = `
      <div class="bar top"></div>
      <div class="intro-text">
        <div class="kicker">${t(`country.${pr.country}`)} · ${esc(pr.town)}</div>
        <h1>${esc(pr.name)}</h1>
        <div class="meta">${t('ui.age', { n: pr.age })} · ${t(`prof.${pr.profession}`)}</div>
        <p>${esc(t('intro.crisis', { town: pr.town }))}</p>
        <div class="hint">${t('intro.hint')}</div>
      </div>
      <div class="bar bottom"></div>`;
    const go = el('button', 'btn primary intro-go');
    go.textContent = t('ui.start');
    go.onclick = () => {
      wrap.classList.add('out');
      this.root.classList.remove('in-intro');
      setTimeout(() => this.closeModal(), 700);
      onStart();
    };
    wrap.querySelector('.intro-text')!.append(go);
    this.closeModal();
    this.root.classList.add('in-intro');
    this.modalEl = wrap;
    this.root.append(wrap);
    this.cb.setBlocked(true);
  }

  offline(sum: OfflineSummary): void {
    const card = el('div', 'card');
    const hours = Math.max(1, Math.round(sum.minutes / 60));
    const rows: string[] = [];
    for (const k of ['water', 'food', 'warmth', 'health'] as NeedKey[]) {
      const d = Math.round(sum.after[k] - sum.before[k]);
      rows.push(`<div class="delta">${svg(k as keyof typeof ICONS, NEED_COLORS[k])}<span class="${d < 0 ? 'down' : 'up'}">${d > 0 ? '+' : ''}${d}</span></div>`);
    }
    const water = Math.floor(sum.after.collected) - Math.floor(sum.before.collected);
    if (water > 0) rows.push(`<div class="delta"><img src="${itemIcon('water')}" width="20" alt=""><span class="up">+${water}</span></div>`);
    card.innerHTML = `
      <div class="kicker">${t('offline.title')}</div>
      <h2>${t('offline.hours', { n: hours })}</h2>
      <div class="deltas">${rows.join('')}</div>`;
    const row = el('div', 'row');
    const go = el('button', 'btn primary');
    go.textContent = t('ui.continue');
    go.onclick = () => this.closeModal();
    row.append(go);
    card.append(row);
    this.modal(card);
  }

  death(state: GameState, onNew: () => void): void {
    const card = el('div', 'card');
    card.innerHTML = `
      <div class="kicker">${esc(state.profile.name)} · ${state.profile.town}</div>
      <h2>${t('death.title')}</h2>
      <p>${t('death.days', { n: dayOf(state.time) })}</p>`;
    const row = el('div', 'row');
    const go = el('button', 'btn primary');
    go.textContent = t('ui.newWorld');
    go.onclick = () => {
      this.closeModal();
      onNew();
    };
    row.append(go);
    card.append(row);
    this.modal(card);
  }
}

function el(tag: string, cls?: string): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}

function iconButton(html: string, onClick: () => void, title = ''): HTMLElement {
  const b = el('button', 'icon-btn');
  b.innerHTML = html;
  b.title = title;
  b.onclick = onClick;
  return b;
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
