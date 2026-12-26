import type { MotionLevel } from "./types";
import type { LookFeel } from "./looks";

/** Криві зі скіла animate. Інших у пакеті немає. */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";

export const MS = {
  press: 140,
  shift: 170,
  flip: 210,
  settle: 180,
  light: 150,
  /** Ланка підрахунку після закриття. */
  link: 170,
  /** Розсип «пікселі ↔ папір ↔ дерево». */
  turn: 200,
  /** Стеля для закриття й для щоденної дії. */
  closeMax: 1600,
  dailyMax: 300,
} as const;

/** 0…1: чверть години майже нічого не важить, чотири години важать усе. */
export const weightOf = (minutes: number) => Math.min(1, Math.max(0.06, Math.sqrt(Math.max(0, minutes) / 240)));

/** Пружина польоту: важче летить трохи довше. bounce не вищий за 0,3. */
export const flightSpring = (weight: number) => ({
  type: "spring" as const,
  visualDuration: 0.2 + 0.05 * weight,
  bounce: 0.22,
});

/** Крива для дрібних рухів: піксельне рухається кадрами. */
export function easing(feel: LookFeel, ms: number, smooth: string = EASE_OUT): string {
  return feel.fps ? `steps(${Math.max(2, Math.round((ms / 1000) * feel.fps))}, end)` : smooth;
}

export const snap = (v: number, grid: number) => (grid ? Math.round(v / grid) * grid : v);
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Третя закрита справа за десять хвилин або пʼята за годину отримує коротку версію. */
export function isBrief(earlier: readonly number[], now: number): boolean {
  const in10 = earlier.filter((t) => now - t < 10 * 60_000).length;
  const in60 = earlier.filter((t) => now - t < 60 * 60_000).length;
  return in10 >= 2 || in60 >= 4;
}

export function systemLevel(): MotionLevel {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? "calm" : "full";
}

/** Послідовність, яку можна обірвати: решта кроків виконується відразу, без руху. */
export class Timeline {
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private steps: { run: (fast: boolean) => void; done: boolean }[] = [];
  private over = false;
  constructor(private readonly onEnd: () => void) {}
  at(ms: number, run: (fast: boolean) => void): this {
    const step = { run, done: false };
    this.steps.push(step);
    const t = setTimeout(() => {
      this.timers.delete(t);
      step.done = true;
      run(false);
    }, ms);
    this.timers.add(t);
    return this;
  }
  end(ms: number): this {
    this.timers.add(setTimeout(() => this.finish(), ms));
    return this;
  }
  /** Перервати дотиком. */
  skip(): void {
    if (this.over) return;
    for (const s of this.steps) if (!s.done) { s.done = true; s.run(true); }
    this.finish();
  }
  private finish(): void {
    if (this.over) return;
    this.over = true;
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.onEnd();
  }
}
