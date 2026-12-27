/** Тисячі випадкових дій Claude поспіль: правила людини мають вистояти після кожної. */
import { expect, test } from "vitest";
import {
  addDays, apply, closeDay, dayState, emptyWorld, look, newCard, place, start, stop,
  type Change, type View, type World,
} from "../../packages/rules/src/index.ts";
import { TOOLS, readArgs, tooHeavy } from "../src/tools.ts";

function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (max: number) => Math.floor(next() * max);
  const pick = <T>(list: readonly T[]): T | undefined => list[int(list.length)];
  return { next, int, pick, maybe: <T>(share: number, value: () => T) => (next() < share ? value() : undefined) };
}
type Random = ReturnType<typeof random>;

const clean = (value: object) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));

function randomArgs(name: string, view: View, r: Random): object {
  const { world } = view;
  const card = () => r.pick(Object.keys(world.cards)) ?? "нема";
  const goal = () => r.pick(Object.keys(world.goals)) ?? "нема";
  const section = () => r.pick(Object.keys(world.directions)) ?? "нема";
  const day = () => addDays(view.day, r.int(9) - (r.next() < 0.1 ? 3 : 0));
  const min = () => 1 + r.int(r.next() < 0.1 ? 900 : 150);
  const many = <T>(most: number, make: () => T) => Array.from({ length: 1 + r.int(most) }, make);
  const clock = () => ({ day: addDays(view.day, r.int(9)), time: `${String(r.int(24)).padStart(2, "0")}:${String(r.int(60)).padStart(2, "0")}` });
  const event = () => { const at = clock(); return clean({ ...at, ...(r.next() < 0.3 && { time: undefined }), travel_min: r.maybe(0.3, () => r.int(90)), ...(r.next() < 0.3 && { until: addDays(at.day, r.int(6)), other_tasks_go_on: r.maybe(0.3, () => true) }) }); };
  const weekdays = () => many(3, () => r.pick(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"])!);
  const repeat = () => r.pick([{ every_days: 1 + r.int(9) }, { weekdays: weekdays() }, { times_a_week: 1 + r.int(6) }, { day_of_month: 1 + r.int(31) }, { day_of_month: 1 + r.int(31), month: 1 + r.int(12) }, { every_days: 2, times_a_week: 2 }]);
  const pace = () => clean({ min_per_day: r.maybe(0.5, () => 5 + r.int(150)), weekdays: r.maybe(0.3, weekdays) });
  // Приблизний час, чекання, «важливе» й «колись», зокрема й безглузді поєднання.
  const when = () => clean({
    ...(r.next() < 0.4 && { from: addDays(view.day, r.int(80) - 5), to: addDays(view.day, 5 + r.int(120)) }), after_id: r.maybe(0.3, () => (r.next() < 0.8 ? card() : goal())), after: r.maybe(0.2, () => "після екзамену"),
    waiting_for_reply: r.maybe(0.1, () => true), awaited_on: r.maybe(0.2, day), important: r.maybe(0.15, () => true), someday: r.maybe(0.1, () => true),
  });
  const before = () => r.pick([[], [10], [60, 10], [1440]]);
  switch (name) {
    case "get_plan": return clean({ from: r.maybe(0.5, day), days: r.maybe(0.7, () => 1 + r.int(14)), suggest: r.maybe(0.5, () => true) });
    case "list_tasks": return clean({ status: r.pick(["open", "waiting", "sleeping", "done"]), goal_id: r.maybe(0.2, goal), unplanned: r.maybe(0.3, () => true), query: r.maybe(0.2, () => "справа") });
    case "add_tasks": return { tasks: many(5, () => { const done = r.maybe(0.1, () => true); const at = done ? undefined : r.maybe(0.2, event), hazy = done || at ? undefined : r.maybe(0.2, when); return clean({ when: hazy && clean({ ...hazy, after_item: r.maybe(0.3, () => 1 + r.int(4)) }),
      event: at, remind_at: done ? undefined : r.maybe(0.1, clock), remind_before_min: r.maybe(0.1, before),
      title: `Справа ${r.int(1000)}`, estimate_min: r.maybe(0.7, min), day: done || at || hazy ? undefined : r.maybe(0.7, day), due: r.maybe(0.3, day), section_id: r.maybe(0.2, section), energy: r.maybe(0.4, () => r.pick(["light", "heavy"])),
      repeat: r.maybe(0.15, repeat), little_by_little: at || done ? undefined : r.maybe(0.2, pace), steps: r.maybe(0.2, () => ["а", "б"]), done, actual_min: done && r.maybe(0.5, min),
    }); }) };
    case "update_task": return clean({ id: card(), when: r.maybe(0.3, () => r.pick([null, when(), when()])), event: r.maybe(0.2, () => r.pick([null, event()])), remind_at: r.maybe(0.1, () => r.pick([null, clock()])), remind_before_min: r.maybe(0.1, () => r.pick([null, before()])), title: r.maybe(0.3, () => "Інша"), ...r.pick([{}, { estimate_min: r.pick([null, min()]) }, { estimate_range: { from_min: 10 + r.int(60), to_min: 70 + r.int(400) } }]), due: r.maybe(0.3, () => r.pick([null, day()])), energy: r.maybe(0.3, () => r.pick(["light", "heavy"])), section_id: r.maybe(0.2, () => r.pick([null, section()])), repeat: r.maybe(0.15, () => r.pick([null, repeat()])), little_by_little: r.maybe(0.2, () => r.pick([null, pace()])), left_min: r.maybe(0.1, () => r.pick([null, min() + 5])), add_steps: r.maybe(0.1, () => ["ще"]) });
    case "move_tasks": return { moves: many(5, () => clean({ id: card(), day: r.next() < 0.2 ? null : day(), portion_min: r.maybe(0.2, () => 5 + r.int(90)) })) };
    case "set_task_status": return clean({ id: card(), status: r.pick(["done", "partly_done", "open", "waiting", "sleeping"]), until: r.maybe(0.3, day), actual_min: r.maybe(0.3, min), left: r.maybe(0.2, () => r.pick(["almost_done", "about_half", "just_begun"])), left_min: r.maybe(0.1, () => min() + 5) });
    case "split_task": return { id: card(), parts: Array.from({ length: 2 + r.int(4) }, (_, n) => clean({ title: `Частина ${n}`, estimate_min: r.maybe(0.8, min) })) };
    case "add_goal": return clean({ title: "Ціль", sections: many(4, () => "Відсік"), due: r.maybe(0.3, day) });
    case "update_goal": return clean({ id: goal(), state: r.maybe(0.5, () => r.pick(["active", "asleep"])), title: r.maybe(0.3, () => "Нова назва"), add_sections: r.maybe(0.3, () => ["Ще відсік"]), due: r.maybe(0.2, () => null) });
  }
  return {};
}

/** Скільки незробленого лежить понад межу. Подія з годиною є фактом: вона буде, хоч би який повний був день. */
const excess = (view: View, day: string) => { const { loadMin, capacity } = dayState(view, day); return Math.max(0, loadMin - capacity.min - 5); };
const openMin = (view: View, day: string, events: (id: string) => boolean) => dayState(view, day).cards.reduce((sum, card) => sum + (card.done || events(card.cardId) ? 0 : Math.max(0, card.costMin - card.workedMin)), 0);

test.each([1, 2, 3, 4, 5, 6, 7, 8])("жодна дія не перевантажує день, не видаляє й не закриває (насіння %i)", (seed) => {
  const r = random(seed);
  let world: World = emptyWorld({ free: [240, 180, 300, 120, 240, 60, 0] });
  let at = Date.UTC(2026, 9, 19, 6);
  let ids = 0;
  const newId = () => `id${seed}x${(ids += 1)}`;
  const see = () => look(world, { at, zone: "Europe/Kyiv" });
  let changed = 0;

  for (let step = 0; step < 250; step++) {
    at += r.int(40) * 60_000;
    let view = see();
    if (r.next() < 0.15) {
      // Людина теж щось робить, зокрема й те, чого Claude не може.
      const cardId = r.pick(Object.keys(world.cards));
      const own: (() => Change[])[] = [
        () => { const put = cardId ? place(view, cardId, { push: true }) : null; return put?.ok ? put.changes : []; },
        () => { const work = cardId ? start(view, cardId, newId) : null; return work?.ok ? work.changes : []; },
        () => stop(view),
        () => closeDay(view).changes,
        () => [newCard(world, view.now, newId(), "Моя", { estimateMin: 30 })],
      ];
      world = apply(world, r.pick(own)!());
      view = see();
    }
    const tool = r.pick(TOOLS)!;
    const args = readArgs(tool, JSON.stringify(randomArgs(tool.name, view, r)));
    if (typeof args === "string") throw new Error(args);
    const answer = tool.run(view, args, newId);
    if (typeof answer === "string") { expect(answer.length).toBeGreaterThan(20); continue; }
    if (tooHeavy(view, answer.changes)) continue;
    if (tool.reads) expect(answer.changes).toEqual([]);
    world = apply(world, answer.changes);
    const after = see();
    expect(JSON.stringify(answer.data(after)).length).toBeLessThan(150_000);
    changed += answer.changes.length > 0 ? 1 : 0;

    for (const change of answer.changes) expect(["cards", "placements", "sessions", "goals", "directions", "moves"], `${tool.name}: ${change.table}`).toContain(change.table);
    for (const [id, was] of Object.entries(view.world.cards)) {
      expect(world.cards[id], tool.name).toBeDefined();
      if (was.state !== "released") expect(world.cards[id]!.state, tool.name).not.toBe("released");
    }
    for (const id of Object.keys(view.world.goals)) expect(["active", "asleep"]).toContain(world.goals[id]!.state);
    expect(world.days).toEqual(view.world.days);
    // Зроблене (навіть не до кінця або повернене в роботу) уточнює прогнози решти, тож важчим може стати й те, чого Claude не чіпав. Нового понад межу не буває ніколи.
    const learned = answer.changes.some((change) => change.table === "sessions") || Object.values(world.cards).some((card) => card !== view.world.cards[card.id] && (card.state === "done" || view.world.cards[card.id]?.state === "done"));
    for (let n = 0; n < 12; n++) {
      const day = addDays(view.day, n);
      if (excess(after, day) === 0) continue;
      const words = `${tool.name} ${JSON.stringify(args)}: ${day} ${JSON.stringify([dayState(view, day), dayState(after, day)])}`;
      const event = (id: string) => !!(view.world.cards[id]?.at || after.world.cards[id]?.at);
      if (!learned) expect(openMin(after, day, event), words).toBeLessThanOrEqual(openMin(view, day, event) + 3);
      const had = new Set(dayState(view, day).cards.map((card) => card.cardId));
      if (learned) expect(dayState(after, day).cards.filter((card) => !card.done && !event(card.cardId) && !had.has(card.cardId)), words).toEqual([]);
    }
  }
  expect(changed).toBeGreaterThan(50);
});
