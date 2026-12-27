/** Великий план: Claude записує його з порядком, а людині лишається один крок на ціль. */
import { beforeEach, expect, test } from "vitest";
import { addDays, apply, emptyWorld, look, surface, type View, type World } from "../../packages/rules/src/index.ts";
import { crowd } from "../../packages/rules/test/crowd.ts";
import { TOOLS, readArgs } from "../src/tools.ts";

let world: World;
let ids = 0;
const at = Date.UTC(2026, 11, 21, 7);
const see = (): View => look(world, { at, zone: "Europe/Kyiv" });
beforeEach(() => { world = emptyWorld({ free: [240, 240, 240, 240, 240, 240, 240] }); ids = 0; });

/** Так само, як це робить сервер: перевірити, виконати, записати, розповісти. */
function call(name: string, input: object): any {
  const tool = TOOLS.find((each) => each.name === name)!, args = readArgs(tool, JSON.stringify(input));
  if (typeof args === "string") return args;
  const answer = tool.run(see(), args, () => `n${(ids += 1)}`);
  if (typeof answer === "string") return answer;
  world = apply(world, answer.changes);
  return answer.data(see());
}

test("ланцюжок одним викликом за номерами, а наступний крок стає найближчим сам", () => {
  const { goal } = call("add_goal", { title: "Вивезти виставку", sections: ["Зала"] }), section_id = goal.sections[0].id, today = see().day;
  expect(goal.next_step).toBeUndefined();
  const plan = [{ title: "Домовитись про залу" }, { title: "Замовити рами", when: { after_item: 1 } }, { title: "Розвісити роботи", when: { after_item: 2 } }, { title: "Зняти відео", when: { from: addDays(today, 40), to: addDays(today, 60) } }];
  const { added: [hall, frames, hang], next_steps } = call("add_tasks", { tasks: plan.map((task) => ({ ...task, section_id })) });
  expect(frames.when).toEqual({ after_id: hall.id, after: "Домовитись про залу", in_order: true });
  expect(hang.when.after_id).toBe(frames.id);
  expect(next_steps).toEqual([{ goal: "Вивезти виставку", id: hall.id, title: "Домовитись про залу" }]);
  expect(surface(see()).up).toEqual([hall.id]);

  const step = () => call("list_goals", {}).goals[0].next_step;
  call("set_task_status", { id: hall.id, status: "done" });
  expect(step()).toEqual({ id: frames.id, title: "Замовити рами" });
  // Усе чекає: видно, з якого дня.
  call("set_task_status", { id: frames.id, status: "sleeping", until: addDays(today, 9) });
  expect(step()).toEqual({ id: frames.id, title: "Замовити рами", comes_on: addDays(today, 9) });
});

test("номер мусить указувати на незроблену справу, що стоїть раніше", () => {
  for (const [when, why] of [[{ after_item: 2 }, "not an earlier task"], [{ after_item: 1, someday: true }, "choose one"], [{ after_item: 0 }, "after_item"]] as const)
    expect(call("add_tasks", { tasks: [{ title: "x" }, { title: "y", when }] })).toContain(why);
  expect(call("add_tasks", { tasks: [{ title: "x", done: true }, { title: "y", when: { after_item: 1 } }] })).toContain("already done");
  const { added: [task] } = call("add_tasks", { tasks: [{ title: "x" }] });
  expect(call("update_task", { id: task.id, when: { after_item: 1 } })).toContain("after_item");
  expect(call("add_tasks", { tasks: [{ title: "без цілі" }] }).next_steps).toBeUndefined();
});

test("з пʼяти десятків справ Claude бачить по одному найближчому кроку на ціль, тому самому, що й людина", () => {
  world = apply(world, crowd().changes);
  const { goals } = call("list_goals", {}), awake = goals.filter((goal: any) => goal.state === "active");
  expect(awake).toHaveLength(4);
  const up = surface(see()).up;
  for (const goal of awake) expect(up.includes(goal.next_step.id) || !!goal.next_step.comes_on, goal.next_step.title).toBe(true);
  expect(goals.find((goal: any) => goal.state === "asleep").next_step).toBeUndefined();
});

