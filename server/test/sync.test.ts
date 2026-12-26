import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { TestServer, contents, friend, makeClient, owner, second, settle, type Client } from "./harness.ts";

const HOUR = 3_600_000;
let server: TestServer;
let host: Client;
let a: Client;

beforeAll(async () => {
  server = await TestServer.start();
  host = await owner(server);
});
// Кожна перевірка має власну людину, щоб не заважали чужі пристрої.
beforeEach(async () => {
  a = await friend(server, host);
});
afterAll(() => server.stop());

/** Нова картка, відома обом пристроям. */
async function shared(first: Client, other: Client, fields: { title: string; note?: string }): Promise<string> {
  let id = "";
  await first.store.mutate((tx) => (id = tx.create("cards", fields)));
  await settle(first, other);
  expect(other.store.get("cards", id)?.title).toBe(fields.title);
  return id;
}

describe("два пристрої без мережі", () => {
  test("різні поля однієї картки: лишаються обидві зміни", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Лист" });
    a.online = b.online = false;
    await a.store.mutate((tx) => tx.set("cards", id, { title: "Лист до банку" }));
    await b.store.mutate((tx) => tx.set("cards", id, { minutes: 40 }));
    await settle(a, b);
    expect(a.engine.status().phase).toBe("offline");
    expect(a.engine.status().unsent).toBe(1);
    a.online = b.online = true;
    await settle(a, b);
    for (const client of [a, b]) {
      expect(client.store.get("cards", id)).toMatchObject({ title: "Лист до банку", minutes: 40 });
      expect(client.store.unsent).toBe(0);
    }
    expect(contents(a)).toBe(contents(b));
  });

  test("те саме поле: перемагає пізніша зміна, хоч би хто вийшов на зв'язок першим", async () => {
    const b = await second(server, a);
    for (const order of [[a, b], [b, a]] as const) {
      const id = await shared(a, b, { title: "Старе" });
      await a.store.mutate((tx) => tx.set("cards", id, { title: "Раніше" }));
      await new Promise((resolve) => setTimeout(resolve, 5));
      await b.store.mutate((tx) => tx.set("cards", id, { title: "Пізніше" }));
      await settle(...order);
      expect(a.store.get("cards", id)?.title).toBe("Пізніше");
      expect(b.store.get("cards", id)?.title).toBe("Пізніше");
    }
  });

  test("довга нотатка: друга версія не зникає, а чекає поруч", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Нотатка", note: "початок" });
    const before = a.store.list("conflicts").length;
    await a.store.mutate((tx) => tx.set("cards", id, { note: "написано на Mac" }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.store.mutate((tx) => tx.set("cards", id, { note: "написано на iPhone" }));
    await settle(b, a);
    for (const client of [a, b]) {
      expect(client.store.get("cards", id)?.note).toBe("написано на iPhone");
      const saved = client.store.list("conflicts").filter((entry) => entry.of.id === id);
      expect(saved.map((entry) => entry.value)).toEqual(["написано на Mac"]);
      expect(saved[0]!.of).toEqual({ coll: "cards", id, field: "note" });
    }
    // Правка після того, як побачив чужу, конфлікту не створює.
    await a.store.mutate((tx) => tx.set("cards", id, { note: "разом" }));
    await settle(a, b);
    expect(b.store.get("cards", id)?.note).toBe("разом");
    expect(a.store.list("conflicts").length).toBe(before + 1);
  });

  test("незгодна версія зберігається, навіть якщо відповідь загубилася", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Нотатка", note: "початок" });
    await a.store.mutate((tx) => tx.set("cards", id, { note: "версія Mac" }));
    await a.sync();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.store.mutate((tx) => tx.set("cards", id, { note: "версія iPhone" }));
    b.mishaps.push("lost-response");
    await b.sync();
    expect(b.engine.status().phase).toBe("offline");
    await settle(b, a);
    const saved = a.store.list("conflicts").filter((entry) => entry.of.id === id);
    expect(saved.map((entry) => entry.value)).toEqual(["версія Mac"]);
    expect(contents(a)).toBe(contents(b));
  });
});

