import { animateValue } from "motion";
import type { CloseStory, Fit, Look, MotionLevel, MoveIntent } from "./types";
import { FEEL } from "./looks";
import { STEPS } from "./masks";
import { CardSound } from "./sound";
import { Sprite } from "./sprite";
import { EASE_OUT, MS, Timeline, clamp, easing, flightSpring, isBrief, snap, weightOf } from "./motion";

/**
 * Сцена: увесь рух карток без участі React.
 *
 * React змінює стан і DOM миттєво, сцена лише наздоганяє: порівнює місця до й після
 * зміни та веде копію картки поверх сторінки. Справжня картка весь цей час на новому місці,
 * приймає дотик і фокус. Будь-який рух можна обірвати: дотик по картці завершує її політ.
 */

export interface Rect { x: number; y: number; w: number; h: number }

export interface Entry {
  id: string;
  title: string;
  li: HTMLElement;
  shift: HTMLElement;
  plank: HTMLElement;
  zone: string;
  minutes: number;
  look: Look;
}

export interface Zone {
  id: string;
  el: HTMLElement;
  look: Look;
  /** Лише приймає картку, без вибору місця: смужка сусіднього місця або вода, де порядок вирішують правила. */
  endOnly?: boolean;
  /** Поле навколо точнішої зони з тим самим id: приймає, коли влучили поруч. */
  around?: boolean;
  /** Якою картка стане тут. */
  size?: (e: { title: string; minutes: number }) => { w: number; h: number };
  /** Де лежатимуть картки за такого порядку, відносно елемента зони. Без цього вони просто зсуваються вниз. */
  arrange?: (order: readonly { id: string; minutes: number }[]) => Map<string, Rect>;
}

export interface DragView {
  id: string;
  title: string;
  from: string;
  minutes: number;
  /** Зона під пальцем. */
  over: string | null;
  index: number | null;
  /** Що станеться з днем, якщо покласти. Відоме від першої миті підняття. */
  fit: Fit | null;
}

export interface StageOptions {
  level: MotionLevel;
  /** Правила відповідають, чи влізе картка в зону. */
  fitOf?: (cardId: string, zone: string) => Fit | null;
  onMove?: (m: MoveIntent) => void;
  /** Зона дня: для неї показуємо наслідок. */
  dayZone: string;
}

interface Chart {
  z: Zone;
  r: Rect;
  scroller: HTMLElement;
  s0: number;
  cards: { e: Entry; r: Rect }[];
}

interface Grab {
  e: Entry;
  pointerId: number;
  touch: boolean;
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** За яку частку картки взяли: розмір під час руху міняється. */
  fx: number;
  fy: number;
  w: number;
  h: number;
  own: { w: number; h: number };
  hold: ReturnType<typeof setTimeout> | null;
  active: boolean;
  trail: { x: number; y: number; t: number }[];
  sprite: Sprite | null;
  mix: number;
  lift: number;
  angle: number;
  spin: number;
  vx: number;
  vy: number;
  last: number;
  raf: number;
  tick: number;
  melted: number;
  shifted: Set<Entry>;
  /** Місця зон і карток на мить підняття: під час руху сторінку не міряємо. */
  map: Chart[];
  gapEl: HTMLElement | null;
  grip: HTMLElement | null;
}

interface Flight { stop: (reveal: boolean) => void; rect: Rect; look: Look }
interface Before { rect: Rect; zone: string; look: Look }

/** Поле навколо дошки всередині <li>, те саме, що в cards.css. */
const PAD = 8;
/** Вище за це картка в руці не росте: інакше справа на чотири години закрила б аркуш. */
const HAND = 132;
const now = () => performance.now();
const boxOf = (r: DOMRect): Rect => ({ x: r.left, y: r.top, w: r.width, h: r.height });
const inside = (r: Rect, x: number, y: number, m = 0) => x >= r.x - m && x <= r.x + r.w + m && y >= r.y && y <= r.y + r.h;

function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}
const isPage = (el: HTMLElement) => el === document.scrollingElement || el === document.documentElement;

export type StageEvent =
  | { type: "impact"; zone: string; weight: number }
  | { type: "splash"; zone: string | null; x: number; y: number }
  | { type: "nailed"; id: string }
  | { type: "stacked"; id: string; target: string | null; weight: number };

type Target = HTMLElement | (() => { x: number; y: number } | null);

