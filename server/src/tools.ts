/**
 * Що вміє Claude. Кожна дія бере світ людини, кличе правила з packages/rules і
 * повертає зміни; записує їх desk.ts.
 *
 * Чого тут немає навмисно: видалити чи відпустити, взяти понад межу дня,
 * позичити день, закрити день або ціль. Це вирішує людина у своїй програмі.
 * Описи англійською, бо їх читає модель; людина бачить лише `title`.
 */
import {
  addDays, anchorOf, apply, around, awayHits, canBefore, canWaitOn, canWake, chained, cut, dayRec, dayState, daysBetween, deadlines, energyOf, enough, estimated, eventDay, eventDays, eventEnd, finish, firstPace, firstTurn,
  clockOf, eveningOf, forecastOf, freed, goalDates, goalOf, goalState, hazeAsk, instantAt, isEventOn, isGuess, isLive, isLong, laterDay, leftOf, linksOf, look, metToday, minuteOfDay, needOn, newCard, newDirection, newGoal, noteDone, onDays, opened, paceState,
  partly, perWeek, place, placementId, portionOf, proposeDay, readyFor, reopen, repeatOf, repeatRoot, restore, roughOf, running, scoreOf, setBefore, setEvent, setGap, setPace, sizeOn, sleep, sleepGoal, soon, staysAwake, wakeful, surface, takeOff, tell, tellLeft, tie, turnDay, waitFor, waiting, waitOn, waits, weekday, woken,
  type AskWhy, type Card, type Change, type Clock, type Day, type Goal, type Happening, type Id, type Min, type NewId, type Option, type Repeat, type Rest, type Rough, type View,
} from "../../packages/rules/src/index.ts";
import { hhmm } from "../../packages/lang/src/days.ts";
import type { Language } from "../../packages/sync/src/protocol.ts";

// ── Опис вхідних даних: одне джерело і для Claude, і для перевірки ────────

interface Shape {
  type: string | readonly string[];
  description?: string;
  enum?: readonly string[];
  format?: "date";
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  items?: Shape;
  minItems?: number;
  maxItems?: number;
  properties?: Readonly<Record<string, Shape>>;
  required?: readonly string[];
  additionalProperties?: false;
}

const text = (maxLength: number, description?: string): Shape => ({ type: "string", minLength: 1, maxLength, ...(description && { description }) });
const id = (description: string): Shape => text(240, description);
const date = (description: string): Shape => ({ type: "string", format: "date", description });
const time = (description: string): Shape => ({ type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", description });
const int = (minimum: number, maximum: number, description: string): Shape => ({ type: "integer", minimum, maximum, description });
const list = (items: Shape, minItems: number, maxItems: number, description: string): Shape => ({ type: "array", items, minItems, maxItems, description });
const object = (properties: Record<string, Shape>, required: string[] = []): Shape => ({ type: "object", properties, required, additionalProperties: false });
/** Поле, яке можна очистити. */
const clearable = (shape: Shape): Shape => ({ ...shape, type: [shape.type as string, "null"] });

type Args = Record<string, any>;

export interface Tool {
  name: string;
  title: Record<Language, string>;
  description: string;
  input: Shape;
  reads?: true;
  /** Повтор того самого запиту щось подвоїв би: справи, пункти, відпрацьовані хвилини. Функція: лише для таких даних. */
  adds?: true | ((args: Args) => boolean);
  /** Заміняє написане людиною. */
  replaces?: true;
  run(view: View, args: Args, newId: NewId): { changes: Change[]; data: (after: View) => object } | string;
}

const isDay = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(value);
};

/** Повертає очищене значення або рядок, що каже, де помилка. */
function check(shape: Shape, value: unknown, path: string): { value: unknown } | string {
  const types = typeof shape.type === "string" ? [shape.type] : shape.type;
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
  const at = path || "arguments";
  if (!types.includes(kind)) return `${at}: expected ${types.join(" or ")}, got ${kind}`;
  if (typeof value === "string") {
    if (shape.format === "date" && !isDay(value)) return `${at}: expected a real date like 2026-12-31`;
    if (shape.pattern && !new RegExp(shape.pattern).test(value)) return `${at}: expected a 24-hour time like 14:30`;
    if (shape.enum && !shape.enum.includes(value)) return `${at}: expected one of ${shape.enum.join(", ")}`;
    const clean = value.replace(/[^\P{C}\n]/gu, " ").trim();
    const { length } = [...clean];
    if (length < (shape.minLength ?? 0)) return `${at}: must not be empty`;
    if (length > (shape.maxLength ?? 240)) return `${at}: at most ${shape.maxLength} characters`;
    return { value: clean };
  }
  if (typeof value === "number") {
    if (value < (shape.minimum ?? -Infinity) || value > (shape.maximum ?? Infinity)) return `${at}: must be from ${shape.minimum} to ${shape.maximum}`;
    return { value };
  }
  if (Array.isArray(value)) {
    if (value.length < (shape.minItems ?? 0) || value.length > (shape.maxItems ?? Infinity)) return `${at}: must have ${shape.minItems} to ${shape.maxItems} items`;
    const out: unknown[] = [];
    for (const [n, item] of value.entries()) {
      const each = check(shape.items!, item, `${at}[${n}]`);
      if (typeof each === "string") return each;
      out.push(each.value);
    }
    return { value: out };
  }
  if (kind === "object") {
    const known = shape.properties ?? {};
    const out: Record<string, unknown> = {};
    for (const [name, item] of Object.entries(value as object)) {
      if (!Object.hasOwn(known, name)) return `${at}: unknown field "${name}". Known: ${Object.keys(known).join(", ")}`;
      const each = check(known[name]!, item, path ? `${path}.${name}` : name);
      if (typeof each === "string") return each;
      out[name] = each.value;
    }
    const missing = shape.required?.find((name) => out[name] === undefined);
    return missing ? `${at}: "${missing}" is required` : { value: out };
  }
  return { value };
}

export function readArgs(tool: Tool, input: string): Args | string {
  const found = check(tool.input, JSON.parse(input), "");
  return typeof found === "string" ? `${found}. Nothing was changed.` : (found.value as Args);
}

// ── Що бачить Claude ─────────────────────────────────────────────────────

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** Порожнє не показуємо: відповідь коротша й читається легше. */
function tidy<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false && !(Array.isArray(v) && v.length === 0))) as T;
}

const oneLine = (value: string) => value.replace(/\s+/g, " ");
const statusOf = (view: View, card: Card) => (isLive(view.world, card, view.day) ? "open" : card.state === "released" ? "let_go" : card.state);
const plannedOn = (view: View, cardId: Id) => (view.byCard.get(cardId) ?? []).filter((p) => p.offAt === null && p.day >= view.day).sort((a, b) => (a.day < b.day ? -1 : 1));

const clockInfo = (at: Clock & Partial<Happening>) => (at.noHour ? { day: at.day } : { day: at.day, time: hhmm(at.min) });
const readClock = (at: Args): Clock => ({ day: at["day"], min: Number(at["time"].slice(0, 2)) * 60 + Number(at["time"].slice(3)) });
/** Без години: відомий лише день. */
const readEvent = (at: Args): Happening => ({
  ...(at["time"] ? { ...readClock(at), roadMin: at["travel_min"] ?? 0 } : { day: at["day"], min: 720, roadMin: 0, noHour: true }),
  ...(at["until"] && at["until"] > at["day"] && { to: at["until"], ...(at["other_tasks_go_on"] && { along: true }) }),
});
const eventInfo = (at: Happening) => tidy({ ...clockInfo(at), until: at.to, other_tasks_go_on: at.along, travel_min: at.roadMin || null });

const dayNames = (days: readonly number[] | null | undefined) => days?.map((n) => WEEKDAYS[n]);
const readDays = (names: string[] | undefined) => names?.map((name) => WEEKDAYS.indexOf(name));
/** calendar: рахувати від дати, на яку чекали, а не від дня виконання. */
const readRepeat = (r: Args, calendar: boolean): Repeat => repeatOf({
  days: readDays(r["weekdays"]), times: r["times_a_week"], date: r["day_of_month"], month: r["month"] && r["month"] - 1, everyDays: r["every_days"], from: calendar ? "calendar" : "done",
});
function repeatInfo(r: Repeat): object {
  const days = onDays(r), times = perWeek(r);
  if (days) return { weekdays: dayNames(days) };
  if (times) return { times_a_week: times };
  return r.date ? tidy({ day_of_month: r.date, month: r.month === undefined ? null : r.month + 1 }) : { every_days: r.everyDays };
}

/** Справа, яку роблять потроху: частка на сьогодні й те, як решта лягає на дні попереду. */
function paceInfo(view: View, card: Card): object {
  const state = paceState(view, card)!, met = metToday(view, card);
  return tidy({
    min_per_day: card.pace!.min, weekdays: dayNames(card.pace!.days), share_today_min: met ? null : portionOf(view, card) || null, share_today_done: met,
    coming_days: state.days.filter((d) => d.min > 0 && d.day > view.day).slice(0, 7), days_fall_short_by_min: state.shortMin || null, needed_per_day_min: state.shortMin ? state.needMin : null,
  });
}

