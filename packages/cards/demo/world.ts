import type { CardPart, CardView, Fit, HoldLoad, MoveIntent, Quote, CloseStory } from "../src";
import { short } from "../src";

/**
 * ЗАГЛУШКА для проби. Справжні правила (k, межа, вік, поради обміну) живуть у packages/rules.
 * Тут лише стільки, щоб картки мали на що відповідати.
 */
export interface Card extends CardView {
  guessMin: number | null;
}
export interface Done { id: string; title: string; minutes: number; card: Card; factMin: number | null }
export interface World {
  depth: Card[];
  day: Card[];
  done: Done[];
  offer: { card: Card; index: number | null } | null;
  forced: number;
}
export const LIMIT = 240;
export const CEIL = 300;

const RIBS = {
  move: { id: "move", name: "Переїзд", mark: 1 },
  docs: { id: "docs", name: "Переїзд, папери", mark: 2 },
  body: { id: "body", name: "Спина не болить", mark: 3 },
  course: { id: "course", name: "Курс креслення", mark: 5 },
  home: { id: "home", name: "Дім", mark: 6 },
};
const fresh = { days: 2, stage: "fresh" } as const;
const card = (id: string, title: string, minutes: number, o: Partial<Card> = {}): Card => ({
  id, title, minutes, state: "idle", guessMin: Math.max(15, Math.round(minutes / 1.4 / 15) * 15), age: fresh, range: [Math.round((minutes * 0.8) / 5) * 5, Math.round((minutes * 1.25) / 5) * 5], ...o,
});

export const sample = (): World => ({
  day: [
    card("d1", "Подзвонити в домоуправління про лічильник", 20, { rib: RIBS.home, state: "planned", due: "до 17:00" }),
    card("d2", "Креслення сходів, другий аркуш", 85, { rib: RIBS.course, heavy: true, state: "planned" }),
  ],
  depth: [
    card("c1", "Зібрати коробки з кухні", 60, { rib: RIBS.move }),
    card("c2", "Написати орендодавцю", 30, { rib: RIBS.docs, blind: true, guessMin: null, range: null }),
    card("c3", "Домовитись із перевізником про суботу, спитати про ліфт, поверх, паркування біля підʼїзду та чи візьмуть вони піаніно окремою ходкою", 45, { rib: RIBS.move, due: "завтра" }),
    card("c4", "Вправи для спини", 25, { rib: RIBS.body }),
    card("c5", "Розібрати антресолі", 170, { rib: RIBS.move, heavy: true, age: { days: 18, stage: "mossy" } }),
    card("c6", "Полагодити кран", 105, { rib: null, heavy: true, age: { days: 41, stage: "sunken" } }),
    card("c7", "Довідка про склад сімʼї", 60, { rib: RIBS.docs, state: "waiting" }),
    card("c8", "Підсумковий проєкт із креслення", 240, {
      rib: RIBS.course, heavy: true,
      parts: [
        { id: "p1", title: "Обрати вузол", minutes: 15, done: true },
        { id: "p2", title: "Ескіз на міліметрівці", minutes: 60, done: false },
        { id: "p3", title: "Чистовик", minutes: 120, done: false },
      ],
    }),
    card("c9", "Купити скотч і маркери", 20, { rib: RIBS.move }),
    card("c10", "Записатись до ортопеда", 15, { rib: RIBS.body, age: { days: 15, stage: "mossy" } }),
  ],
  done: [],
  offer: null,
  forced: 0,
});

export const many = (n: number): Card[] =>
  Array.from({ length: n }, (_, i) =>
    card(`m${i}`, ["Перебрати шухляду", "Відповісти на лист про оренду", "Помити вікна на кухні", "Прочитати договір до кінця й виписати незрозуміле", "Відвезти книжки до бібліотеки"][i % 5]! + ` № ${i + 1}`, [15, 30, 45, 60, 90, 120, 180][i % 7]!, {
      rib: Object.values(RIBS)[i % 6] ?? null, heavy: i % 4 === 0,
      age: i % 3 === 0 ? { days: 14 + (i % 40), stage: i % 6 ? "mossy" : "sunken" } : fresh,
    }));

