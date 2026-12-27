import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { ServerError } from "../../packages/sync/src/index.ts";
import { sha256Text } from "../../packages/sync/src/bytes.ts";
import { packStamp } from "../../packages/sync/src/stamp.ts";
import { OWNER_CODE, TestServer, friend, makeClient, owner, second, settle, type Client } from "./harness.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
let server: TestServer;
let host: Client;

beforeAll(async () => {
  server = await TestServer.start();
  host = await owner(server);
});
afterAll(() => server.stop());

const code = (error: unknown) => (error instanceof ServerError ? error.code : String(error));
const refusal = (promise: Promise<unknown>) => promise.then(() => "ok", code);

interface Saved {
  credentials: { person: string; device: string; secret: string };
}
const keyOf = (client: Client) => client.store.getMeta<Saved>("account")!.credentials;

function syncAs(bearer: string, body: unknown = { v: 1, clock: Date.now(), cursor: 0, ops: [] }) {
  return server.fetch("/api/sync", {
    method: "POST",
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
const errorOf = async (response: Response) => ((await response.json()) as { error?: { code: string } }).error?.code;

describe("запрошення", () => {
  test("спрацьовує один раз", async () => {
    const { code: invite } = await host.account.createInvite("Оля");
    const first = await makeClient(server, { ip: "10.1.0.1" });
    const words = await first.account.join({ code: invite.toLowerCase(), name: "Оля", deviceName: "iPad" });
    expect(words).toHaveLength(12);
    const thief = await makeClient(server, { ip: "10.1.0.2" });
    expect(await refusal(thief.account.join({ code: invite, name: "Хтось", deviceName: "?" }))).toBe("used-code");
    expect(thief.account.info()).toBeNull();
    const list = await host.account.invites();
    expect(list.find((entry) => entry.note === "Оля")!.usedBy).toBe("Оля");
  });

  test("діє сім днів", async () => {
    const { code: invite, expires } = await host.account.createInvite();
    expect(expires - Date.now()).toBeGreaterThan(7 * DAY - MINUTE);
    const late = await makeClient(server, { ip: "10.1.0.3" });
    try {
      await server.shift(7 * DAY + MINUTE);
      expect(await refusal(late.account.join({ code: invite, name: "Пізно", deviceName: "?" }))).toBe("expired-code");
      await server.shift(7 * DAY - MINUTE);
      expect(await refusal(late.account.join({ code: invite, name: "Встиг", deviceName: "?" }))).toBe("ok");
    } finally {
      await server.shift(0);
    }
  });

  test("можна скасувати, а друзі запрошувати не можуть", async () => {
    const { id, code: invite } = await host.account.createInvite();
    await host.account.cancelInvite(id);
    const late = await makeClient(server, { ip: "10.1.0.4" });
    expect(await refusal(late.account.join({ code: invite, name: "Ні", deviceName: "?" }))).toBe("bad-code");
    const pal = await friend(server, host, { ip: "10.1.0.5" });
    expect(await refusal(pal.account.createInvite())).toBe("forbidden");
    expect(await refusal(pal.account.people())).toBe("forbidden");
    expect(await refusal(pal.account.setBlocked(host.account.info()!.person, true))).toBe("forbidden");
  });

  test("обрив після прийому коду його не спалює", async () => {
    const { code: invite } = await host.account.createInvite();
    const unlucky = await makeClient(server, { ip: "10.1.0.6" });
    unlucky.mishaps.push("lost-response");
    await expect(unlucky.account.join({ code: invite, name: "Обрив", deviceName: "iPhone" })).rejects.toThrow("network");
    const words = await unlucky.account.join({ code: invite, name: "Обрив", deviceName: "iPhone" });
    await unlucky.store.mutate((tx) => tx.create("cards", { title: "Працює" }));
    await unlucky.sync();
    expect(unlucky.engine.status()).toMatchObject({ phase: "idle", unsent: 0 });
    // Слова, показані після повтору, справді відчиняють цей самий запис.
    const back = await makeClient(server, { ip: "10.1.0.6" });
    await back.account.recover({ words: words.join(" "), deviceName: "Новий" });
    await back.sync();
    expect(back.titles()).toEqual(["Працює"]);
    expect((await host.account.people()).filter((person) => person.name === "Обрив")).toHaveLength(1);
  });

  test("власницький код діє, лише доки власника немає", async () => {
    const other = await makeClient(server, { ip: "10.1.0.7" });
    expect(await refusal(other.account.join({ code: OWNER_CODE, name: "Самозванець", deviceName: "?" }))).toBe("used-code");
  });

  test("без налаштованого коду власником не стане ніхто", async () => {
    const bare = await TestServer.start({ ownerCode: null });
    try {
      const anyone = await makeClient(bare);
      expect(await anyone.account.server()).toEqual({ ok: true, ready: false, owner: false });
      expect(await refusal(anyone.account.join({ code: OWNER_CODE, name: "Перший", deviceName: "?" }))).toBe("bad-code");
    } finally {
      await bare.stop();
    }
  });
});

describe("ізоляція", () => {
  test("двоє людей не бачать даних одне одного", async () => {
    const pal = await friend(server, host, { ip: "10.2.0.1" });
    await host.store.mutate((tx) => tx.create("cards", { title: "Таємниця власника" }, "same-id"));
    await pal.store.mutate((tx) => tx.create("cards", { title: "Таємниця друга" }, "same-id"));
    await settle(host, pal);
    expect(host.store.get("cards", "same-id")?.title).toBe("Таємниця власника");
    expect(pal.store.get("cards", "same-id")?.title).toBe("Таємниця друга");
    expect(JSON.stringify(await server.dump(keyOf(pal).person))).not.toContain("власника");
  });

  test("підроблені ключі не відчиняють нічого", async () => {
    const pal = await friend(server, host, { ip: "10.2.0.2" });
    const mine = keyOf(pal);
    const theirs = keyOf(host);
    const forged = {
      "мій ключ у чужій базі": `${theirs.person}.${mine.device}.${mine.secret}`,
      "чужий пристрій, мій секрет": `${theirs.person}.${theirs.device}.${mine.secret}`,
      "чужий пристрій у моїй базі": `${mine.person}.${theirs.device}.${theirs.secret}`,
      "вигадана база": `${"ab".repeat(32)}.${mine.device}.${mine.secret}`,
      "база з одним зміненим знаком": `${theirs.person.replace(/.$/, (last) => (last === "0" ? "1" : "0"))}.${theirs.device}.${theirs.secret}`,
      "відбиток замість секрету": `${theirs.person}.${theirs.device}.${await sha256Text(theirs.secret)}`,
      порожньо: "",
      сміття: "' OR 1=1 --",
    };
    for (const [what, bearer] of Object.entries(forged)) {
      const response = await syncAs(encodeURI(bearer));
      expect(response.status, what).toBe(401);
      expect(await response.text(), what).not.toContain("changes");
    }
    expect((await syncAs(`${mine.person}.${mine.device}.${mine.secret}`)).status).toBe(200);
    // Спроба вказати чужу людину всередині запиту: такого поля просто не існує.
    const sneaky = await syncAs(`${mine.person}.${mine.device}.${mine.secret}`, {
      v: 1, clock: Date.now(), cursor: 0, ops: [], person: theirs.person,
    });
    expect(await sneaky.text()).not.toContain("власника");
  });

  test("чужий пристрій не можна ні побачити, ні відключити", async () => {
    const pal = await friend(server, host, { ip: "10.2.0.3" });
    expect((await pal.account.devices()).map((device) => device.id)).toEqual([keyOf(pal).device]);
    expect(await refusal(pal.account.revokeDevice(keyOf(host).device))).toBe("not-found");
    await host.sync();
    expect(host.engine.status().phase).toBe("idle");
  });

  test("на сервері немає ні кодів, ні слів, ні ключів, лише відбитки", async () => {
    const { code: invite } = await host.account.createInvite("секрети");
    const pal = await makeClient(server, { ip: "10.2.0.4" });
    const words = await pal.account.join({ code: invite, name: "Секрети", deviceName: "iPhone" });
    const { code: linkCode } = await pal.account.createLinkCode();
    const everything = JSON.stringify([await server.dump(), await server.dump(keyOf(pal).person)]);
    expect(everything).toContain("Секрети");
    for (const secret of [invite, linkCode, keyOf(pal).secret, OWNER_CODE.replaceAll("-", ""), words[0]!, words.join(" ")]) {
      expect(everything).not.toContain(secret);
    }
    expect(everything).not.toContain("10.2.0.4");
  });
});

describe("пристрої", () => {
  test("код другого пристрою: один раз, десять хвилин", async () => {
    const pal = await friend(server, host, { ip: "10.3.0.1" });
    const { code: link } = await pal.account.createLinkCode();
    expect(link).toMatch(/^[0-9A-Z]{8}$/);
    const phone = await makeClient(server, { ip: "10.3.0.2" });
    phone.mishaps.push("lost-response");
    await expect(phone.account.link({ code: link, deviceName: "iPhone" })).rejects.toThrow("network");
    await phone.account.link({ code: link, deviceName: "iPhone" });
    const other = await makeClient(server, { ip: "10.3.0.3" });
    expect(await refusal(other.account.link({ code: link, deviceName: "?" }))).toBe("used-code");
    expect((await pal.account.devices()).map((device) => device.name).sort()).toEqual(["Windows", "iPhone"]);

    const { code: slow } = await pal.account.createLinkCode();
    try {
      await server.shift(11 * MINUTE);
      expect(await refusal(other.account.link({ code: slow, deviceName: "?" }))).toBe("expired-code");
    } finally {
      await server.shift(0);
    }
    const { code: old } = await pal.account.createLinkCode();
    await pal.account.createLinkCode();
    expect(await refusal(other.account.link({ code: old, deviceName: "?" }))).toBe("bad-code");
  });

  test("відключений пристрій втрачає доступ одразу, а його дані лишаються на ньому", async () => {
    const pal = await friend(server, host, { ip: "10.3.0.4" });
    const phone = await second(server, pal, { ip: "10.3.0.5" });
    await pal.store.mutate((tx) => tx.create("cards", { title: "До відключення" }));
    await settle(pal, phone);
    await pal.account.revokeDevice(keyOf(phone).device);
    await pal.store.mutate((tx) => tx.create("cards", { title: "Після відключення" }));
    await settle(pal, phone);
    expect(phone.engine.status().phase).toBe("signed-out");
    expect(phone.titles()).toEqual(["До відключення"]);
    expect(await refusal(phone.account.createLinkCode())).toBe("revoked");
    // Повернутися можна одразу, і зроблене без зв'язку не губиться.
    await phone.store.mutate((tx) => tx.create("cards", { title: "Поки відключений" }));
    const { code: link } = await pal.account.createLinkCode();
    await phone.account.link({ code: link, deviceName: "iPhone знову" });
    await settle(phone, pal);
    for (const client of [pal, phone]) {
      expect(client.titles()).toEqual(["До відключення", "Поки відключений", "Після відключення"].sort());
    }
    await pal.account.revokeDevice(keyOf(phone).device);
    expect(await refusal(phone.account.replaceWords())).toBe("revoked");
  });

  test("код, виданий пристроєм перед відключенням, гасне разом із ним", async () => {
    const pal = await friend(server, host, { ip: "10.3.0.20" });
    const thief = await second(server, pal, { ip: "10.3.0.21" });
    const { code: link } = await thief.account.createLinkCode();
    await pal.account.revokeDevice(keyOf(thief).device);
    const helper = await makeClient(server, { ip: "10.3.0.22" });
    expect(await refusal(helper.account.link({ code: link, deviceName: "?" }))).toBe("bad-code");
  });

  test("запис стерто з іншого пристрою: дані лишаються тут і переходять у новий", async () => {
    const pal = await friend(server, host, { ip: "10.3.0.23" });
    const phone = await second(server, pal, { ip: "10.3.0.24" });
    await phone.store.mutate((tx) => tx.create("cards", { title: "Моє" }));
    await settle(phone, pal);
    await pal.account.deleteAccount();
    await phone.sync();
    expect(phone.engine.status().phase).toBe("signed-out");
    expect(phone.titles()).toEqual(["Моє"]);
    const { code: invite } = await host.account.createInvite();
    expect(String(await phone.account.join({ code: invite, name: "Я", deviceName: "?" }).catch((e: Error) => e.message))).toBe("other-person");
    await phone.account.join({ code: invite, name: "Я знову", deviceName: "iPhone", keepData: true });
    await phone.sync();
    const next = await second(server, phone, { ip: "10.3.0.25" });
    expect(next.titles()).toEqual(["Моє"]);
  });

  test("загублений телефон: відключити зі стиранням", async () => {
    const pal = await friend(server, host, { ip: "10.3.0.6" });
    await pal.store.mutate((tx) => tx.create("cards", { title: "Особисте" }));
    await pal.sync();
    const phone = await second(server, pal, { ip: "10.3.0.7" });
    expect(phone.titles()).toEqual(["Особисте"]);
    await pal.account.revokeDevice(keyOf(phone).device, true);
    await phone.sync();
    expect(phone.engine.status().phase).toBe("local");
    expect([...phone.store.allRecords()]).toEqual([]);
    expect(phone.account.info()).toBeNull();
    expect((await phone.storage.load()).records).toEqual([]);
    expect(pal.titles()).toEqual(["Особисте"]);
  });

  test("12 слів повертають доступ; новий ключ скасовує старий", async () => {
    const pal = await makeClient(server, { ip: "10.3.0.8" });
    const { code: invite } = await host.account.createInvite();
    const words = await pal.account.join({ code: invite, name: "Загубив", deviceName: "Старий" });
    await pal.store.mutate((tx) => tx.create("cards", { title: "Врятовано" }));
    await pal.sync();
    const numbered = words.map((word, n) => `${n + 1}. ${word.toUpperCase()}`).join("\n");
    const back = await makeClient(server, { ip: "10.3.0.9" });
    await back.account.recover({ words: numbered, deviceName: "Новий" });
    await back.sync();
    expect(back.titles()).toEqual(["Врятовано"]);
    const fresh = await back.account.replaceWords();
    const third = await makeClient(server, { ip: "10.3.0.9" });
    expect(await refusal(third.account.recover({ words: words.join(" "), deviceName: "?" }))).toBe("bad-recovery");
    expect(await refusal(third.account.recover({ words: fresh.join(" "), deviceName: "?" }))).toBe("ok");
  });

  test("другий пристрій не затирає налаштувань своїми типовими, а його картки додаються", async () => {
    const pal = await friend(server, host, { ip: "10.3.0.10" });
    await pal.store.mutate((tx) => tx.create("settings", { hours: 6 }, "main"));
    await pal.sync();
    const phone = await makeClient(server, { ip: "10.3.0.11" });
    await phone.store.mutate((tx) => {
      tx.create("settings", { hours: 4 }, "main");
      tx.create("cards", { title: "Записано до входу" });
    });
    const { code: link } = await pal.account.createLinkCode();
    await phone.account.link({ code: link, deviceName: "iPhone" });
    await settle(phone, pal);
    expect(phone.store.get("settings", "main")?.hours).toBe(6);
    expect(pal.store.get("settings", "main")?.hours).toBe(6);
    expect(pal.titles()).toEqual(["Записано до входу"]);
  });

  test("чужі дані на пристрої не змішуються зі своїми", async () => {
    const one = await friend(server, host, { ip: "10.3.0.12" });
    const two = await friend(server, host, { ip: "10.3.0.13" });
    await one.store.mutate((tx) => tx.create("cards", { title: "Щоденник першого" }));
    await one.sync();
    await one.account.signOut({ wipe: false });
    const { code: link } = await two.account.createLinkCode();
    await expect(one.account.link({ code: link, deviceName: "спільний ноутбук" })).rejects.toThrow("other-person");
    expect(one.account.info()).toBeNull();
    expect((await two.account.devices()).map((device) => device.name)).toEqual(["Windows"]);
    const { code: invite } = await host.account.createInvite();
    await expect(one.account.join({ code: invite, name: "Третій", deviceName: "?" })).rejects.toThrow("other-person");
    await two.sync();
    expect(two.titles()).toEqual([]);

    // Стерти чуже й увійти на звільнений пристрій.
    await expect(two.account.eraseHere()).rejects.toThrow("already-signed-in");
    await one.account.eraseHere();
    await two.store.mutate((tx) => tx.create("cards", { title: "Список другого" }));
    await two.sync();
    const { code: again } = await two.account.createLinkCode();
    await one.account.link({ code: again, deviceName: "спільний ноутбук" });
    await one.sync();
    expect(one.titles()).toEqual(["Список другого"]);

    // Вийти зі стиранням можна лише тоді, коли останні зміни вже на сервері.
    one.online = false;
    await one.store.mutate((tx) => tx.create("cards", { title: "Записано в дорозі" }));
    await expect(one.account.signOut({ wipe: true })).rejects.toThrow("unsent");
    expect(one.account.info()).not.toBeNull();
    expect(one.titles()).toContain("Записано в дорозі");
    one.online = true;
    await one.account.signOut({ wipe: true });
    expect(one.account.info()).toBeNull();
    expect(one.titles()).toEqual([]);
    await two.sync();
    expect(two.titles().sort()).toEqual(["Записано в дорозі", "Список другого"]);
    // Без мережі теж можна, коли людина прямо погодилася втратити.
    two.online = false;
    await two.store.mutate((tx) => tx.create("cards", { title: "Непотрібне" }));
    await two.account.signOut({ wipe: true, lose: true });
    expect(two.titles()).toEqual([]);
    expect(two.account.info()).toBeNull();
  });
});

describe("власник", () => {
  test("призупиняє й повертає доступ; піти зі своїми даними можна завжди", async () => {
    const pal = await friend(server, host, { ip: "10.4.0.1" });
    const { person } = keyOf(pal);
    await host.account.setBlocked(person, true);
    await pal.store.mutate((tx) => tx.create("cards", { title: "Під час паузи" }));
    await pal.sync();
    expect(pal.engine.status().phase).toBe("blocked");
    expect(pal.titles()).toEqual(["Під час паузи"]);
    await host.account.setBlocked(person, false);
    await pal.sync();
    expect(pal.engine.status()).toMatchObject({ phase: "idle", unsent: 0 });
    await host.account.setBlocked(person, true);
    await pal.account.deleteAccount();
    expect(await server.dump(person)).toEqual({});
    expect((await host.account.people()).map((entry) => entry.id)).not.toContain(person);
    expect(pal.titles()).toEqual(["Під час паузи"]);
    expect(pal.engine.status().phase).toBe("local");
    expect(await refusal(host.account.setBlocked(keyOf(host).person, true))).toBe("last-owner");
  });
});

describe("межі", () => {
  test("перебирання кодів зупиняється після десяти спроб, а справжні входи з інших місць працюють", async () => {
    const thief = await makeClient(server, { ip: "2001:db8:1:2::1" });
    const answers: string[] = [];
    for (let n = 0; n < 12; n++) {
      answers.push(await refusal(thief.account.link({ code: `ZZZZZZ${String(n).padStart(2, "0")}`, deviceName: "?" })));
    }
    expect(answers.slice(0, 10)).toEqual(Array(10).fill("bad-code"));
    expect(answers.slice(10)).toEqual(["rate-limited", "rate-limited"]);
    // Інша адреса з тієї самої підмережі IPv6 належить тій самій людині.
    const cousin = await makeClient(server, { ip: "2001:db8:1:2:ffff::7" });
    expect(await refusal(cousin.account.link({ code: "ZZZZZZZZ", deviceName: "?" }))).toBe("rate-limited");
    const { code: link } = await host.account.createLinkCode();
    const honest = await makeClient(server, { ip: "10.5.0.2" });
    expect(await refusal(honest.account.link({ code: link, deviceName: "Чесний" }))).toBe("ok");
    try {
      await server.shift(11 * MINUTE);
      expect(await refusal(thief.account.link({ code: "ZZZZZZZZ", deviceName: "?" }))).toBe("bad-code");
    } finally {
      await server.shift(0);
    }
  });

  test("завеликі, криві й застарілі запити", async () => {
    const { person, device, secret } = keyOf(host);
    const bearer = `${person}.${device}.${secret}`;
    const op = { c: "cards", i: "x", f: "title", v: '"а"', s: packStamp(Date.now(), 0, "abcdefgh"), b: "" };
    const request = (ops: unknown, extra: object = {}) => ({ v: 1, clock: Date.now(), cursor: 0, ops, ...extra });

    const huge = await syncAs(bearer, request([{ ...op, v: JSON.stringify("x".repeat(1024 * 1024)) }]));
    expect(await errorOf(huge)).toBe("too-large");
    expect(await errorOf(await syncAs(bearer, request(Array(2001).fill(op))))).toBe("too-large");
    expect(await errorOf(await syncAs(bearer, request("ні")))).toBe("bad-request");
    expect(await errorOf(await syncAs(bearer, request([], { cursor: -1 })))).toBe("bad-request");
    expect(await errorOf(await syncAs(bearer, request([], { v: 2 })))).toBe("update-required");
    expect(await errorOf(await syncAs(bearer, request([{ ...op, s: packStamp(Date.now() + DAY, 0, "abcdefgh") }])))).toBe("clock");
    const notJson = await server.fetch("/api/sync", { method: "POST", headers: { authorization: `Bearer ${bearer}` }, body: "a=1" });
    expect(await errorOf(notJson)).toBe("bad-request");

    // Погана зміна не тягне за собою решти.
    const mixed = await syncAs(bearer, request([
      null,
      { ...op, c: "__proto__" },
      { ...op, f: "constructor" },
      { ...op, i: "../../etc" },
      { ...op, v: JSON.stringify("y".repeat(70_000)) },
      { ...op, i: "good" },
    ]));
    const body = (await mixed.json()) as { rejected: { reason: string }[] };
    expect(body.rejected.map((entry) => entry.reason)).toEqual(["shape", "name", "name", "name", "value-size"]);
    await host.sync();
    expect(host.store.get("cards", "good")?.title).toBe("а");
  });

  test("забагато запитів поспіль від одного пристрою", async () => {
    const pal = await friend(server, host, { ip: "10.5.0.3" });
    const { person, device, secret } = keyOf(pal);
    const statuses = await Promise.all(Array.from({ length: 300 }, () => syncAs(`${person}.${device}.${secret}`).then((r) => r.status)));
    expect(statuses.filter((status) => status === 200).length).toBeLessThan(260);
    expect(statuses).toContain(429);
    // Сусід нічого не помітив.
    await host.sync();
    expect(host.engine.status().phase).toBe("idle");
  });

  test("денна межа змін: решта чекає до завтра, на пристрої нічого не губиться", async () => {
    const pal = await friend(server, host, { ip: "10.5.0.4" });
    await pal.store.mutate((tx) => {
      for (let n = 0; n < 16_000; n++) tx.create("cards", { title: `К${n}` });
    });
    await pal.sync();
    expect(pal.engine.status()).toMatchObject({ phase: "waiting" });
    expect(pal.store.unsent).toBeGreaterThan(0);
    expect(pal.store.list("cards")).toHaveLength(16_000);
    try {
      await server.shift(DAY);
      await pal.sync();
      expect(pal.engine.status()).toMatchObject({ phase: "idle", unsent: 0 });
    } finally {
      await server.shift(0);
    }
  }, 30_000);
});

test("застосунок без сервера", async () => {
  const alone = await makeClient(server);
  await alone.store.mutate((tx) => tx.create("cards", { title: "Лише тут" }));
  await alone.sync();
  expect(alone.requests).toBe(0);
  expect(alone.engine.status()).toMatchObject({ phase: "local", unsent: 1 });
  expect(alone.titles()).toEqual(["Лише тут"]);
});
