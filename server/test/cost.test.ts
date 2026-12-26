/** Скільки коштує звичайна робота в одиницях безкоштовної межі. Числа звідси стоять у DEPLOY.md. */
import { afterAll, beforeAll, expect, test } from "vitest";
import { TestServer, owner, second, type Client } from "./harness.ts";

let server: TestServer;
let mac: Client;
beforeAll(async () => {
  server = await TestServer.start();
  mac = await owner(server);
});
afterAll(() => server.stop());

const counters = async (client: Client) => {
  const person = client.account.info()!.person;
  return (await server.fetch(`/test/cost?person=${person}`)).json() as Promise<{ written: number; bytes: number }>;
};

test("запис і тиша", async () => {
  const phone = await second(server, mac);
  await mac.sync();
  await phone.sync();
  const start = await counters(mac);
  for (let n = 0; n < 10; n++) await phone.sync();
  expect((await counters(mac)).written - start.written, "опитування без змін нічого не пише").toBe(0);

  const requests = mac.requests;
  await mac.store.mutate((tx) => {
    for (let n = 0; n < 1000; n++) {
      tx.create("cards", { title: `Подзвонити до майстра й домовитися про час ${n}`, note: "", minutes: 30, order: `k${n}`, color: "синій" });
    }
  });
  await mac.sync();
  const after = await counters(mac);
  const perCard = (after.written - start.written) / 1000;
  const bytes = (after.bytes - start.bytes) / 1000;
  process.stderr.write(`1000 карток: ${mac.requests - requests} запити, ${perCard.toFixed(2)} рядка й ${Math.round(bytes)} байтів на картку\n`);
  expect(perCard).toBeLessThan(3.1);
  expect(bytes).toBeLessThan(1500);
});