const sum = (l: readonly { minutes: number }[]) => l.reduce((s, c) => s + c.minutes, 0);
export const used = (w: World) => sum(w.day) + sum(w.done);
export const loadOf = (w: World): HoldLoad => ({
  usedMin: used(w), limitMin: LIMIT, ceilingMin: CEIL,
  items: [...w.done.map((d) => ({ id: d.id, minutes: d.minutes, done: true })), ...w.day.map((c) => ({ id: c.id, minutes: c.minutes, heavy: c.heavy }))],
});
export function fit(w: World, c: Card | undefined): Fit | null {
  if (!c) return null;
  const afterMin = used(w) + c.minutes;
  const leftMin = LIMIT - afterMin;
  return { afterMin, leftMin, verdict: leftMin >= 25 ? "fits" : leftMin >= 0 ? "tight" : afterMin <= CEIL ? "over" : "refused" };
}
export const swapsFor = (w: World, c: Card): Card[] => {
  const need = used(w) + c.minutes - LIMIT;
  return [...w.day].filter((d) => d.minutes >= need && d.state !== "running").sort((a, b) => a.minutes - b.minutes).slice(0, 2);
};
export const quote = (_id: string, m: number): Quote => {
  const f = Math.round((m * 1.4) / 5) * 5;
  return { minutes: f, range: [Math.round((f * 0.8) / 5) * 5, Math.round((f * 1.25) / 5) * 5], example: m >= 60 ? { title: "Лист до банку", minutes: 85 } : null };
};
export const find = (w: World, id: string) => w.depth.find((c) => c.id === id) ?? w.day.find((c) => c.id === id) ?? (w.offer?.card.id === id ? w.offer.card : undefined);
const without = (l: Card[], id: string) => l.filter((c) => c.id !== id);
const put = (l: Card[], c: Card, i: number | null) => (i === null ? [...l, c] : [...l.slice(0, i), c, ...l.slice(i)]);
export const drop = (w: World, id: string): World => ({ ...w, depth: without(w.depth, id), day: without(w.day, id), offer: w.offer?.card.id === id ? null : w.offer });
export const patch = (w: World, id: string, p: Partial<Card>): World => {
  const f = (l: Card[]) => l.map((c) => (c.id === id ? { ...c, ...p } : c));
  return { ...w, depth: f(w.depth), day: f(w.day), offer: w.offer?.card.id === id ? { ...w.offer, card: { ...w.offer.card, ...p } } : w.offer };
};

export function move(w: World, m: MoveIntent): World {
  const c = find(w, m.cardId);
  if (!c) return w;
  if (m.from === m.to) {
    const l = m.to === "day" ? w.day : w.depth;
    const next = put(without(l, c.id), c, m.index);
    return m.to === "day" ? { ...w, day: next } : { ...w, depth: next };
  }
  if (m.to === "day") {
    const f = fit(w, c)!;
    const rest = drop(w, c.id);
    if (f.leftMin < 0) return { ...rest, offer: { card: c, index: m.index }, depth: w.offer ? [w.offer.card, ...rest.depth] : rest.depth };
    return { ...rest, day: put(rest.day, { ...c, state: "planned", age: fresh }, m.index) };
  }
  const rest = drop(w, c.id);
  return { ...rest, depth: put(rest.depth, { ...c, state: "idle", timer: null }, m.index ?? 0) };
}
export function swap(w: World, inId: string, outId: string): World {
  const a = w.offer?.card;
  const b = w.day.find((c) => c.id === outId);
  if (!a || a.id !== inId || !b) return w;
  return { ...w, offer: null, day: w.day.map((c) => (c.id === outId ? { ...a, state: "planned", age: fresh } : c)), depth: [{ ...b, state: "idle", timer: null }, ...w.depth] };
}
export const force = (w: World): World => (w.offer ? { ...w, offer: null, forced: w.forced + 1, day: [...w.day, { ...w.offer.card, state: "planned" }] } : w);
export const back = (w: World): World => (w.offer ? { ...w, offer: null, depth: [w.offer.card, ...w.depth] } : w);

export const spentOf = (c: Card) => (c.timer ? c.timer.spentMs + (c.timer.startedAt ? Date.now() - c.timer.startedAt : 0) : 0);
/** У пробі довгих сеансів немає, тож факт без таймера вигадано сталим правилом і лише для показу підрахунку. */
export function storyOf(c: Card, demoFact: boolean): CloseStory {
  const ran = Math.round(spentOf(c) / 60000);
  const factMin = ran >= 1 ? ran : demoFact ? Math.max(5, Math.round((c.minutes * [0.9, 1.1, 1.45, 0.7][c.title.length % 4]!) / 5) * 5) : null;
  const verdict = factMin === null ? null : factMin > c.minutes * 1.25 ? "longer" : factMin < c.minutes * 0.75 ? "quicker" : "near";
  return { guessMin: c.guessMin, forecastMin: c.minutes, factMin, verdict };
}
export const finish = (w: World, id: string, factMin: number | null): World => {
  const c = find(w, id);
  return c ? { ...drop(w, id), done: [...w.done, { id, title: c.title, minutes: c.minutes, card: c, factMin }] } : w;
};
export const start = (w: World, id: string): World => {
  const stop = (c: Card): Card => (c.state === "running" ? { ...c, state: "paused", timer: { startedAt: null, spentMs: spentOf(c) } } : c);
  const run = (c: Card): Card => (c.id === id ? { ...c, state: "running", timer: { startedAt: Date.now(), spentMs: c.timer?.spentMs ?? 0 } } : stop(c));
  return { ...w, day: w.day.map(run) };
};
export const pause = (w: World, id: string): World => ({ ...w, day: w.day.map((c) => (c.id === id && c.state === "running" ? { ...c, state: "paused", timer: { startedAt: null, spentMs: spentOf(c) } } : c)) });
export const cut = (w: World, id: string, parts: { title: string; minutes: number }[]): World =>
  patch(w, id, { parts: parts.map((p, i): CardPart => ({ id: `${id}-${i}`, title: p.title, minutes: p.minutes, done: false })), minutes: parts.reduce((s, p) => s + p.minutes, 0), blind: false });
export const factText = (d: Done) => (d.factMin === null ? "" : `, вийшло ${short(d.factMin)}`);
