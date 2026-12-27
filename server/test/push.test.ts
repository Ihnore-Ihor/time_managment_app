/** Сповіщення: справжній сервер і будильник, а замість служб Google й Apple скринька, яку відкриває стороння бібліотека. */
import { createECDH, createPublicKey, randomBytes, verify, type ECDH } from "node:crypto";
import { createRequire } from "node:module";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { finish, look, newCard, newDirection, newGoal, openDay, setBell, setEvent, start, type Card, type Change, type Clock } from "../../packages/rules/src/index.ts";
import { Account, HttpTransport, MemoryStorage, SyncEngine, newId } from "../../packages/sync/src/index.ts";
import { WorldStore } from "../../packages/sync/src/world.ts";
import { OWNER_CODE, TestServer } from "./harness.ts";

const ece = createRequire(import.meta.url)("http_ece") as { decrypt(body: Buffer, how: { version: string; privateKey: ECDH; authSecret: string }): Buffer };
const ZONE = "Europe/Kyiv", MIN = 60_000, HOUR = 60 * MIN;
/** Понеділок, дев'ята ранку в Києві. */
const MONDAY = Date.parse("2026-12-28T09:00:00+02:00");
const day = (n: number) => `2026-12-${28 + n}`;

let server: TestServer;
let clock = MONDAY;
const at = async (ms: number) => { clock = ms; await server.shift(ms - Date.now()); };

async function device() {
  const world = await WorldStore.open({ storage: new MemoryStorage(), wall: () => clock });
  const fetcher = ((path: string, { signal: _s, credentials: _c, cache: _h, ...init }: RequestInit) => server.fetch(path, init)) as typeof fetch;
  const http = new HttpTransport({ fetch: fetcher });
  const engine = new SyncEngine(world.store, http);
  const account = new Account(world.store, http, engine);
  // Те, що робить браузер, коли людина дозволяє сповіщення.
  const keys = createECDH("prime256v1"), auth = randomBytes(16).toString("base64url");
  const p256dh = keys.generateKeys().toString("base64url"), endpoint = `https://fcm.googleapis.com/fcm/send/${newId()}`;
  const view = () => look(world.world(), { at: clock, zone: ZONE });
  const act = async (changes: readonly Change[]) => { await world.apply(changes); await engine.sync(); };
  return {
    world, account, endpoint, keys, auth, p256dh, view, act, sync: () => engine.sync(),
    listen: (set: object = {}) => account.setPush({ endpoint, p256dh, auth, language: "uk", names: true, zone: ZONE, ...set }),
    add: async (title: string, set: Partial<Card> = {}, when?: Clock) => {
      const id = newId();
      await world.apply([newCard(world.world(), { at: clock, zone: ZONE }, id, title, set)]);
      await act(when ? setEvent(view(), id, { ...when, roadMin: 0 }) : []);
      return id;
    },
  };
}
type Device = Awaited<ReturnType<typeof device>>;

interface Letter { url: string; headers: Record<string, string>; body: string }
/** Забрати скриньку. answer: чим служба відповідатиме далі, 0 означає обрив. */
const box = async (answer = 201) => (await (await server.fetch(`/test/pushes?answer=${answer}`)).json()) as Letter[];
const ring = async (who: Device) => (await (await server.fetch(`/test/alarm?person=${who.account.info()!.person}`)).json()) as { was: number | null; next: number | null };
const read = (letter: Letter, by: Device) => JSON.parse(ece.decrypt(Buffer.from(letter.body, "base64"), { version: "aes128gcm", privateKey: by.keys, authSecret: by.auth }).toString()) as {
  web_push: number; id: string; notification: { title: string; body: string; navigate: string; lang: string; tag: string };
};
/** Що дістав саме цей пристрій. */
const got = (letters: Letter[], who: Device) => letters.filter((each) => each.url === who.endpoint).map((each) => { const { title, body } = read(each, who).notification; return `${title} | ${body}`; });

