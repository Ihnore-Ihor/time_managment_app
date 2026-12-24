import type { CardView, Fit, GoalRef, MoveIntent, Quote } from "../src";

/**
 * ЗАГЛУШКА для проби. Справжні правила (міра, межа, вік, поради обміну) живуть у packages/rules.
 * Тут лише стільки, щоб картки мали на що відповідати. Справи вигадані.
 */
export interface Card extends CardView { guessMin: number | null }
export interface World {
  water: Card[];
  day: Card[];
  /** Картка, що лягла за риску й чекає на рішення. */
  pending: string | null;
  debt: number;
  forced: number;
  /** Скільки дощок обшито: ціль → відсік → кількість. */
  hull: Record<string, number[]>;
}
export const LIMIT = 240;
export const CEIL = 300;

export const GOALS: Record<string, { name: string; parts: string[] }> = {
  dyplom: { name: "Диплом", parts: ["Тема", "Огляд", "Код", "Дослід", "Текст", "Захист"] },
  hra: { name: "Власна гра", parts: ["Рух", "Рівні", "Малюнок", "Звук", "Сторінка"] },
  mova: { name: "Англійська", parts: ["Слова", "Слух", "Розмови"] },
  baza: { name: "Опора", parts: ["Тіло", "Дім", "Гроші"] },
};
const at = (id: string, index: number): GoalRef => ({ id, name: GOALS[id]!.name, part: GOALS[id]!.parts[index]!, index, of: GOALS[id]!.parts.length });
const card = (id: string, title: string, minutes: number, goal: GoalRef | null, o: Partial<Card> = {}): Card => ({
  id, title, minutes, goal, state: "open", guessMin: Math.max(15, Math.round(minutes / 1.4 / 15) * 15), age: { days: 2, stage: "fresh" }, ...o,
});

export const sample = (): World => ({
  pending: null, debt: 0, forced: 0,
  hull: { dyplom: [3, 3, 2, 0, 0, 0], hra: [3, 1, 0, 0, 0], mova: [1, 0, 0], baza: [2, 1, 0] },
  day: [
    card("d1", "Написати вступ до розділу 2", 90, at("dyplom", 4), { firstStep: "відкрити план розділу й написати одне речення" }),
    card("d2", "Полагодити імпорт таблиць", 45, at("dyplom", 2)),
    card("d3", "Зарядка", 15, at("baza", 0)),
    card("d4", "Підібрати звук кроків", 45, at("hra", 3)),
  ],
  water: [
    card("w1", "Запросити п’ятьох на перевірку", 15, at("dyplom", 3)),
    card("w2", "Подарунок мамі", 30, null, { blind: true, guessMin: null }),
    card("w3", "Вичитати перший розділ", 45, at("dyplom", 4), { due: "завтра" }),
    card("w4", "Перевірити дослід на нових даних", 90, at("dyplom", 3)),
    card("w5", "Подкаст без субтитрів", 30, at("mova", 1)),
    card("w6", "Домовитись із перевізником про суботу, спитати про ліфт, поверх, паркування біля підʼїзду та чи візьмуть вони піаніно окремою ходкою", 45, null),
    card("w7", "Довідка про склад сімʼї", 60, at("baza", 2), { state: "waiting" }),
    card("w8", "Зробити слайди захисту", 180, at("dyplom", 5)),
    card("w9", "Опис для сторінки", 45, at("hra", 4), { age: { days: 18, stage: "faded" } }),
    card("w10", "Викликати майстра до крана", 15, at("baza", 1), { age: { days: 16, stage: "faded" } }),
    card("w11", "Другий рівень", 330, at("hra", 1), { age: { days: 21, stage: "faded" } }),
    card("w12", "Розібрати фото з моря", 75, null, { age: { days: 41, stage: "stale" } }),
    card("w13", "Навчитись пекти хліб", 180, null, { age: { days: 55, stage: "stale" } }),
  ],
});

const WORDS = ["Зібрати", "Перевірити", "Написати", "Купити", "Розібрати", "Замовити", "Прочитати", "Домалювати"];
const THINGS = ["коробки з балкона", "лист до деканату", "розклад на січень", "список книжок", "другу кімнату рівня", "рахунок за воду", "теку з кресленнями", "відповіді комісії"];
export const many = (n: number): Card[] => {
  const g = Object.keys(GOALS);
  return Array.from({ length: n }, (_, i) => card(`m${i}`, `${WORDS[i % 8]} ${THINGS[(i * 5 + (i >> 3)) % 8]}`, [15, 30, 45, 60, 90, 120][i % 6]!, i % 5 ? at(g[i % 4]!, i % 3) : null,
    { age: i % 7 === 0 ? { days: 20, stage: "faded" } : i % 11 === 0 ? { days: 44, stage: "stale" } : { days: 3, stage: "fresh" } }));
};

