import { animateValue } from "motion";
import type { CloseStory, Fit, MotionLevel, MoveIntent } from "./types";
import { painted, type Skin } from "./skins";
import { CardSound } from "./sound";
import { EASE_IN_OUT, EASE_OUT, MS, Timeline, easing, flightSpring, isBrief, snap, weightOf } from "./motion";
import { short } from "./text";

/**
 * Сцена: увесь рух карток без участі React.
 *
 * React змінює стан і DOM миттєво, сцена лише наздоганяє: порівнює місця до й після
 * зміни та веде копію картки поверх сторінки. Справжня картка весь цей час на новому місці,
 * приймає дотик і фокус. Будь-який рух можна обірвати: дотик по картці завершує її політ.
 */

export interface Rect { x: number; y: number; w: number; h: number }

interface Entry {
  id: string;
  li: HTMLElement;
  shift: HTMLElement;
  plank: HTMLElement;
  zone: string;
  minutes: number;
}

interface Zone { id: string; el: HTMLElement; endOnly: boolean }

export interface DragView {
  id: string;
  from: string;
  minutes: number;
  /** Зона під пальцем. */
  over: string | null;
  index: number | null;
  /** Що станеться з днем, якщо покласти. Відоме від першої миті підняття. */
  fit: Fit | null;
}

export interface StageOptions {
  skin: Skin;
  level: MotionLevel;
  /** Правила відповідають, чи влізе картка в зону. */
  fitOf?: (cardId: string, zone: string) => Fit | null;
  onMove?: (m: MoveIntent) => void;
  /** Зона, для якої під час перетягування показують наслідок. */
  dayZone: string;
}

interface Grab {
  e: Entry;
  pointerId: number;
  touch: boolean;
  x0: number;
  y0: number;
  x: number;
  y: number;
  offX: number;
  offY: number;
  w: number;
  h: number;
  hold: ReturnType<typeof setTimeout> | null;
  active: boolean;
  trail: { x: number; y: number; t: number }[];
  clone: HTMLElement | null;
  lift: number;
  /** Над човном картка меншає, щоб не затуляти його. */
  size: number;
  angle: number;
  spin: number;
  vx: number;
  vy: number;
  last: number;
  raf: number;
  shifted: Entry[];
  /** Місця зон і карток на мить підняття: під час руху сторінку не міряємо. */
  map: { z: Zone; r: Rect; stuck: boolean; cards: { e: Entry; top: number; h: number }[] }[];
  sy: number;
  gapEl: HTMLElement | null;
  grip: HTMLElement | null;
}

interface Flight { stop: (reveal: boolean) => void; to: () => void; rect: Rect }

interface Before { rect: Rect; zone: string }

const box = (r: DOMRect): Rect => ({ x: r.left, y: r.top, w: r.width, h: r.height });
/** Поле навколо дошки всередині <li>, те саме, що в cards.css. */
const PAD = 8;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const now = () => performance.now();

export type StageEvent = { type: "impact"; zone: string; weight: number } | { type: "stacked"; id: string; target: string; weight: number };

export class Stage {
  opts: StageOptions;
  readonly sound = new CardSound();
  root: HTMLElement | null = null;
  layer: HTMLElement | null = null;

  private cards = new Map<string, Entry>();
  private zones = new Map<HTMLElement, Zone>();
  private targets = new Map<string, HTMLElement>();
  private flights = new Map<string, Flight>();
  private flips = new Map<HTMLElement, Animation>();
  private shows = new Set<Timeline>();
  private before: Map<string, Before> | null = null;
  private beforeFlip = new Map<HTMLElement, number>();
  private focusHint: { id: string; near: string[] } | null = null;
  private grab: Grab | null = null;
  private view: DragView | null = null;
  private peek: DragView | null = null;
  private viewSubs = new Set<() => void>();
  private eventSubs = new Set<(e: StageEvent) => void>();
  private closes: number[] = [];
  /** Картки, що ще летять до купи: на місці їх показувати зарано. */
  readonly closing = new Set<string>();
  private started = false;
  private queued = false;
  private overBoat = false;
  private live: HTMLElement[] = [];
  private liveTurn = 0;
  private hoverEl: HTMLElement | null = null;

  constructor(opts: Partial<StageOptions> = {}) {
    this.opts = { skin: painted, level: "full", dayZone: "day", ...opts };
  }

  /* ───────── Підключення ───────── */

  mount(root: HTMLElement, layer: HTMLElement, live: HTMLElement[]): () => void {
    this.root = root;
    this.layer = layer;
    this.live = live;
    const opt = { passive: false } as const;
    root.addEventListener("pointerdown", this.onDown);
    root.addEventListener("pointermove", this.onHover, { passive: true });
    root.addEventListener("touchmove", this.onTouchMove, opt);
    root.addEventListener("contextmenu", this.onContext);
    window.addEventListener("pointerdown", this.onAny, true);
    window.addEventListener("keydown", this.onKey, true);
    window.addEventListener("scroll", this.onScroll, { passive: true, capture: true });
    return () => {
      root.removeEventListener("pointerdown", this.onDown);
      root.removeEventListener("pointermove", this.onHover);
      root.removeEventListener("touchmove", this.onTouchMove);
      root.removeEventListener("contextmenu", this.onContext);
      window.removeEventListener("pointerdown", this.onAny, true);
      window.removeEventListener("keydown", this.onKey, true);
      window.removeEventListener("scroll", this.onScroll, true);
      this.cancelGrab(false);
      this.finishAll();
      this.root = this.layer = null;
    };
  }

  addCard(e: Entry): () => void {
    this.cards.set(e.id, e);
    return () => {
      if (this.cards.get(e.id)?.li === e.li) this.cards.delete(e.id);
    };
  }

  addZone(z: Zone): () => void {
    this.zones.set(z.el, z);
    return () => void this.zones.delete(z.el);
  }

  addTarget(id: string, el: HTMLElement): () => void {
    this.targets.set(id, el);
    return () => {
      if (this.targets.get(id) === el) this.targets.delete(id);
    };
  }

  onEvent(fn: (e: StageEvent) => void): () => void {
    this.eventSubs.add(fn);
    return () => void this.eventSubs.delete(fn);
  }

  private emit(e: StageEvent): void {
    this.eventSubs.forEach((f) => f(e));
  }

