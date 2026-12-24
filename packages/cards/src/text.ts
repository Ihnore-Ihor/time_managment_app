import type { CardView, Fit } from "./types";

const NB = "\u00a0";

/** Українська множина: 1 година, 2 години, 5 годин. */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(Math.trunc(n));
  const d = a % 10;
  const h = a % 100;
  if (d === 1 && h !== 11) return one;
  if (d >= 2 && d <= 4 && (h < 12 || h > 14)) return few;
  return many;
}

/** «1 год 40 хв» нерозривно всередині пар. */
export function short(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r}${NB}хв`;
  return r ? `${h}${NB}год ${r}${NB}хв` : `${h}${NB}год`;
}

/** Для читача екрана: «1 година 40 хвилин». */
export function spoken(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hs = h ? `${h} ${plural(h, "година", "години", "годин")}` : "";
  const ms = r || !h ? `${r} ${plural(r, "хвилина", "хвилини", "хвилин")}` : "";
  return [hs, ms].filter(Boolean).join(" ");
}

export const days = (n: number) => `${n}${NB}${plural(n, "день", "дні", "днів")}`;

/** Що станеться з аркушем, якщо покласти справу. */
export function fitLine(f: Fit): string {
  if (f.verdict === "over" || f.verdict === "refused") return `Не влазить ${short(-f.leftMin)}`;
  return f.leftMin === 0 ? "Рівно на весь аркуш" : `Лишиться ${short(f.leftMin)}`;
}

/** Рядок під датою: скільки вільно просто зараз. */
export function dayLine(usedMin: number, limitMin: number): string {
  const left = limitMin - usedMin;
  if (left < 0) return `Понад метр на ${short(-left)}`;
  if (left === 0) return "Аркуш повний";
  return usedMin ? `Вільно ${short(left)}` : `Чистий аркуш, ${short(left)}`;
}

const low = (s: string) => (s.slice(0, 2) === s.slice(0, 2).toUpperCase() && s.length > 1 ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** «Диплом, текст». */
export const goalLine = (c: Pick<CardView, "goal" | "tag">): string => {
  const goal = c.goal ? [c.goal.name, c.goal.part ? low(c.goal.part) : ""].filter(Boolean).join(", ") : "";
  return [c.tag, goal].filter(Boolean).join(". ");
};

/** Скільки писати на картці. null: нічого. */
export const faceMin = (c: Pick<CardView, "minutes" | "faceMin">): number | null => (c.faceMin === undefined ? c.minutes : c.faceMin);

/** Одне слово про справу у воді. */
export function waterWord(c: CardView): string {
  if (c.word != null) return c.word;
  if (c.state === "waiting") return "чекає";
  if (c.age?.stage === "stale") return "лежить на дні";
  if (c.age?.stage === "faded") return "обросло мохом";
  return c.blind ? "ще не міряли" : "";
}

/** Увесь рядок під колодою, щоб колода була не коротша за нього. */
export const waterLine = (c: CardView): string => [c.blind ? "" : short(c.minutes), goalLine(c), waterWord(c), c.due].filter(Boolean).join("  ");

/** Час угору: скільки вже йде. */
export const timerLine = (spentMs: number, running: boolean): string => {
  const m = Math.floor(spentMs / 60000);
  if (!running) return `було ${short(m)}`;
  return m < 1 ? "щойно почато" : `іде ${short(m)}`;
};

/** Повний опис картки для читача екрана, одним реченням. */
export function describe(c: CardView): string {
  const out: string[] = [];
  const min = faceMin(c);
  if (c.state === "done") out.push(min === null ? "зроблено" : `зроблено, вийшло ${spoken(min)}`);
  else out.push(c.blind ? `ще не міряли, поки ${spoken(min ?? c.minutes)}` : `зазвичай ${spoken(min ?? c.minutes)}`);
  out.push(goalLine(c) || "вільна справа");
  if (c.due) out.push(c.due);
  if (c.age && c.age.stage !== "fresh") out.push(`не чіпали ${days(c.age.days).replace(NB, " ")}`);
  if (c.state === "running") out.push("час іде");
  if (c.state === "paused") out.push("відкладено");
  if (c.word) out.push(c.word);
  else if (c.state === "waiting") out.push("чекає");
  return out.join(", ");
}

export const T = {
  today: "На сьогодні",
  takeoff: "У воду",
  done: "Готово",
  reopen: "Повернути на аркуш",
  start: "Почати",
  stop: "Відкласти",
  measure: "Відміряти",
  cut: "Розпиляти",
  letgo: "Відпустити",
  open: "Докладніше",
  up: "Вище",
  down: "Нижче",
  ask: "Чому?",
  undo: "Повернути",
} as const;
