/**
 * Випадкові сценарії: три пристрої однієї людини, обриви, стрибки годинника,
 * зміни посеред запиту, перезапуски програми. Після того як усі вийшли на
 * зв'язок, пристрої мають збігтися до байта, а останні за часом зміни вціліти.
 *
 * Зерно друкується у назві перевірки: невдалий сценарій можна повторити.
 */
import { afterAll, beforeAll, expect, test } from "vitest";
import { TestServer, contents, friend, makeClient, owner, second, settle, type Client, type Mishap } from "./harness.ts";

const HOUR = 3_600_000;
const SEEDS = Number(process.env["FUZZ_SEEDS"] ?? 24); // не більше 40 на один сервер: далі діє межа запрошень
const FIRST = Number(process.env["FUZZ_FIRST"] ?? 1);
const STEPS = 60;

/** Невеликий відтворюваний генератор (mulberry32). */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

let server: TestServer;
let host: Client;
beforeAll(async () => {
  server = await TestServer.start();
  host = await owner(server);
});
afterAll(() => server.stop());

for (let seed = FIRST; seed < FIRST + SEEDS; seed++) {
  test(`зерно ${seed}`, async () => {
    const rnd = random(seed);
    const pick = <T>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;
    // Кожна дія забирає трохи часу, щоб «пізніше» мало сенс.
    let wall = Date.now() - 20_000;
    const time = () => wall;
    const first = await friend(server, host, { wall: time });
    const clients: Client[] = [first, await second(server, first, { wall: time }), await second(server, first, { wall: time })];
    const ids = Array.from({ length: 5 }, (_, n) => `card${n}`);
    /** Останнє, що кожен пристрій записав сам собі: своя остання правка не має зникнути сама від себе. */
    const mine = clients.map(() => new Map<string, string>());
    let counter = 0;

    for (let step = 0; step < STEPS; step++) {
      wall += Math.floor(rnd() * 200) + 1;
      const n = Math.floor(rnd() * clients.length);
      const client = clients[n]!;
      const id = pick(ids);
      const action = rnd();
      if (action < 0.35) {
        const title = `s${seed}-${++counter}`;
        await client.store.mutate((tx) => tx.create("cards", { title }, id));
        mine[n]!.set(id, title);
      } else if (action < 0.45) {
        await client.store.mutate((tx) => tx.set("cards", id, { note: `n${++counter}`, minutes: counter }));
      } else if (action < 0.52) {
        await client.store.mutate((tx) => tx.remove("cards", id));
      } else if (action < 0.58) {
        await client.store.mutate((tx) => tx.restore("cards", id));
      } else if (action < 0.66) {
        client.skew = pick([0, 0, 5 * HOUR, -7 * HOUR, 400 * 24 * HOUR, -30 * 24 * HOUR, 40_000, -40_000]);
      } else if (action < 0.74) {
        client.online = !client.online;
      } else if (action < 0.8) {
        // Програму закрили, щойно зміни лягли у сховище, і відкрили знову.
        await client.store.flush();
        const reopened = await makeClient(server, { storage: client.storage, wall: time, skew: client.skew });
        reopened.online = client.online;
        clients[n] = reopened;
      } else {
        client.mishaps.push(pick<Mishap>([null, null, "lost-response", "lost-response", "lost-request", "html-instead"]));
        const running = client.sync();
        if (rnd() < 0.4) {
          const title = `s${seed}-${++counter}`;
          await client.store.mutate((tx) => tx.create("cards", { title }, id));
          mine[n]!.set(id, title);
        }
        await running;
      }
    }

    // Усі повернулися на зв'язок, годинники виправлено.
    for (const client of clients) {
      client.online = true;
      client.skew = 0;
      client.mishaps.length = 0;
    }
    await settle(...clients);
    for (const client of clients) expect(client.engine.status()).toMatchObject({ phase: "idle", unsent: 0 });
    const [one, two, three] = clients.map(contents);
    expect(two).toBe(one);
    expect(three).toBe(one);

    // Жодна назва не взялася нізвідки: перемогла чиясь остання правка, а не застаріла.
    for (const id of ids) {
      const record = [...clients[0]!.store.allRecords()].find((entry) => entry.c === "cards" && entry.i === id);
      const title = record?.f["title"] ? (JSON.parse(record.f["title"].v) as string) : undefined;
      const lasts = mine.map((map) => map.get(id)).filter((value) => value !== undefined);
      if (lasts.length > 0) expect(lasts, `картка ${id}`).toContain(title);
    }

    // Нова правка після всього цього перемагає на всіх пристроях.
    wall = Date.now();
    await clients[1]!.store.mutate((tx) => tx.create("cards", { title: "останнє слово" }, ids[0]!));
    await settle(...clients);
    for (const client of clients) expect(client.store.get("cards", ids[0]!)?.title).toBe("останнє слово");
  });
}