  subscribe = (fn: () => void): (() => void) => {
    this.viewSubs.add(fn);
    return () => void this.viewSubs.delete(fn);
  };
  getView = (): DragView | null => this.view ?? this.peek;

  private setView(v: DragView | null): void {
    const a = this.view;
    if (a === v) return;
    if (a && v && a.id === v.id && a.over === v.over && a.index === v.index && a.fit === v.fit) return;
    this.view = v;
    this.viewSubs.forEach((f) => f());
  }

  /** Показати наслідок, ще нічого не роблячи: наведення або фокус на «На сьогодні». */
  setPeek(id: string | null): void {
    const e = id ? this.cards.get(id) : null;
    const next = e ? { id: e.id, from: e.zone, minutes: e.minutes, over: null, index: null, fit: this.opts.fitOf?.(e.id, this.opts.dayZone) ?? null } : null;
    if (!next && !this.peek) return;
    this.peek = next;
    this.viewSubs.forEach((f) => f());
  }

  /** Повідомлення для читача екрана. */
  say(text: string): void {
    if (!this.live.length) return;
    this.liveTurn = (this.liveTurn + 1) % this.live.length;
    this.live.forEach((el, i) => (el.textContent = i === this.liveTurn ? text : ""));
  }

  /** Елемент картки: потрібен, коли панель має стати поруч. */
  elementOf(id: string): HTMLElement | null {
    return this.cards.get(id)?.li ?? null;
  }

  /* ───────── Місця до й після зміни ───────── */

  /**
   * Місце дошки. Для карток поза екраном висота приблизна: справжня змусила б
   * браузер верстати те, чого не видно.
   */
  private plankRect(e: Entry): Rect {
    const r = e.li.getBoundingClientRect();
    const far = r.top > innerHeight + 200 || r.bottom < -200;
    return { x: r.left + PAD, y: r.top + PAD, w: r.width - PAD * 2, h: far ? r.height - PAD * 2 : e.plank.offsetHeight };
  }

  /** Викликається перед тим, як React змінить DOM. */
  snapshot(): void {
    if (this.before || !this.root) return;
    const map = new Map<string, Before>();
    for (const e of this.cards.values()) {
      if (!e.li.isConnected) continue;
      const f = this.flights.get(e.id);
      map.set(e.id, { rect: f ? { ...f.rect } : this.plankRect(e), zone: e.zone });
    }
    this.before = map;
    this.beforeFlip.clear();
    this.root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => this.beforeFlip.set(el, el.getBoundingClientRect().top));

