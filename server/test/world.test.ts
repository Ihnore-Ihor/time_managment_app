/** Правила гри поверх синхронізації: два пристрої однієї людини, справжній сервер. */
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addDays, finish, look, newCard, newGoal, openDay, reopen, resumeTrips, setEvent, start, takeOff, type Change, type Now } from "../../packages/rules/src/index.ts";
import { Account, HttpTransport, MemoryStorage, SyncEngine, newId } from "../../packages/sync/src/index.ts";
import { WorldStore, worldToText } from "../../packages/sync/src/world.ts";
import { OWNER_CODE, TestServer } from "./harness.ts";

let server: TestServer;
type Device = Awaited<ReturnType<typeof device>>;

async function device() {
  const world = await WorldStore.open({ storage: new MemoryStorage() });
  const fetcher = ((path: string, { signal: _s, credentials: _c, cache: _h, ...init }: RequestInit) => server.fetch(path, init)) as typeof fetch;
  const http = new HttpTransport({ fetch: fetcher });
  const engine = new SyncEngine(world.store, http);
  const account = new Account(world.store, http, engine);
  return { world, account, sync: () => engine.sync(), now: (): Now => ({ at: world.store.now(), zone: "Europe/Kyiv" }) };
}

let boss: Device;
let mac: Device;
let phone: Device;
beforeAll(async () => {
  server = await TestServer.start();
  boss = await device();
  await boss.account.join({ code: OWNER_CODE, name: "Власник", deviceName: "Mac" });
  await boss.sync();
});
afterAll(() => server.stop());
beforeEach(async () => {
  mac = await device();
  phone = await device();
  const { code } = await boss.account.createInvite();
  await mac.account.join({ code, name: "Друг", deviceName: "Mac" });
  const link = await mac.account.createLinkCode();
  await phone.account.link({ code: link.code, deviceName: "iPhone" });
});

async function meet() {
  for (const each of [mac, phone, mac, phone]) await each.sync();
  expect(JSON.parse(JSON.stringify(phone.world.world()))).toEqual(JSON.parse(JSON.stringify(mac.world.world())));
}

const card = (on: Device, id: string, title: string, set = {}): Change => newCard(on.world.world(), on.now(), id, title, set);
const pause = () => new Promise((resolve) => setTimeout(resolve, 5));

test("ціла картка й ціль доходять без утрат", async () => {
  await mac.world.apply([
    newGoal(mac.now(), "g", "Вивчити шведську", { why: "Переїзд" }),
    card(mac, "a", "Алфавіт", { estimateMin: 45, checks: [{ id: "x", title: "Å", done: false }, { id: "y", title: "Ä", done: true }] }),
  ]);
  const before = mac.world.world();
  await meet();
  expect(phone.world.world().cards["a"]).toEqual(before.cards["a"]);
  expect(phone.world.world().goals["g"]).toEqual(before.goals["g"]);
  expect(mac.world.world().goals).toBe(before.goals);
});

test("підпункти, позначені на різних пристроях, не затирають одне одного", async () => {
  const checks = ["x", "y", "z"].map((id) => ({ id, title: id, done: false }));
  await mac.world.apply([card(mac, "a", "Сумка", { checks })]);
  await meet();
  const tick = (on: Device, id: string): Change[] => [
    { table: "cards", id: "a", set: { checks: on.world.world().cards["a"]!.checks.map((check) => (check.id === id ? { ...check, done: true } : check)) } },
  ];
  await mac.world.apply(tick(mac, "x"));
  await phone.world.apply(tick(phone, "z"));
  await meet();
  expect(mac.world.world().cards["a"]!.checks.map((check) => check.done)).toEqual([true, false, true]);
  await phone.world.apply([{ table: "cards", id: "a", set: { checks: [checks[2]!, checks[0]!] } }]);
  await meet();
  expect(mac.world.world().cards["a"]!.checks.map((check) => check.id)).toEqual(["z", "x"]);
});

test("ту саму повторювану справу закрито на обох: наступна одна", async () => {
  await mac.world.apply([card(mac, "a", "Полити квіти", { repeat: { everyDays: 3, from: "done" } })]);
  await meet();
  for (const each of [mac, phone]) {
    await each.world.apply(finish(look(each.world.world(), each.now()), "a", { min: 10 })!.changes);
    await pause();
  }
  await meet();
  const cards = Object.values(mac.world.world().cards);
  expect(cards.filter((entry) => entry.state === "done")).toHaveLength(1);
  expect(cards.filter((entry) => entry.state === "sleeping")).toHaveLength(1);
});

