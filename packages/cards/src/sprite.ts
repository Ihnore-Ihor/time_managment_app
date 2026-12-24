import type { Look } from "./types";
import { textRoom } from "./layout";
import { MASKS, STEPS, meltMask } from "./masks";

/**
 * Копія картки, що літає поверх сторінки. Тримає ту саму картку у двох матеріалах
 * і переходить між ними розсипом: 0 показує перший матеріал, 8 другий.
 */
export class Sprite {
  readonly el: HTMLElement;
  readonly a: Look;
  readonly b: Look;
  k = 0;
  w = 0;
  h = 0;
  private readonly first: HTMLElement;
  private readonly second: HTMLElement | null;

  constructor(layer: HTMLElement, plank: HTMLElement, a: Look, b: Look, w: number, h: number) {
    this.a = a;
    this.b = b;
    this.el = document.createElement("div");
    this.el.className = "tc-fly";
    this.el.setAttribute("aria-hidden", "true");
    this.el.inert = true;
    this.first = side(plank, a);
    this.second = a === b ? null : side(plank, b);
    this.el.append(this.first);
    if (this.second) { this.second.style.display = "none"; this.el.append(this.second); }
    this.size(w, h);
    layer.append(this.el);
  }

  /** Матеріал, якого зараз більше. */
  get look(): Look { return this.k >= STEPS / 2 ? this.b : this.a; }

  mix(k: number): void {
    const s = this.second;
    k = Math.max(0, Math.min(STEPS, k));
    if (!s || k === this.k) return;
    this.k = k;
    const [show, hide] = MASKS[k]!;
    this.first.style.display = k === STEPS ? "none" : "";
    s.style.display = k === 0 ? "none" : "";
    mask(this.first, k === 0 ? "" : hide);
    mask(s, k === STEPS ? "" : show);
  }

  /** Розсипати всю копію: 0 ціла, 8 нічого не лишилось. */
  fade(k: number): void {
    mask(this.el, k <= 0 ? "" : MASKS[Math.min(STEPS, k)]![1]);
  }

  size(w: number, h: number): void {
    w = Math.round(w);
    h = Math.round(h);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.el.style.width = `${w}px`;
    this.el.style.height = `${h}px`;
    const { small, lines } = textRoom(h);
    for (const s of [this.first, this.second]) if (s) {
      s.toggleAttribute("data-small", small);
      s.style.setProperty("--lines", String(lines));
    }
  }

  /** Скільки пікселів знизу вже не вміщується в день. */
  melt(px: number): void {
    for (const s of [this.first, this.second]) {
      if (!s || s.dataset.look !== "plan") continue;
      let m = s.querySelector<HTMLElement>(".tc-melt");
      if (px <= 2) { m?.remove(); continue; }
      if (!m) {
        m = document.createElement("span");
        m.className = "tc-melt";
        s.querySelector(".tc-plank")!.append(m);
      }
      const { url, w, h } = meltMask(px);
      m.style.cssText = `height:${h}px;-webkit-mask:${url} 0 0/${w}px ${h}px;mask:${url} 0 0/${w}px ${h}px`;
    }
  }

  shade(lift: number): void {
    for (const s of [this.first, this.second]) {
      const el = s?.querySelector<HTMLElement>(".tc-shadow");
      if (el && s!.dataset.look !== "idea") el.style.transform = `translate(${(2 + lift * 4).toFixed(1)}px, ${(3 + lift * 9).toFixed(1)}px)`;
    }
  }

  face(look: Look): HTMLElement | null {
    return [this.first, this.second].find((s) => s?.dataset.look === look) ?? null;
  }

  remove(): void { this.el.remove(); }
}

function mask(el: HTMLElement, url: string): void {
  el.style.setProperty("-webkit-mask-image", url);
  el.style.setProperty("mask-image", url);
}

function side(plank: HTMLElement, look: Look): HTMLElement {
  const s = document.createElement("div");
  s.className = "tc-side";
  s.dataset.look = look;
  const c = plank.cloneNode(true) as HTMLElement;
  c.style.transform = "";
  c.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  c.querySelectorAll(".tc-melt").forEach((n) => n.remove());
  s.append(c);
  return s;
}