/** Рухи з кінцем, що саме зсувають список разом із його оточенням. */
const movingAbove = (el: HTMLElement): Animation[] => {
  const out: Animation[] = [];
  for (let n: HTMLElement | null = el; n; n = n.parentElement)
    out.push(...(n.getAnimations?.() ?? []).filter((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity));
  return out;
};

export class Stage {
  opts: StageOptions;
  readonly sound = new CardSound();
  root: HTMLElement | null = null;
  layer: HTMLElement | null = null;

  private cards = new Map<string, Entry>();
  private zones = new Map<HTMLElement, Zone>();
  /** Списки, що були на екрані до зміни. */
  private lists = new Set<HTMLElement>();
  private targets = new Map<string, Target>();
  private flights = new Map<string, Flight>();
  private flips = new Map<HTMLElement, Animation>();
  private shows = new Set<Timeline>();
  private loose = new Set<() => void>();
  private before: Map<string, Before> | null = null;
  private beforeFlip = new Map<HTMLElement, number>();
  /** Нові картки, що вийшли з розпиляної: летять із її місця. */
  private born = new Map<string, { rect: Rect; look: Look; at: number }>();
  private focusHint: { id: string; near: string[] } | null = null;
  private grab: Grab | null = null;
  private view: DragView | null = null;
  private peek: DragView | null = null;
  private viewSubs = new Set<() => void>();
  private eventSubs = new Set<(e: StageEvent) => void>();
  private closes: number[] = [];
  /** Картки, які ще прибивають: дерево під ними показувати зарано. */
  readonly closing = new Set<string>();
  private started = false;
  private queued = false;
  private live: HTMLElement[] = [];
  private liveTurn = 0;
  private hoverEl: HTMLElement | null = null;
  private wet = 0;

  constructor(opts: Partial<StageOptions> = {}) {
    this.opts = { level: "full", dayZone: "day", ...opts };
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
    return () => {
      root.removeEventListener("pointerdown", this.onDown);
      root.removeEventListener("pointermove", this.onHover);
      root.removeEventListener("touchmove", this.onTouchMove);
      root.removeEventListener("contextmenu", this.onContext);
      window.removeEventListener("pointerdown", this.onAny, true);
      window.removeEventListener("keydown", this.onKey, true);
      this.cancelGrab(false);
      this.finishAll();
      this.root = this.layer = null;
    };
  }

  addCard(e: Entry): () => void {
    this.cards.set(e.id, e);
    if (this.closing.has(e.id)) e.li.dataset.flying = "";
    return () => {
      if (this.cards.get(e.id)?.li === e.li) this.cards.delete(e.id);
    };
  }

  addZone(z: Zone): () => void {
    this.zones.set(z.el, z);
    return () => {
      if (this.zones.get(z.el) === z) this.zones.delete(z.el);
    };
  }

  /** Куди летить зроблена дошка: елемент або функція, що каже точку на екрані (для полотна з човном). */
  addTarget(id: string, target: Target): () => void {
    this.targets.set(id, target);
    return () => {
      if (this.targets.get(id) === target) this.targets.delete(id);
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

  /** Картка, яку зараз тримають у руці. */
  get held(): string | null { return this.grab?.active ? this.grab.e.id : null; }

  /** Показати наслідок, ще нічого не роблячи: наведення або фокус на «На сьогодні». */
  setPeek(id: string | null): void {
    const e = id ? this.cards.get(id) : null;
    const next = e ? { id: e.id, title: e.title, from: e.zone, minutes: e.minutes, over: null, index: null, fit: this.opts.fitOf?.(e.id, this.opts.dayZone) ?? null } : null;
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

  elementOf(id: string): HTMLElement | null {
    return this.cards.get(id)?.li ?? null;
  }

  /** Скільки екрана знизу займає смужка дій. */
  bar = 0;
  /** Показати картку, якщо вона за краєм екрана або під смужкою дій. */
  bring(id: string, smooth = false): void {
    const el = this.elementOf(id);
    if (!el?.isConnected) return;
    // Гортаємо лише власний список: scrollIntoView зрушив би й ті місця, що сховані за краєм екрана.
    const sc = scrollerOf(el);
    const page = isPage(sc);
    // Місце ще виїжджає на екран: міряти рано, інакше список перегорнеться дарма.
    const moving = page ? [] : movingAbove(sc);
    if (moving.length) return void Promise.allSettled(moving.map((a) => a.finished)).then(() => this.bring(id, smooth));
    const box = page ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // Липку шапку оголошує scroll-padding-top списку або scroll-margin-top картки.
    const head = parseFloat(page ? getComputedStyle(el).scrollMarginTop : getComputedStyle(sc).scrollPaddingTop) || 4;
    const top = Math.max(0, box.top) + head;
    const bottom = Math.min(box.bottom, innerHeight - this.bar) - 12;
    const by = r.bottom > bottom ? Math.min(r.bottom - bottom, r.top - top) : r.top < top ? r.top - top : 0;
    if (Math.abs(by) >= 1) sc.scrollBy?.({ top: by, behavior: smooth && this.opts.level === "full" ? "smooth" : "auto" });
  }

  focusCard(id: string): void {
    this.elementOf(id)?.querySelector<HTMLElement>(".tc-face")?.focus({ preventScroll: true });
  }

  /* ───────── Місця до й після зміни ───────── */

  /**
   * Місце дошки. Для карток поза екраном висота приблизна: справжня змусила б
   * браузер верстати те, чого не видно.
   */
  private plankRect(e: Entry): Rect {
    const r = e.li.getBoundingClientRect();
    const far = r.top > innerHeight + 200 || r.bottom < -200;
    return { x: r.left + PAD, y: r.top + PAD, w: r.width - PAD * 2, h: far ? Math.max(1, r.height - PAD * 2) : e.plank.offsetHeight };
  }

  /** Викликається перед тим, як React змінить DOM. */
  snapshot(): void {
    if (this.before || !this.root) return;
    const map = new Map<string, Before>();
    for (const e of this.cards.values()) {
      if (!e.li.isConnected) continue;
      const f = this.flights.get(e.id);
      map.set(e.id, { rect: f ? { ...f.rect } : this.plankRect(e), zone: e.zone, look: f ? f.look : e.look });
    }
    this.before = map;
    this.lists = new Set(this.zones.keys());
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
    if (level === "none") { this.born.clear(); return void this.dropGrabbed(); }

    const entries = [...this.cards.values()].filter((e) => e.li.isConnected);
    this.flips.forEach((a) => a.cancel());
    this.flips.clear();
    const after = new Map(entries.map((e) => [e.id, this.plankRect(e)] as const));
    const marks = [...this.root.querySelectorAll<HTMLElement>("[data-flip]")].map((el) => [el, el.getBoundingClientRect().top] as const);

    const vh = innerHeight;
    const seen = (r: Rect) => r.w > 1 && r.y < vh + 80 && r.y + r.h > -80;
    const moved: Entry[] = [];
    const fresh: Entry[] = [];

    for (const e of entries) {
      const a = after.get(e.id)!;
      const b = before.get(e.id);
      if (!b) { if (seen(a) || this.born.has(e.id)) fresh.push(e); continue; }
      if (this.grab?.active && this.grab.e.id === e.id) continue;
      if (b.zone !== e.zone) { if (seen(a) || seen(b.rect)) moved.push(e); continue; }
      if (this.flights.has(e.id)) continue;
      const dx = b.rect.x - a.x;
      const dy = b.rect.y - a.y;
      if (level === "calm" || (Math.abs(dx) < 1 && Math.abs(dy) < 1) || !(seen(a) || seen(b.rect))) continue;
      this.flip(e.li, dx, dy, FEEL[e.look]);
    }
    if (level === "full") for (const [el, top] of marks) {
      const d = (this.beforeFlip.get(el) ?? top) - top;
      if (Math.abs(d) >= 1 && Math.abs(d) < vh) this.flip(el, 0, d, FEEL.plan);
    }

    const g = this.grab;
    const landed = g?.active ? this.cards.get(g.e.id) : undefined;
    if (g?.active && landed && landed.zone !== g.e.zone) this.dropGrabbed();

    // Велика зміна (синхронізація, фільтр) не влаштовує феєрверк: лише світло.
    if (moved.length <= 4) for (const e of moved) { const b = before.get(e.id)!; this.fly(e.id, b.rect, { look: b.look }); }
    else moved.forEach((e) => this.light(e));
    let i = 0;
    for (const e of fresh) {
      const b = this.born.get(e.id);
      if (b) this.fly(e.id, b.rect, { look: b.look, delay: 150 + b.at * 55 });
      // Розгорнутий список показує те, що вже лежало у воді: падати туди вдруге нічому.
      else if (!first && fresh.length <= 6 && (e.look !== "idea" || this.lists.has(e.li.parentElement!))) this.enter(e, i++);
    }
    this.born.clear();
  }

  private flip(el: HTMLElement, dx: number, dy: number, feel: (typeof FEEL)[Look]): void {
    const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], { duration: MS.flip, easing: easing(feel, MS.flip) });
    this.flips.set(el, a);
    a.onfinish = () => this.flips.delete(el);
  }

  /** Нова картка: думка падає у воду, папір лягає на стіл. */
  private enter(e: Entry, i: number): void {
    if (this.opts.level !== "full") return this.light(e);
    const feel = FEEL[e.look];
    e.plank.animate([{ opacity: 0, transform: e.look === "idea" ? "translateY(-24px)" : "translateY(-10px) scale(0.97)" }, { opacity: 1, transform: "none" }],
      { duration: 220, delay: i * 35, easing: easing(feel, 220, e.look === "idea" ? "ease-in" : EASE_OUT), fill: "backwards" });
    if (e.look === "idea" && i < 2) {
      const r = this.plankRect(e);
      setTimeout(() => this.splash(r.x + r.w / 2, r.y + 4, 8, e.zone), 190 + i * 35);
    }
  }

  /** Спокійний двійник будь-якого руху: спалах світла на місці, без переміщення. */
  private light(e: Entry): void {
    if (this.opts.level === "none") return;
    const { li } = e;
    li.dataset.glow = "";
    const a = li.querySelector<HTMLElement>(".tc-light")?.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: MS.light, easing: "ease" });
    if (a) a.onfinish = a.oncancel = () => { delete li.dataset.glow; };
    else delete li.dataset.glow;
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

  /* ───────── Вода ───────── */

  /** Бризки сходинками по 3 px. Єдиний рух у воді, і лише у відповідь на дію. */
  splash(x: number, y: number, n = 10, zone: string | null = null, up = true): void {
    this.emit({ type: "splash", zone, x, y });
    if (this.wet >= 3) return;
    this.wet += 1;
    if (!this.burst(x, y, n, up, false, () => { this.wet -= 1; })) this.wet -= 1;
  }

  /** Дрібні квадрати, що підлітають і падають: бризки води або тирса з-під цвяха. */
  private burst(x: number, y: number, n: number, up: boolean, wood: boolean, end?: () => void): boolean {
    if (this.opts.level !== "full" || !this.layer) return false;
    const box = document.createElement("div");
    box.className = "tc-splash";
    if (wood) box.dataset.wood = "";
    box.style.transform = `translate3d(${snap(x, 3)}px,${snap(y, 3)}px,0)`;
    for (let i = 0; i < n; i++) {
      const d = document.createElement("i");
      const a = (i + 0.5) / n - 0.5;
      const vx = a * 150 + ((i * 37) % 11) - 5;
      const vy = up ? -(70 + ((i * 53) % 60)) : 30 + ((i * 29) % 30);
      const size = i % 3 ? 3 : 6;
      d.style.cssText = `width:${size}px;height:${size}px`;
      const keys: Keyframe[] = [];
      for (let k = 0; k <= 7; k++) {
        const t = k / 14;
        keys.push({ transform: `translate(${snap(vx * t * 1.6, 3)}px,${snap(vy * t + 260 * t * t, 3)}px)`, opacity: k < 6 ? 1 : 0, easing: "steps(1, end)" });
      }
      d.animate(keys, { duration: 440, fill: "forwards" });
      box.append(d);
    }
    this.layer.append(box);
    const done = () => { clearTimeout(t); box.remove(); end?.(); this.loose.delete(done); };
    const t = setTimeout(done, 450);
    this.loose.add(done);
    return true;
  }

  /* ───────── Політ ───────── */

  /** Перенести картку з місця `from` туди, де вона вже стоїть у DOM. */
  fly(id: string, from: Rect, o: { look?: Look; sprite?: Sprite; angle?: number; lift?: number; vx?: number; vy?: number; delay?: number } = {}): void {
    const e = this.cards.get(id);
    if (!e || !this.layer || !e.li.isConnected) return void o.sprite?.remove();
    this.flights.get(id)?.stop(true);
    if (this.opts.level !== "full") {
      o.sprite?.remove();
      this.land(e, true);
      return;
    }
    let to = this.plankRect(e);
    if (to.w < 2) return void o.sprite?.remove();
    const was = o.look ?? o.sprite?.look ?? e.look;
    const s = o.sprite && (o.sprite.a === e.look || o.sprite.b === e.look) ? o.sprite : new Sprite(this.layer, e.plank, was, e.look, from.w, from.h);
    if (o.sprite && s !== o.sprite) o.sprite.remove();
    const c = s.el;
    c.style.transformOrigin = "50% 50%";
    delete c.dataset.held;
    e.li.dataset.flying = "";
    const k0 = s.k;
    const k1 = s.b === e.look && s.a !== s.b ? STEPS : 0;
    const turns = k0 !== k1;
    const w = weightOf(e.minutes);
    const dx = to.x + to.w / 2 - (from.x + from.w / 2);
    const dy = to.y + to.h / 2 - (from.y + from.h / 2);
    const dist = Math.max(1, Math.hypot(dx, dy));
    const side = dy > 0 ? 1 : -1;
    // Зустрічні картки розходяться: та, що йде вгору, лівіше, та, що вниз, правіше.
    const bow = o.sprite ? 0 : side * Math.min(26, dist * 0.09);
    const lean = side * (4.5 - 3 * w) * Math.min(1, dist / 240);
    const a0 = o.angle ?? 0;
    const l0 = o.lift ?? 0.25;
    const flight: Flight = { rect: { ...from }, look: was, stop: () => {} };
    let hit = false;
    let n = 0;

    const frame = (p: number) => {
      if (hit) return;
      if (p >= 1) { hit = true; return done(); }
      // Сторінка під картою могла зсунутись: гортання, перехід між місцями.
      if (n++ % 3 === 2) to = this.plankRect(e);
      const q = Math.max(0, p);
      if (turns) s.mix(Math.round(k0 + (k1 - k0) * Math.min(1, q * 1.15)));
      const feel = FEEL[s.look];
      const part = turns ? Math.round(q * STEPS) / STEPS : q;
      const fw = from.w + (to.w - from.w) * part;
      const fh = from.h + (to.h - from.h) * part;
      s.size(fw, fh);
      const arch = Math.sin(Math.PI * q);
      const cx = from.x + from.w / 2 + (to.x + to.w / 2 - from.x - from.w / 2) * q + bow * arch;
      const cy = from.y + from.h / 2 + (to.y + to.h / 2 - from.y - from.h / 2) * q;
      const lift = o.sprite ? l0 * (1 - q * q) : Math.max(l0 * (1 - q), arch * 0.9);
      const st = feel.squash * 0.07 * arch;
      const sc = 1 + 0.03 * lift;
      flight.rect = { x: cx - fw / 2, y: cy - fh / 2, w: fw, h: fh };
      flight.look = s.look;
      const ang = a0 * (1 - q) + lean * arch * feel.tilt;
      c.style.transform = `translate3d(${snap(cx - fw / 2, feel.grid)}px,${snap(cy - fh / 2, feel.grid)}px,0) rotate(${ang.toFixed(2)}deg) scale(${(sc * (1 - st)).toFixed(4)},${(sc * (1 + st)).toFixed(4)})`;
      s.shade(lift);
    };
    const clean = () => {
      clearTimeout(wait);
      s.remove();
      delete e.li.dataset.flying;
      const cur = this.cards.get(id);
      if (cur) delete cur.li.dataset.flying;
      if (this.flights.get(id) === flight) this.flights.delete(id);
    };
    const done = () => {
      anim?.cancel();
      clean();
      const cur = this.cards.get(id);
      if (cur?.li.isConnected) this.land(cur, false);
    };
    let anim: { cancel: () => void } | null = null;
    const start = () => {
      c.style.visibility = "";
      if (turns) this.sound.play("turn");
      if (was === "idea" && !o.sprite && e.look !== "idea") this.splash(from.x + from.w / 2, from.y + from.h * 0.4, 10);
      // Швидкість пальця переходить у пружину: кинута картка долітає швидше.
      const along = ((o.vx ?? 0) * dx + (o.vy ?? 0) * dy) / dist;
      anim = animateValue<number>({
        keyframes: [0, 1],
        ...flightSpring(w),
        velocity: clamp((along * 1000) / dist, 0, 9),
        onUpdate: frame,
        onComplete: () => { if (!hit) { hit = true; done(); } },
      });
    };
    flight.stop = (reveal) => { hit = true; anim?.cancel(); clean(); if (reveal) this.settle(e, 0); };
    this.flights.set(id, flight);
    frame(0);
    let wait: ReturnType<typeof setTimeout> | undefined;
    if (o.delay) { c.style.visibility = "hidden"; wait = setTimeout(start, o.delay); }
    else start();
  }

  /** Картка торкнулась місця. */
  private land(e: Entry, still: boolean): void {
    const w = weightOf(e.minutes);
    const water = e.look === "idea";
    this.sound.play(water ? "splash" : "land", { weight: w });
    this.emit({ type: "impact", zone: e.zone, weight: w });
    if (still) return this.light(e);
    this.settle(e, w);
    if (water) { const r = this.plankRect(e); this.splash(r.x + r.w / 2, r.y + 4, 10, e.zone); }
    // Сусіди відчувають удар: що важча картка, то дужче.
    const list = [...(e.li.parentElement?.children ?? [])] as HTMLElement[];
    const i = list.indexOf(e.li);
    for (const [d, el] of [[-1, list[i - 1]], [1, list[i + 1]], [2, list[i + 2]]] as const) {
      const sh = el?.querySelector<HTMLElement>(":scope > .tc-shift");
      if (!sh) continue;
      const push = snap((Math.sign(d) * (2 + 5 * w)) / Math.abs(d), FEEL[e.look].grid);
      if (push) sh.animate([{ transform: "translateY(0)" }, { transform: `translateY(${push}px)`, offset: 0.3 }, { transform: "translateY(0)" }], { duration: 200, easing: easing(FEEL[e.look], 200) });
    }
  }

  private settle(e: Entry, w: number): void {
    if (!w || this.opts.level !== "full") return;
    const feel = FEEL[e.look];
    if (e.look === "idea") {
      // Колода не плющиться, а пірнає й виринає.
      e.plank.animate([{ transform: "translateY(0)" }, { transform: `translateY(${w > 0.5 ? 6 : 3}px)`, offset: 0.35 }, { transform: "translateY(-3px)", offset: 0.7 }, { transform: "translateY(0)" }], { duration: 300, easing: "steps(1, end)" });
      return;
    }
    const s = feel.squash;
    const y = 1 - (0.03 + 0.09 * s) * (0.5 + 0.5 * w);
    const x = 1 + (0.006 + 0.03 * s) * (0.5 + 0.5 * w);
    e.plank.animate(
      [
        { transform: `scale(${x}, ${y})`, transformOrigin: "50% 100%" },
        { transform: `scale(${2 - x}, ${1 + (1 - y) * 0.35})`, transformOrigin: "50% 100%", offset: 0.55 },
        { transform: "scale(1, 1)", transformOrigin: "50% 100%" },
      ],
      { duration: MS.settle, easing: "ease-out" },
    );
  }

  /* ───────── Палець, миша, перо ───────── */

  private onAny = (ev: PointerEvent): void => {
    // Дотик будь-де закінчує показ. Сам дотик далі робить те, що мав зробити.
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

  private onTouchMove = (ev: TouchEvent): void => {
    if (this.grab?.active && ev.cancelable) ev.preventDefault();
  };

  private onContext = (ev: Event): void => {
    if (this.grab?.touch && (this.grab.active || this.grab.hold)) ev.preventDefault();
  };

  private unhover(): void {
    if (this.hoverEl) this.hoverEl.style.transform = "";
    this.hoverEl = null;
  }

  /** Відповідь на курсор: папір нахиляється до нього, колода підпливає. Лише одна картка під мишею. */
  private onHover = (ev: PointerEvent): void => {
    if (ev.pointerType !== "mouse") return;
    const li = this.opts.level === "full" && !this.grab ? (ev.target as HTMLElement).closest<HTMLElement>(".tc-card") : null;
    const plank = li?.querySelector<HTMLElement>(".tc-plank") ?? null;
    if (this.hoverEl && this.hoverEl !== plank) this.unhover();
    if (!plank || !li || li.dataset.flying !== undefined || li.dataset.look === "done" || !plank.contains(ev.target as Node)) return this.unhover();
    this.hoverEl = plank;
    if (li.dataset.look === "idea") { if (!plank.style.transform) plank.style.transform = "translateY(-3px)"; return; }
    const r = li.getBoundingClientRect();
    const h = Math.max(1, r.height - PAD * 2);
    const px = clamp((ev.clientX - r.left - PAD) / (r.width - PAD * 2) - 0.5, -0.5, 0.5);
    const py = clamp((ev.clientY - r.top - PAD) / h - 0.5, -0.5, 0.5);
    // Що більша картка, то менший кут: край завжди рухається однаково.
    const k = clamp(90 / h, 0.3, 1);
    plank.style.transform = `perspective(900px) translateY(-2px) rotateX(${(-py * 4.5 * k).toFixed(2)}deg) rotateY(${(px * 3).toFixed(2)}deg)`;
  };

  private onDown = (ev: PointerEvent): void => {
    if (ev.button !== 0 || !ev.isPrimary || this.grab) return;
    const t = ev.target as HTMLElement;
    const li = t.closest<HTMLElement>(".tc-card");
    const e = li?.dataset.id ? this.cards.get(li.dataset.id) : undefined;
    if (!e || e.li !== li || li.dataset.fixed !== undefined || e.look === "done" || !e.plank.contains(t)) return;
    if (t.closest("input,textarea,select,[data-no-drag]")) return;
    const r = this.plankRect(e);
    const touch = ev.pointerType !== "mouse";
    const g: Grab = {
      e, touch, pointerId: ev.pointerId,
      x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY,
      fx: clamp((ev.clientX - r.x) / Math.max(1, r.w), 0, 1), fy: clamp((ev.clientY - r.y) / Math.max(1, r.h), 0, 1),
      w: r.w, h: r.h, own: { w: r.w, h: Math.min(r.h, HAND) },
      hold: null, active: false, trail: [], sprite: null, mix: 0, melted: 0,
      lift: 0, angle: 0, spin: 0, vx: 0, vy: 0, last: 0, raf: 0, tick: 0, shifted: new Set(), gapEl: null, grip: null, map: [],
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
    this.unhover();
    const { e } = g;
    this.chart(g);
    g.sprite = new Sprite(this.layer, e.plank, e.look, e.look === "idea" ? "plan" : "idea", g.w, g.h);
    g.sprite.el.dataset.held = "";
    delete e.li.dataset.pressed;
    e.li.dataset.lifted = "";
    g.grip = document.createElement("div");
    g.grip.className = "tc-grip";
    this.layer.append(g.grip);
    getSelection()?.removeAllRanges();
    const w = weightOf(e.minutes);
    if (e.look === "idea") { this.sound.play("splash"); this.splash(g.x, g.y - g.h * g.fy + 6, 10, e.zone); }
    else this.sound.play("pick", { weight: w });
    const fit = e.zone === this.opts.dayZone ? null : this.opts.fitOf?.(e.id, this.opts.dayZone) ?? null;
    this.setView({ id: e.id, title: e.title, from: e.zone, minutes: e.minutes, over: null, index: null, fit });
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

  /** Якою картка має бути над цією зоною. */
  private sizeIn(g: Grab, z: Zone | null): { w: number; h: number } {
    if (!z || z.look === g.e.look) return g.own;
    // Смужка дня вгорі не має свого розміру: беремо той, що буде на аркуші.
    const from = z.size ? z : [...this.zones.values()].find((x) => x.id === z.id && x.size);
    const s = from?.size?.(g.e) ?? { w: Math.min(330, innerWidth - 48), h: z.look === "idea" ? 48 : 76 };
    return { w: s.w, h: Math.min(s.h, HAND) };
  }

  private stepGrab(g: Grab, dt: number): void {
    const full = this.opts.level === "full";
    if (++g.tick % 8 === 0) this.recheck(g);
    this.autoScroll(g, dt);
    const m = this.aim(g);
    const s = g.sprite!;
    const w = weightOf(g.e.minutes);
    const v = this.view!;
    const z = m?.z ?? null;
    const day = v.over === this.opts.dayZone && v.from !== this.opts.dayZone;
    const bad = day && (v.fit?.verdict === "over" || v.fit?.verdict === "refused");

    // Матеріал під пальцем: над водою пікселі, над аркушем папір.
    const want = z && z.look !== g.e.look ? STEPS : 0;
    g.mix = full ? g.mix + clamp(want - g.mix, -dt * 42, dt * 42) : want;
    const k = Math.round(g.mix);
    if (k !== s.k) {
      if ((s.k === 0 && want) || (s.k === STEPS && !want)) this.sound.play("turn");
      s.mix(k);
    }
    const feel = FEEL[s.look];
    const size = this.sizeIn(g, z);
    const ease = full ? Math.min(1, dt * 20) : 1;
    g.w += (size.w - g.w) * ease;
    g.h += (size.h - g.h) * ease;
    s.size(snap(g.w, feel.grid), snap(g.h, feel.grid));

    // Те, що не влазить, розсипається вже в руці.
    const over = bad ? clamp(-v.fit!.leftMin / Math.max(1, g.e.minutes), 0.15, 1) : 0;
    const melt = over ? Math.round(Math.min(over * g.h, g.h - 38)) : 0;
    if (Math.abs(melt - g.melted) > 3 || (!melt && g.melted)) { g.melted = melt; s.melt(melt); }

    const aimLift = !full ? 0.5 : bad ? 1.25 : v.over && v.over !== v.from ? 0.55 : 1;
    g.lift += (aimLift - g.lift) * Math.min(1, dt * 18);
    const tr = g.trail;
    const lastT = tr.at(-1);
    const past = tr.find((q) => lastT && lastT.t - q.t < 70);
    const idle = !lastT || now() - lastT.t > 60;
    const span = past && lastT ? Math.max(8, lastT.t - past.t) : 0;
    const rx = span && !idle ? (lastT!.x - past!.x) / span : 0;
    const ry = span && !idle ? (lastT!.y - past!.y) / span : 0;
    g.vx += (rx - g.vx) * Math.min(1, dt * 16);
    g.vy += (ry - g.vy) * Math.min(1, dt * 16);
    let sx = 1;
    let sy = 1;
    if (full && feel.tilt) {
      // Звисає від точки, за яку взяли, і хитається вслід за рухом. Важка хитається повільніше.
      const droop = day && !bad ? 0 : -(g.fx - 0.5) * 2 * (1.6 + 2.2 * w);
      const lean = clamp(droop + g.vx * (7 - 3.5 * w), -11, 11) * feel.tilt;
      const stiff = 260 - 130 * w;
      g.spin += ((lean - g.angle) * stiff - g.spin * (17 - 5 * w)) * dt;
      g.angle += g.spin * dt;
    } else {
      g.angle = g.spin = 0;
      const q = full ? clamp((Math.abs(g.vx) - Math.abs(g.vy)) * 0.05, -0.07, 0.07) * feel.squash : 0;
      sx = 1 + q;
      sy = 1 - q;
    }
    const kk = 1 + 0.03 * g.lift;
    const x = snap(g.x - g.fx * s.w, feel.grid);
    const y = snap(g.y - g.fy * s.h - g.lift * 7, feel.grid);
    s.el.style.transformOrigin = `${(g.fx * s.w).toFixed(0)}px ${(g.fy * s.h).toFixed(0)}px`;
    s.el.style.transform = `translate3d(${x}px,${y}px,0) rotate(${g.angle.toFixed(2)}deg) scale(${(kk * sx).toFixed(4)},${(kk * sy).toFixed(4)})`;
    s.shade(g.lift);
  }

  private autoScroll(g: Grab, dt: number): void {
    const m = this.zoneAt(g, g.x, g.y);
    if (m && this.whole(m.z)) return;
    const page = (document.scrollingElement ?? document.documentElement) as HTMLElement;
    const sc = m?.scroller ?? page;
    const r = isPage(sc) ? { y: 0, h: innerHeight } : boxOf(sc.getBoundingClientRect());
    const edge = 72;
    const up = g.y < r.y + edge ? (r.y + edge - g.y) / edge : 0;
    const down = g.y > r.y + r.h - edge ? (g.y - r.y - r.h + edge) / edge : 0;
    const speed = clamp(down - up, -1, 1);
    if (speed) sc.scrollTop += speed * 900 * dt;
  }

  private chart(g: Grab): void {
    g.map = [...this.zones.values()].filter((z) => z.el.isConnected).map((z) => {
      const scroller = scrollerOf(z.el);
      return {
        z, scroller, s0: scroller.scrollTop,
        r: boxOf(z.el.getBoundingClientRect()),
        cards: this.whole(z) ? [] : this.entriesIn(z.el).map((e) => {
          const c = e.li.getBoundingClientRect();
          return { e, r: { x: c.left + PAD, y: c.top + PAD, w: c.width - PAD * 2, h: c.height - PAD * 2 } };
        }),
      };
    });
  }

  /** Поки картку тримають, застосунок міг перегорнути місце. Тоді міряємо наново. */
  private recheck(g: Grab): void {
    for (const m of g.map) {
      const r = m.z.el.getBoundingClientRect();
      if (Math.abs(r.left - m.r.x) > 2 || Math.abs(r.top - (m.r.y - this.scrolled(m))) > 2 || Math.abs(r.height - m.r.h) > 2) {
        this.clearShift(false);
        this.chart(g);
        const v = this.view!;
        if (v.index !== null) this.gap(g, g.map.find((x) => x.z.id === v.over && !this.whole(x.z)) ?? null, v.index);
        return;
      }
    }
  }

  private scrolled = (m: Chart): number => m.scroller.scrollTop - m.s0;
  /** Зона без вибору місця: стоїть на екрані, не гортається. */
  private whole = (z: Zone): boolean => !!(z.endOnly || z.around);

  private zoneAt(g: Grab, x: number, y: number): Chart | null {
    let best: Chart | null = null;
    for (const m of g.map) {
      if (m.z.around && best) continue;
      const r = { ...m.r, y: m.r.y - (this.whole(m.z) ? 0 : this.scrolled(m)) };
      if (!inside(r, x, y, 6)) continue;
      if (!isPage(m.scroller) && !inside(boxOf(m.scroller.getBoundingClientRect()), x, y, 6)) continue;
      if (!best || best.z.around || m.z.endOnly) best = m;
    }
    // Щоб стати першою, картку тягнуть вище за першу, а там уже шапка аркуша. Це теж «перша», а не «передумав».
    if (!best || best.z.around) for (const m of g.map) {
      if (this.whole(m.z) || (best && best.z.id !== m.z.id)) continue;
      const top = Math.max(m.r.y - this.scrolled(m), isPage(m.scroller) ? 0 : m.scroller.getBoundingClientRect().top);
      if (x > m.r.x && x < m.r.x + m.r.w && y < top && y > top - 96) return m;
    }
    return best;
  }

  private aim(g: Grab): Chart | null {
    const m = this.zoneAt(g, g.x, g.y);
    let index: number | null = null;
    if (m && !this.whole(m.z)) {
      const y = g.y - g.fy * g.h + g.h / 2 + this.scrolled(m);
      index = 0;
      // Сусід поступається, щойно картка зайшла на нього на чверть: інакше, накривши його точно, лишаєшся на старому місці.
      let edge = m.cards.some((c) => c.e.id === g.e.id) ? 0.75 : 0.5;
      for (const c of m.cards) {
        if (c.e.id === g.e.id) { edge = 0.25; continue; }
        const before = y < c.r.y || (y < c.r.y + c.r.h && (c.r.w < m.r.w * 0.6 && m.z.arrange ? g.x < c.r.x + c.r.w / 2 : y < c.r.y + c.r.h * edge));
        if (before) break;
        index += 1;
      }
    }
    const prev = this.view!;
    const over = m?.z.id ?? null;
    if (prev.over !== over || prev.index !== index) {
      this.gap(g, m && !this.whole(m.z) ? m : null, index);
      this.setView({ ...prev, over, index });
    }
    return m;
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
  private gap(g: Grab, m: Chart | null, index: number | null): void {
    const next = new Map<Entry, [number, number]>();
    const el = m?.z.el ?? null;
    if (m && index !== null && this.opts.level === "full") {
      const own = m.cards.findIndex((c) => c.e.id === g.e.id);
      if (m.z.arrange) {
        const all = m.cards.map((c) => c.e);
        const was = m.z.arrange(all);
        const rest = all.filter((e) => e.id !== g.e.id);
        rest.splice(index, 0, g.e);
        const will = m.z.arrange(rest);
        for (const e of all) {
          const a = was.get(e.id);
          const b = will.get(e.id);
          if (e.id !== g.e.id && a && b && (a.x !== b.x || a.y !== b.y)) next.set(e, [b.x - a.x, b.y - a.y]);
        }
      } else {
        const step = (own >= 0 ? m.cards[own]!.r.h : m.z.size?.(g.e).h ?? g.h) + 14;
        const y0 = this.scrolled(m) - innerHeight * 0.5;
        const y1 = this.scrolled(m) + innerHeight * 1.5;
        m.cards.forEach((c, at) => {
          if (at === own || c.r.y + c.r.h < y0 || c.r.y > y1) return;
          const i = own >= 0 && at > own ? at - 1 : at;
          let d = 0;
          if (own >= 0) {
            if (own < at && i < index) d = -step;
            else if (own > at && i >= index) d = step;
          } else if (i >= index) d = step;
          if (d) next.set(c.e, [0, d]);
        });
      }
    }
    if (g.gapEl && g.gapEl !== el) delete g.gapEl.dataset.gap;
    g.gapEl = el;
    if (el) el.dataset.gap = "";
    for (const e of g.shifted) if (!next.has(e)) this.shiftTo(e, 0, 0);
    next.forEach(([x, y], e) => { g.shifted.add(e); this.shiftTo(e, x, y); });
  }

  private shiftTo(e: Entry, x: number, y: number): void {
    const to = x || y ? `translate(${x}px, ${y}px)` : "";
    if (e.li.style.transform === to) return;
    e.li.style.transition = `transform ${MS.shift}ms ${easing(FEEL[e.look], MS.shift)}`;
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
    if (!smooth) g.shifted.clear();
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
      const z = this.zoneAt(g, g.x + clamp(vx * 190, -420, 420), g.y + clamp(vy * 260, -620, 620))?.z;
      if (z && z.id !== g.e.zone) { over = z.id; index = null; }
    }
    const own = g.map.find((m) => !this.whole(m.z) && m.z.id === g.e.zone)?.cards.findIndex((c) => c.e.id === g.e.id) ?? -1;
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
    if (typeof PointerEvent !== "undefined" && ev instanceof PointerEvent && this.grab && ev.pointerId !== this.grab.pointerId) return;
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
    g.sprite?.remove();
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
    const v = vx === undefined ? this.speed(g) : { vx, vy: vy ?? 0 };
    cancelAnimationFrame(g.raf);
    this.unbind();
    const same = this.cards.get(g.e.id)?.li === g.e.li;
    this.clearShift(same);
    delete g.e.li.dataset.pressed;
    delete g.e.li.dataset.lifted;
    g.grip?.remove();
    this.grab = null;
    this.setView(null);
    const s = g.sprite!;
    s.melt(0);
    // Центр картки з урахуванням повороту довкола точки, за яку тримали.
    const a = (g.angle * Math.PI) / 180;
    const ox = (0.5 - g.fx) * s.w;
    const oy = (0.5 - g.fy) * s.h;
    const cx = g.x + ox * Math.cos(a) - oy * Math.sin(a);
    const cy = g.y - g.lift * 7 + ox * Math.sin(a) + oy * Math.cos(a);
    if (this.opts.level !== "full") { s.remove(); const e = this.cards.get(g.e.id); if (e) this.land(e, true); return; }
    if (!this.cards.get(g.e.id)?.li.isConnected) return this.sink(s, { x: cx - s.w / 2, y: cy - s.h / 2, w: s.w, h: s.h });
    this.fly(g.e.id, { x: cx - s.w / 2, y: cy - s.h / 2, w: s.w, h: s.h }, { sprite: s, angle: g.angle, lift: g.lift, ...v });
  }

  /** Після перетягування браузер надсилає ще й клац. Він не має відкрити картку. */
  private muteClick(): void {
    const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stop, true), 60);
  }

  /* ───────── Закрити ───────── */

  /**
   * Викликати ДО того, як картка змінить стан. Два цвяхи, папір стає деревом, і дошка летить у човен.
   * Сама картка вже зроблена: показ нічого не блокує і закінчується від будь-якого дотику.
   * Підрахунок «думалось → міра → вийшло» показує CloseChain у смужці дій.
   */
  close(id: string, story: CloseStory = {}): { brief: boolean } {
    const e = this.cards.get(id);
    const t = Date.now();
    const brief = story.brief ?? isBrief(this.closes, t);
    this.closes = [...this.closes.filter((x) => t - x < 3_600_000), t];
    [...this.shows].forEach((s) => s.skip());
    this.flights.get(id)?.stop(false);
    const w = e ? weightOf(e.minutes) : 0.4;
    const target = story.target ?? null;
    const arrive = (quiet = false) => {
      if (!quiet) this.sound.play("stack", { weight: w });
      this.emit({ type: "stacked", id, target, weight: w });
    };
    if (!e || !this.layer || this.opts.level !== "full" || !e.li.isConnected) {
      this.sound.play("nail", { step: 1 });
      this.emit({ type: "nailed", id });
      arrive(true);
      if (e) queueMicrotask(() => { const c = this.cards.get(id); if (c) this.light(c); });
      return { brief };
    }

    const from = this.plankRect(e);
    const s = new Sprite(this.layer, e.plank, e.look, "done", from.w, from.h);
    const at = `translate3d(${from.x}px,${from.y}px,0)`;
    s.el.style.transform = at;
    s.el.dataset.closing = "";
    this.closing.add(id);
    e.li.dataset.flying = "";
    let board: HTMLElement | null = null;
    const reveal = () => {
      this.closing.delete(id);
      for (const c of [e, this.cards.get(id)]) if (c) delete c.li.dataset.flying;
      s.remove();
    };
    const show = new Timeline(() => { reveal(); board?.parentElement?.remove(); this.shows.delete(show); });
    const nail = e.plank.querySelector(".tc-quick")?.getBoundingClientRect();
    const strike = (step: number) => (fast: boolean) => {
      if (fast) return;
      s.el.dataset.nails = String(step + 1);
      this.sound.play("nail", { step });
      if (nail) this.burst(nail.x + nail.width / 2, nail.y + nail.height / 2 + (step ? 10 : -10), 6 + step * 3, true, true);
      const d = 2 + 3 * w;
      s.el.animate([{ transform: `${at} translateY(${d}px) rotate(${step ? 0.35 : -0.35}deg) scale(1.004, 0.985)` }, { transform: at }], { duration: 120, easing: EASE_OUT });
    };
    // Другий удар швидший за перший: рука розігналась.
    const wood = brief ? 90 : 270;
    show.at(brief ? 10 : 60, strike(brief ? 1 : 0));
    if (!brief) show.at(200, strike(1));
    for (let k = 1; k <= STEPS; k++) show.at(wood + (k * (brief ? 90 : 170)) / STEPS, (fast) => { if (!fast) s.mix(k); });
    const turned = wood + (brief ? 90 : 170);
    show.at(turned, (fast) => {
      this.emit({ type: "nailed", id });
      if (fast) return;
      const cur = this.cards.get(id);
      reveal();
      if (cur?.li.isConnected) this.settle(cur, w * 0.6);
    });

    const goal = target ? this.targets.get(target) : undefined;
    show.at(turned + 20, (fast) => {
      if (fast || !goal || !this.layer) return arrive(fast || !goal);
      const p = typeof goal === "function" ? goal() : (() => { const r = goal.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })();
      if (!p) return arrive(true);
      const tx = clamp(p.x, 8, innerWidth - 8);
      const ty = clamp(p.y, -30, innerHeight + 30);
      const bw = Math.min(from.w, 300);
      const bh = 34;
      board = document.createElement("div");
      board.className = "tc-board";
      board.style.cssText = `width:${bw}px;height:${bh}px`;
      // Місце під відкритою смужкою дій: дошка ховається за її край, а не пливе поверх слів.
      const veil = document.createElement("div");
      veil.className = "tc-veil";
      if (ty > innerHeight - this.bar) veil.style.clipPath = `inset(-200px 0 ${this.bar}px 0)`;
      veil.append(board);
      this.layer.append(veil);
      const cx = from.x + from.w / 2;
      const cy = from.y + Math.min(from.h, 90) / 2;
      const hop = Math.min(110, 40 + Math.abs(tx - cx) * 0.14);
      const turn = tx < cx ? -1 : 1;
      const end = 0.16 + 0.12 * w;
      const N = 14;
      const pts: Keyframe[] = [];
      for (let i = 0; i <= N; i++) {
        const q = i / N;
        const k = 1 + (end - 1) * q ** 0.8;
        const x = cx + (tx - cx) * q;
        const y = cy + (ty - cy) * q - Math.sin(Math.PI * q) * hop;
        pts.push({ transform: `translate3d(${(x - bw / 2).toFixed(1)}px,${(y - bh / 2).toFixed(1)}px,0) rotate(${(turn * 26 * Math.sin(Math.PI * q * 0.9)).toFixed(1)}deg) scale(${k.toFixed(3)})`, easing: "linear" });
      }
      board.animate(pts, { duration: brief ? 260 : 400, easing: "cubic-bezier(0.5, 0, 0.75, 1)", fill: "forwards" });
      const landed = !veil.style.clipPath;
      show.at(brief ? 260 : 400, (late) => { arrive(late); if (!late && landed) this.burst(tx, ty, 12, true, true); });
      show.end((brief ? 260 : 400) + 20);
    });
    if (!goal) show.end(turned + 40);
    this.shows.add(show);
    return { brief };
  }

  /* ───────── Відпустити, повернути у воду ───────── */

  /**
   * Не влазить. Картка пробує піднятись і вертається на місце. Якщо її тримали рукою,
   * вона й так летить назад, тож лишається сам звук.
   */
  refuse(id: string): void {
    const e = this.cards.get(id);
    this.sound.play("refuse");
    if (!e || this.opts.level !== "full" || this.grab?.e.id === id || this.flights.has(id) || !e.li.isConnected) return;
    const up = e.look === "idea" ? -15 : -7;
    e.plank.animate([{ transform: "none" }, { transform: `translateY(${up}px)`, offset: 0.4 }, { transform: `translateY(${up}px)`, offset: 0.52 }, { transform: "translateY(3px)", offset: 0.86 }, { transform: "none" }],
      { duration: 270, easing: easing(FEEL[e.look], 270) });
    if (e.look === "idea") setTimeout(() => { if (!e.li.isConnected) return; const r = this.plankRect(e); this.splash(r.x + r.w / 2, r.y + r.h * 0.4, 8, e.zone); }, 230);
  }

  /** Справа пливе геть за течією й розсипається. Викликати до того, як картка зникне зі списку. */
  letGo(id: string): void {
    const e = this.cards.get(id);
    this.sound.play("water");
    if (!e || !this.layer || this.opts.level !== "full" || !e.li.isConnected) return;
    this.flights.get(id)?.stop(false);
    const r = this.plankRect(e);
    if (r.y > innerHeight || r.y + r.h < 0) return;
    this.sink(new Sprite(this.layer, e.plank, e.look, "idea", r.w, r.h), r);
  }

  /** Папір стає пікселями, відпливає вбік і гасне. */
  private sink(s: Sprite, r: Rect): void {
    const t0 = now();
    const turns = s.a !== s.b;
    const k0 = s.k;
    const h1 = turns ? Math.min(r.h, 63) : r.h;
    let raf = 0;
    const done = () => { cancelAnimationFrame(raf); s.remove(); this.loose.delete(done); };
    this.loose.add(done);
    this.splash(r.x + r.w / 2, r.y + 4, 12);
    const step = () => {
      const t = (now() - t0) / 1000;
      if (t >= 0.62) return done();
      if (turns) s.mix(Math.round(k0 + (STEPS - k0) * Math.min(1, t / 0.18)));
      s.size(r.w, r.h + (h1 - r.h) * Math.min(1, t / 0.18));
      const u = Math.max(0, t - 0.08);
      s.fade(Math.round(clamp((t - 0.24) / 0.36, 0, 1) * STEPS));
      s.el.style.transform = `translate3d(${snap(r.x + u * 150, 3)}px,${snap(r.y + Math.sin(t * 9) * 4 + u * u * 90, 3)}px,0)`;
      raf = requestAnimationFrame(step);
    };
    step();
  }

  /* ───────── Розпиляти ───────── */

  /**
   * Пилка проходить карткою, і частини розлітаються по своїх місцях.
   * Викликати після згоди людини й до зміни стану; `into` називає нові картки за порядком.
   */
  saw(id: string, into: readonly string[]): void {
    const e = this.cards.get(id);
    this.sound.play("saw");
    if (!e || !this.layer || !e.li.isConnected) return;
    const r = this.plankRect(e);
    const n = Math.max(1, into.length);
    into.forEach((x, i) => this.born.set(x, { rect: { x: r.x + (r.w * i) / n, y: r.y, w: r.w / n, h: Math.min(r.h, HAND) }, look: e.look, at: i }));
    if (this.opts.level !== "full") return;
    const base = `translate3d(${r.x}px,${r.y}px,0)`;
    for (let i = 0; i < n; i++) {
      const s = new Sprite(this.layer, e.plank, e.look, e.look, r.w, r.h);
      const a = (i / n) * 100;
      const b = ((i + 1) / n) * 100;
      s.el.style.clipPath = `polygon(${a}% 0, ${b}% 0, ${b}% 100%, ${a}% 100%)`;
      s.el.style.transform = base;
      const out = (i - (n - 1) / 2) * 16;
      const an = s.el.animate(
        [{ transform: base }, { transform: base, offset: 0.35 }, { transform: `${base} translateX(${out}px) rotate(${out * 0.08 * FEEL[e.look].tilt}deg)`, opacity: 1, offset: 0.8 }, { transform: `${base} translateX(${out}px)`, opacity: 0 }],
        { duration: 200 + i * 55, easing: easing(FEEL[e.look], 200) },
      );
      const done = () => { s.remove(); this.loose.delete(done); };
      this.loose.add(done);
      an.onfinish = an.oncancel = done;
    }
  }

  /** Миттєво закінчити все, що рухається. */
  finishAll(): void {
    [...this.shows].forEach((s) => s.skip());
    [...this.flights.values()].forEach((f) => f.stop(false));
    [...this.loose].forEach((f) => f());
    this.flips.forEach((a) => a.finish());
    this.flips.clear();
  }

  /** Скільки рухів триває: для тестів і заміру. */
  get busy(): number {
    return this.flights.size + this.shows.size + this.loose.size + this.flips.size + (this.grab?.active ? 1 : 0);
  }
}