let boss: Device, mac: Device, phone: Device;
beforeAll(async () => {
  server = await TestServer.start();
  await at(MONDAY);
  boss = await device();
  await boss.account.join({ code: OWNER_CODE, name: "Власник", deviceName: "Mac" });
});
afterAll(() => server.stop());
beforeEach(async () => {
  await at(MONDAY);
  mac = await device();
  phone = await device();
  const { code } = await boss.account.createInvite();
  await mac.account.join({ code, name: "Друг", deviceName: "Mac" });
  await phone.account.link({ code: (await mac.account.createLinkCode()).code, deviceName: "iPhone" });
  await mac.act([{ table: "me", id: "me", set: { free: [345, 345, 345, 345, 345, 0, 0], zone: ZONE } }]);
  await mac.act(openDay(mac.view()));
  await box();
});

test("подія дзвонить на всі пристрої, що просили, і саме вчасно", async () => {
  await mac.listen();
  await phone.listen({ language: "en" });
  await mac.add("Лікар", { firstStep: "Узяти картку" }, { day: day(0), min: 14 * 60 });
  const soon = await ring(mac);
  expect(soon.was! - clock, "після змін сервер перераховує все менш ніж за пів хвилини").toBeLessThan(30_000);
  expect(await box()).toEqual([]);
  expect(Math.abs(soon.next! - (MONDAY + 4.75 * HOUR)), "наступний раз рівно за 15 хвилин до події").toBeLessThan(2000);

  await at(MONDAY + 4.75 * HOUR + 1000);
  await ring(mac);
  const letters = await box();
  expect(got(letters, mac)).toEqual(["Лікар, о 14:00 | За 15 хв. Узяти картку"]);
  expect(got(letters, phone)).toEqual(["Лікар, at 14:00 | In 15 min. Узяти картку"]);
  const mail = read(letters.find((each) => each.url === mac.endpoint)!, mac);
  expect(mail.web_push).toBe(8030);
  expect(mail.notification.navigate).toBe(`${server.base}/#remind=${encodeURIComponent(mail.id)}`);
  expect(letters[0]!.headers).toMatchObject({ urgency: "high", "content-encoding": "aes128gcm" });
  expect(Number(letters[0]!.headers["ttl"]), "після початку події сповіщення вже не потрібне").toBeLessThanOrEqual(20 * 60);

  await ring(mac);
  expect(await box(), "удруге те саме не звучить").toEqual([]);
});

test("підпис сервера справжній, а в конверті немає нічого відкритого", async () => {
  await mac.listen();
  await mac.add("Таємна зустріч", {}, { day: day(0), min: 9 * 60 + 20 });
  await at(MONDAY + 6 * MIN);
  await ring(mac);
  const [letter] = await box();
  const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(letter!.headers["authorization"]!)!;
  const [head, claims, sign] = token!.split(".") as [string, string, string];
  const raw = Buffer.from(key!, "base64url");
  const jwk = { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") };
  expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sign, "base64url"))).toBe(true);
  expect(key).toBe(await mac.account.pushKey());
  const said = JSON.parse(Buffer.from(claims, "base64url").toString()) as { aud: string; sub: string; exp: number };
  expect(said).toMatchObject({ aud: "https://fcm.googleapis.com", sub: server.base });
  expect(said.exp * 1000 - clock).toBeLessThan(24 * HOUR);
  expect(Buffer.from(letter!.body, "base64").toString("utf8")).not.toContain("Таємна");
});

test("зроблене, пересунуте чи розпочате на одному пристрої на іншому вже не дзвонить", async () => {
  await phone.listen();
  const done = await mac.add("Зроблене", {}, { day: day(0), min: 600 });
  const moved = await mac.add("Пересунуте", {}, { day: day(0), min: 600 });
  const begun = await mac.add("Розпочате", {}, { day: day(0), min: 600 });
  await at(MONDAY + 30 * MIN);
  await mac.act(finish(mac.view(), done)!.changes);
  await mac.act(setEvent(mac.view(), moved, { day: day(1), min: 600, roadMin: 0 }));
  const go = start(mac.view(), begun, newId);
  await mac.act(go.ok ? go.changes : []);
  await at(MONDAY + 46 * MIN);
  await ring(mac);
  expect(got(await box(), phone)).toEqual([]);
});