test("ритм закрито на обох, а наступний раз уже змінено: зміни людини лишаються", async () => {
  await mac.world.apply([card(mac, "a", "Полити квіти", { repeat: { everyDays: 3, from: "done" }, estimateMin: 10, checks: [{ id: "x", title: "Кухня", done: false }] })]);
  await meet();
  const done = async (on: Device) => { await on.world.apply(finish(look(on.world.world(), on.now()), "a", { min: 10 })!.changes); await pause(); };
  await done(mac);
  const next = Object.values(mac.world.world().cards).find((entry) => entry.state === "sleeping")!.id;
  await mac.world.apply([{ table: "cards", id: next, set: { title: "Полити квіти й пересадити фікус", estimateMin: 40, checks: [{ id: "x", title: "Кухня", done: false }, { id: "y", title: "Балкон", done: false }] } }]);
  await pause();
  await done(phone);
  await meet();
  expect(phone.world.world().cards[next]).toMatchObject({ title: "Полити квіти й пересадити фікус", estimateMin: 40, state: "sleeping", checks: [{ title: "Кухня" }, { title: "Балкон" }] });
  // «Повернути» й закрити ще раз на тому самому пристрої: наступний раз знову на місці.
  const view = look(phone.world.world(), phone.now());
  await phone.world.apply(reopen(view, "a"));
  expect(phone.world.world().cards[next]!.state).toBe("released");
  await done(phone);
  await meet();
  expect(mac.world.world().cards[next]!.state).toBe("sleeping");
});

test("ранкове прибирання на пристрої, що ще не бачив змін, не перекриває зробленого людиною на іншому", async () => {
  const see = (on: Device, days = 0) => look(on.world.world(), { ...on.now(), at: on.now().at + days * 86_400_000 }), today = see(mac).day;
  const at = (days: number) => ({ day: addDays(today, days), min: 840, roadMin: 0 });
  await mac.world.apply([card(mac, "a", "Урок", { repeat: { everyDays: 7, from: "calendar" }, at: at(1) }), card(mac, "b", "Зустріч", { at: at(2) })]);
  await meet();
  // На Mac урок перенесли на день, а зустріч зняли з аркуша.
  await mac.world.apply(setEvent(see(mac), "a", at(2)));
  await mac.world.apply(openDay(see(mac, 2)), { byItself: true });
  await mac.world.apply(takeOff(see(mac, 2), "b", "back"));
  await mac.sync();
  await pause();
  await phone.world.apply(openDay(see(phone, 2)), { byItself: true });
  expect(phone.world.world().cards["a"]!.at!.day).toBe(addDays(today, 8));
  await meet();
  const { cards, placements } = phone.world.world();
  expect(cards["a"]!.at!.day).toBe(addDays(today, 2));
  expect(placements[`b@${addDays(today, 2)}`]!.offAt).not.toBeNull();
});

test("поїздку продовжено на Mac, а телефон закрив її за старим кінцем: після зустрічі вона триває", async () => {
  const see = (on: Device, days = 0) => look(on.world.world(), { ...on.now(), at: on.now().at + days * 86_400_000 }), today = see(mac).day;
  const until = (days: number) => ({ day: today, min: 540, roadMin: 0, noHour: true, to: addDays(today, days) });
  await mac.world.apply([card(mac, "t", "Конференція", { at: until(1) })]);
  await meet();
  await mac.world.apply(setEvent(see(mac), "t", until(3)));
  await mac.sync();
  await phone.world.apply(openDay(see(phone, 2)), { byItself: true });
  expect(phone.world.world().cards["t"]!.state).toBe("done");
  await meet();
  for (const each of [phone, mac]) await each.world.apply(resumeTrips(each.world.world(), see(each, 2).day, each.now().zone), { byItself: true });
  await meet();
  for (const each of [phone, mac]) expect(each.world.world().cards["t"]).toMatchObject({ state: "open", doneDay: null, at: until(3) });
});