export const find = (w: World, id: string) => [...w.day, ...w.water].find((c) => c.id === id);
export const used = (w: World) => w.day.reduce((a, c) => a + (c.id === w.pending ? 0 : c.minutes), 0);
export const limit = (w: World) => LIMIT - w.debt;
export const fit = (w: World, c: CardView | undefined): Fit | null => {
  if (!c) return null;
  const after = used(w) + (w.day.some((x) => x.id === c.id && x.id !== w.pending) ? 0 : c.minutes);
  const left = limit(w) - after;
  return { afterMin: after, leftMin: left, verdict: left >= 30 ? "fits" : left >= 0 ? "tight" : after > CEIL ? "refused" : "over" };
};
export const move = (w: World, m: MoveIntent): World => {
  const c = find(w, m.cardId);
  if (!c) return w;
  const day = w.day.filter((x) => x !== c);
  const water = w.water.filter((x) => x !== c);
  const put = (list: Card[]) => { const i = m.index ?? (m.to === "day" ? list.length : 0); return [...list.slice(0, i), c, ...list.slice(i)]; };
  if (m.to !== "day") return { ...w, day, water: put(water), pending: w.pending === c.id ? null : w.pending };
  return { ...w, day: put(day), water, pending: w.pending };
};
/** Покласти за риску, щоб вирішити: це ще не план. */
export const lay = (w: World, id: string): World => {
  const c = find(w, id)!;
  return { ...w, day: [...w.day, c], water: w.water.filter((x) => x !== c), pending: id };
};
export const back = (w: World, id: string): World => {
  const c = find(w, id);
  return c ? { ...w, day: w.day.filter((x) => x !== c), water: [c, ...w.water.filter((x) => x !== c)], pending: null } : w;
};
export const swap = (w: World, out: string): World => ({ ...back(w, out), pending: null });
export const force = (w: World): World => ({ ...w, pending: null, forced: w.forced + 1 });
/** Кого зняти: найближча за часом, що звільняє досить. */
export const swapsFor = (w: World): Card[] => {
  const c = w.pending ? find(w, w.pending) : null;
  const need = c ? -fit(w, c)!.leftMin : 0;
  return w.day.filter((x) => x.id !== w.pending && x.state === "open" && x.minutes >= need).sort((a, b) => a.minutes - b.minutes);
};
export const patch = (w: World, id: string, p: Partial<Card>): World => {
  const f = (l: Card[]) => l.map((c) => (c.id === id ? { ...c, ...p } : c));
  return { ...w, day: f(w.day), water: f(w.water) };
};
export const drop = (w: World, id: string): World => ({ ...w, day: w.day.filter((c) => c.id !== id), water: w.water.filter((c) => c.id !== id), pending: w.pending === id ? null : w.pending });
export const quote = (_: string, m: number): Quote => m <= 15 ? { minutes: 15 } : { minutes: Math.round((m * 1.45) / 15) * 15, example: { title: "Подарунок братові", guessMin: 30, minutes: 55 } };
export const spent = (c: CardView) => (c.timer ? c.timer.spentMs + (c.timer.startedAt ? Date.now() - c.timer.startedAt : 0) : 0);
export const start = (w: World, id: string): World => {
  let x = w;
  for (const c of w.day) if (c.state === "running") x = stop(x, c.id);
  const c = find(x, id)!;
  return patch(x, id, { state: "running", timer: { startedAt: Date.now(), spentMs: c.timer?.spentMs ?? 0 } });
};
export const stop = (w: World, id: string): World => { const c = find(w, id)!; return patch(w, id, { state: "paused", timer: { startedAt: null, spentMs: spent(c) } }); };
export const finish = (w: World, id: string, minutes: number): World => {
  const c = find(w, id)!;
  const g = c.goal;
  const hull = g ? { ...w.hull, [g.id]: w.hull[g.id]!.map((n, i) => (i === g.index ? n + 1 : n)) } : w.hull;
  return { ...patch(w, id, { state: "done", minutes, timer: null }), hull };
};
/** Перша частина лягає на день, решта пливе у воду. */
export const cut = (w: World, id: string, parts: { id: string; title: string; minutes: number }[]): World => {
  const c = find(w, id)!;
  const made = parts.map((p) => ({ ...c, ...p, state: "open" as const, guessMin: p.minutes, blind: false, timer: null, age: { days: 0, stage: "fresh" as const } }));
  const inDay = w.day.includes(c);
  const base = { ...drop(w, id), pending: null };
  if (!inDay) return { ...base, water: [...made, ...base.water] };
  const i = Math.min(w.day.indexOf(c), base.day.length);
  return { ...base, day: [...base.day.slice(0, i), made[0]!, ...base.day.slice(i)], water: [...made.slice(1), ...base.water] };
};