test("приспана ціль звільняє дні, а її подія лишається, і Claude про це каже", () => {
  const day = addDays(see().day, 1), { goal } = call("add_goal", { title: "Хор", sections: ["Концерт"] }), section_id = goal.sections[0].id;
  const { added: [show, song] } = call("add_tasks", { tasks: [{ title: "Концерт", event: { day, time: "18:00" }, section_id }, { title: "Вивчити пісню", estimate_min: 30, day, section_id }] });
  const planned = (id: string) => call("list_tasks", {}).tasks.find((task: any) => task.id === id).planned_on ?? [];
  expect(planned(song.id)).toEqual([day]);
  const { goal: asleep, still_awake } = call("update_goal", { id: goal.id, state: "asleep" });
  expect(asleep.state).toBe("asleep");
  expect(still_awake).toMatchObject([{ id: show.id, title: "Концерт", event: { day } }]);
  expect([planned(show.id), planned(song.id)]).toEqual([[day], []]);
  expect(call("update_goal", { id: goal.id, state: "active" }).still_awake).toBeUndefined();
});

test("справа приспаної цілі лягає на день, як просили, але Claude про сон каже; дата в самій справі сну не знає", () => {
  const day = addDays(see().day, 1), { goal } = call("add_goal", { title: "Гончарство", sections: ["Майстерня"] }), section_id = goal.sections[0].id;
  const { added: [clay, kiln, fair, shelf] } = call("add_tasks", { tasks: [{ title: "Замісити глину", section_id }, { title: "Оплатити піч", due: addDays(day, 3), section_id }, { title: "Ярмарок", section_id }, { title: "Прибрати полицю" }] });
  expect(call("move_tasks", { moves: [{ id: clay.id, day }] }).goal_is_asleep).toBeUndefined();
  call("update_goal", { id: goal.id, state: "asleep" });
  const { moves, goal_is_asleep } = call("move_tasks", { moves: [{ id: clay.id, day }, { id: kiln.id, day }, { id: shelf.id, day }, { id: fair.id, day: null }, { id: "немає", day }] });
  expect(moves[0]).toMatchObject({ id: clay.id, planned_on: day });
  expect(goal_is_asleep.tasks).toEqual([{ id: clay.id, title: "Замісити глину", goal_id: goal.id, goal: "Гончарство" }]);
  expect(goal_is_asleep.tell_the_person).toContain("wake the goal");
  expect(call("add_tasks", { tasks: [{ title: "Купити глазур", estimate_min: 15, day: addDays(day, 1), section_id }] }).goal_is_asleep.tasks).toHaveLength(1);
  expect(call("add_tasks", { tasks: [{ title: "Купити пензлі", section_id }] }).goal_is_asleep).toBeUndefined();
  expect(call("update_task", { id: shelf.id, section_id }).goal_is_asleep.tasks).toMatchObject([{ id: shelf.id }]);
  expect(call("update_task", { id: shelf.id, title: "Прибрати поличку" }).goal_is_asleep).toBeUndefined();
  call("update_goal", { id: goal.id, state: "active" });
  expect(call("move_tasks", { moves: [{ id: clay.id, day: addDays(day, 1) }] }).goal_is_asleep).toBeUndefined();
});

test("«колись», якій дали ритм або строк, прокидається", () => {
  const today = see().day, { added: [song, trip] } = call("add_tasks", { tasks: [{ title: "Вивчити пісню", when: { someday: true } }, { title: "Замовити візитки", when: { someday: true } }] });
  call("update_task", { id: song.id, repeat: { times_a_week: 2 } });
  call("update_task", { id: trip.id, due: addDays(today, 9) });
  expect([world.cards[song.id]!.state, world.cards[trip.id]!.state]).toEqual(["open", "open"]);
});

test("зроблене з ритмом, про яке розповіли Claude, вертається свого дня", () => {
  const today = see().day, { added: [run] } = call("add_tasks", { tasks: [{ title: "Пробіжка", done: true, actual_min: 30, repeat: { every_days: 3 } }] });
  expect(run).toMatchObject({ done: true, comes_back_on: addDays(today, 2) });
  expect(call("list_tasks", { status: "sleeping" }).tasks).toMatchObject([{ title: "Пробіжка", due: addDays(today, 3), repeat: { every_days: 3 } }]);
});