test("відкладене на телефоні дзвонить усюди, а після відповіді мовчить", async () => {
  await mac.listen();
  const id = await phone.add("Випити ліки");
  await phone.act(setBell(phone.view(), id, { day: day(0), min: 22 * 60 }));
  await at(MONDAY + 13 * HOUR + 1000);
  await ring(mac);
  expect(got(await box(), mac), "своє нагадування звучить і в тиші").toEqual(["Випити ліки | Твоє нагадування"]);
  await phone.act(setBell(phone.view(), id, null));
  await ring(mac);
  expect(await box()).toEqual([]);
});

test("ранковий список: раз на день і лише якщо програму ще не відкривали", async () => {
  await mac.listen();
  await mac.add("Потяг", {}, { day: day(1), min: 20 * 60 });
  await mac.add("Звіт", { due: day(2), estimateMin: 60 });
  await at(MONDAY + 24 * HOUR + 1000);
  await ring(mac);
  expect(got(await box(), mac)).toEqual(["На сьогодні | 20:00 Потяг\nСтрок завтра: Звіт"]);
  await at(MONDAY + 25 * HOUR);
  await ring(mac);
  expect(await box()).toEqual([]);

  await at(MONDAY + 47 * HOUR); // о восьмій відкрили на телефоні
  await phone.sync();
  await phone.act(openDay(phone.view()));
  await at(MONDAY + 48 * HOUR + 1000);
  await ring(mac);
  expect(await box(), "усе це людина вже бачила на аркуші").toEqual([]);
});

test("завтрашній строк дзвонить і тоді, коли о восьмій програму вже відкрили; подія завершеної цілі теж", async () => {
  await mac.listen();
  await mac.add("Звіт", { due: day(2), estimateMin: 60 });
  const goal = newId(), dir = newId(), now = { at: clock, zone: ZONE };
  await mac.act([newGoal(now, goal, "Курс"), newDirection(now, dir, goal, "Іспити")]);
  await mac.add("Випускний", { directionId: dir, remind: [24 * 60] }, { day: day(2), min: 18 * 60 });
  await mac.act([{ table: "goals", id: goal, set: { state: "done" } }]);
  await at(MONDAY + 23 * HOUR);
  await phone.sync();
  await phone.act(openDay(phone.view()));
  expect((await ring(mac)).next, "наступний погляд рівно о дев'ятій").toBe(MONDAY + 24 * HOUR);
  expect(await box()).toEqual([]);
  await at(MONDAY + 24 * HOUR + 1000);
  await ring(mac);
  expect(got(await box(), mac).sort()).toEqual(["Випускний | Завтра о 18:00", "На сьогодні | Строк завтра: Звіт"]);
  await ring(mac);
  expect(await box(), "двічі не звучить").toEqual([]);
  await at(MONDAY + 48 * HOUR + 8 * HOUR + 45 * MIN + 1000);
  await ring(mac);
  expect(got(await box(), mac), "«за день» не скасовує звичного «за 15 хв»").toEqual(["Випускний, о 18:00 | За 15 хв"]);
});

test("без назв: на замкненому екрані нема чого читати", async () => {
  await mac.listen({ names: false });
  await mac.add("Психотерапевтка", { firstStep: "Згадати сон" }, { day: day(0), min: 9 * 60 + 20 });
  await mac.add("Аналізи", { due: day(1) });
  await at(MONDAY + 6 * MIN);
  await ring(mac);
  await at(MONDAY + 24 * HOUR + 1000);
  await ring(mac);
  const said = got(await box(), mac);
  expect(said).toHaveLength(2);
  expect(said.join()).not.toMatch(/Психо|сон|Аналізи/);
  expect(said[0]).toBe("Подія о 09:20 | За 14 хв");
});

