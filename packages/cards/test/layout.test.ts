import { describe, expect, it } from "vitest";
import { layoutDay, rulerLinks, textRoom } from "../src/layout";
import { logNeed, logShare, lookOf, seedOf } from "../src/looks";
import { MASKS, STEPS, meltMask } from "../src/masks";

const S = { ppm: 1.9 };
const it_ = (id: string, minutes: number) => ({ id, minutes });

describe("аркуш дня", () => {
  it("година вдвічі вища за пів години", () => {
    const { boxes } = layoutDay([it_("a", 60), it_("b", 30)], S);
    expect(boxes[0]!.h + 5).toBe(114);
    expect(boxes[1]!.h + 5).toBe(57);
  });
  it("жодна картка не нижча за палець", () => {
    for (const m of [0, 1, 5, 15, 16, 20, 25]) expect(layoutDay([it_("a", m)], S).boxes[0]!.h).toBeGreaterThanOrEqual(44);
  });
  it("дві короткі поруч стають парою, третя починає новий рядок", () => {
    const { boxes } = layoutDay([it_("a", 15), it_("b", 10), it_("c", 15)], S);
    expect(boxes.map((b) => [b.half, b.col])).toEqual([[true, 0], [true, 1], [true, 0]]);
    expect(boxes[0]!.y).toBe(boxes[1]!.y);
    expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y);
  });
  it("картки не накладаються за будь-якого порядку", () => {
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const items = Array.from({ length: 1 + Math.floor(rnd() * 14) }, (_, i) => it_(String(i), Math.floor(rnd() * 240)));
      const l = layoutDay(items, S);
      l.boxes.forEach((a, i) => l.boxes.slice(i + 1).forEach((b) => {
        const apart = a.y + a.h <= b.y || (a.half && b.half && a.y === b.y && a.col !== b.col);
        expect(apart).toBe(true);
      }));
    }
  });
  it("метр і картки мають одну шкалу: риска межі не бреше", () => {
    // Короткі картки розтягнуті до пальця. Попри це, «влізло» і «видно, що влізло» збігаються.
    let s = 5;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    for (let n = 0; n < 200; n++) {
      const items = Array.from({ length: 1 + Math.floor(rnd() * 10) }, (_, i) => it_(String(i), 5 + Math.floor(rnd() * 100)));
      const l = layoutDay(items, S);
      const limit = 30 + Math.floor(rnd() * 400);
      if (l.endMin <= limit) expect(l.endPx).toBeLessThanOrEqual(l.yAt(limit) + 0.01);
      else expect(l.endPx).toBeGreaterThan(l.yAt(limit) - 0.01);
      let prev = -1;
      for (let m = 0; m < 500; m += 20) { const y = l.yAt(m); expect(y).toBeGreaterThan(prev); prev = y; }
    }
  });
  it("низька картка показує менше тексту", () => {
    expect(textRoom(44)).toEqual({ small: true, lines: 2 });
    expect(textRoom(80).small).toBe(false);
    expect(textRoom(400).lines).toBe(3);
  });
});

describe("складаний метр", () => {
  const at = (m: number) => m * 2;
  const see = (o: Parameters<typeof rulerLinks>[1]) => rulerLinks(at, o).map((l) => [l.kind, l.n, l.y, l.h]);
  it("ціла година за ланкою, остання коротша, кінець рівно на межі", () => {
    expect(see({ limitMin: 150 })).toEqual([["hour", 1, 0, 120], ["hour", 2, 120, 120], ["hour", 3, 240, 60]]);
  });
  it("частково складена година ділиться: видно, скільки забрано", () => {
    expect(see({ limitMin: 150, debtMin: 90 })).toEqual([["hour", 1, 0, 120], ["hour", 2, 120, 120], ["hour", 3, 240, 60], ["folded", 0, 300, 60], ["folded", 4, 360, 120]]);
  });
  it("побут додає окрему ланку між межею роботи і складеним", () => {
    expect(see({ limitMin: 120, debtMin: 60, homeMin: 30 })).toEqual([["hour", 1, 0, 120], ["hour", 2, 120, 120], ["home", 0, 240, 60], ["folded", 3, 300, 120]]);
  });
  it("порожній день не має жодної ланки", () => expect(see({ limitMin: 0 })).toEqual([]));
});

describe("колода", () => {
  it("довша справа довша, але не ширша за воду", () => {
    expect(logShare(15)).toBeLessThan(logShare(90));
    expect(logShare(9000)).toBe(1);
  });
  it("довга назва просить не більше, ніж треба на два рядки", () => {
    expect(logNeed("Зарядка")).toBeLessThan(200);
    expect(logNeed("Перевірити дослід на нових даних")).toBeLessThan(290);
  });
  it("той самий id дає той самий вигляд", () => expect(seedOf("abc")).toBe(seedOf("abc")));
  it("зроблене всюди дерево", () => {
    expect(lookOf("done", "idea")).toBe("done");
    expect(lookOf("done", "plan")).toBe("done");
    expect(lookOf("waiting", "idea")).toBe("idea");
  });
});

describe("розсип", () => {
  const cells = (u: string) => (decodeURIComponent(u).match(/M\d+ \d+h/g) ?? []).sort();
  it("на кожному кроці два боки разом закривають усе й не накладаються", () => {
    expect(MASKS).toHaveLength(STEPS + 1);
    for (const [a, b] of MASKS) {
      expect(new Set([...cells(a), ...cells(b)]).size).toBe(16);
      expect(cells(a).length + cells(b).length).toBe(16);
    }
    expect(cells(MASKS[0]![0])).toHaveLength(0);
    expect(cells(MASKS[STEPS]![1])).toHaveLength(0);
  });
  it("маска того, що не влазить, має цілі клітинки й межу", () => {
    expect(meltMask(100).h % 6).toBe(0);
    expect(meltMask(99999).h).toBeLessThanOrEqual(240);
    expect(meltMask(60).url).toBe(meltMask(61).url);
  });
});
