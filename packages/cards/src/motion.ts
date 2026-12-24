import type { MotionLevel } from "./types";
import type { Skin } from "./skins";

/** Криві зі скіла animate. Інших у пакеті немає. */
export const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
export const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";

export const MS = {
  press: 120,
  shift: 170,
  flip: 210,
  settle: 170,
  light: 150,
  /** Ланка підрахунку під час закриття. */
  link: 200,
  /** Найдовше закриття й найдовша щоденна дія. */
  closeMax: 1200,
  dailyMax: 300,
} as const;

/** 0…1: чверть години майже нічого не важить, чотири години важать усе. */
export const weightOf = (minutes: number) => Math.min(1, Math.max(0.06, Math.sqrt(Math.max(0, minutes) / 240)));

/** Пружина польоту: важче летить трохи довше. bounce не вищий за 0,3. */
export const flightSpring = (weight: number) => ({
  type: "spring" as const,
  visualDuration: 0.19 + 0.05 * weight,
  bounce: 0.22,
});

/** Крива для дрібних рухів: у піксельній шкірі йде кадрами. */
export function easing(skin: Skin, ms: number, smooth: string = EASE_OUT): string {
  return skin.fps ? `steps(${Math.max(2, Math.round((ms / 1000) * skin.fps))}, end)` : smooth;
}

export const snap = (v: number, grid: number) => (grid ? Math.round(v / grid) * grid : v);

/** Третя закрита картка поспіль за десять хвилин або пʼята за годину отримує коротку версію. */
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
  private steps: { at: number; run: (fast: boolean) => void; done: boolean }[] = [];
  private over = false;
  constructor(private readonly onEnd: () => void) {}
  at(ms: number, run: (fast: boolean) => void): this {
    const step = { at: ms, run, done: false };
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
    const t = setTimeout(() => this.finish(), ms);
    this.timers.add(t);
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