/** Що відомо про час справи, у якої дня немає. */
function whenInfo(view: View, card: Card): object | null {
  const w = card.when;
  if (!w) return card.state === "sleeping" && !card.until ? { someday: true } : null;
  const awaited = waits(w) ? anchorOf(view.world, w, view.day, card) : null, links = linksOf(w), inOrder = chained(view.world, card);
  // Лишилось перечекати: те, на що чекала, вже зроблено, і день відомий точно.
  const opens = inOrder && awaited && !awaited.left.length && !awaited.over ? awaited.day : null;
  return tidy({
    from: w.from, to: w.to, ...(links.length > 1 ? { after_ids: links, still_waits_for: awaited!.left.map((each) => named(view, each)) } : { after_id: w.id, after: awaited?.title }), waiting_for_reply: w.id === null && w.what === "",
    days_after: w.gap || null, in_order: inOrder, opens_on: opens, awaited_on: opens ? null : awaited?.day, already_happened: awaited?.over, awaited_let_go: awaited?.gone, important: !awaited && !w.from,
  });
}
const named = (view: View, each: Id) => (view.world.cards[each] ?? view.world.goals[each])?.title ?? each;
const brief = (cards: readonly Card[]) => cards.slice(0, 10).map((card) => ({ id: card.id, title: card.title }));

/** Те саме запитання, яке програма поставила б людині сама. */
const ASKS: Record<AskWhy, string> = {
  clash: "what it waits for has moved and is now later than the task itself", gone: "what it was waiting for was let go",
  match: "a task with a date looks like what it is waiting for; if the person confirms, set when.after_id to it",
  known: "the date of what it waits for is now known: when will this one be, even roughly?", over: "what it was waiting for is behind: what now?",
  begins: "its rough time has come: pick a day?", ends: "its rough time is nearly over: move it, pick a day or let it float?",
  ahead: "its rough time is coming up: is there anything to arrange ahead?", still: "is there a date or a reply yet?",
  soon: "it matters and has no day yet: pick a day or a small first step?", plain: "it has been floating with no day for a while: is that right?",
};

function taskInfo(view: View, card: Card): object {
  const goal = goalOf(view.world, card);
  const open = card.state !== "done" && card.state !== "split" && card.state !== "released", rough = roughOf(card);
  return tidy({
    id: card.id, title: card.title, status: statusOf(view, card),
    ...(rough ? { estimate_range: { from_min: rough.from, to_min: rough.to } } : { estimate_min: card.estimateMin }), forecast_min: open ? forecastOf(view, card).min : null,
    spent_min: Math.round(view.spent.get(card.id) ?? 0) || null, left_min: open && (card.left || view.spent.get(card.id)) ? Math.round(leftOf(view, card)) : null,
    little_by_little: open && card.pace && paceInfo(view, card),
    due: card.due, due_before: open && card.before && { ...card.before, title: named(view, card.before.id) }, when: open ? whenInfo(view, card) : null,
    unlocks: open ? brief(waiting(view.world, card.id)) : null, prepared_by: open ? brief(readyFor(view.world, card.id)) : null, event: card.at && eventInfo(card.at),
    remind_before_min: card.remind, never_reminds: card.remind?.length === 0, remind_at: open && card.bell ? clockInfo(card.bell) : null,
    planned_on: open ? plannedOn(view, card.id).map((p) => p.day) : [],
    goal: goal?.title, goal_asleep: goal?.state === "asleep", section_id: card.directionId, section: card.directionId ? view.world.directions[card.directionId]?.title : null,
    energy: energyOf(card), first_step: card.firstStep, done_when: card.doneWhen,
    steps: card.checks.map((step) => tidy({ id: step.id, title: step.title, done: step.done })),
    repeat: card.repeat && repeatInfo(card.repeat), until: open && !isLive(view.world, card, view.day) ? card.until : null, done_on: card.doneDay, actual_min: card.actualMin,
  });
}

/** Скільки місця в дні. Окреме місце для побуту показуємо лише там, де воно є. */
function dayInfo(view: View, day: Day): object {
  const state = dayState(view, day);
  const away = state.cards.map((row) => view.world.cards[row.cardId]).find((card) => card && isLong(view.world, card.at) && !card.at.along && isEventOn(view.world, card, day));
  return tidy({
    day, weekday: WEEKDAYS[weekday(day)], kind: state.capacity.kind === "work" ? null : state.capacity.kind, free_from_tasks_because_of: state.capacity.kind === "off" ? away?.title : null,
    limit_min: state.capacity.min, limit_is_a_guess: state.capacity.kind === "work" && day >= view.day && isGuess(view, day), planned_min: state.loadMin, free_min: state.freeMin, done_min: state.workedMin || null,
    extra_free_for_home_min: state.homeLeft || null, closed_by_person: state.closed, low_energy: dayRec(view.world, day).low,
  });
}

/** Найближчий крок цілі: той самий, який людина бачить на аркуші чи на поверхні води, а як усе чекає, то перший, чия черга прийде. */
function nextStep(view: View, goalId: Id): object | null {
  const { up, goals } = surface(view), rest = goals.get(goalId), here = (view.byDay.get(view.day) ?? []).filter((p) => p.offAt === null).map((p) => p.cardId);
  const mine = [...here, ...up].map((each) => view.world.cards[each]!).filter((card) => card.state !== "done" && goalOf(view.world, card)?.id === goalId);
  const card = mine.find((each) => !each.repeat && !each.pace) ?? mine[0] ?? view.world.cards[rest?.ready[0] ?? rest?.later[0] ?? ""];
  return card ? tidy({ id: card.id, title: card.title, comes_on: here.includes(card.id) || up.includes(card.id) ? null : turnDay(view, card) }) : null;
}

/** Що сказати людині після великого списку: по одному кроку на ціль. */
function stepsOf(view: View, cardIds: readonly Id[]): object {
  const goals = [...new Set(cardIds.map((each) => goalOf(view.world, view.world.cards[each]!)))].filter((goal): goal is Goal => goal?.state === "active");
  return goals.length > 0 ? { next_steps: goals.map((goal) => ({ goal: goal.title, ...nextStep(view, goal.id) })) } : {};
}

function goalInfo(view: View, goal: Goal): object {
  const state = goalState(view, goal.id)!;
  const dates = goalDates(view, goal.id);
  return tidy({
    id: goal.id, title: goal.title, kind: goal.kind === "base" ? "ongoing" : null, state: goal.state, why: goal.why, done_when: goal.doneWhen, due: goal.due,
    likely_done_by: dates?.likely, almost_surely_done_by: dates?.safe, left_min: state.left.likely || null, next_step: goal.state === "active" ? nextStep(view, goal.id) : null,
    sections: state.directions.filter((d) => d.direction.state !== "done")
      .map((d) => tidy({ id: d.direction.id, title: d.direction.title, open_tasks: d.open, done_tasks: d.done })),
  });
}

/**
 * Справи приспаних цілей, які щойно стали на день. Людина відклала ціль свідомо, тож Claude робить, що просили,
 * але каже про це. Те, що має власну дату, не засинає разом із ціллю, і попереджати про нього нема чого.
 */
function asleepOn(view: View, cardIds: readonly Id[]): object {
  const tasks = [...new Set(cardIds)].map((each) => view.world.cards[each]!).filter((card) => goalOf(view.world, card)?.state === "asleep" && !wakeful(view, card) && plannedOn(view, card.id).length > 0)
    .map((card) => { const goal = goalOf(view.world, card)!; return { id: card.id, title: card.title, goal_id: goal.id, goal: goal.title }; });
  return tasks.length > 0 ? { goal_is_asleep: { tasks, tell_the_person: "They put this goal to sleep, so the app keeps quiet about its tasks and will not remind about these. They are on the day as asked. Say so, and ask whether to wake the goal (update_goal, state: active) or to take them off the day." } } : {};
}

// ── Як класти на день ────────────────────────────────────────────────────

/** Виходи, які може взяти Claude. Понад межу, у борг і «щось горить» лишаються людині. */
function ways(view: View, options: readonly Option[]): object[] {
  const out: object[] = [];
  for (const option of options) {
    if (option.kind === "bite") out.push({ do: "plan only a portion that day", portion_min: option.portionMin });
    if (option.kind === "pace") out.push({ do: "do it little by little: set little_by_little with update_task, then plan it again", first_share_min: option.portionMin, days: option.days });
    if (option.kind === "later") out.push(tidy({ do: option.portionMin ? "plan a portion on the nearest day with room" : "plan it on the nearest day with room", day: option.day, portion_min: option.portionMin ?? null }));
    if (option.kind === "cut") out.push({ do: "split it with split_task" });
    if (option.kind === "swap") out.push({ do: "first take these off that day", tasks: option.cardIds.map((each) => ({ id: each, title: view.world.cards[each]!.title })) });
  }
  return out.length > 0 ? out : [{ do: "leave it unplanned" }];
}

type Laid = { changes: Change[] } | { why: string; options: object[] };

