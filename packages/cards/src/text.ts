import { count, plural, t } from "../../lang/src/index";
import type { CardView, Fit } from "./types";

const NB = "\u00a0";

export { plural };

/** «1 год 40 хв», "1 h 40 min": нерозривно всередині пар. */
export function short(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const H = t("год", "h");
  const M = t("хв", "min");
  if (!h) return `${r}${NB}${M}`;
  return r ? `${h}${NB}${H} ${r}${NB}${M}` : `${h}${NB}${H}`;
}

/** Для читача екрана: «1 година 40 хвилин». */
export function spoken(min: number): string {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60);
  const r = m % 60;
  const hs = h ? count(h, ["година", "години", "годин"], ["hour", "hours"]) : "";
  const ms = r || !h ? count(r, ["хвилина", "хвилини", "хвилин"], ["minute", "minutes"]) : "";
  return [hs, ms].filter(Boolean).join(" ");
}

export const days = (n: number) => `${n}${NB}${plural(n, ["день", "дні", "днів"], ["day", "days"])}`;

/** Що станеться з аркушем, якщо покласти справу. */
export function fitLine(f: Fit): string {
  if (f.verdict === "over" || f.verdict === "refused") return t(`Не влазить ${short(-f.leftMin)}`, `Doesn't fit, ${short(-f.leftMin)} over`);
  return f.leftMin === 0 ? t("Рівно на весь аркуш", "Fills the sheet exactly") : t(`Лишиться ${short(f.leftMin)}`, `Leaves ${short(f.leftMin)}`);
}

/** Рядок під датою: скільки вільно просто зараз. */
export function dayLine(usedMin: number, limitMin: number): string {
  const left = limitMin - usedMin;
  if (left < 0) return t(`Понад метр на ${short(-left)}`, `${short(-left)} past the ruler`);
  if (left === 0) return t("Аркуш повний", "The sheet is full");
  return usedMin ? t(`Вільно ${short(left)}`, `${short(left)} free`) : t(`Чистий аркуш, ${short(left)}`, `Clean sheet, ${short(left)}`);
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
  if (c.state === "waiting") return t("чекає", "waiting");
  if (c.age?.stage === "stale") return t("лежить на дні", "on the bottom");
  if (c.age?.stage === "faded") return t("обросло мохом", "gone mossy");
  return c.blind ? t("ще не міряли", "not measured yet") : "";
}

/** Увесь рядок під колодою, щоб колода була не коротша за нього. */
export const waterLine = (c: CardView): string => [c.blind ? "" : short(c.minutes), goalLine(c), waterWord(c), c.due].filter(Boolean).join("  ");

/** Час угору: скільки вже йде. */
export const timerLine = (spentMs: number, running: boolean): string => {
  const m = Math.floor(spentMs / 60000);
  if (!running) return t(`було ${short(m)}`, `${short(m)} so far`);
  return m < 1 ? t("щойно почато", "just started") : t(`іде ${short(m)}`, `${short(m)} in`);
};

/** Повний опис картки для читача екрана, одним реченням. */
export function describe(c: CardView): string {
  const out: string[] = [];
  const min = faceMin(c);
  const say = spoken(min ?? c.minutes);
  if (c.state === "done") out.push(min === null ? t("зроблено", "done") : t(`зроблено, вийшло ${say}`, `done, took ${say}`));
  else out.push(c.blind ? t(`ще не міряли, поки ${say}`, `not measured yet, ${say} for now`) : t(`зазвичай ${say}`, `usually ${say}`));
  out.push(goalLine(c) || t("вільна справа", "loose task"));
  if (c.due) out.push(c.due);
  if (c.age && c.age.stage !== "fresh") {
    const idle = days(c.age.days).replace(NB, " ");
    out.push(t(`не чіпали ${idle}`, `untouched for ${idle}`));
  }
  if (c.state === "running") out.push(t("час іде", "timer running"));
  if (c.state === "paused") out.push(t("відкладено", "paused"));
  if (c.word) out.push(c.word);
  else if (c.state === "waiting") out.push(t("чекає", "waiting"));
  return out.join(", ");
}

/** Назви дій. Властивості, а не константи: мова може змінитись на ходу. */
export const T = {
  get today() { return t("На сьогодні", "For today"); },
  get takeoff() { return t("У воду", "To the water"); },
  get done() { return t("Готово", "Done"); },
  get reopen() { return t("Повернути на аркуш", "Back to the sheet"); },
  get start() { return t("Почати", "Start"); },
  get stop() { return t("Відкласти", "Pause"); },
  get measure() { return t("Відміряти", "Measure"); },
  get cut() { return t("Розпиляти", "Cut up"); },
  get letgo() { return t("Відпустити", "Let go"); },
  get open() { return t("Докладніше", "Details"); },
  get up() { return t("Вище", "Up"); },
  get down() { return t("Нижче", "Down"); },
  get ask() { return t("Чому?", "Why?"); },
  get undo() { return t("Повернути", "Undo"); },
};