test("ту саму картку покладено на день із двох пристроїв: місце одне, відрізки обидва", async () => {
  await mac.world.apply([card(mac, "a", "Звіт", { estimateMin: 30 })]);
  await meet();
  for (const each of [mac, phone]) {
    const started = start(look(each.world.world(), each.now()), "a", newId);
    if (!started.ok) throw new Error(started.why);
    await each.world.apply(started.changes);
    await pause();
  }
  await meet();
  expect(Object.keys(mac.world.world().placements)).toHaveLength(1);
  expect(Object.keys(mac.world.world().sessions)).toHaveLength(2);
});

test("дві версії довгого тексту: людина обирає", async () => {
  await mac.world.apply([newGoal(mac.now(), "g", "Ціль", { why: "початок" })]);
  await meet();
  await mac.world.apply([{ table: "goals", id: "g", set: { why: "думка з Mac" } }]);
  await pause();
  await phone.world.apply([{ table: "goals", id: "g", set: { why: "думка з iPhone" } }]);
  await meet();
  const [conflict] = mac.world.conflicts();
  expect(conflict).toMatchObject({ value: "думка з Mac", of: { coll: "goals", id: "g", field: "why" } });
  await phone.world.resolveConflict(conflict!.id, "saved");
  await meet();
  expect(mac.world.world().goals["g"]!.why).toBe("думка з Mac");
  expect(mac.world.conflicts()).toEqual([]);
});

test("старий запис без нових полів дістає типові, а уламок не показується", async () => {
  await mac.world.store.mutate((tx) => {
    tx.create("cards", { title: "Зі старої версії" }, "old");
    tx.create("cards", { estimateMin: 5 }, "fragment");
  });
  const { cards } = mac.world.world();
  expect(Object.keys(cards)).toEqual(["old"]);
  expect(cards["old"]).toMatchObject({ state: "open", checks: [], pull: 0, directionId: null });
  await mac.world.purge("cards", "old");
  expect(mac.world.world().cards).toEqual({});
});

test("список текстом", async () => {
  await mac.world.apply([
    newGoal(mac.now(), "g", "Ремонт"),
    { table: "directions", id: "d", set: { id: "d", goalId: "g", title: "Кухня" } },
    card(mac, "a", "# Купити\nфарбу", { directionId: "d", estimateMin: 40, checks: [{ id: "x", title: "біла", done: true }] }),
    card(mac, "b", "Подзвонити", { state: "waiting" }),
    card(mac, "e", "Екзамен", { at: { day: "2027-01-28", min: 720, roadMin: 0, noHour: true } }),
    card(mac, "f", "Поїздка", { state: "waiting", when: { from: "2027-02-01", to: "2027-02-28", id: "e", what: null, day: null, ask: null, times: 0, told: null, not: [] } }),
    card(mac, "h", "Укулеле", { state: "sleeping" }),
    card(mac, "i", "Повісити полицю", { when: { from: null, to: null, id: "a", also: ["b"], gap: 2, chain: true, what: null, day: null, ask: null, times: 0, told: null, not: [] } }),
  ]);
  expect(worldToText(mac.world.world())).toBe(
    "# Мої справи\n\n## Ремонт\n\n### Кухня\n\n- [ ] # Купити фарбу (40 хв)\n  - [x] біла\n\n## Вільні справи\n\n- [ ] Подзвонити (чекає)\n- [ ] Екзамен (2027-01-28)\n- [ ] Поїздка (приблизно 2027-02-01 – 2027-02-28, чекає на: Екзамен, чекає)\n- [ ] Укулеле (колись)\n- [ ] Повісити полицю (чекає на: # Купити фарбу, Подзвонити, ще 2 дні після)\n",
  );
});

test("ланцюжок змінили на двох пристроях: перемагає пізніший цілком, а не мішанина з обох", async () => {
  const when = { from: null, to: null, id: "a", also: [] as string[], gap: 0, chain: true, what: null, day: null, ask: null, times: 0, told: null, not: [] };
  await mac.world.apply([card(mac, "a", "Перша"), card(mac, "b", "Друга"), card(mac, "c", "Третя", { when })]);
  await meet();
  await mac.world.apply([{ table: "cards", id: "c", set: { when: { ...when, also: ["b"] } } }]);
  await pause();
  await phone.world.apply([{ table: "cards", id: "c", set: { when: { ...when, id: "b", gap: 3 } } }, { table: "cards", id: "a", set: { state: "done" } }]);
  await meet();
  for (const device of [mac, phone]) expect(device.world.world().cards["c"]!.when).toEqual({ ...when, id: "b", gap: 3 });
});