/** Без portionMin справа лягає так, як її роблять: цілою або своєю часткою на цей день. */
function lay(view: View, cardId: Id, day: Day, portionMin: number | undefined, nth: number): Laid {
  if (day === view.day && dayRec(view.world, day).closedAt !== null) {
    const later = laterDay(view, view.world.cards[cardId]!, day);
    return { why: "the person has already closed this day", options: ways(view, later ? [{ kind: "later", day: later }] : []) };
  }
  const result = place(view, cardId, { day, portionMin, nth });
  if (result.ok) return { changes: result.changes };
  if (result.why === "gone") return { why: "the task is not open", options: [] };
  const { free_min } = dayInfo(view, day) as { free_min?: number };
  const card = view.world.cards[cardId]!;
  const takes = portionMin ?? sizeOn(view, card, day) ?? Math.round(needOn(view, card, day));
  return {
    why: `does not fit${result.why === "rest" ? " into a day off" : ""}: ${free_min ?? 0} min free, ${portionMin || card.pace ? "this share" : "the task"} takes ${takes} min`,
    options: ways(view, result.options),
  };
}

/**
 * Остання перевірка перед записом: жодна дія Claude не робить день важчим за
 * його межу. Зроблене записати можна завжди, бо це вже сталося.
 */
export function tooHeavy(view: View, changes: readonly Change[]): string | null {
  if (changes.length === 0) return null;
  const after = look(apply(view.world, changes), view.now);
  const ids = new Set(changes.flatMap((change) => (change.table === "cards" ? [change.id] : change.table === "placements" ? [change.id.slice(0, change.id.lastIndexOf("@"))] : [])));
  const days = new Set([...ids].flatMap((each) => plannedOn(after, each).map((p) => p.day)));
  // Зроблене уточнює прогнози решти справ. Це не ноша, яку додав Claude, тож порівнюємо вже з ним.
  const facts = changes.filter((change) => change.table === "sessions" || (change.table === "cards" && after.world.cards[change.id]?.state === "done"));
  const before = facts.length > 0 ? look(apply(view.world, facts), view.now) : view;
  for (const day of days) {
    const [was, now] = [dayState(before, day), dayState(after, day)];
    // Подія з годиною є фактом, а не планом: вона буде, навіть якщо день повний. Місце для неї звільняє решта.
    const fact = (cardId: Id) => !!(before.world.cards[cardId]?.at || after.world.cards[cardId]?.at);
    // Відпрацьоване теж уже сталося: рахуємо лише те, що ще попереду.
    const open = (state: typeof was) => state.cards.reduce((sum, card) => sum + (card.done || fact(card.cardId) ? 0 : Math.max(0, card.costMin - card.workedMin)), 0);
    if (now.loadMin > now.capacity.min + 5 && open(now) > open(was) + 3) {
      return `This would make ${day} heavier than its limit (${now.loadMin} of ${now.capacity.min} min). Nothing was changed. First take something off that day with move_tasks, or ask the person: only they can go over the limit, in the app.`;
    }
  }
  return null;
}

const touched = (view: View): Partial<Card> => ({ touchedAt: view.now.at, touchedDay: view.day });
const MAX_AHEAD = 366;

function badDay(view: View, day: Day | null | undefined, name: string): string | null {
  if (!day) return null;
  if (day < view.day) return `${name}: ${day} is in the past, today is ${view.day}. Nothing was changed.`;
  return daysBetween(view.day, day) > MAX_AHEAD * 5 ? `${name}: ${day} is too far away. Nothing was changed.` : null;
}

/** Година, що вже минула, не подзвонить: краще сказати про це одразу. */
function badClock(view: View, at: Args | null | undefined, name: string): string | null {
  if (!at) return null;
  return badDay(view, at["day"], `${name}.day`) ?? (at["time"] && instantAt(view.world, readClock(at), view.now.zone) <= view.now.at
    ? `${name}: ${at["day"]} ${at["time"]} has already passed, it is ${clockOf(view.now.at, view.now.zone).day} ${hhmm(minuteOfDay(view.now))} for the person. Nothing was changed.` : null);
}

/** Подія може вже тривати: про поїздку розповідають і посередині. */
function badEvent(view: View, at: Args | null | undefined, name: string): string | null {
  if (!at) return null;
  if (!at["until"]) return at["other_tasks_go_on"] ? `${name}: other_tasks_go_on is for an event of several days, give until too. Nothing was changed.` : badClock(view, at, name);
  if (at["until"] < at["day"]) return `${name}: until is before day. Nothing was changed.`;
  if (daysBetween(at["day"], at["until"]) > 120) return `${name}: an event can last 120 days at most. Nothing was changed.`;
  return badDay(view, at["until"], `${name}.until`) ?? (at["day"] >= view.day ? badClock(view, at, name) : null);
}

function badRepeat(r: Args | null | undefined, name: string): string | null {
  if (!r) return null;
  const say = (text: string) => `${name}: ${text}. Nothing was changed.`;
  const kinds = ["every_days", "weekdays", "times_a_week", "day_of_month"].filter((key) => r[key]);
  if (kinds.length !== 1) return say(kinds.length ? `choose one of ${kinds.join(", ")}` : "give one of every_days, weekdays, times_a_week, day_of_month");
  return r["month"] && !r["day_of_month"] ? say("month needs day_of_month") : null;
}

/** Приблизний час і чекання. Нічого з цього не є строком, тож і помилитись тут можна небагато чим. */
function badWhen(view: View, when: Args | null | undefined, cardId: Id | null, name: string): string | null {
  if (!when) return null;
  const say = (text: string) => `${name}: ${text}. Nothing was changed.`;
  const kinds = ["after_id", "after_ids", "after_item", "after_items", "after", "waiting_for_reply", "important", "someday"].filter((key) => when[key]);
  if (kinds.length > 1) return say(`choose one of ${kinds.join(", ")}`);
  if (!when["from"] !== !when["to"]) return say("from and to go together");
  if (when["from"] && (kinds[0] === "important" || kinds[0] === "someday")) return say(`a rough period already says more than ${kinds[0]}, leave ${kinds[0]} out`);
  if (when["from"] && when["to"] < when["from"]) return say("to is before from");
  const known = cardId ? view.world.cards[cardId]!.when : null;
  if (when["awaited_on"] && !["after_id", "after_item", "after", "waiting_for_reply"].includes(kinds[0] ?? "") && !(known && waits(known))) return say("awaited_on needs something to wait for: after_id or after");
  if (!when["from"] && kinds.length === 0 && !when["awaited_on"]) return say("say at least one thing, or null to clear it");
  if ((when["days_after"] || when["in_order"]) && !kinds[0]?.startsWith("after_")) return say("days_after and in_order go with after_id, after_ids, after_item or after_items");
  const wrong = awaitedIds(when).find((each) => !canWaitOn(view, cardId ?? "", each));
  if (wrong !== undefined) return say(`"${wrong}" is not an open task or goal that this one can wait for: it is missing, closed, or itself comes after this one`);
  return badDay(view, when["to"], `${name}.to`) ?? badDay(view, when["awaited_on"], `${name}.awaited_on`);
}

const awaitedIds = (when: Args): Id[] => when["after_ids"] ?? (when["after_id"] ? [when["after_id"]] : []);

/** Ланцюжок в одному виклику: чекати можна лише на справу, що стоїть у списку раніше. */
function badItem(tasks: readonly Args[], n: number): string | null {
  const when = tasks[n]!["when"], name = when?.["after_items"] ? "after_items" : "after_item";
  for (const item of (when?.["after_items"] ?? (when?.["after_item"] ? [when["after_item"]] : [])) as number[]) {
    if (item > n) return `tasks[${n}].when.${name}: ${item} is not an earlier task of this list, the first one is 1. Nothing was changed.`;
    if (tasks[item - 1]!["done"]) return `tasks[${n}].when.${name}: that task is already done, there is nothing to wait for. Nothing was changed.`;
  }
  return null;
}

/** Строк від чужої дати. Чи є від чого рахувати, видно лише тоді, коли обидві справи вже записано (`putBefore`). */
function badBefore(task: Args, name: string, items: number): string | null {
  const before = task["due_before"];
  if (!before) return null;
  const say = (text: string) => `${name}: ${text}. Nothing was changed.`;
  if (task["due"]) return say("choose due or due_before");
  if (!before["id"] === !before["item"]) return say("give id or item, one of them");
  if (before["item"] > items) return say(`there is no task ${before["item"]} in this list, the first one is 1`);
  return task["event"] || task["repeat"] || task["done"] ? say("only for an ordinary task still to be done, not for an event, a repeating or a done one") : null;
}
/** null: вийшло. */
function putBefore(steps: Steps, cardId: Id, target: Id, days: number, name: string): string | null {
  if (!canBefore(steps.view, cardId, target)) return `${name}: "${named(steps.view, target)}" must be another open task, event or goal with a date ahead that does not itself come before this task. Nothing was changed.`;
  steps.add(setBefore(steps.view, cardId, { id: target, days }));
  return null;
}

function badSection(view: View, sectionId: Id | null | undefined): string | null {
  if (!sectionId) return null;
  const section = view.world.directions[sectionId];
  const goal = section && view.world.goals[section.goalId];
  if (!section || section.state === "done" || !goal || goal.state === "released" || goal.state === "done") {
    return `section_id: there is no open section "${sectionId}". list_goals shows sections. Nothing was changed.`;
  }
  return null;
}

