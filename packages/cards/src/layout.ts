/**
 * Де лежить кожна картка на аркуші дня. Висота дорівнює часу, але не менша за палець.
 * Короткі справи (до чверті години) займають пів ширини й стають парами.
 *
 * Якщо картку довелося розтягнути до пальця, разом із нею розтягується й метр: `yAt` і картки
 * користуються тією самою шкалою, тому риска межі завжди показує правду.
 */
export interface DayItem { id: string; minutes: number }
export interface DayBox { id: string; y: number; h: number; half: boolean; /** 0 ліва половина, 1 права. */ col: 0 | 1; from: number; to: number }
export interface DayLayout {
  boxes: DayBox[];
  /** Де закінчується остання картка, у пікселях і хвилинах. */
  endPx: number;
  endMin: number;
  /** Хвилина дня → піксель. */
  yAt: (minute: number) => number;
}
export interface DayScale {
  /** Пікселів на хвилину. */
  ppm: number;
  /** Найменша висота картки. */
  min?: number;
  /** Проміжок між картками. */
  gap?: number;
  /** До скількох хвилин справа займає пів ширини. */
  halfMin?: number;
}

export function layoutDay(items: readonly DayItem[], { ppm, min = 44, gap = 5, halfMin = 15 }: DayScale): DayLayout {
  const rows: { items: DayItem[]; half: boolean; min: number }[] = [];
  for (const it of items) {
    const half = it.minutes <= halfMin;
    const last = rows.at(-1);
    if (half && last?.half && last.items.length === 1) { last.items.push(it); last.min += Math.max(0, it.minutes); }
    else rows.push({ items: [it], half, min: Math.max(0, it.minutes) });
  }
  const boxes: DayBox[] = [];
  const marks: [number, number][] = [[0, 0]];
  let y = 0;
  let t = 0;
  for (const r of rows) {
    const h = Math.max(min + gap, Math.round(r.min * ppm));
    let from = t;
    r.items.forEach((it, i) => {
      const to = from + Math.max(0, it.minutes);
      boxes.push({ id: it.id, y, h: h - gap, half: r.half, col: i as 0 | 1, from, to });
      from = to;
    });
    y += h;
    t += r.min;
    marks.push([t, y]);
  }
  const yAt = (m: number): number => {
    for (let i = 1; i < marks.length; i++) {
      const [t1, y1] = marks[i]!;
      const [t0, y0] = marks[i - 1]!;
      if (m <= t1) return t1 === t0 ? y1 : y0 + ((m - t0) / (t1 - t0)) * (y1 - y0);
    }
    return y + (m - t) * ppm;
  };
  return { boxes, endPx: y, endMin: t, yAt };
}

export interface RulerLink { /** Котра година дня; 0 у ланки без числа. */ n: number; y: number; h: number; kind: "hour" | "folded" | "home" }

/**
 * Ланки складаного метра. Година за годиною до межі, далі окреме місце, яке вже зайняв побут,
 * далі складене: те, що сьогодні забрав борг чи втома. Година, яку складено частково, ділиться на дві,
 * тож видно, скільки саме забрано, і метр закінчується рівно на рисці.
 */
export function rulerLinks(yAt: (minute: number) => number, { limitMin, debtMin = 0, homeMin = 0 }: { limitMin: number; debtMin?: number; homeMin?: number }): RulerLink[] {
  const out: RulerLink[] = [];
  const full = limitMin + Math.max(0, debtMin);
  const end = limitMin + homeMin;
  const link = (n: number, from: number, to: number, kind: RulerLink["kind"]) => { if (to - from >= 1) out.push({ n, y: yAt(from), h: yAt(to) - yAt(from), kind }); };
  for (let t = 0; t < limitMin; t += 60) link(t / 60 + 1, t, Math.min(limitMin, t + 60), "hour");
  link(0, limitMin, end, "home");
  for (let t = limitMin; t < full; t = Math.floor(t / 60) * 60 + 60) link(t % 60 ? 0 : t / 60 + 1, t + homeMin, Math.min(full, Math.floor(t / 60) * 60 + 60) + homeMin, "folded");
  return out;
}

/** Скільки тексту вміщує картка такої висоти. Низька картка показує лише назву й час. */
export function textRoom(h: number): { small: boolean; lines: number } {
  const small = h < 62;
  return { small, lines: small ? (h >= 42 ? 2 : 1) : Math.max(1, Math.min(3, Math.floor((h - 12) / 21))) };
}
