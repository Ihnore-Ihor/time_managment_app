import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MS, Timeline, flightSpring, isBrief, snap, weightOf } from "../src/motion";

describe("вага й час", () => {
  it("важча справа летить довше, але щоденна дія не довша за 300 мс", () => {
    expect(weightOf(15)).toBeLessThan(weightOf(90));
    expect(weightOf(99999)).toBe(1);
    for (const m of [0, 15, 60, 240, 999]) expect(flightSpring(weightOf(m)).visualDuration * 1000).toBeLessThanOrEqual(MS.dailyMax);
    expect(flightSpring(1).bounce).toBeLessThanOrEqual(0.3);
  });
  it("піксельний рух стоїть на сітці", () => {
    expect([1, 2, 4, 5].map((v) => snap(v, 3))).toEqual([0, 3, 3, 6]);
    expect(snap(1.4, 0)).toBe(1.4);
  });
});

describe("коротка версія закриття", () => {
  const now = 10_000_000;
  const ago = (...min: number[]) => min.map((m) => now - m * 60_000);
  it("третя за десять хвилин", () => {
    expect(isBrief([], now)).toBe(false);
    expect(isBrief(ago(3), now)).toBe(false);
    expect(isBrief(ago(3, 8), now)).toBe(true);
    expect(isBrief(ago(12, 20), now)).toBe(false);
  });
  it("пʼята за годину", () => expect(isBrief(ago(15, 25, 40, 55), now)).toBe(true));
});

describe("показ можна обірвати", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  it("skip доробляє решту кроків відразу й один раз", () => {
    const log: string[] = [];
    const t = new Timeline(() => log.push("кінець"));
    t.at(10, (f) => log.push(`a${f}`)).at(100, (f) => log.push(`b${f}`)).end(200);
    vi.advanceTimersByTime(50);
    t.skip();
    t.skip();
    vi.advanceTimersByTime(1000);
    expect(log).toEqual(["afalse", "btrue", "кінець"]);
  });
  it("без дотику все йде за розкладом", () => {
    const log: string[] = [];
    new Timeline(() => log.push("кінець")).at(10, () => log.push("a")).end(20);
    vi.advanceTimersByTime(30);
    expect(log).toEqual(["a", "кінець"]);
  });
});