test("служба лежить: дзвонимо ще раз; підписки немає: забуваємо", async () => {
  await mac.listen();
  await mac.add("Лікар", {}, { day: day(0), min: 600 });
  await at(MONDAY + 45 * MIN + 1000);
  for (const trouble of [503, 0]) {
    await box(trouble);
    const { next } = await ring(mac);
    expect(next! - clock, "наступна спроба за хвилину").toBeLessThan(62_000);
  }
  await box(201);
  await ring(mac);
  expect(got(await box(410), mac)).toHaveLength(1);

  const id = await mac.add("Ще одне");
  await mac.act(setBell(mac.view(), id, { day: day(0), min: 9 * 60 + 50 }));
  await at(MONDAY + 51 * MIN);
  expect((await ring(mac)).next, "дзвонити більше нікуди, будильник спить").toBeNull();
  expect(await box()).toHaveLength(1);
  expect((await server.dump(mac.account.info()!.person))["pushes"]).toEqual([]);
});

test("відключений пристрій і призупинена людина мовчать", async () => {
  await mac.listen();
  await phone.listen();
  await mac.add("Лікар", {}, { day: day(0), min: 600 });
  await mac.account.revokeDevice(phone.account.info()!.device, true);
  await boss.account.setBlocked(mac.account.info()!.person, true);
  await at(MONDAY + 46 * MIN);
  await ring(mac);
  expect(await box()).toEqual([]);
  await boss.account.setBlocked(mac.account.info()!.person, false);
  const back = await ring(mac);
  expect(back.was, "повернули доступ, і будильник знову заведено").not.toBeNull();
  const letters = await box();
  expect(got(letters, mac)).toHaveLength(1);
  expect(got(letters, phone)).toHaveLength(0);
});

test("чужі події чужими й лишаються, а після виходу нічого не дзвонить", async () => {
  await boss.listen();
  await mac.listen();
  await mac.add("Лікар друга", {}, { day: day(0), min: 600 });
  await at(MONDAY + 46 * MIN);
  await ring(boss);
  expect(await box()).toEqual([]);
  await mac.account.dropPush();
  expect((await ring(mac)).next).toBeNull();
  expect(await box()).toEqual([]);
});

test("адреса й ключі: лише відомі служби", async () => {
  const hop = (set: object) => mac.listen(set).then(() => "ok", (error: { code: string }) => error.code);
  for (const endpoint of [
    "http://fcm.googleapis.com/x", "https://example.com/x", "https://fcm.googleapis.com.evil.com/x", "https://evil.com/?fcm.googleapis.com", "https://user@fcm.googleapis.com/x",
    "https://127.0.0.1/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com/x", "файл", 5, null,
  ]) expect(await hop({ endpoint }), String(endpoint)).toBe("bad-request");
  for (const endpoint of ["https://web.push.apple.com/QHs", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(await hop({ endpoint }), endpoint).toBe("ok");
  expect(await hop({ p256dh: "коротко" })).toBe("bad-request");
  expect(await hop({ auth: mac.p256dh })).toBe("bad-request");
  expect(await hop({ zone: "Mars/Base" })).toBe("bad-request");
  expect(await hop({ language: "de" })).toBe("bad-request");
});

test("пробне приходить одразу й лише туди, звідки просили", async () => {
  await mac.listen();
  await phone.listen({ language: "en" });
  await phone.account.testPush();
  const letters = await box(410);
  expect(got(letters, phone)).toEqual(["Notifications work | This is how reminders will look on this device"]);
  expect(got(letters, mac)).toEqual([]);
  await expect(phone.account.testPush()).rejects.toMatchObject({ code: "push-failed" });
});