    const li = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".tc-card");
    this.focusHint = null;
    if (li?.dataset.id && this.root.contains(li)) {
      const mates = [...(li.parentElement?.querySelectorAll<HTMLElement>(":scope > .tc-card") ?? [])];
      const i = mates.indexOf(li);
      const near = [...mates.slice(i + 1), ...mates.slice(0, i).reverse()].map((m) => m.dataset.id!).filter(Boolean);
      this.focusHint = { id: li.dataset.id, near };
    }
  }

  /**
   * DOM щойно змінено. Рахуємо мікрозадачею: до малювання кадру, але після того,
   * як зареєструються картки в усіх списках, а не лише в першому.
   */
  play(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => { this.queued = false; this.catchUp(); });
  }

  private catchUp(): void {
    const before = this.before;
    this.before = null;
    if (!before || !this.root) return;
    this.keepFocus();
    const first = !this.started;
    this.started = true;
    this.clearShift(false);

    const level = this.opts.level;
    if (level === "none") return void this.dropGrabbed();

    const entries = [...this.cards.values()].filter((e) => e.li.isConnected);
    this.flips.forEach((a) => a.cancel());
    this.flips.clear();
    const after = new Map(entries.map((e) => [e.id, this.plankRect(e)] as const));
    const marks = [...this.root.querySelectorAll<HTMLElement>("[data-flip]")].map((el) => [el, el.getBoundingClientRect().top] as const);

    const vh = innerHeight;
    const seen = (r: Rect) => r.y < vh + 80 && r.y + r.h > -80;
    const moved: Entry[] = [];
    const fresh: Entry[] = [];

    for (const e of entries) {
      const a = after.get(e.id)!;
      const b = before.get(e.id);
      if (!b) { if (seen(a)) fresh.push(e); continue; }
      if (this.grab?.active && this.grab.e.id === e.id) continue;
      if (b.zone !== e.zone) { if (seen(a) || seen(b.rect)) moved.push(e); continue; }
      const fl = this.flights.get(e.id);
      if (fl) { fl.to(); continue; }
      const dx = b.rect.x - a.x;
      const dy = b.rect.y - a.y;
      if (level === "calm" || (Math.abs(dx) < 1 && Math.abs(dy) < 1) || !(seen(a) || seen(b.rect))) continue;
      this.flip(e.li, dx, dy);
    }
    if (level === "full") for (const [el, top] of marks) {
      const d = (this.beforeFlip.get(el) ?? top) - top;
      if (Math.abs(d) >= 1 && Math.abs(d) < vh) this.flip(el, 0, d);
    }

    const g = this.grab;
    const landed = g?.active ? this.cards.get(g.e.id) : undefined;
    if (g?.active && landed && landed.zone !== g.e.zone) this.dropGrabbed();

    // Велика зміна (синхронізація, фільтр) не влаштовує феєрверк: лише світло.
    if (moved.length <= 4) for (const e of moved) this.fly(e.id, before.get(e.id)!.rect);
    else moved.forEach((e) => this.light(e));
    if (!first && fresh.length <= 6) fresh.forEach((e, i) => this.enter(e, i));
  }

  private flip(el: HTMLElement, dx: number, dy: number): void {
    const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
      duration: MS.flip,
      easing: easing(this.opts.skin, MS.flip),
    });
    this.flips.set(el, a);
    a.onfinish = () => this.flips.delete(el);
  }

  private enter(e: Entry, i: number): void {
    if (this.opts.level !== "full") return this.light(e);
    e.plank.animate(
      [{ opacity: 0, transform: "translateY(-10px) scale(0.97)" }, { opacity: 1, transform: "none" }],
      { duration: 220, delay: i * 35, easing: easing(this.opts.skin, 220), fill: "backwards" },
    );
  }

  /** Спокійний двійник будь-якого руху: спалах світла на місці, без переміщення. */
  private light(e: Entry): void {
    if (this.opts.level === "none") return;
    const { li } = e;
    li.dataset.glow = "";
    const a = li.querySelector<HTMLElement>(".tc-light")?.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: MS.light * 2, easing: "ease" });
    if (a) a.onfinish = a.oncancel = () => { delete li.dataset.glow; };
  }

  private keepFocus(): void {
    const h = this.focusHint;
    this.focusHint = null;
    if (!h || (document.activeElement && document.activeElement !== document.body)) return;
    const li = [h.near.find((id) => this.cards.get(id)?.li.isConnected), h.id]
      .map((id) => (id ? this.cards.get(id)?.li : null))
      .find((el) => el?.isConnected);
    li?.querySelector<HTMLElement>(".tc-face")?.focus({ preventScroll: true });
  }

  /* ───────── Копія картки ───────── */

  private clone(e: Entry, r: Rect): HTMLElement {
    const c = e.plank.cloneNode(true) as HTMLElement;
    c.classList.add("tc-fly");
    c.removeAttribute("id");
    c.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
    c.setAttribute("aria-hidden", "true");
    c.inert = true;
    for (const k of ["heavy", "age", "state", "blind", "stack"]) if (e.li.dataset[k] !== undefined) c.dataset[k] = e.li.dataset[k];
    c.style.cssText = `width:${r.w}px;height:${r.h}px;transform:translate3d(${r.x}px,${r.y}px,0)`;
    this.layer!.append(c);
    return c;
  }

  private shade(c: HTMLElement, lift: number): void {
    const s = c.querySelector<HTMLElement>(".tc-shadow");
    if (!s) return;
    const g = this.opts.skin.grid;
    s.style.transform = `translate(${snap(3 + lift * 7, g)}px, ${snap(4 + lift * 16, g)}px)`;
    s.style.opacity = String(1 - lift * 0.35);
  }

  /* ───────── Політ ───────── */

  /** Перенести картку з місця `from` туди, де вона вже стоїть у DOM. */
  fly(id: string, from: Rect, o: { clone?: HTMLElement; angle?: number; lift?: number; vx?: number; vy?: number } = {}): void {
    const e = this.cards.get(id);
    if (!e || !this.layer || !e.li.isConnected) return void o.clone?.remove();
    this.flights.get(id)?.stop(true);
    if (this.opts.level !== "full") {
      o.clone?.remove();
      this.land(e, true);
      return;
    }
    const { skin } = this.opts;
    let to = this.plankRect(e);
    const w = weightOf(e.minutes);
    const c = o.clone ?? this.clone(e, { ...to, x: from.x, y: from.y });
    c.style.transformOrigin = "50% 50%";
    e.li.dataset.flying = "";
    const dx = to.x + to.w / 2 - (from.x + from.w / 2);
    const dy = to.y + to.h / 2 - (from.y + from.h / 2);
    const dist = Math.max(1, Math.hypot(dx, dy));
    const side = dy > 0 ? 1 : -1;
    // Зустрічні картки розходяться: та, що йде вгору, лівіше, та, що вниз, правіше.
    const bow = o.clone ? 0 : side * Math.min(26, dist * 0.09);
    const lean = skin.tilt * side * (4.5 - 3 * w) * Math.min(1, dist / 240);
    const a0 = o.angle ?? 0;
    const l0 = o.lift ?? 0.25;
    const k0 = from.w / (c.offsetWidth || from.w);
    const cw = c.offsetWidth || from.w;
    const ch = c.offsetHeight || from.h;
    const flight: Flight = { rect: { ...from }, stop: () => {}, to: () => { to = this.plankRect(e); } };
    let hit = false;

    const frame = (p: number) => {
      if (hit) return;
      if (p >= 1) { hit = true; return done(); }
      const q = Math.max(0, p);
      const arch = Math.sin(Math.PI * q);
      const cx = from.x + from.w / 2 + (to.x + to.w / 2 - from.x - from.w / 2) * q + bow * arch;
      const cy = from.y + from.h / 2 + (to.y + to.h / 2 - from.y - from.h / 2) * q;
      const lift = o.clone ? l0 * (1 - q * q) : Math.max(l0 * (1 - q), arch * 0.9);
      const st = skin.squash * 0.07 * arch;
      const sc = (k0 + (to.w / cw - k0) * q) * (1 + 0.03 * lift);
      flight.rect.x = cx - to.w / 2;
      flight.rect.y = cy - to.h / 2;
      flight.rect.w = to.w;
      const ang = a0 * (1 - q) + lean * arch;
      c.style.transform =
        `translate3d(${snap(cx - cw / 2, skin.grid)}px,${snap(cy - ch / 2, skin.grid)}px,0) rotate(${ang.toFixed(2)}deg) scale(${(sc * (1 - st)).toFixed(4)},${(sc * (1 + st)).toFixed(4)})`;
      this.shade(c, lift);
    };
    const clean = () => {
      c.remove();
      delete e.li.dataset.flying;
      const cur = this.cards.get(id);
      if (cur) delete cur.li.dataset.flying;
      if (this.flights.get(id) === flight) this.flights.delete(id);
    };
    const done = () => {
      anim.cancel();
      clean();
      const cur = this.cards.get(id);
      if (cur?.li.isConnected) this.land(cur, false);
    };
    // Швидкість пальця переходить у пружину: кинута картка долітає швидше.
    const along = ((o.vx ?? 0) * dx + (o.vy ?? 0) * dy) / dist;
    const velocity = clamp((along * 1000) / dist, 0, 9);
    const anim = animateValue<number>({
      keyframes: [0, 1],
      ...flightSpring(w),
      velocity,
      onUpdate: frame,
      onComplete: () => { if (!hit) { hit = true; done(); } },
    });
    flight.stop = (reveal) => { hit = true; anim.cancel(); clean(); if (reveal) this.settle(e, 0); };
    this.flights.set(id, flight);
    frame(0);
  }

  /** Картка торкнулась дошки. */
  private land(e: Entry, still: boolean): void {
    const w = weightOf(e.minutes);
    this.sound.play("land", { weight: w });
    this.emit({ type: "impact", zone: e.zone, weight: w });
    if (still) return this.light(e);
    this.settle(e, w);
    // Сусіди відчувають удар: що важча картка, то дужче.
    const list = [...(e.li.parentElement?.children ?? [])] as HTMLElement[];
    const i = list.indexOf(e.li);
    for (const [d, el] of [[-1, list[i - 1]], [1, list[i + 1]], [2, list[i + 2]]] as const) {
      const sh = el?.querySelector<HTMLElement>(":scope > .tc-shift");
      if (!sh) continue;
      const push = (Math.sign(d) * (2 + 5 * w)) / Math.abs(d);
      sh.animate([{ transform: "translateY(0)" }, { transform: `translateY(${push}px)`, offset: 0.3 }, { transform: "translateY(0)" }], {
        duration: 200,
        easing: easing(this.opts.skin, 200),
      });
    }
  }

  private settle(e: Entry, w: number): void {
    if (!w || this.opts.level !== "full") return;
    const s = this.opts.skin.squash;
    const y = 1 - (0.03 + 0.09 * s) * (0.5 + 0.5 * w);
    const x = 1 + (0.006 + 0.03 * s) * (0.5 + 0.5 * w);
    e.plank.animate(
      [
        { transform: `scale(${x}, ${y})`, transformOrigin: "50% 100%" },
        { transform: `scale(${2 - x}, ${1 + (1 - y) * 0.35})`, transformOrigin: "50% 100%", offset: 0.55 },
        { transform: "scale(1, 1)", transformOrigin: "50% 100%" },
      ],
      { duration: MS.settle, easing: easing(this.opts.skin, MS.settle, "ease-out") },
    );
  }

  /* ───────── Палець, миша, перо ───────── */

  private onAny = (ev: PointerEvent): void => {
    // Дотик будь-де закінчує підрахунок. Сам дотик далі робить те, що мав зробити.
    if (this.shows.size) [...this.shows].forEach((s) => s.skip());
    const id = (ev.target as HTMLElement | null)?.closest?.<HTMLElement>(".tc-card")?.dataset.id;
    if (id) this.flights.get(id)?.stop(true);
  };

  private onKey = (ev: KeyboardEvent): void => {
    if (this.shows.size && !ev.metaKey && !ev.ctrlKey && !ev.altKey) [...this.shows].forEach((s) => s.skip());
    if (ev.key === "Escape" && this.grab?.active) {
      ev.preventDefault();
      ev.stopPropagation();
      this.cancelGrab(true);
    }
  };

  private onScroll = (): void => {
    this.flights.forEach((f) => f.to());
  };

  private onTouchMove = (ev: TouchEvent): void => {
    if (this.grab?.active && ev.cancelable) ev.preventDefault();
  };

  private onContext = (ev: Event): void => {
    if (this.grab?.touch && (this.grab.active || this.grab.hold)) ev.preventDefault();
  };

  /** Нахил до курсора: лише миша, лише одна картка під нею. */
  private onHover = (ev: PointerEvent): void => {
    if (ev.pointerType !== "mouse") return;
    const li = this.opts.level === "full" && !this.grab ? (ev.target as HTMLElement).closest<HTMLElement>(".tc-card") : null;
    const plank = li?.querySelector<HTMLElement>(".tc-plank") ?? null;
    if (this.hoverEl && this.hoverEl !== plank) {
      this.hoverEl.style.transform = "";
      this.hoverEl = null;
    }
    if (!plank || !li || li.dataset.flying !== undefined || !plank.contains(ev.target as Node)) {
      if (this.hoverEl) { this.hoverEl.style.transform = ""; this.hoverEl = null; }
      return;
    }
    const r = li.getBoundingClientRect();
    const px = clamp((ev.clientX - r.left - PAD) / (r.width - PAD * 2) - 0.5, -0.5, 0.5);
    const py = clamp((ev.clientY - r.top - PAD) / Math.max(1, plank.offsetHeight) - 0.5, -0.5, 0.5);
    const t = this.opts.skin.tilt;
    this.hoverEl = plank;
    plank.style.transform = t
      ? `perspective(900px) translateY(-3px) rotateX(${(-py * 5 * t).toFixed(2)}deg) rotateY(${(px * 3.5 * t).toFixed(2)}deg)`
      : `translateY(-${this.opts.skin.grid || 3}px)`;
  };

  private onDown = (ev: PointerEvent): void => {
    if (ev.button !== 0 || !ev.isPrimary || this.grab) return;
    const t = ev.target as HTMLElement;
    const li = t.closest<HTMLElement>(".tc-card");
    const e = li?.dataset.id ? this.cards.get(li.dataset.id) : undefined;
    if (!e || e.li !== li || li.dataset.fixed !== undefined || !e.plank.contains(t)) return;
    if (t.closest("input,textarea,select,[data-no-drag]")) return;
    const r = this.plankRect(e);
    const touch = ev.pointerType !== "mouse";
    const g: Grab = {
      e, touch, pointerId: ev.pointerId,
      x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY,
      offX: ev.clientX - r.x, offY: ev.clientY - r.y, w: r.w, h: r.h,
      hold: null, active: false, trail: [], clone: null,
      lift: 0, size: 1, angle: 0, spin: 0, vx: 0, vy: 0, last: 0, raf: 0, shifted: [], gapEl: null, grip: null, map: [], sy: 0,
    };
    this.grab = g;
    li.dataset.pressed = "";
    if (touch) g.hold = setTimeout(() => { g.hold = null; if (this.grab === g) this.pickUp(g); }, 230);
    window.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    window.addEventListener("pointercancel", this.onCancel);
    window.addEventListener("blur", this.onCancel);
  };

  private onMove = (ev: PointerEvent): void => {
    const g = this.grab;
    if (!g || ev.pointerId !== g.pointerId) return;
    g.x = ev.clientX;
    g.y = ev.clientY;
    g.trail.push({ x: g.x, y: g.y, t: ev.timeStamp || now() });
    if (g.trail.length > 12) g.trail.shift();
    if (g.active) return;
    const dx = Math.abs(g.x - g.x0);
    const dy = Math.abs(g.y - g.y0);
    if (!g.touch) { if (Math.hypot(dx, dy) > 5) this.pickUp(g); return; }
    // Пальцем: убік піднімає відразу, вгору й униз гортає сторінку, затримка піднімає будь-куди.
    if (dx > 9 && dx > dy * 1.4) this.pickUp(g);
    else if (dy > 9) this.cancelGrab(false);
  };

  private pickUp(g: Grab): void {
    if (g.active || !g.e.li.isConnected || !this.layer) return this.cancelGrab(false);
    if (g.hold) clearTimeout(g.hold);
    g.hold = null;
    g.active = true;
    this.flights.get(g.e.id)?.stop(false);
    if (this.hoverEl) { this.hoverEl.style.transform = ""; this.hoverEl = null; }
    const r = this.plankRect(g.e);
    this.chart(g);
    g.clone = this.clone(g.e, r);
    g.clone.dataset.held = "";
    g.clone.style.transformOrigin = `${g.offX}px ${g.offY}px`;
    delete g.e.li.dataset.pressed;
    g.e.li.dataset.lifted = "";
    g.grip = document.createElement("div");
    g.grip.className = "tc-grip";
    this.layer.append(g.grip);
    getSelection()?.removeAllRanges();
    this.sound.play("pick", { weight: weightOf(g.e.minutes) });
    const fit = g.e.zone === this.opts.dayZone ? null : this.opts.fitOf?.(g.e.id, this.opts.dayZone) ?? null;
    this.setView({ id: g.e.id, from: g.e.zone, minutes: g.e.minutes, over: null, index: null, fit });
    g.last = now();
    const loop = (t: number) => {
      if (this.grab !== g) return;
      this.stepGrab(g, clamp((t - g.last) / 1000, 0.001, 0.034));
      g.last = t;
      g.raf = requestAnimationFrame(loop);
    };
    this.stepGrab(g, 0.016);
    g.raf = requestAnimationFrame(loop);
  }

  private stepGrab(g: Grab, dt: number): void {
    const { skin, level } = this.opts;
    this.autoScroll(g, dt);
    this.aim(g);
    const c = g.clone!;
    const w = weightOf(g.e.minutes);
    const v = this.view!;
    const day = v.over === this.opts.dayZone && v.from !== this.opts.dayZone;
    const bad = day && (v.fit?.verdict === "over" || v.fit?.verdict === "refused");
    c.dataset.fit = day && v.fit ? v.fit.verdict : "";
    const full = level === "full";
    // Над днем картка опускається, а та, що не влазить, лишається висіти.
    const aimLift = !full ? 0.5 : bad ? 1.25 : v.over && v.over !== v.from ? 0.55 : 1;
    g.lift += (aimLift - g.lift) * Math.min(1, dt * 18);
    const tr = g.trail;
    const lastT = tr.at(-1);
    const past = tr.find((s) => lastT && lastT.t - s.t < 70);
    const idle = !lastT || now() - lastT.t > 60;
    const span = past && lastT ? Math.max(8, lastT.t - past.t) : 0;
    const rx = span && !idle ? (lastT!.x - past!.x) / span : 0;
    const ry = span && !idle ? (lastT!.y - past!.y) / span : 0;
    g.vx += (rx - g.vx) * Math.min(1, dt * 16);
    g.vy += (ry - g.vy) * Math.min(1, dt * 16);
    let sx = 1;
    let sy = 1;
    if (full && skin.tilt) {
      // Звисає від точки, за яку взяли, і хитається вслід за рухом. Важка хитається повільніше.
      const droop = day && !bad ? 0 : -((g.offX - g.w / 2) / (g.w / 2)) * (1.6 + 2.2 * w);
      const want = clamp(droop + g.vx * (7 - 3.5 * w), -11, 11) * skin.tilt;
      const stiff = 260 - 130 * w;
      g.spin += ((want - g.angle) * stiff - g.spin * (17 - 5 * w)) * dt;
      g.angle += g.spin * dt;
    }
    if (full && skin.squash) {
      const s = clamp((Math.abs(g.vx) - Math.abs(g.vy)) * 0.05, -0.07, 0.07) * skin.squash;
      sx = 1 + s;
      sy = 1 - s;
    }
    const small = this.overBoat && v.from !== this.opts.dayZone ? 0.58 : 1;
    g.size += (small - g.size) * (full ? Math.min(1, dt * 20) : 1);
    const k = (1 + 0.03 * g.lift) * g.size;
    const x = snap(g.x - g.offX, skin.grid);
    const y = snap(g.y - g.offY - g.lift * 7, skin.grid);
    c.style.transform = `translate3d(${x}px,${y}px,0) rotate(${g.angle.toFixed(2)}deg) scale(${(k * sx).toFixed(4)},${(k * sy).toFixed(4)})`;
    this.shade(c, g.lift);
  }

  private autoScroll(g: Grab, dt: number): void {
    const edge = 72;
    const up = g.y < edge ? (edge - g.y) / edge : 0;
    const down = g.y > innerHeight - edge ? (g.y - innerHeight + edge) / edge : 0;
    const speed = down - up;
    if (!speed) return;
    // Над прилиплим човном не гортаємо: там людина цілиться, а не шукає.
    if (up && this.zoneAt(g, g.x, g.y)?.z.endOnly) return;
    scrollBy(0, clamp(speed, -1, 1) * 900 * dt);
  }

  private chart(g: Grab): void {
    g.sy = scrollY;
    g.map = [...this.zones.values()].map((z) => ({
      z,
      r: box(z.el.getBoundingClientRect()),
      stuck: z.endOnly,
      cards: z.endOnly ? [] : this.entriesIn(z.el).map((e) => {
        const c = e.li.getBoundingClientRect();
        return { e, top: c.top + PAD, h: c.height - PAD * 2 };
      }),
    }));
  }

  private zoneAt(g: Grab, x: number, y: number): Grab["map"][number] | null {
    const moved = scrollY - g.sy;
    let best: Grab["map"][number] | null = null;
    for (const m of g.map) {
      const top = m.r.y - (m.stuck ? 0 : moved);
      if (x < m.r.x - 6 || x > m.r.x + m.r.w + 6 || y < top || y > top + m.r.h) continue;
      if (!best || m.z.endOnly) best = m;
    }
    return best;
  }

  private aim(g: Grab): void {
    const m = this.zoneAt(g, g.x, g.y);
    const z = m?.z ?? null;
    let index: number | null = null;
    if (m && !m.z.endOnly) {
      const mid = g.y - g.offY + g.h / 2 + scrollY - g.sy;
      index = 0;
      for (const c of m.cards) {
        if (c.e.id === g.e.id) continue;
        if (mid < c.top + c.h / 2) break;
        index += 1;
      }
    }
    const prev = this.view!;
    this.overBoat = !!z?.endOnly;
    const over = z?.id ?? null;
    if (prev.over !== over || prev.index !== index) {
      this.gap(g, z?.endOnly ? null : m, index);
      this.setView({ ...prev, over, index });
    }
  }

  private entriesIn(el: HTMLElement): Entry[] {
    const out: Entry[] = [];
    el.querySelectorAll<HTMLElement>(".tc-card").forEach((li) => {
      const e = this.cards.get(li.dataset.id ?? "");
      if (e && e.li === li) out.push(e);
    });
    return out;
  }

  /** Розсунути картки там, куди ляже ця. Рухаємо лише те, що видно. */
  private gap(g: Grab, m: Grab["map"][number] | null, index: number | null): void {
    const next = new Map<Entry, number>();
    const el = m?.z.el ?? null;
    if (m && index !== null && this.opts.level === "full") {
      const step = g.h + 10;
      const same = m.z.id === g.e.zone;
      const own = m.cards.findIndex((c) => c.e.id === g.e.id);
      const y0 = scrollY - g.sy - innerHeight * 0.5;
      const y1 = scrollY - g.sy + innerHeight * 1.5;
      m.cards.forEach((c, at) => {
        if (at === own || c.top + c.h < y0 || c.top > y1) return;
        const i = own >= 0 && at > own ? at - 1 : at;
        let d = 0;
        if (same) {
          if (own < at && i < index) d = -step;
          else if (own > at && i >= index) d = step;
        } else if (i >= index) d = step;
        if (d) next.set(c.e, d);
      });
    }
    if (g.gapEl && g.gapEl !== el) delete g.gapEl.dataset.gap;
    g.gapEl = el;
    if (el) { if (next.size && m!.z.id !== g.e.zone) el.dataset.gap = ""; else delete el.dataset.gap; }
    const was = new Set(g.shifted);
    for (const e of g.shifted) if (!next.has(e)) this.shiftTo(e, 0);
    next.forEach((d, e) => { was.add(e); this.shiftTo(e, d); });
    g.shifted = [...was];
  }

  private shiftTo(e: Entry, d: number): void {
    const to = d ? `translateY(${d}px)` : "";
    if (e.li.style.transform === to) return;
    e.li.style.transition = `transform ${MS.shift}ms ${easing(this.opts.skin, MS.shift)}`;
    e.li.style.transform = to;
  }

  private clearShift(smooth: boolean): void {
    const g = this.grab;
    if (!g) return;
    if (g.gapEl) delete g.gapEl.dataset.gap;
    for (const e of g.shifted) {
      e.li.style.transition = smooth ? `transform ${MS.shift}ms ${EASE_OUT}` : "";
      e.li.style.transform = "";
    }
    if (!smooth) g.shifted = [];
  }

  private speed(g: Grab): { vx: number; vy: number } {
    const b = g.trail.at(-1);
    if (!b || now() - b.t > 90) return { vx: 0, vy: 0 };
    const a = g.trail.find((s) => b.t - s.t <= 90) ?? b;
    const dt = Math.max(10, b.t - a.t);
    return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
  }

  private onUp = (ev: PointerEvent): void => {
    const g = this.grab;
    if (!g || ev.pointerId !== g.pointerId) return;
    if (!g.active) return this.cancelGrab(false);
    this.muteClick();
    g.x = ev.clientX;
    g.y = ev.clientY;
    this.aim(g);
    const { vx, vy } = this.speed(g);
    let { over, index } = this.view!;
    // Кидок: якщо палець ще летів, рахуємо, де картка впала б.
    if (Math.hypot(vx, vy) > 0.55 && (over === null || over === g.e.zone)) {
      const z = this.zoneAt(g, g.x + clamp(vx * 170, -340, 340), g.y + clamp(vy * 260, -620, 620))?.z;
      if (z && z.id !== g.e.zone) { over = z.id; index = null; }
    }
    const own = g.map.find((m) => !m.z.endOnly && m.z.id === g.e.zone)?.cards.findIndex((c) => c.e.id === g.e.id) ?? -1;
    const stay = over === null || (over === g.e.zone && (index === null || index === own));
    if (!stay) {
      const fit = over === this.opts.dayZone && g.e.zone !== over ? this.opts.fitOf?.(g.e.id, over) ?? null : null;
      this.opts.onMove?.({ cardId: g.e.id, from: g.e.zone, to: over!, index, fit, via: "drag" });
    }
    // React уже поставив оновлення в чергу. До малювання дізнаємось, куди картка потрапила.
    cancelAnimationFrame(g.raf);
    requestAnimationFrame(() => { if (this.grab === g) this.dropGrabbed(vx, vy); });
    this.unbind();
  };

  private onCancel = (ev?: Event): void => {
    if (ev instanceof PointerEvent && this.grab && ev.pointerId !== this.grab.pointerId) return;
    this.cancelGrab(true);
  };

  private unbind(): void {
    window.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("pointercancel", this.onCancel);
    window.removeEventListener("blur", this.onCancel);
  }

  private cancelGrab(back: boolean): void {
    const g = this.grab;
    if (!g) return;
    if (g.hold) clearTimeout(g.hold);
    this.unbind();
    if (g.active && back) return this.dropGrabbed();
    cancelAnimationFrame(g.raf);
    this.clearShift(false);
    g.clone?.remove();
    delete g.e.li.dataset.pressed;
    delete g.e.li.dataset.lifted;
    g.grip?.remove();
    this.grab = null;
    this.setView(null);
  }

  /** Відпустити картку туди, де вона зараз стоїть у DOM. */
  private dropGrabbed(vx?: number, vy?: number): void {
    const g = this.grab;
    if (!g) return;
    if (!g.active) return this.cancelGrab(false);
    const s = vx === undefined ? this.speed(g) : { vx, vy: vy ?? 0 };
    cancelAnimationFrame(g.raf);
    this.unbind();
    const same = this.cards.get(g.e.id)?.li === g.e.li;
    this.clearShift(same);
    delete g.e.li.dataset.pressed;
    delete g.e.li.dataset.lifted;
    g.grip?.remove();
    this.grab = null;
    const refused = this.view?.over === this.opts.dayZone && (this.view.fit?.verdict === "over" || this.view.fit?.verdict === "refused");
    this.setView(null);
    if (refused) this.sound.play("refuse");
    const c = g.clone!;
    delete c.dataset.held;
    c.dataset.fit = "";
    // Центр картки з урахуванням повороту довкола точки, за яку тримали.
    const a = (g.angle * Math.PI) / 180;
    const ox = (g.w / 2 - g.offX) * g.size;
    const oy = (g.h / 2 - g.offY) * g.size;
    const cx = g.x + ox * Math.cos(a) - oy * Math.sin(a);
    const cy = g.y - g.lift * 7 + ox * Math.sin(a) + oy * Math.cos(a);
    const w = g.w * (1 + 0.03 * g.lift) * g.size;
    const h = g.h * (1 + 0.03 * g.lift) * g.size;
    this.fly(g.e.id, { x: cx - w / 2, y: cy - h / 2, w, h }, { clone: c, angle: g.angle, lift: g.lift, ...s });
  }

  /** Після перетягування браузер надсилає ще й клац. Він не має відкрити картку. */
  private muteClick(): void {
    const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stop, true), 60);
  }

  /* ───────── Закрити ───────── */

  /**
   * Викликати ДО того, як картка зникне зі списку. Підрахунок іде поверх сторінки:
   * думав → зазвичай → вийшло, тоді картка складається й летить до цілі.
   */
  close(id: string, story: CloseStory = {}): void {
    const e = this.cards.get(id);
    const t = Date.now();
    const brief = story.brief ?? isBrief(this.closes, t);
    this.closes = [...this.closes.filter((x) => t - x < 3_600_000), t];
    [...this.shows].forEach((s) => s.skip());
    this.flights.get(id)?.stop(false);
    const w = e ? weightOf(e.minutes) : 0.4;
    const target = story.target ?? "done";
    const links = ([
      ["на око", story.guessMin],
      ["зазвичай", story.forecastMin],
      [story.verdict === "near" ? "вийшло, влучно" : story.verdict === "longer" ? "вийшло довше" : story.verdict === "quicker" ? "вийшло швидше" : "вийшло", story.factMin],
    ] as [string, number | null | undefined][]).filter((l): l is [string, number] => typeof l[1] === "number");

    if (!e || !this.layer || this.opts.level !== "full" || !e.li.isConnected) {
      this.sound.play("stack", { weight: w });
      this.closing.delete(id);
      this.emit({ type: "stacked", id, target, weight: w });
      return;
    }
    this.closing.add(id);
    const from = this.plankRect(e);
    const { skin } = this.opts;
    const c = this.clone(e, from);
    c.dataset.closing = "";
    this.shade(c, 0.5);
    const anims: Animation[] = [];
    const run = (el: Element, k: Keyframe[], o: KeyframeAnimationOptions) => {
      const a = el.animate(k, { fill: "forwards", ...o });
      anims.push(a);
      return a;
    };
    const at = (x: number, y: number) => `translate3d(${x}px,${y}px,0)`;
    const up = from.y - 6;
    run(c, [{ transform: `${at(from.x, from.y)} scale(1)` }, { transform: `${at(from.x, up)} scale(1.015)` }], { duration: 110, easing: easing(skin, 110) });

    const show = new Timeline(() => {
      anims.forEach((a) => a.cancel());
      c.remove();
      chip?.remove();
      this.shows.delete(show);
    });
    let chip: HTMLElement | null = null;
    let clock = 60;

    if (links.length === 3 && !brief) {
      const sum = document.createElement("div");
      sum.className = "tc-sum";
      const most = Math.max(...links.map((l) => l[1]));
      links.forEach(([word, min], i) => {
        const cell = document.createElement("div");
        cell.className = "tc-sum-cell";
        cell.dataset.step = String(i);
        const n = document.createElement("b");
        n.textContent = short(min);
        const s = document.createElement("span");
        s.textContent = word;
        const bar = document.createElement("i");
        bar.style.width = `${Math.max(6, (min / most) * 100)}%`;
        cell.append(s, n, bar);
        cell.style.opacity = "0";
        sum.append(cell);
        const last = i === links.length - 1;
        show.at(clock + i * MS.link, (fast) => {
          if (fast) return;
          this.sound.play("count", { step: last ? (story.verdict === "near" ? 4 : 2) : i });
          const kick = last ? 1.16 : 1.07;
          run(cell, [{ opacity: 0, transform: `translateY(6px) scale(0.94)` }, { opacity: 1, transform: `translateY(-1px) scale(${kick})`, offset: 0.55 }, { opacity: 1, transform: "none" }],
            { duration: last ? 190 : 160, easing: easing(skin, 170, "ease-out") });
          run(bar, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: 170, easing: easing(skin, 170) });
        });
      });
      c.querySelector(".tc-body")?.append(sum);
      clock += links.length * MS.link + 170;
    }

    // Згорнути дошку й перекинути до купи.
    show.at(clock, (fast) => {
      const goal = this.targets.get(target);
      const gr = goal?.getBoundingClientRect();
      const arrive = () => {
        this.sound.play("stack", { weight: w });
        this.closing.delete(id);
        this.emit({ type: "stacked", id, target, weight: w });
      };
      if (fast) return arrive();
      const cx = from.x + from.w / 2;
      const cy = up + from.h / 2;
      const size = 30 + 34 * w;
      chip = document.createElement("div");
      chip.className = "tc-chip";
      chip.dataset.token = story.token ?? "chip";
      chip.style.width = `${size}px`;
      this.layer!.append(chip);
      const ch = chip.offsetHeight || 14;
      const sum = c.querySelector(".tc-sum") ?? c.querySelector(".tc-face");
      if (sum) for (const k of sum.children) run(k, [{ opacity: 0 }], { duration: 50 });
      run(c, [{ transform: `${at(from.x, up)} scale(1.015)`, opacity: 1 }, { transform: `${at(from.x, up)} scale(${(size / from.w).toFixed(3)}, ${(ch / from.h).toFixed(3)})`, opacity: 1 }],
        { duration: 110, easing: easing(skin, 110, EASE_IN_OUT) });
      const tx = gr ? clamp(gr.left + gr.width / 2, 8, innerWidth - 8) : cx;
      const ty = gr ? clamp(gr.top + gr.height / 2, -20, innerHeight + 20) : cy - 40;
      const hop = Math.min(70, 26 + Math.abs(tx - cx) * 0.12);
      const pts: Keyframe[] = [];
      const N = skin.fps ? 7 : 12;
      for (let i = 0; i <= N; i++) {
        const p = i / N;
        const x = snap(cx + (tx - cx) * p - size / 2, skin.grid);
        const y = snap(cy + (ty - cy) * p - Math.sin(Math.PI * p) * hop - ch / 2, skin.grid);
        pts.push({ transform: `${at(x, y)} rotate(${(skin.tilt * 200 * p * (tx < cx ? -1 : 1)).toFixed(0)}deg)`, opacity: gr ? 1 : 1 - p * p, easing: skin.fps ? "steps(1, end)" : "linear" });
      }
      const fly = brief || links.length < 3 ? 170 : 220;
      chip.style.opacity = "0";
      const a = run(chip, pts, { duration: fly, delay: 100, easing: "cubic-bezier(0.45, 0, 0.7, 1)" });
      setTimeout(() => { if (!hit) c.style.visibility = "hidden"; }, 104);
      let hit = false;
      a.onfinish = () => { hit = true; if (this.shows.has(show)) arrive(); };
      show.end(100 + fly + 16);
    });
    this.shows.add(show);
  }

  /* ───────── Відпустити ───────── */

  /** Вода забирає картку. Викликати до того, як картка зникне зі списку. */
  letGo(id: string): void {
    const e = this.cards.get(id);
    this.sound.play("water");
    if (!e || !this.layer || this.opts.level !== "full" || !e.li.isConnected) return;
    this.flights.get(id)?.stop(false);
    const r = this.plankRect(e);
    const { skin } = this.opts;
    const pool = document.createElement("div");
    pool.className = "tc-pool";
    pool.style.cssText = `width:${r.w}px;height:${r.h + 40}px;transform:translate3d(${r.x}px,${r.y - 30}px,0)`;
    const c = this.clone(e, { x: 0, y: 30, w: r.w, h: r.h });
    pool.append(c);
    const wave = document.createElement("i");
    wave.className = "tc-wave";
    pool.append(wave);
    this.layer.append(pool);
    c.animate(
      [{ transform: "translate3d(0,30px,0)" }, { transform: "translate3d(0,24px,0) rotate(-0.6deg)", offset: 0.22 }, { transform: `translate3d(0,${r.h + 56}px,0) rotate(${2.4 * skin.tilt}deg)` }],
      { duration: 340, easing: easing(skin, 340, EASE_IN_OUT), fill: "forwards" },
    );
    wave.animate([{ transform: "scaleX(0.5)", opacity: 0 }, { transform: "scaleX(1)", opacity: 1, offset: 0.35 }, { transform: "scaleX(1.02)", opacity: 0 }], { duration: 560, easing: "ease-out", fill: "forwards" });
    for (let i = 0; i < 5; i++) {
      const b = document.createElement("i");
      b.className = "tc-bubble";
      const x = r.w * (0.2 + 0.6 * ((i * 0.37 + 0.11) % 1));
      const size = snap(6 + ((i * 5) % 9), skin.grid || 1);
      b.style.cssText = `width:${size}px;height:${size}px;left:${snap(x, skin.grid)}px`;
      pool.append(b);
      b.animate([{ transform: "translateY(0) scale(0.7)", opacity: 0 }, { opacity: 0.9, offset: 0.25 }, { transform: `translateY(-${22 + i * 5}px) scale(1)`, opacity: 0 }],
        { duration: 380, delay: 190 + i * 45, easing: easing(skin, 380, "ease-out"), fill: "both" });
    }
    setTimeout(() => pool.remove(), 820);
  }

  /* ───────── Розрізати ───────── */

  /** Дошка тріскає по лінії й складається у звʼязану стопку. Викликати після згоди людини. */
  crack(id: string): void {
    const e = this.cards.get(id);
    this.sound.play("crack");
    if (!e || !this.layer || this.opts.level !== "full" || !e.li.isConnected) return void (e && this.light(e));
    const r = this.plankRect(e);
    const { skin } = this.opts;
    const saw = skin.grid
      ? ["52% 0", "52% 24%", "50% 24%", "50% 50%", "53% 50%", "53% 76%", "51% 76%", "51% 100%"]
      : ["53% 0", "50% 22%", "54% 41%", "49% 63%", "52% 80%", "50% 100%"];
    e.li.dataset.flying = "";
    ([["0 0", ...saw, "0 100%"], ["100% 0", ...saw, "100% 100%"]] as const).forEach((pts, i) => {
      const c = this.clone(e, r);
      const half = i ? 1 : -1;
      c.style.clipPath = `polygon(${pts.join(",")})`;
      const base = `translate3d(${r.x}px,${r.y}px,0)`;
      const a = c.animate(
        [
          { transform: `${base} rotate(0deg)`, easing: easing(skin, 110) },
          { transform: `${base} translateX(${half * 13}px) rotate(${half * 1.7 * skin.tilt}deg)`, offset: 0.45, easing: easing(skin, 130, EASE_IN_OUT) },
          { transform: `${base} rotate(0deg)` },
        ],
        { duration: 250 },
      );
      a.onfinish = a.oncancel = () => {
        c.remove();
        if (i) {
          const cur = this.cards.get(id);
          delete e.li.dataset.flying;
          if (cur) { delete cur.li.dataset.flying; this.settle(cur, weightOf(cur.minutes)); }
          this.sound.play("land", { weight: 0.3 });
        }
      };
    });
  }

  /** Миттєво закінчити все, що рухається. */
  finishAll(): void {
    [...this.shows].forEach((s) => s.skip());
    [...this.flights.values()].forEach((f) => f.stop(false));
    this.flips.forEach((a) => a.finish());
    this.flips.clear();
  }

  /** Скільки рухів триває: для тестів і заміру. */
  get busy(): number {
    return this.flights.size + this.shows.size + this.flips.size + (this.grab?.active ? 1 : 0);
  }
}