test("ланцюжок вільних справ: кілька перших, пауза, строк від події, і відповідь каже, що відкрилось", () => {
  const today = see().day, show = addDays(today, 20);
  const { added: [paint, tape, wall, party, gift] } = call("add_tasks", { tasks: [
    { title: "Купити фарбу" }, { title: "Заклеїти плінтус" }, { title: "Пофарбувати стіну", when: { after_items: [1, 2] } },
    { title: "Новосілля", event: { day: show, time: "18:00" } }, { title: "Замовити торт", due_before: { item: 4, days: 3 } },
  ] });
  expect(wall.when).toEqual({ after_ids: [paint.id, tape.id], still_waits_for: ["Купити фарбу", "Заклеїти плінтус"], in_order: true });
  expect(gift.due).toBe(addDays(show, -3));
  const { added: [shelf] } = call("add_tasks", { tasks: [{ title: "Повісити полицю", when: { after_id: wall.id, days_after: 2 } }] });

  let done = call("set_task_status", { id: paint.id, status: "done" });
  expect(done.now_open).toBeUndefined();
  expect(done.next_still_waiting).toEqual([{ id: wall.id, title: "Пофарбувати стіну", waits_for: ["Заклеїти плінтус"] }]);
  done = call("set_task_status", { id: tape.id, status: "done" });
  expect(done.now_open).toEqual([{ id: wall.id, title: "Пофарбувати стіну" }]);
  done = call("set_task_status", { id: wall.id, status: "done" });
  expect(done.next_still_waiting).toEqual([{ id: shelf.id, title: "Повісити полицю", opens_on: addDays(today, 2) }]);
  expect(call("get_plan", {}).one_question).toBeUndefined();

  // Свято пересунули: строк торта пересунувся сам. Названий рукою строк цей зв'язок скасовує.
  call("update_task", { id: party.id, event: { day: addDays(show, 5), time: "18:00" } });
  const cake = () => call("update_task", { id: gift.id, energy: "light" }).task;
  expect(cake()).toMatchObject({ due: addDays(show, 2), due_before: { id: party.id, days: 3, title: "Новосілля" } });
  expect(call("update_task", { id: gift.id, due: addDays(today, 4) }).task.due_before).toBeUndefined();
  expect(call("update_task", { id: gift.id, due_before: { id: party.id, days: 1 } }).task.due).toBe(addDays(show, 4));
  expect(call("update_task", { id: gift.id, due_before: null }).task.due).toBeUndefined();
});

test("зв'язок, якого не може бути, пояснено, і нічого не змінено", () => {
  const { added: [a, b, trip] } = call("add_tasks", { tasks: [{ title: "Перша" }, { title: "Друга", when: { after_item: 1, in_order: true } }, { title: "Поїздка", event: { day: addDays(see().day, 9) } }] });
  const before = world;
  for (const [args, why] of [
    [{ id: a.id, when: { after_ids: [b.id] } }, "itself comes after this one"], [{ id: a.id, when: { after_id: a.id } }, "itself comes after"], [{ id: a.id, when: { after_ids: ["немає"] } }, "missing"],
    [{ id: a.id, when: { important: true, days_after: 3 } }, "go with after_id"], [{ id: trip.id, when: { after_ids: [a.id] } }, "waits for nothing"], [{ id: trip.id, due_before: { id: a.id, days: 1 } }, "ordinary task"],
    [{ id: a.id, due_before: { id: b.id, days: 1 } }, "with a date ahead"], [{ id: a.id, due: addDays(see().day, 3), due_before: { id: trip.id, days: 1 } }, "choose due"],
  ] as const) expect(call("update_task", args), why).toContain(why);
  expect(call("add_tasks", { tasks: [{ title: "x", due_before: { days: 1 } }] })).toContain("id or item");
  expect(call("add_tasks", { tasks: [{ title: "x", due_before: { item: 7, days: 1 } }] })).toContain("no task 7");
  expect(call("add_tasks", { tasks: [{ title: "x", due_before: { item: 1, days: 1 } }] })).toContain("another open task");
  expect(world).toBe(before);
  expect(call("update_task", { id: a.id, energy: "light" }).task.unlocks).toEqual([{ id: b.id, title: "Друга" }]);
});