function find(view: View, taskId: Id, states: readonly Card["state"][] = ["open", "waiting", "sleeping"]): Card | string {
  const card = Object.hasOwn(view.world.cards, taskId) ? view.world.cards[taskId]! : null;
  if (!card) return `There is no task "${taskId}". list_tasks shows ids. Nothing was changed.`;
  if (states.includes(card.state)) return card;
  const state = { done: "already done", released: "let go by the person", split: "split into parts, use the parts" }[card.state as string] ?? card.state;
  return `The task "${card.title}" is ${state}. Nothing was changed.`;
}

const busy = (view: View, card: Card) => (running(view.world)?.cardId === card.id ? `The person is working on "${card.title}" right now, the timer is running. Nothing was changed.` : null);

/** Кілька дій поспіль: кожна бачить те, що зробили попередні. */
class Steps {
  readonly changes: Change[] = [];
  constructor(public view: View) {}
  add(changes: readonly Change[]): void {
    this.changes.push(...changes);
    this.view = look(apply(this.view.world, changes), this.view.now);
  }
}

/** Записати, що відомо про час справи. null: нічого, звичайна справа без дня. */
function setWhen(steps: Steps, cardId: Id, when: Args | null): void {
  if (when === null) { steps.add([{ table: "cards", id: cardId, set: { when: null, state: "open", until: null, ...touched(steps.view) } }]); return; }
  if (when["someday"]) steps.add(sleep(steps.view, cardId, null));
  if (when["important"]) steps.add(soon(steps.view, cardId));
  if (when["from"]) steps.add(around(steps.view, cardId, { from: when["from"], to: when["to"] }));
  const ids = awaitedIds(when);
  // Порядок сказано: наступна відкриється мовчки. Інакше чекають на дату, і програма про неї спитає.
  if (when["after_ids"] || when["in_order"] || when["days_after"]) {
    const old = steps.view.world.cards[cardId]!.when;
    if (old && waits(old)) steps.add([{ table: "cards", id: cardId, set: { when: freed(old) } }]);
    for (const each of ids) steps.add(tie(steps.view, cardId, each));
    if (when["days_after"]) steps.add(setGap(steps.view, cardId, when["days_after"]));
  } else if (ids[0]) steps.add(waitOn(steps.view, cardId, { id: ids[0] }));
  if (when["after"] || when["waiting_for_reply"]) steps.add(waitOn(steps.view, cardId, { what: when["after"] ? oneLine(when["after"]) : "" }));
  if (when["awaited_on"]) steps.add(tell(steps.view, cardId, when["awaited_on"]));
}

/** Поставити подію. Поїздка звільняє свої дні, тож Claude має знати, що з них зійшло і який строк опинився посередині. */
function putEvent(steps: Steps, cardId: Id, at: Happening): { at: Happening; note: object } {
  const { back, due } = awayHits(steps.view, cardId, at), titles = (ids: Id[]) => ids.slice(0, 20).map((each) => ({ id: each, title: steps.view.world.cards[each]!.title }));
  const note = tidy({ taken_off_those_days: titles(back), deadlines_on_those_days: titles(due) });
  steps.add(setEvent(steps.view, cardId, at));
  return { at, note };
}

/** Робити потроху. Чого людина не сказала, програма вибирає так само, як на екрані. */
function setLittle(steps: Steps, cardId: Id, pace: Args | null): void {
  steps.add(setPace(steps.view, cardId, pace && { min: pace["min_per_day"] ?? firstPace(steps.view.world.cards[cardId]!).min, days: readDays(pace["weekdays"]) ?? null }));
}

const daysFrom = (view: View, at: Happening): Day[] => eventDays(view.world, at).filter((day) => day >= view.day).slice(0, 14);
const daysOf = (view: View, days: Iterable<Day | null | undefined>) => [...new Set(days)].filter((day): day is Day => !!day).sort().map((day) => dayInfo(view, day));

// ── Дії ──────────────────────────────────────────────────────────────────

const ENERGY: Shape = { type: "string", enum: ["light", "heavy"], description: "Heavy tasks need concentration; more than two a day take extra room." };
const DUE = "Real deadline, YYYY-MM-DD. Not the day to work on it.";
const EVENT = object({
  day: date("Calendar day, YYYY-MM-DD."),
  time: time("When it starts, 24-hour local time of the person, HH:MM. Leave out if only the day is known."),
  until: date("Last day, if it lasts several days: a trip, a conference, a camp."),
  other_tasks_go_on: { type: "boolean", description: "Only with until. true: the person still does their usual tasks on those days (guests, an exhibition). Otherwise the days are free from tasks, and what was planned there goes back to unplanned." },
  travel_min: int(0, 1440, "How long it takes to get there. The reminder comes before leaving, not before the start."),
}, ["day"]);
const WHEN = object({
  from: date("Start of a rough period, YYYY-MM-DD: \"in February\" is 1 to 28 February, \"in the summer\" is 1 June to 31 August."),
  to: date("End of the rough period. It is not a deadline."),
  after_id: id("It can only start after this task or goal, by id. If the awaited task is missing, add it first."),
  after_ids: list(id("Task or goal id."), 1, 10, "Instead of after_id when several things must be done first: it opens after the last of them."),
  days_after: int(1, 365, "With after_id, after_ids, after_item or after_items: so many days must pass after that before this one opens (paint dries, a parcel travels)."),
  in_order: { type: "boolean", description: "With after_id or after_item: the tasks simply follow one another, so this one opens by itself the moment the other is done, and the app asks nothing. Steps of one goal, after_ids, after_items and days_after always work this way. Leave it out when the person waits for a date to become known, like a trip after the last exam: then the app asks when this one will be." },
  after: text(200, "The same in words, with the linking word, in the person's language: \"after the last exam\", \"when I get paid\"."),
  waiting_for_reply: { type: "boolean", description: "Waiting for other people, and nobody knows when they answer." },
  awaited_on: date("The day of the awaited thing, once it is known. It is saved on the awaited task or goal itself, so everything else waiting for it learns it too."),
  important: { type: "boolean", description: "It matters and must not get lost, but there is no day. The app asks about it now and then, more and more rarely." },
  someday: { type: "boolean", description: "A dream or an idea. The app never asks about it." },
});
/** Лише під час додавання: справи ще не мають id, тож ланцюжок записується номерами. */
const WHEN_NEW = object({ ...WHEN.properties, after_item: int(1, 29, "Instead of after_id when the awaited task is added in this same call: its number in this list, the first is 1. This is how to write down a plan of several steps in one go."), after_items: list(int(1, 29, "Number in this list."), 1, 10, "The same for several earlier tasks of this list, instead of after_ids.") });
const BEFORE = { days: int(0, 365, "How many days before it. 0: by that day itself."), id: id("The task, event or goal whose date counts.") };
const BEFORE_IS = "Instead of due, when the deadline depends on another date: buy the present 3 days before the birthday, pack 1 day before the trip. If that date moves, the deadline moves with it.";
const WHEN_IS = "What is known about the time of a task that has no exact day. Use it instead of inventing a day or a deadline.";
const EVENT_IS = "Something that happens at a fixed time: an appointment, a call, a train. Not a time the person would like to work. It takes its place on that day even if the day is full, and the app reminds about it.";
const DAYS = (description: string): Shape => list({ type: "string", enum: WEEKDAYS }, 1, 7, description);
const REPEAT = object({
  every_days: int(1, 365, "Every so many days: 1 is daily. Counted from the deadline if there is one, otherwise from the day it was done."),
  weekdays: DAYS("On these days of the week: every Tuesday and Thursday."),
  times_a_week: int(1, 6, "So many times a week, no matter on which days. Each week starts from zero."),
  day_of_month: int(1, 31, "Every month on this date. A shorter month uses its last day."),
  month: int(1, 12, "With day_of_month: once a year, in this month."),
});
const REPEAT_IS = "A rhythm. Give exactly one of every_days, weekdays, times_a_week, day_of_month. A missed turn is forgotten when the next one comes, nothing piles up.";
const PACE = object({
  min_per_day: int(5, 480, "So much a day, if the person said so. Leave out to split what is left evenly over the days before the deadline."),
  weekdays: DAYS("Only on these days of the week. Leave out for any working day."),
});
/** Оцінка проміжком. Середину рахує програма, Claude передає лише те, що сказала людина. */
const RANGE = object({ from_min: int(1, 6000, "At least."), to_min: int(2, 6000, "At most, more than from_min.") }, ["from_min", "to_min"]);
/** Нічний прогін на чотири години, який людина лише запускає, забрав би в неї весь день, якби його записали її часом. */
const OWN_TIME = "Count only the time it takes the person: when a computer, somebody else or you do the work, that is just the minutes they spend starting and checking it.";
const RANGE_IS = "The person's rough estimate for the whole task, instead of estimate_min, when they give a range: \"an hour or two\", \"1 to 3 hours\". Never widen a plain number into a range yourself.";
const badRange = (args: Args, at = ""): string | null => {
  const range = args["estimate_range"];
  if (!range) return null;
  if (args["estimate_min"]) return `${at}estimate_min and estimate_range cannot go together, give one. Nothing was changed.`;
  return range["from_min"] < range["to_min"] ? null : `${at}estimate_range needs to_min greater than from_min. Nothing was changed.`;
};
/** Що сказано про тривалість. undefined: нічого. */
const readEstimate = ({ estimate_min: min, estimate_range: range }: Args): Min | Rough | null | undefined => (range ? { from: range["from_min"], to: range["to_min"] } : min);
const PACE_IS = "For a task that takes many days and not one sitting: preparing for an exam over a week, a thesis, a long book. Each day gets a share, counted anew every day from what is left, so a missed day never doubles the next one and the day's limit always holds. Give estimate_min for the whole task and due if they are known. An empty object is enough: the app then picks the share itself.";
const REMIND_AT = object({ day: date("Calendar day, YYYY-MM-DD."), time: time("24-hour local time of the person, HH:MM.") }, ["day", "time"]);
const REMIND_AT_IS = "One reminder about this task at an exact time. Only when the person asked to be reminded.";
const REMIND_BEFORE = list({ type: "integer", minimum: 0, maximum: 43_200 }, 0, 5, "Only when the person asked for something other than their usual settings: how many minutes before leaving to remind, for example [60, 10]. 1440, 2880 and so on mean whole days before the event or the deadline. For an event at a set time, whole days alone are added to the usual reminder before leaving; any other number replaces it. [] means never.");