describe("видалення проти зміни", () => {
  test("пізніше видалення перемагає ранішу зміну", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Зайва" });
    await b.store.mutate((tx) => tx.set("cards", id, { minutes: 5 }));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await a.store.mutate((tx) => tx.remove("cards", id));
    await settle(a, b);
    expect(a.store.get("cards", id)).toBeUndefined();
    expect(b.store.get("cards", id)).toBeUndefined();
    expect(b.store.trash("cards").map((card) => card.id)).toContain(id);
  });

  test("зміна після видалення, про яке пристрій не знав, повертає картку", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Важлива" });
    await a.store.mutate((tx) => tx.remove("cards", id));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.store.mutate((tx) => tx.set("cards", id, { minutes: 90 }));
    await settle(a, b);
    for (const client of [a, b]) expect(client.store.get("cards", id)).toMatchObject({ title: "Важлива", minutes: 90 });
  });

  test("перестановка в списку видаленої картки не повертає", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Зайва" });
    await a.store.mutate((tx) => tx.remove("cards", id));
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.store.mutate((tx) => tx.set("cards", id, { order: "m" }));
    await settle(a, b);
    expect(a.store.get("cards", id)).toBeUndefined();
    expect(b.store.get("cards", id)).toBeUndefined();
  });

  test("повернути з видалених і стерти назавжди", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Таємниця", note: "дуже особисте" });
    await a.store.mutate((tx) => tx.remove("cards", id));
    await a.store.mutate((tx) => tx.restore("cards", id));
    await settle(a, b);
    expect(b.store.get("cards", id)?.title).toBe("Таємниця");
    await b.store.mutate((tx) => tx.purge("cards", id));
    await settle(b, a);
    expect(a.store.get("cards", id)).toBeUndefined();
    expect(a.store.trash("cards").map((card) => card.id)).not.toContain(id);
    expect(JSON.stringify(await server.dump(a.account.info()!.person))).not.toContain("дуже особисте");
    expect(contents(a)).not.toContain("дуже особисте");
  });
});

describe("хибний годинник", () => {
  test("поспішає на два роки: не перемагає назавжди", async () => {
    const b = await second(server, a, { skew: 2 * 365 * 24 * HOUR });
    const id = await shared(a, b, { title: "Початок" });
    b.online = false;
    await b.store.mutate((tx) => tx.set("cards", id, { title: "З майбутнього" }));
    b.online = true;
    await b.sync();
    expect(b.engine.status().phase).toBe("idle");
    await a.sync();
    expect(a.store.get("cards", id)?.title).toBe("З майбутнього");
    await a.store.mutate((tx) => tx.set("cards", id, { title: "Справжнє нове" }));
    await settle(a, b);
    expect(b.store.get("cards", id)?.title).toBe("Справжнє нове");
    expect(Math.abs(b.store.now() - Date.now())).toBeLessThan(2000);
  });

  test("відстає на добу: свіжа правка не програє старішій", async () => {
    const b = await makeClient(server, { skew: -24 * HOUR });
    const { code } = await a.account.createLinkCode();
    // Правки зроблено ще до першої розмови із сервером: виправити годинник було нікому.
    await b.account.link({ code, deviceName: "Годинник відстає" });
    await b.engine.sync();
    const id = await shared(a, b, { title: "Початок" });
    b.store.clock.offset = 0; // Ніби пристрій ще ніколи не звіряв годинника.
    await a.store.mutate((tx) => tx.set("cards", id, { title: "Раніше" }));
    await a.sync();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await b.store.mutate((tx) => tx.set("cards", id, { title: "Пізніше" }));
    await settle(b, a);
    expect(a.store.get("cards", id)?.title).toBe("Пізніше");
    expect(b.store.get("cards", id)?.title).toBe("Пізніше");
  });

  test("годинник перевели посеред роботи без мережі: порядок власних дій зберігається", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Початок" });
    b.online = false;
    b.skew = 5 * 24 * HOUR;
    await b.store.mutate((tx) => tx.set("cards", id, { title: "Перша" }));
    b.skew = -3 * 24 * HOUR;
    await b.store.mutate((tx) => tx.set("cards", id, { title: "Друга", minutes: 7 }));
    await b.store.mutate((tx) => tx.remove("cards", id));
    await b.store.mutate((tx) => tx.restore("cards", id));
    b.skew = 0;
    b.online = true;
    await settle(b, a);
    expect(a.store.get("cards", id)).toMatchObject({ title: "Друга", minutes: 7 });
    await a.store.mutate((tx) => tx.set("cards", id, { title: "Третя" }));
    await settle(a, b);
    expect(b.store.get("cards", id)?.title).toBe("Третя");
  });

  test("запит дійшов, відповідь загубилася, а тоді годинник стрибнув: остання правка ціла", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Початок" });
    await b.store.mutate((tx) => tx.set("cards", id, { title: "Дійшла" }));
    b.mishaps.push("lost-response");
    await b.sync();
    await b.store.mutate((tx) => tx.set("cards", id, { title: "Остання" }));
    b.skew = 24 * HOUR;
    await settle(b, a);
    expect(a.store.get("cards", id)?.title).toBe("Остання");
    expect(b.store.get("cards", id)?.title).toBe("Остання");
  });
});

