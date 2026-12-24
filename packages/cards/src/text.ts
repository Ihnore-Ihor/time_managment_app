import type { CardView, Fit, FitVerdict, HoldLoad } from "./types";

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

export const FIT_WORD: Record<FitVerdict, string> = {
  fits: "влізе",
  tight: "впритул",
  over: "понад марку",
  refused: "сьогодні вже ні",
};

export function fitLine(f: Fit): string {
  if (f.verdict === "over" || f.verdict === "refused") return `Понад марку на ${short(-f.leftMin)}`;
  return f.leftMin === 0 ? "Рівно по марку" : `Лишиться ${short(f.leftMin)}`;
}

export function loadWord(l: HoldLoad): string {
  const p = l.limitMin ? l.usedMin / l.limitMin : l.usedMin ? 2 : 0;
  if (l.usedMin === 0) return "Човен порожній";
  if (p < 0.6) return "Легкий хід";
  if (p < 0.85) return "Добре завантажений";
  if (p <= 1) return "Майже по марку";
  return "Понад марку";
}

export const loadLeft = (l: HoldLoad) =>
  l.usedMin > l.limitMin ? `понад марку на ${short(l.usedMin - l.limitMin)}` : `лишилось ${short(l.limitMin - l.usedMin)}`;

/** Повний опис картки для читача екрана, одним реченням. */
export function describe(c: CardView): string {
  const out: string[] = [c.blind ? `час навмання, ${spoken(c.minutes)}` : `зазвичай ${spoken(c.minutes)}`];
  out.push(c.rib ? c.rib.name : "вільна");
  if (c.heavy) out.push("важка");
  if (c.due) out.push(c.due);
  if (c.age && c.age.stage !== "fresh") out.push(`не чіпали ${days(c.age.days).replace(NB, " ")}`);
  if (c.state === "running") out.push("час іде");
  if (c.state === "paused") out.push("на паузі");
  if (c.state === "waiting") out.push("чекає на відповідь");
  if (c.parts?.length) out.push(`частин зроблено ${c.parts.filter((p) => p.done).length} з ${c.parts.length}`);
  return out.join(", ");
}

/** Чи лишається час за прогнозом, чи вже довше. */
export function timerLine(minutes: number, spentMs: number): string {
  const left = minutes - spentMs / 60000;
  if (left >= 1) return `ще ${short(Math.ceil(left))}`;
  if (left > -1) return "саме час";
  return `довше на ${short(Math.floor(-left))}`;
}

export const T = {
  today: "На сьогодні",
  takeoff: "Зняти з дня",
  done: "Готово",
  start: "Почати",
  stop: "Пауза",
  guess: "Прикинути час",
  cut: "Розрізати",
  parts: "Частини",
  letgo: "Відпустити",
  open: "Докладніше",
  up: "Вище",
  down: "Нижче",
  undo: "Повернути",
  close: "Закрити",
} as const;