export const TOOLS: readonly Tool[] = [
  {
    name: "get_plan", reads: true,
    title: { uk: "Подивитися план", en: "Look at the plan" },
    description: "Shows the person's local date and time, and for each day its time limit, free minutes and planned tasks in order. limit_is_a_guess means the person does not know how much time that day will have and the app estimated it: call it approximate, do not ask for exact hours, and if they have more or less time, they change it in the app by tapping the line under the date. Also shows the running timer, deadlines that will not fit, and one_question: the one thing the app itself would ask now about a task with no exact day. Bring it up only if it fits the conversation. Use it before planning, and to answer questions about a day or a week. today is the person's own day. It lasts until they go to sleep, so after midnight it is still the evening before: then clock_date is the date on the wall clock, and events at a set time use that one. day_ends_at is when the app expects them to stop today, learned from their evenings; late hours are their own business, do not comment on them.",
    input: object({
      from: date("First day, YYYY-MM-DD. Default: today. Past days show what was done."),
      days: int(1, 14, "How many days to show. Default: 1."),
      suggest: { type: "boolean", description: "Also list tasks the app itself would suggest for each day, with reasons." },
    }),
    run(view, { from = view.day, days = 1, suggest = false }) {
      const day = (each: Day) => {
        const { cards } = dayState(view, each);
        const at = (cardId: Id) => view.world.placements[placementId(cardId, each)]?.at ?? 0;
        return tidy({
          ...dayInfo(view, each),
          tasks: cards.filter((row) => view.world.cards[row.cardId]).sort((a, b) => at(a.cardId) - at(b.cardId)).map((row) => {
            const card = view.world.cards[row.cardId]!;
            return tidy({ id: card.id, title: card.title, starts: card.at && eventDay(view.world, card.at) === each ? (card.at.noHour ? "some time that day" : hhmm(card.at.min)) : null,
              lasts_until: card.at && isLong(view.world, card.at) && isEventOn(view.world, card, each) ? eventEnd(view.world, card.at) : null,
              min: row.costMin, portion_min: row.portionMin, done: row.done && card.state === "done", portion_done: row.done && card.state !== "done", spent_min: Math.round(row.workedMin) || null, due: card.due, goal: goalOf(view.world, card)?.title });
          }),
          suggested: suggest && each >= view.day
            ? proposeDay(view, undefined, [], each).map((pick) => tidy({ id: pick.cardId, title: view.world.cards[pick.cardId]!.title, min: pick.costMin, portion_min: pick.portionMin, why: pick.why })) : [],
        });
      };
      return {
        changes: [],
        data: () => {
          const live = running(view.world);
          const time = minuteOfDay(view.now);
          const ask = hazeAsk(view);
          return tidy({
            today: view.day, weekday: WEEKDAYS[weekday(view.day)], time: `${String(Math.floor(time / 60)).padStart(2, "0")}:${String(time % 60).padStart(2, "0")}`, zone: view.now.zone.replace("Europe/Kiev", "Europe/Kyiv"), // Chrome досі каже давню назву
            clock_date: clockOf(view.now.at, view.now.zone).day === view.day ? null : clockOf(view.now.at, view.now.zone).day, day_ends_at: hhmm(eveningOf(view)),
            days: Array.from({ length: days as number }, (_, n) => day(addDays(from, n))),
            running: live && { id: live.cardId, title: view.world.cards[live.cardId]?.title, min: Math.max(0, Math.round((view.now.at - live.start) / 60_000)) },
            one_question: ask && tidy({ id: ask.cardId, title: view.world.cards[ask.cardId]!.title, ask: ASKS[ask.why], other_id: ask.otherId, date: ask.day }),
            deadlines_that_do_not_fit: deadlines(view).filter((risk) => risk.state === "short")
              .map((risk) => ({ due: risk.due, short_by_min: risk.shortMin, tasks: risk.cardIds.slice(0, 10).map((each) => view.world.cards[each]!.title) })),
          });
        },
      };
    },
  },
  {
    name: "list_tasks", reads: true,
    title: { uk: "Переглянути справи", en: "Look through tasks" },
    description: "Lists tasks with ids, estimates, deadlines, planned days, notes and steps. Most pressing first. Use it to find a task by words, to see what is not planned yet, or to look at one goal.",
    input: object({
      status: { type: "string", enum: ["open", "waiting", "sleeping", "done"], description: "Default: open." },
      query: text(100, "Words from the title."),
      goal_id: id("Only tasks of this goal."),
      unplanned: { type: "boolean", description: "Only tasks without a planned day." },
      limit: int(1, 200, "Default: 50."),
    }),
    run(view, { status = "open", query, goal_id, unplanned = false, limit = 50 }) {
      const words = query?.toLowerCase().split(/\s+/) ?? [];
      const found = Object.values(view.world.cards).filter((card) =>
        statusOf(view, card) === status && (!goal_id || goalOf(view.world, card)?.id === goal_id)
        && words.every((word: string) => card.title.toLowerCase().includes(word)) && !(unplanned && plannedOn(view, card.id).length > 0));
      const rank = (card: Card) => (status === "done" ? card.doneAt ?? 0 : scoreOf(view, card).score);
      found.sort((a, b) => rank(b) - rank(a) || b.touchedAt - a.touchedAt || (a.id < b.id ? -1 : 1));
      return { changes: [], data: () => ({ total: found.length, tasks: found.slice(0, limit).map((card) => taskInfo(view, card)) }) };
    },
  },
  {
    name: "list_goals", reads: true,
    title: { uk: "Переглянути цілі", en: "Look through goals" },
    description: "Lists active and sleeping goals with their sections. Tasks belong to a section of a goal, so this gives the section_id for add_tasks. next_step is the one step of the goal the person sees now.",
    input: object({}),
    run: (view) => ({
      changes: [],
      data: () => ({
        goals: Object.values(view.world.goals).filter((goal) => goal.state === "active" || goal.state === "asleep")
          .sort((a, b) => (a.state < b.state ? -1 : a.state > b.state ? 1 : a.order < b.order ? -1 : 1)).map((goal) => goalInfo(view, goal)),
        can_start_another_goal: canWake(view).ok,
      }),
    }),
  },
  {
    name: "add_tasks", adds: true,
    title: { uk: "Додати справи", en: "Add tasks" },
    description: "Adds one or more tasks. With `day` a task is planned on that day if it fits the day's limit; if it does not fit, the task is still added and the answer says why and what can be done. Without `day` it waits among unplanned tasks. With `done` it is recorded as already done today. For a plan of several steps give each later step its `when`: the person then sees only the step to take now, and the next one comes up by itself.",
    input: object({
      tasks: list(object({
        title: text(300, "Short, starts with a verb, in the person's language."),
        estimate_min: int(1, 6000, `The person's own estimate for the whole task. ${OWN_TIME} The app corrects it from their history. Leave out if unknown.`),
        estimate_range: { ...RANGE, description: RANGE_IS },
        day: date("Day to work on it, YYYY-MM-DD, today or later."),
        due: date(DUE),
        due_before: { ...object({ ...BEFORE, item: int(1, 30, "Instead of id when that task or event is added in this same call: its number in this list, the first is 1.") }, ["days"]), description: BEFORE_IS },
        event: { ...EVENT, description: EVENT_IS },
        when: { ...WHEN_NEW, description: WHEN_IS },
        little_by_little: { ...PACE, description: PACE_IS },
        repeat: { ...REPEAT, description: REPEAT_IS },
        remind_at: { ...REMIND_AT, description: REMIND_AT_IS },
        remind_before_min: REMIND_BEFORE,
        section_id: id("Section of a goal, from list_goals. Leave out for a task on its own."),
        first_step: text(500, "The smallest first action."),
        done_when: text(500, "How the person will know it is done."),
        steps: list(text(200), 1, 20, "Checklist inside the task, for steps shorter than 15 minutes."),
        energy: ENERGY,
        done: { type: "boolean", description: "The person has already done it today." },
        actual_min: int(1, 1440, `Only with done: how long it took. ${OWN_TIME}`),
      }, ["title"]), 1, 30, "Tasks in the order they should stand in a day."),
    }, ["tasks"]),
    run(view, { tasks }, newId) {
      for (const [n, task] of (tasks as Args[]).entries()) {
        const problem = badRange(task, `tasks[${n}]: `) ?? badDay(view, task["day"], `tasks[${n}].day`) ?? badDay(view, task["due"], `tasks[${n}].due`) ?? badSection(view, task["section_id"])
          ?? badEvent(view, task["event"], `tasks[${n}].event`) ?? badRepeat(task["repeat"], `tasks[${n}].repeat`) ?? badClock(view, task["remind_at"], `tasks[${n}].remind_at`)
          ?? (task["event"] && task["day"] ? `tasks[${n}]: an event has its own day, leave out day. Nothing was changed.` : null)
          ?? badWhen(view, task["when"], null, `tasks[${n}].when`) ?? badItem(tasks as Args[], n) ?? badBefore(task, `tasks[${n}].due_before`, tasks.length)
          ?? (task["when"] && (task["day"] || task["event"] || task["done"]) ? `tasks[${n}]: when is for a task with no exact day, leave out day, event and done. Nothing was changed.` : null)
          ?? (task["done"] && (task["event"] || task["remind_at"]) ? `tasks[${n}]: a done task cannot have event or remind_at. Nothing was changed.` : null)
          ?? (task["little_by_little"] && (task["event"] || task["done"]) ? `tasks[${n}]: little_by_little is for a task still to be done, not for an event or a done one. Nothing was changed.` : null)
          ?? (task["done"] && task["day"] ? `tasks[${n}]: done is for today, it cannot have a day. Nothing was changed.` : null)
          ?? (task["actual_min"] && !task["done"] ? `tasks[${n}]: actual_min needs done. Nothing was changed.` : null);
        if (problem) return problem;
      }
      const steps = new Steps(view);
      const made = new Map<Args, { id: Id; note: object }>();
      // Спершу зроблене й події: їхній час у дні вже зайнятий.
      const rank = (task: Args) => (task["done"] ? 0 : task["event"] ? 1 : 2);
      const sorted = [...(tasks as Args[])].sort((a, b) => rank(a) - rank(b));
      for (const [n, task] of sorted.entries()) {
        const taskId = newId();
        const repeat = task["repeat"] ? readRepeat(task["repeat"], !!(task["due"] || task["event"])) : null;
        // «Щовівторка»: до першого разу справа спить, як і після кожного наступного.
        const turn = repeat && !task["event"] && !task["done"] && !task["due"] ? firstTurn(repeat, view.day) : null;
        const set: Partial<Card> = {
          directionId: task["section_id"] ?? null, ...estimated(readEstimate(task) ?? null), due: task["due"] ?? turn,
          ...(turn && turn > view.day && !task["when"] && { state: "sleeping", until: turn }),
          firstStep: task["first_step"] ?? "", doneWhen: task["done_when"] ?? "", energy: task["energy"] ?? null,
          checks: (task["steps"] ?? []).map((title: string) => ({ id: newId(), title: oneLine(title), done: false })),
          repeat,
          remind: task["remind_before_min"] ?? null, bell: task["remind_at"] ? readClock(task["remind_at"]) : null,
        };
        const title = oneLine(task["title"]);
        if (task["done"]) {
          steps.add(noteDone(steps.view, title, task["actual_min"] ?? null, () => taskId, set));
          const next = repeat && Object.values(steps.view.world.cards).find((card) => card.id !== taskId && repeatRoot(card.id) === taskId);
          made.set(task, { id: taskId, note: tidy({ done: true, comes_back_on: next && (next.until ?? next.due) }) });
          continue;
        }
        // Як у програмі: перша зі списку стоїть найвище серед нерозкладених.
        steps.add([newCard(steps.view.world, { ...view.now, at: view.now.at - n }, taskId, title, set)]);
        if (task["event"]) {
          const read = readEvent(task["event"]), first = repeat && firstTurn(repeat, read.day);
          const { at, note } = putEvent(steps, taskId, first ? { ...read, day: first } : read);
          made.set(task, { id: taskId, note: { event: eventInfo(at), ...note } });
          continue;
        }
        if (task["little_by_little"]) setLittle(steps, taskId, task["little_by_little"]);
        if (task["when"]) {
          const { after_item: item, after_items: items, ...rest } = task["when"], idOf = (each: number) => made.get((tasks as Args[])[each - 1]!)!.id;
          setWhen(steps, taskId, item ? { ...rest, after_id: idOf(item) } : items ? { ...rest, after_ids: items.map(idOf) } : rest);
          made.set(task, { id: taskId, note: { when: whenInfo(steps.view, steps.view.world.cards[taskId]!) } });
          continue;
        }
        const day = task["day"] as Day | undefined;
        if (!day) { made.set(task, { id: taskId, note: turn && turn > view.day ? { comes_back_on: turn } : { unplanned: true } }); continue; }
        const laid = lay(steps.view, taskId, day, undefined, n);
        if ("changes" in laid) {
          steps.add(laid.changes);
          made.set(task, { id: taskId, note: { planned_on: day } });
        } else {
          // Не влізла в майбутній день: спить до нього, як і тоді, коли людина пише це сама.
          if (day > view.day) steps.add(sleep(steps.view, taskId, day));
          made.set(task, { id: taskId, note: tidy({ not_planned: laid.why, ...(day > view.day && { comes_back_on: day }), options: laid.options }) });
        }
      }
      // Чужа дата може стояти в списку й далі, тож строки від неї рахуємо наприкінці.
      for (const [n, task] of (tasks as Args[]).entries()) {
        const before = task["due_before"];
        if (!before) continue;
        const { id: taskId, note } = made.get(task)!;
        const problem = putBefore(steps, taskId, before["id"] ?? made.get((tasks as Args[])[before["item"] - 1]!)!.id, before["days"], `tasks[${n}].due_before`);
        if (problem) return problem;
        made.set(task, { id: taskId, note: { ...note, due: steps.view.world.cards[taskId]!.due } });
      }
      return {
        changes: steps.changes,
        data: (after) => ({
          added: (tasks as Args[]).map((task) => {
            const { id: taskId, note } = made.get(task)!;
            const card = after.world.cards[taskId]!;
            return tidy({ id: taskId, title: card.title, forecast_min: card.state === "done" ? null : forecastOf(after, card).min, little_by_little: card.pace && paceInfo(after, card), ...note });
          }),
          ...stepsOf(after, (tasks as Args[]).map((task) => made.get(task)!.id)),
          ...asleepOn(after, (tasks as Args[]).map((task) => made.get(task)!.id)),
          days: daysOf(after, (tasks as Args[]).flatMap((task) => (task["done"] ? view.day : task["event"] ? daysFrom(view, readEvent(task["event"])) : task["day"]))),
        }),
      };
    },
  },
  {
    name: "update_task", replaces: true, adds: (args) => !!args["add_steps"],
    title: { uk: "Змінити справу", en: "Change a task" },
    description: "Changes the given fields of one task; other fields stay as they are, null clears a field. Can add checklist steps and mark them done. To change the day use move_tasks, to finish a task use set_task_status.",
    input: object({
      id: id("Task id."),
      title: text(300),
      estimate_min: clearable(int(1, 6000, `The person's own estimate for the whole task. ${OWN_TIME} null: they don't know.`)),
      estimate_range: { ...RANGE, description: RANGE_IS },
      left_min: clearable(int(5, 6000, "How much is still left, when the person says so about a task already begun. It replaces the estimate for the rest. null: back to the estimate.")),
      due: clearable(date(DUE)),
      due_before: { ...clearable(object(BEFORE, ["id", "days"])), description: `${BEFORE_IS} null: no such deadline any more.` },
      event: { ...clearable(EVENT), description: `${EVENT_IS} Give all of it to move the event; null makes it an ordinary task.` },
      when: { ...clearable(WHEN), description: `${WHEN_IS} Give awaited_on alone when the awaited date becomes known. null: nothing is known, an ordinary unplanned task.` },
      little_by_little: { ...clearable(PACE), description: `${PACE_IS} null: one whole task again.` },
      repeat: { ...clearable(REPEAT), description: `${REPEAT_IS} null stops repeating.` },
      remind_at: { ...clearable(REMIND_AT), description: `${REMIND_AT_IS} null cancels it.` },
      remind_before_min: { ...clearable(REMIND_BEFORE), description: `${REMIND_BEFORE.description} null: back to the person's settings.` },
      section_id: clearable(id("Section of a goal, from list_goals.")),
      first_step: clearable(text(500)),
      done_when: clearable(text(500)),
      energy: ENERGY,
      add_steps: list(text(200), 1, 20, "Checklist steps to add at the end."),
      mark_steps: list(object({ id: id("Step id."), done: { type: "boolean" } }, ["id", "done"]), 1, 40, "Checklist steps to tick or untick."),
    }, ["id"]),
    run(view, args, newId) {
      const card = find(view, args["id"], ["open", "waiting", "sleeping", "done"]);
      if (typeof card === "string") return card;
      // Програма вчиться з пари «скільки думалось і скільки пішло»: заднім числом її не правимо.
      if (card.state === "done" && (readEstimate(args) !== undefined || args["energy"] !== undefined)) {
        return "The task is already done, and the app learns from how it was estimated: estimate_min and energy stay as they were. Nothing was changed.";
      }
      if (card.state === "done" && (args["left_min"] || args["little_by_little"])) return "The task is already done: nothing is left of it. Reopen it with set_task_status first. Nothing was changed.";
      if (args["little_by_little"] && (args["event"] || (card.at && args["event"] !== null))) return "little_by_little is for a task, not for an event with a fixed time. Nothing was changed.";
      const problem = badRange(args) ?? (args["due"] !== card.due ? badDay(view, args["due"], "due") : null) ?? badSection(view, args["section_id"]);
      if (problem) return problem;
      if (card.state === "done" && (args["event"] || args["remind_at"])) return "The task is already done: there is nothing to remind about. Reopen it with set_task_status first. Nothing was changed.";
      if (args["when"] !== undefined && (card.state === "done" || args["event"])) return "when is for an open task with no exact day. Nothing was changed.";
      if (args["due_before"] && (card.state === "done" || (card.at && args["event"] !== null) || (card.repeat && args["repeat"] !== null))) return "due_before is for an ordinary task still to be done, not for an event or a repeating one. Nothing was changed.";
      if (card.at && args["event"] !== null && ["after_ids", "in_order", "days_after"].some((key) => args["when"]?.[key])) return "An event happens on its own day and waits for nothing. Give due_before to the tasks that have to be ready for it. Nothing was changed.";
      const vague = badBefore(args, "due_before", 0) ?? badWhen(view, args["when"], card.id, "when") ?? (args["when"] ? busy(view, card) : null);
      if (vague) return vague;
      const late = badEvent(view, args["event"], "event") ?? badRepeat(args["repeat"], "repeat") ?? badClock(view, args["remind_at"], "remind_at");
      if (late) return late;
      const set: Partial<Card> = {};
      if (args["remind_at"] !== undefined) set.bell = args["remind_at"] && readClock(args["remind_at"]);
      if (args["remind_before_min"] !== undefined) set.remind = args["remind_before_min"];
      if (args["title"] !== undefined) set.title = oneLine(args["title"]);
      // Нова оцінка цілої справи скасовує сказане раніше про залишок.
      const guess = readEstimate(args);
      if (guess !== undefined) Object.assign(set, estimated(guess));
      if (args["due"] !== undefined) Object.assign(set, { due: args["due"], before: null }); // названий рукою строк від чужої дати вже не залежить
      if (args["section_id"] !== undefined) set.directionId = args["section_id"];
      if (args["first_step"] !== undefined) set.firstStep = args["first_step"] ?? "";
      if (args["done_when"] !== undefined) set.doneWhen = args["done_when"] ?? "";
      if (args["energy"] !== undefined) set.energy = args["energy"];
      if (args["repeat"] !== undefined) {
        const due = set.due !== undefined ? set.due : card.due;
        set.repeat = args["repeat"] && readRepeat(args["repeat"], card.repeat ? card.repeat.from === "calendar" : !!(due || card.at || args["event"]));
        const turn = set.repeat && args["due"] === undefined && !card.at && !args["event"] && card.state !== "done" ? firstTurn(set.repeat, view.day) : null;
        if (turn) set.due = turn;
        else if (set.repeat && args["due"] === undefined && card.repeat && onDays(card.repeat)) set.due = null; // строком був день старого ритму
      }
      Object.assign(set, woken(view, card, set)); // «колись» зі строком чи ритмом уже не «колись»
      if (args["add_steps"] || args["mark_steps"]) {
        const marks = new Map((args["mark_steps"] ?? []).map((mark: Args) => [mark["id"], mark["done"]]));
        const lost = [...marks.keys()].find((stepId) => !card.checks.some((step) => step.id === stepId));
        if (lost !== undefined) return `mark_steps: the task has no step "${lost}". Nothing was changed.`;
        set.checks = [
          ...card.checks.map((step) => (marks.has(step.id) ? { ...step, done: marks.get(step.id) as boolean } : step)),
          ...(args["add_steps"] ?? []).map((title: string) => ({ id: newId(), title: oneLine(title), done: false })),
        ];
        if (set.checks.length > 40) return "A task can hold 40 steps. Split it with split_task. Nothing was changed.";
      }
      const event = args["event"] === undefined ? undefined : args["event"] && readEvent(args["event"]);
      if (Object.keys(set).length === 0 && ["event", "when", "due_before", "left_min", "little_by_little"].every((name) => args[name] === undefined)) return "Nothing to change: give at least one field besides id.";
      const steps = new Steps(view);
      steps.add([{ table: "cards", id: card.id, set: { ...set, ...touched(view) } }]);
      let note: object = {};
      if (event && card.state !== "done") ({ note } = putEvent(steps, card.id, event));
      else if (event !== undefined) steps.add(card.state === "done" ? [{ table: "cards", id: card.id, set: { at: null } }] : setEvent(steps.view, card.id, null));
      if (args["left_min"] !== undefined) steps.add(tellLeft(steps.view, card.id, args["left_min"]));
      if (args["little_by_little"] !== undefined) setLittle(steps, card.id, args["little_by_little"]);
      if (args["when"] !== undefined) setWhen(steps, card.id, args["when"]);
      if (args["due_before"] === null) steps.add(setBefore(steps.view, card.id, null));
      const wrong = args["due_before"] ? putBefore(steps, card.id, args["due_before"]["id"], args["due_before"]["days"], "due_before") : null;
      if (wrong) return wrong;
      return { changes: steps.changes, data: (after) => tidy({ task: taskInfo(after, after.world.cards[card.id]!), ...note, ...(args["section_id"] && asleepOn(after, [card.id])), days: event && daysOf(after, daysFrom(after, event)) }) };
    },
  },
  {
    name: "move_tasks",
    title: { uk: "Перенести справи", en: "Move tasks" },
    description: "Plans tasks on a day, moves them to another day, or takes them off the plan with day: null. Moving an event to another day reschedules the event at the same hour. Each move is applied only if the task fits the day's limit; the answer says what moved and, for the rest, why not and what can be done. If a task's goal is asleep, goal_is_asleep says so: tell the person. Moves run in order, so take something off first to make room.",
    input: object({
      moves: list(object({
        id: id("Task id."),
        day: clearable(date("Day to work on it, YYYY-MM-DD, today or later. null: no planned day.")),
        portion_min: int(5, 480, "Plan only this much of a long task on that day. A little_by_little task gets its share by itself, leave it out."),
      }, ["id", "day"]), 1, 30, "Moves, in order."),
    }, ["moves"]),
    run(view, { moves }) {
      const steps = new Steps(view);
      const out: object[] = [];
      const days: (Day | null)[] = [];
      for (const [n, move] of (moves as Args[]).entries()) {
        const card = find(steps.view, move["id"]);
        const problem = typeof card === "string" ? card : badDay(view, move["day"], `moves[${n}].day`) ?? busy(view, card);
        if (problem || typeof card === "string") { out.push({ id: move["id"], not_moved: problem }); continue; }
        const was = plannedOn(steps.view, card.id);
        days.push(...was.map((p) => p.day));
        if (move["day"] === null) {
          steps.add(was.flatMap((p) => takeOff(steps.view, card.id, "back", p.day)));
          out.push({ id: card.id, title: card.title, unplanned: true });
          continue;
        }
        const laid = lay(steps.view, card.id, move["day"], move["portion_min"], n);
        days.push(move["day"]);
        if ("changes" in laid) {
          steps.add(laid.changes);
          out.push(tidy({ id: card.id, title: card.title, planned_on: move["day"], portion_min: steps.view.world.placements[placementId(card.id, move["day"])]?.portionMin }));
        } else out.push({ id: card.id, title: card.title, not_moved: laid.why, options: laid.options });
      }
      return { changes: steps.changes, data: (after) => ({ moves: out, ...asleepOn(after, (moves as Args[]).filter((move) => move["day"] && after.world.cards[move["id"]]).map((move) => move["id"])), days: daysOf(after, days) }) };
    },
  },
  {
    name: "set_task_status", adds: (args) => args["status"] === "partly_done",
    title: { uk: "Позначити справу", en: "Mark a task" },
    description: "Marks one task: done; partly_done, the person worked on it today but it is not finished; open again; waiting for somebody; or sleeping, put aside until a day or for \"someday\". A repeating task that is done comes back by itself. If other tasks were waiting for this one, the answer says in now_open what the person can do next. A little_by_little task is done only when the whole of it is done: for one day's share use partly_done.",
    input: object({
      id: id("Task id."),
      status: { type: "string", enum: ["done", "partly_done", "open", "waiting", "sleeping"] },
      actual_min: int(1, 1440, `With done: how long all of it really took. With partly_done: how long they worked on it today. ${OWN_TIME} Only if the person said so.`),
      left: { type: "string", enum: ["almost_done", "about_half", "just_begun"], description: "Only with partly_done: how far the whole task has come, in the person's words. The app works out the minutes." },
      left_min: int(5, 6000, "Only with partly_done, instead of left: how many minutes the person thinks are still left."),
      until: date("With waiting or sleeping: the day it comes back, YYYY-MM-DD. Leave out if nobody knows: the app then asks about a waiting task now and then, and leaves a sleeping one alone."),
    }, ["id", "status"]),
    run(view, { id: taskId, status, actual_min, left, left_min, until }, newId) {
      const card = find(view, taskId, status === "open" ? ["open", "waiting", "sleeping", "done", "released"] : undefined);
      if (typeof card === "string") return card;
      const data = (after: View) => ({ task: taskInfo(after, after.world.cards[card.id]!), days: daysOf(after, [view.day]) });
      if (actual_min && status !== "done" && status !== "partly_done") return "actual_min needs status done or partly_done. Nothing was changed.";
      if ((left || left_min) && status !== "partly_done") return "left and left_min need status partly_done. Nothing was changed.";
      if (left && left_min) return "Choose left or left_min. Nothing was changed.";
      if (until && status !== "waiting" && status !== "sleeping") return "until needs status waiting or sleeping. Nothing was changed.";
      if (status === "done") {
        return {
          changes: finish(view, card.id, actual_min ? { min: actual_min } : {})!.changes,
          data: (after) => {
            const next = opened(after, card.id);
            return tidy({ ...data(after), now_open: brief(next.now), next_still_waiting: next.soon.slice(0, 10).map((each) => tidy({ id: each.card.id, title: each.card.title, opens_on: each.left.length ? null : each.day, waits_for: each.left.map((x) => named(after, x)) })) });
          },
        };
      }
      if (status === "partly_done") {
        if (card.at) return "An event has a fixed time, it cannot be partly done. Mark it done, or change its day. Nothing was changed.";
        const steps = new Steps(view);
        const say: Rest | number | undefined = left_min ?? ({ almost_done: "almost", about_half: "half", just_begun: "begun" } as const)[left as string];
        if (actual_min) steps.add(enough(view, card.id, newId, actual_min));
        steps.add(say === undefined ? (actual_min ? [] : enough(view, card.id, newId)) : partly(steps.view, card.id, say, newId));
        return steps.changes.length > 0 ? { changes: steps.changes, data } : "Say how much is left (left or left_min) or how long the person worked today (actual_min). Nothing was changed.";
      }
      if (status === "open") {
        if (card.state === "open") return `The task "${card.title}" is already open.`;
        const changes = card.state === "done" ? reopen(view, card.id) : restore(view, card.id);
        // Поки справа була закрита, на її місце могли покласти іншу: тоді вона чекає без дня.
        return { changes: tooHeavy(view, changes) ? [...changes, ...plannedOn(view, card.id).flatMap((p) => takeOff(view, card.id, "back", p.day))] : changes, data };
      }
      if (until && until <= view.day) return `until: must be after today, ${view.day}. Nothing was changed.`;
      const problem = busy(view, card) ?? badDay(view, until, "until");
      if (problem) return problem;
      return { changes: status === "waiting" ? (until ? waitFor(view, card.id, until) : waitOn(view, card.id, { what: "" })) : sleep(view, card.id, until ?? null), data };
    },
  },
  {
    name: "split_task", adds: true,
    title: { uk: "Розділити справу", en: "Split a task" },
    description: "Splits one task into 2 to 6 parts. Parts become separate tasks and the first one takes the place of the whole in the plan. If fewer than two parts are 15 minutes or longer, they become checklist steps of the same task.",
    input: object({
      id: id("Task id."),
      parts: list(object({ title: text(300), estimate_min: int(1, 1440, "Leave out if unknown.") }, ["title"]), 2, 6, "Parts in the order to do them."),
    }, ["id", "parts"]),
    run(view, { id: taskId, parts }, newId) {
      const card = find(view, taskId);
      if (typeof card === "string") return card;
      const problem = busy(view, card);
      if (problem) return problem;
      const result = cut(view, card.id, (parts as Args[]).map((part) => ({ title: oneLine(part["title"]), min: part["estimate_min"] ?? null })), newId);
      if (!result) return "This task cannot be split. Nothing was changed.";
      const ids = result.partIds.length > 0 ? result.partIds : [card.id];
      return {
        changes: result.changes,
        data: (after) => ({ became: result.as === "checks" ? "steps inside the task" : result.as === "direction" ? "a new section of the goal" : "separate tasks", tasks: ids.map((each) => taskInfo(after, after.world.cards[each]!)) }),
      };
    },
  },
  {
    name: "add_goal", adds: true,
    title: { uk: "Додати ціль", en: "Add a goal" },
    description: "Adds a goal with an end, made of sections: the few things that must be in place. Tasks are then added to its sections. The person can have three active goals; one more is added asleep, and they choose which to wake.",
    input: object({
      title: text(300, "In the person's language."),
      sections: list(text(200), 1, 8, "Two to five is usually enough."),
      done_when: text(500, "How the person will know the goal is reached."),
      why: text(1000, "Why it matters to the person, in their words."),
      due: date("Only a real deadline, YYYY-MM-DD."),
    }, ["title", "sections"]),
    run(view, args, newId) {
      const problem = badDay(view, args["due"], "due");
      if (problem) return problem;
      const goalId = newId();
      const { ok } = canWake(view);
      return {
        changes: [
          newGoal(view.now, goalId, oneLine(args["title"]), {
            why: args["why"] ?? "", doneWhen: args["done_when"] ?? "", due: args["due"] ?? null, state: ok ? "active" : "asleep", order: String(view.now.at),
          }),
          ...(args["sections"] as string[]).map((title, n) => newDirection(view.now, newId(), goalId, oneLine(title), { order: `a${String(n).padStart(2, "0")}` })),
        ],
        data: (after) => ({ goal: goalInfo(after, after.world.goals[goalId]!), ...(!ok && { note: "Added asleep: three goals are already active." }) }),
      };
    },
  },
  {
    name: "update_goal", replaces: true, adds: (args) => !!args["add_sections"],
    title: { uk: "Змінити ціль", en: "Change a goal" },
    description: "Changes the given fields of one goal; null clears a field. Can add and rename sections, put the goal to sleep or wake it. When a goal falls asleep its tasks leave the coming days and stay quiet until it wakes, but its events, deadlines and reminders stay on and still remind the person: the answer lists them in still_awake, tell the person. Finishing a goal is left to the person.",
    input: object({
      id: id("Goal id."),
      title: text(300),
      done_when: clearable(text(500)),
      why: clearable(text(1000)),
      due: clearable(date("Only a real deadline, YYYY-MM-DD.")),
      state: { type: "string", enum: ["active", "asleep"] },
      add_sections: list(text(200), 1, 8, "Titles of new sections."),
      rename_sections: list(object({ id: id("Section id."), title: text(200) }, ["id", "title"]), 1, 8, "New titles for existing sections."),
    }, ["id"]),
    run(view, args, newId) {
      const goal = Object.hasOwn(view.world.goals, args["id"]) ? view.world.goals[args["id"]] : undefined;
      if (!goal || goal.state === "released" || goal.state === "done") return `There is no open goal "${args["id"]}". list_goals shows ids. Nothing was changed.`;
      const problem = args["due"] !== goal.due ? badDay(view, args["due"], "due") : null;
      if (problem) return problem;
      const set: Partial<Goal> = {};
      if (args["title"] !== undefined) set.title = oneLine(args["title"]);
      if (args["done_when"] !== undefined) set.doneWhen = args["done_when"] ?? "";
      if (args["why"] !== undefined) set.why = args["why"] ?? "";
      if (args["due"] !== undefined) set.due = args["due"];
      if (args["state"] !== undefined && args["state"] !== goal.state) {
        if (args["state"] === "active" && goal.kind === "goal" && !canWake(view, goal.id).ok) {
          return `Three goals are already active: ${canWake(view, goal.id).active.map((each) => `"${view.world.goals[each]!.title}"`).join(", ")}. The person chooses which one sleeps first. Nothing was changed.`;
        }
        set.state = args["state"];
      }
      const sections = Object.values(view.world.directions).filter((each) => each.goalId === goal.id);
      const open = sections.filter((each) => each.state !== "done");
      const added = (args["add_sections"] ?? []) as string[];
      if (open.length + added.length > 8) return "A goal can hold 8 sections. Nothing was changed.";
      const changes: Change[] = [...(set.state === "asleep" ? sleepGoal(view, goal.id) : []), ...(Object.keys(set).length > 0 ? [{ table: "goals" as const, id: goal.id, set }] : [])];
      for (const each of (args["rename_sections"] ?? []) as Args[]) {
        if (!open.some((section) => section.id === each["id"])) return `rename_sections: the goal has no section "${each["id"]}". Nothing was changed.`;
        changes.push({ table: "directions", id: each["id"], set: { title: oneLine(each["title"]) } });
      }
      added.forEach((title, n) => changes.push(newDirection(view.now, newId(), goal.id, oneLine(title), { order: `a${String(sections.length + n).padStart(2, "0")}` })));
      if (changes.length === 0) return "Nothing to change: give at least one new value.";
      return { changes, data: (after) => ({ goal: goalInfo(after, after.world.goals[goal.id]!), ...(set.state === "asleep" && { still_awake: staysAwake(after, goal.id).map((card) => tidy({ id: card.id, title: card.title, event: card.at && eventInfo(card.at), due: card.due })) }) }) };
    },
  },
];