describe("обриви", () => {
  test("повтор того самого запиту нічого не подвоює", async () => {
    const b = await second(server, a);
    const person = a.account.info()!.person;
    await a.store.mutate((tx) => tx.create("cards", { title: "Одна" }, "once"));
    a.mishaps.push("lost-response");
    await a.sync();
    const seq = (await server.dump(person))["records"]!.find((row) => row["id"] === "once")!["seq"];
    a.mishaps.push("lost-request", "html-instead");
    await a.sync();
    await a.sync();
    expect(a.store.unsent).toBe(1);
    await settle(a, b);
    expect(a.store.unsent).toBe(0);
    expect(b.titles().filter((title) => title === "Одна")).toHaveLength(1);
    expect((await server.dump(person))["records"]!.find((row) => row["id"] === "once")!["seq"]).toBe(seq);
  });

  test("правка, зроблена поки запит у дорозі, теж доходить", async () => {
    const b = await second(server, a);
    const id = await shared(a, b, { title: "Початок" });
    await a.store.mutate((tx) => tx.set("cards", id, { title: "Перша" }));
    const running = a.sync();
    await a.store.mutate((tx) => tx.set("cards", id, { title: "Поки летіло" }));
    await running;
    await settle(a, b);
    expect(b.store.get("cards", id)?.title).toBe("Поки летіло");
  });

  test("закрили програму до синхронізації: зміни чекають у сховищі", async () => {
    const b = await second(server, a);
    b.online = false;
    await b.store.mutate((tx) => tx.create("cards", { title: "Пережила закриття" }));
    const reopened = await makeClient(server, { storage: b.storage });
    expect(reopened.store.unsent).toBe(1);
    await settle(reopened, a);
    expect(a.titles()).toContain("Пережила закриття");
  });
});

test("поля, яких стара версія не знає, не губляться", async () => {
  const b = await second(server, a);
  const id = await shared(a, b, { title: "З майбутньої версії" });
  await a.store.mutate((tx) => tx.set("cards", id, { future: { deep: [1, 2] } } as never));
  await settle(a, b);
  await b.store.mutate((tx) => tx.set("cards", id, { title: "Змінено старою версією" }));
  await settle(b, a);
  expect(a.store.get("cards", id)).toMatchObject({ title: "Змінено старою версією", future: { deep: [1, 2] } });
});

test("сервер пам'ятає менше за пристрій: усе надсилається заново", async () => {
  const other = await TestServer.start();
  try {
    const c = await owner(other);
    await c.store.mutate((tx) => tx.create("cards", { title: "Є лише тут" }));
    await c.sync();
    await c.store.setMeta({ cursor: 5000 });
    await c.store.mutate((tx) => tx.create("cards", { title: "І ця" }));
    await c.sync();
    expect(c.engine.status()).toMatchObject({ phase: "idle", unsent: 0 });
    expect(c.titles()).toEqual(["Є лише тут", "І ця"].sort());
  } finally {
    await other.stop();
  }
});

test("велика база: 3000 карток приходять на новий пристрій частинами", async () => {
  const other = await TestServer.start();
  try {
    const c = await owner(other);
    await c.store.mutate((tx) => {
      for (let n = 0; n < 3000; n++) tx.create("cards", { title: `Картка ${n}`, minutes: n, note: "н".repeat(200), order: String(n) });
    });
    await c.sync();
    expect(c.engine.status()).toMatchObject({ phase: "idle", unsent: 0 });
    const d = await second(other, c);
    expect(d.store.list("cards")).toHaveLength(3000);
    expect(contents(d)).toBe(contents(c));
    const quiet = d.requests;
    await d.sync();
    expect(d.requests).toBe(quiet + 1);
  } finally {
    await other.stop();
  }
}, 30_000);
