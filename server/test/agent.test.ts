/** Підключення Claude від першого запиту до змін на пристрої людини. */
import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addDays, clockOf, closeDay, dayState, look, newCard, newGoal, weekday, type Change, type Now } from "../../packages/rules/src/index.ts";
import { Account, HttpTransport, MemoryStorage, SyncEngine } from "../../packages/sync/src/index.ts";
import { WorldStore } from "../../packages/sync/src/world.ts";
import { allow, CLOUD, connectClaude, type Claude } from "./claude.ts";
import { OWNER_CODE, TestServer } from "./harness.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ZONE = "Europe/Kyiv";

let server: TestServer;
let shift = 0;
type Device = Awaited<ReturnType<typeof device>>;

async function device() {
  const world = await WorldStore.open({ storage: new MemoryStorage(), wall: () => Date.now() + shift });
  const fetcher = ((path: string, { signal: _s, credentials: _c, cache: _h, ...init }: RequestInit) => server.fetch(path, init)) as typeof fetch;
  const http = new HttpTransport({ fetch: fetcher });
  const engine = new SyncEngine(world.store, http);
  const account = new Account(world.store, http, engine);
  const now = (): Now => ({ at: world.store.now(), zone: ZONE });
  return {
    world, account, now, sync: () => engine.sync(), view: () => look(world.world(), now()),
    code: async () => (await account.createAgentCode("uk")).code,
    put: async (changes: Change[]) => { await world.apply(changes); await engine.sync(); },
  };
}

let boss: Device;
let mac: Device;
beforeAll(async () => {
  server = await TestServer.start();
  boss = await device();
  await boss.account.join({ code: OWNER_CODE, name: "Власник", deviceName: "Mac" });
});
afterAll(() => server.stop());

async function friend(): Promise<Device> {
  const each = await device();
  const { code } = await boss.account.createInvite();
  await each.account.join({ code, name: "Друг", deviceName: "Mac" });
  // Однаковий для всіх день: робочий, із відомою межею, хоч би коли запустили тести.
  await each.put([{ table: "me", id: "me", set: { zone: ZONE, free: [240, 240, 240, 240, 240, 240, 240] } }]);
  return each;
}
beforeEach(async () => { mac = await friend(); });

const post = (path: string, body: object | URLSearchParams, headers: Record<string, string> = {}) => server.fetch(path, {
  method: "POST", redirect: "manual",
  headers: { "content-type": body instanceof URLSearchParams ? "application/x-www-form-urlencoded" : "application/json", ...headers },
  body: body instanceof URLSearchParams ? body.toString() : JSON.stringify(body),
});

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
/** Один запит до /mcp без клієнта: щоб надіслати й те, чого справжній клієнт не надішле. */
async function rpc(token: string, body: object, headers: Record<string, string> = {}) {
  const response = await post("/mcp", body, { accept: "application/json, text/event-stream", ...bearer(token), ...headers });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: text === "" ? null : JSON.parse(text) };
}
const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const add = (tasks: object[]) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "add_tasks", arguments: { tasks } } });

const verifier = () => randomBytes(32).toString("base64url");
const challengeOf = (value: string) => createHash("sha256").update(value).digest("base64url");
function askUrl(secret: string, changes: Record<string, string | null> = {}): URL {
  const url = new URL("/api/oauth/authorize", server.base);
  const params = { response_type: "code", client_id: "claude", redirect_uri: CLOUD, state: "s1", code_challenge: challengeOf(secret), code_challenge_method: "S256", ...changes };
  for (const [name, value] of Object.entries(params)) if (value !== null) url.searchParams.set(name, value);
  return url;
}
const token = async (fields: Record<string, string>) => {
  const response = await post("/api/oauth/token", new URLSearchParams({ client_id: "claude", ...fields }));
  return { status: response.status, body: (await response.json()) as any };
};
/** Дозвіл руками, крок за кроком. */
async function grant(on: Device) {
  const secret = verifier();
  const { back } = await allow(server, askUrl(secret), await on.code());
  const fields = { grant_type: "authorization_code", code: back!.searchParams.get("code")!, redirect_uri: CLOUD, code_verifier: secret };
  return { fields, tokens: (await token(fields)).body as { access_token: string; refresh_token: string } };
}
const works = async (access: string) => (await rpc(access, list)).status === 200;
const cards = (on: Device) => Object.values(on.world.world().cards);

describe("підключення", () => {
  test.each(["auto", "legacy"] as const)("справжній клієнт MCP проходить увесь шлях (%s)", async (mode) => {
    const claude = await connectClaude(server, mac.code, { mode });
    const { tools } = await claude.client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "get_plan", "list_tasks", "list_goals", "add_tasks", "update_task", "move_tasks", "set_task_status", "split_task", "add_goal", "update_goal",
    ]);
    expect(tools.every((tool) => tool.title && /[а-яі]/i.test(tool.title))).toBe(true);
    expect(tools.filter((tool) => tool.annotations!.readOnlyHint).map((tool) => tool.name)).toEqual(["get_plan", "list_tasks", "list_goals"]);
    const { today } = await claude.call("get_plan");
    expect(today).toBe(mac.view().day);
    expect(await mac.account.agents()).toMatchObject([{ host: "claude.ai" }]);
    await claude.client.close();
  });

  test("програма на цьому ж комп'ютері теж може підключитися", async () => {
    const claude = await connectClaude(server, mac.code, { redirect: "http://localhost:51234/callback" });
    expect(claude.wallet.info.client_id).toBe("local");
    expect((await claude.call("get_plan")).days).toHaveLength(1);
    expect(await mac.account.agents()).toMatchObject([{ host: "localhost" }]);
  });

  test("сторінка каже, що буде можна, двома мовами й без чужого коду", async () => {
    const url = askUrl(verifier(), { state: `"><script>x</script>` });
    const uk = await server.fetch(url.pathname + url.search, { headers: { "accept-language": "uk-UA,uk;q=0.9,en;q=0.8" } });
    const text = await uk.text();
    expect(text).toContain('<html lang="uk">');
    expect(text).toContain("нічого видалити");
    expect(text).toContain("claude.ai");
    expect(text).not.toContain("<script");
    expect(uk.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    const en = await server.fetch(url.pathname + url.search, { headers: { "accept-language": "de,en;q=0.8" } });
    expect(await en.text()).toContain("Connect Claude");
    const switched = await server.fetch(`${url.pathname}${url.search}&lang=uk`, { headers: { "accept-language": "en" } });
    expect(await switched.text()).toContain("Підключити Claude");
  });

  test("«Не дозволяти» повертає до Claude без ключа", async () => {
    const { back } = await allow(server, askUrl(verifier()), null);
    expect(back!.origin + back!.pathname).toBe(CLOUD);
    expect(Object.fromEntries(back!.searchParams)).toEqual({ error: "access_denied", state: "s1", iss: server.base });
  });

  test("чужій адресі нічого не віддаємо", async () => {
    for (const redirect_uri of ["https://evil.example/callback", "https://claude.ai.evil.example/api/mcp/auth_callback", "https://claude.ai/other", "http://localhost.evil.example/callback", "http://user@localhost:1/x", "javascript:alert(1)", ""]) {
      const { back, status } = await allow(server, askUrl(verifier(), { redirect_uri }), await mac.code());
      expect([redirect_uri, status, back]).toEqual([redirect_uri, 400, null]);
      expect((await post("/api/oauth/register", { redirect_uris: [redirect_uri] })).status).toBe(400);
    }
    // Чужий client_id теж не проходить, навіть із правильною адресою.
    expect((await allow(server, askUrl(verifier(), { client_id: "local" }), await mac.code())).back).toBeNull();
    expect((await post("/api/oauth/register", { redirect_uris: [CLOUD, "http://localhost:1/callback"] })).status).toBe(400);
  });

  test("запит без захисту PKCE або для іншого сервера відхиляємо", async () => {
    const error = async (changes: Record<string, string | null>) => (await allow(server, askUrl(verifier(), changes), await mac.code())).back?.searchParams.get("error");
    expect(await error({ code_challenge: null })).toBe("invalid_request");
    expect(await error({ code_challenge_method: "plain" })).toBe("invalid_request");
    expect(await error({ response_type: "token" })).toBe("unsupported_response_type");
    expect(await error({ resource: "https://other.example/mcp" })).toBe("invalid_target");
    expect(await error({ resource: `${server.base}/mcp` })).toBeNull();
  });

  test("код: хибний, чужого виду, старий, уже використаний", async () => {
    const said = async (url: URL, code: string, ip = "10.9.0.1") => (await allow(server, url, code, ip)).page;
    const other = await friend();
    expect(await said(askUrl(verifier()), `ABC"><script>`)).toMatch(/8 characters[^]*value="ABC&#34;&#62;&#60;script&#62;"/);
    expect(await said(askUrl(verifier()), "ABCD-2345")).toContain("no such code");
    // Код для нового пристрою не відчиняє двері Claude, і навпаки.
    expect(await said(askUrl(verifier()), (await other.account.createLinkCode()).code)).toContain("no such code");
    const phone = await device();
    await expect(phone.account.link({ code: await other.code(), deviceName: "x" })).rejects.toMatchObject({ code: "bad-code" });

    const url = askUrl(verifier());
    const code = await other.code();
    const twice = await Promise.all([allow(server, url, code.toLowerCase(), "10.9.0.2"), allow(server, url, ` ${code} `, "10.9.0.2")]);
    expect(twice.every(({ back }) => back?.searchParams.get("code"))).toBe(true);
    expect(await said(askUrl(verifier()), code, "10.9.0.2")).toContain("already been used");

    const late = await other.code();
    shift = 11 * MINUTE;
    await server.shift(shift);
    expect(await said(askUrl(verifier()), late, "10.9.0.3")).toContain("out of date");
    shift = 0;
    await server.shift(0);
  });

  test("підбирати код не дають", async () => {
    const pages: string[] = [];
    for (let n = 0; n < 12; n++) pages.push((await allow(server, askUrl(verifier()), "ABCD-2345", "10.66.0.1")).page);
    expect(pages.at(-1)).toContain("Too many tries");
    expect((await allow(server, askUrl(verifier()), await mac.code(), "10.66.0.1")).back).toBeNull();
    expect((await allow(server, askUrl(verifier()), await mac.code(), "10.66.0.2")).back).not.toBeNull();
  });
});

describe("ключі", () => {
  test("код дозволу діє раз, п'ять хвилин і лише тому, хто просив", async () => {
    const ask = async () => {
      const secret = verifier();
      const { back } = await allow(server, askUrl(secret), await mac.code());
      return { grant_type: "authorization_code", code: back!.searchParams.get("code")!, redirect_uri: CLOUD, code_verifier: secret };
    };
    const wrong = await ask();
    const refused = { status: 400, body: { error: "invalid_grant" } };
    expect(await token({ ...wrong, code_verifier: verifier() })).toMatchObject(refused);
    expect(await token({ ...wrong, redirect_uri: "https://claude.com/api/mcp/auth_callback" })).toMatchObject(refused);
    expect(await token({ ...wrong, client_id: "local" })).toMatchObject(refused);
    expect(await token({ ...wrong, resource: "https://other.example/mcp" })).toMatchObject({ status: 400, body: { error: "invalid_target" } });
    expect(await token({ ...wrong, code: "pc.x" })).toMatchObject(refused);
    expect(await token({ ...wrong, grant_type: "password" })).toMatchObject({ status: 400, body: { error: "unsupported_grant_type" } });
    expect(await token(wrong)).toMatchObject({ status: 200, body: { token_type: "Bearer", expires_in: 3600 } });

    const stale = await ask();
    await server.shift(6 * MINUTE);
    expect(await token(stale)).toMatchObject(refused);
    await server.shift(0);

    // Показаний удруге код означає, що його хтось перехопив: гасне все підключення.
    const stolen = await ask();
    const { body } = await token(stolen);
    expect(await works(body.access_token)).toBe(true);
    expect(await token(stolen)).toMatchObject(refused);
    expect(await works(body.access_token)).toBe(false);
    expect(await token({ grant_type: "refresh_token", refresh_token: body.refresh_token })).toMatchObject(refused);
  });

  test("ключ поновлюється, загублена відповідь не вимикає, крадений ключ вимикає", async () => {
    const { tokens } = await grant(mac);
    const renew = (refresh_token: string) => token({ grant_type: "refresh_token", refresh_token });
    await server.shift(61 * MINUTE);
    expect(await works(tokens.access_token)).toBe(false);
    const lost = await renew(tokens.refresh_token);
    expect(lost.status).toBe(200);
    // Відповідь не дійшла: Claude приходить зі старим ключем ще раз, хоч би й за день.
    await server.shift(DAY);
    const second = await renew(tokens.refresh_token);
    expect(second.status).toBe(200);
    expect(await works(second.body.access_token)).toBe(true);
    expect((await renew(tokens.refresh_token)).status).toBe(200);
    await server.shift(DAY + 5 * MINUTE);
    expect((await renew(tokens.refresh_token)).status).toBe(400);
    expect(await works(second.body.access_token)).toBe(false);
    expect(await mac.account.agents()).toEqual([]);
    await server.shift(0);
  });

  test("пів року без Claude, і підключення згасає", async () => {
    const { tokens } = await grant(mac);
    await server.shift(181 * DAY);
    expect((await token({ grant_type: "refresh_token", refresh_token: tokens.refresh_token })).status).toBe(400);
    await server.shift(0);
  });

  test("клієнт сам поновлює ключ і працює далі", async () => {
    const claude = await connectClaude(server, mac.code);
    const before = claude.wallet.tokens.access_token;
    await server.shift(2 * 60 * MINUTE);
    expect((await claude.call("get_plan")).days).toHaveLength(1);
    expect(claude.wallet.tokens.access_token).not.toBe(before);
    await server.shift(0);
  });

  test("у базі немає жодного ключа, лише відбитки", async () => {
    const claude = await connectClaude(server, mac.code);
    const code = await mac.code();
    const { person } = mac.account.info()!;
    const all = JSON.stringify([await server.dump(), await server.dump(person)]);
    expect(all).toContain("agent_keys");
    for (const secret of [claude.wallet.tokens.access_token, claude.wallet.tokens.refresh_token].map((each: string) => each.split(".")[2]!)) expect(all).not.toContain(secret);
    expect(all).not.toContain(code.replace("-", ""));
  });
});

describe("чужі дані й відкликання", () => {
  test("Claude бачить лише того, хто дозволив", async () => {
    const other = await friend();
    await mac.put([newCard(mac.world.world(), mac.now(), "mine", "Моя таємниця")]);
    await other.put([newCard(other.world.world(), other.now(), "theirs", "Чужа таємниця")]);
    const claude = await connectClaude(server, mac.code);
    const seen = JSON.stringify([await claude.call("list_tasks"), await claude.call("get_plan", { days: 14, suggest: true }), await claude.call("list_goals")]);
    expect(seen).toContain("Моя таємниця");
    expect(seen).not.toContain("Чужа таємниця");
    expect(await claude.call("update_task", { id: "theirs", title: "x" })).toContain("There is no task");
    // Свій ключ із чужим номером нічого не відчиняє.
    const [kind, , secret] = claude.wallet.tokens.access_token.split(".");
    const { person } = other.account.info()!;
    expect((await rpc(`${kind}.${person}.${secret}`, list)).status).toBe(401);
    expect((await rpc(`${kind}.${"0".repeat(64)}.${secret}`, list)).status).toBe(401);
    expect(await other.account.agents()).toEqual([]);
    const [agent] = await mac.account.agents();
    await expect(other.account.disconnectAgent(agent!.id)).rejects.toMatchObject({ code: "not-found" });
  });

  test("ключ пристрою не діє для Claude, а ключ Claude не діє для пристрою", async () => {
    const { tokens } = await grant(mac);
    const { person, device: id, secret } = mac.world.store.getMeta<{ credentials: { person: string; device: string; secret: string } }>("account")!.credentials;
    const own = `${person}.${id}.${secret}`;
    expect((await server.fetch("/api/me", { headers: bearer(own) })).status).toBe(200);
    for (const each of [own, `pa.${person}.${secret}`]) expect((await rpc(each, list)).status).toBe(401);
    for (const each of [tokens.access_token, tokens.refresh_token]) {
      for (const path of ["/api/me", "/api/agents", "/api/devices"]) expect((await server.fetch(path, { headers: bearer(each) })).status).toBe(401);
      for (const path of ["/api/sync", "/api/link-codes", "/api/agent-codes"]) expect((await post(path, {}, bearer(each))).status).toBe(401);
    }
    expect((await rpc(tokens.refresh_token, list)).status).toBe(401);
  });

  test("«Відключити» в програмі діє одразу, зроблене лишається", async () => {
    const claude = await connectClaude(server, mac.code);
    await claude.call("add_tasks", { tasks: [{ title: "Купити хліб" }] });
    const access = claude.wallet.tokens.access_token;
    const [agent] = await mac.account.agents();
    await mac.account.disconnectAgent(agent!.id);
    const refused = await rpc(access, list);
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toBe(`Bearer error="invalid_token", resource_metadata="${server.base}/.well-known/oauth-protected-resource/mcp", scope="plan"`);
    expect((await token({ grant_type: "refresh_token", refresh_token: claude.wallet.tokens.refresh_token })).status).toBe(400);
    expect(await mac.account.agents()).toEqual([]);
    await mac.sync();
    expect(cards(mac).map((card) => card.title)).toEqual(["Купити хліб"]);
  });

  test("стертий загублений пристрій забирає дозволи, дані з нього", async () => {
    const phone = await device();
    await phone.account.link({ code: (await mac.account.createLinkCode()).code, deviceName: "iPhone" });
    const [fromPhone, fromMac] = [await grant(phone), await grant(mac)];
    const code = await phone.code();
    const lost = (await mac.account.devices()).find((each) => !each.current)!;
    await mac.account.revokeDevice(lost.id, true);
    expect(await works(fromPhone.tokens.access_token)).toBe(false);
    expect(await works(fromMac.tokens.access_token)).toBe(true);
    expect((await allow(server, askUrl(verifier()), code, "10.9.0.4")).back).toBeNull();
  });

  test("призупинений і видалений", async () => {
    const claude = await connectClaude(server, mac.code);
    const { person } = mac.account.info()!;
    await boss.account.setBlocked(person, true);
    expect(await claude.call("add_tasks", { tasks: [{ title: "x" }] })).toContain("has paused syncing");
    expect((await allow(server, askUrl(verifier()), "ABCD-2345", "10.9.0.5")).back).toBeNull();
    await boss.account.setBlocked(person, false);
    expect((await claude.call("list_tasks")).total).toBe(0);
    await mac.account.deleteAccount();
    expect(await works(claude.wallet.tokens.access_token)).toBe(false);
  });

  test("підключень не більше шести, найдавніше звільняє місце", async () => {
    const first = await grant(mac);
    await server.shift(1000);
    for (let n = 0; n < 6; n++) await grant(mac);
    expect(await mac.account.agents()).toHaveLength(6);
    expect(await works(first.tokens.access_token)).toBe(false);
    await server.shift(0);
  });
});

describe("дії", () => {
  let claude: Claude;
  let today: string;
  beforeEach(async () => {
    claude = await connectClaude(server, mac.code);
    today = mac.view().day;
  });
  const load = (day = today) => { const { loadMin, capacity } = dayState(mac.view(), day); return { loadMin, limit: capacity.min }; };

  test("заплановане в розмові з'являється на пристрої, а зроблене на пристрої бачить Claude", async () => {
    const { goal } = await claude.call("add_goal", { title: "Переїзд", sections: ["Документи", "Речі"], why: "Ближче до моря" });
    const { added } = await claude.call("add_tasks", { tasks: [
      { title: "Зібрати довідки", estimate_min: 40, day: today, section_id: goal.sections[0].id, due: today, steps: ["паспорт", "код"], first_step: "Відкрити теку" },
      { title: "Продати шафу" },
    ] });
    await mac.sync();
    const world = mac.world.world();
    const card = world.cards[added[0].id]!;
    expect(card).toMatchObject({ title: "Зібрати довідки", estimateMin: 40, due: today, directionId: goal.sections[0].id, state: "open", firstStep: "Відкрити теку" });
    expect(card.checks.map((step) => step.title)).toEqual(["паспорт", "код"]);
    expect(world.placements[`${card.id}@${today}`]).toMatchObject({ offAt: null });
    expect(world.goals[goal.id]).toMatchObject({ title: "Переїзд", state: "active", why: "Ближче до моря" });
    expect(Object.values(world.directions).map((each) => each.title).sort()).toEqual(["Документи", "Речі"]);

    await mac.put([{ table: "cards", id: card.id, set: { title: "Зібрати всі довідки" } }]);
    const { days: [day] } = await claude.call("get_plan");
    expect(day.tasks).toMatchObject([{ title: "Зібрати всі довідки", goal: "Переїзд" }]);
    const { task } = await claude.call("set_task_status", { id: card.id, status: "done", actual_min: 35 });
    expect(task).toMatchObject({ status: "done", actual_min: 35 });
    await mac.sync();
    expect(mac.world.world().cards[card.id]).toMatchObject({ state: "done", actualMin: 35, doneDay: today });
  });

  test("межу дня не обійти: ні пачкою, ні одночасно, ні часткою, ні поверненням", async () => {
    const task = (n: number, day = today) => ({ title: `Справа ${n}`, estimate_min: 45, day });
    const { added, days } = await claude.call("add_tasks", { tasks: Array.from({ length: 12 }, (_, n) => task(n)) });
    const refused = added.filter((each: any) => each.not_planned);
    expect(refused.length).toBeGreaterThan(5);
    expect(refused[0].not_planned).toContain("does not fit");
    expect(days[0].planned_min).toBeLessThanOrEqual(days[0].limit_min);
    await Promise.all(Array.from({ length: 8 }, (_, n) => claude.call("add_tasks", { tasks: [task(100 + n)] })));
    await Promise.all(refused.slice(0, 4).map((each: any) => claude.call("move_tasks", { moves: [{ id: each.id, day: today, portion_min: 60 }] })));
    await mac.sync();
    expect(load().loadMin).toBeLessThanOrEqual(load().limit);
    expect(cards(mac)).toHaveLength(20);

    // Зняли справу, поклали іншу, а потім повернули першу: вона чекає без дня.
    const [first] = added;
    await claude.call("set_task_status", { id: first.id, status: "sleeping" });
    await claude.call("move_tasks", { moves: refused.map((each: any) => ({ id: each.id, day: today })) });
    await claude.call("set_task_status", { id: first.id, status: "open" });
    await mac.sync();
    expect(load().loadMin).toBeLessThanOrEqual(load().limit);
    // Ані «понад межу», ані позиченого дня, ані «щось горить» у записах немає.
    const world = mac.world.world();
    expect(Object.values(world.placements).some((each) => each.over)).toBe(false);
    expect(Object.values(world.days).some((each) => each.borrowed || each.fireId || each.free !== null)).toBe(false);
  });

  test("подія з годиною лягає й на повний день, а нагадування видно на пристрої", async () => {
    const tomorrow = addDays(today, 1), next = addDays(today, 2);
    await claude.call("add_tasks", { tasks: Array.from({ length: 12 }, (_, n) => ({ title: `Справа ${n}`, estimate_min: 45, day: tomorrow })) });
    const { added: [visit], days: [day] } = await claude.call("add_tasks", { tasks: [
      { title: "Стоматолог", estimate_min: 60, event: { day: tomorrow, time: "14:30", travel_min: 25 }, remind_before_min: [60, 10] },
    ] });
    expect(visit).toMatchObject({ event: { day: tomorrow, time: "14:30" } });
    expect(day.planned_min).toBeGreaterThan(day.limit_min);
    const { days: [plan] } = await claude.call("get_plan", { from: tomorrow });
    expect(plan.tasks.find((each: any) => each.id === visit.id)).toMatchObject({ starts: "14:30" });
    await mac.sync();
    expect(mac.world.world().cards[visit.id]).toMatchObject({ at: { day: tomorrow, min: 870, roadMin: 25 }, remind: [60, 10], bell: null });

    const { task } = await claude.call("update_task", { id: visit.id, event: { day: next, time: "09:00" }, remind_at: { day: tomorrow, time: "20:00" }, remind_before_min: null });
    expect(task).toMatchObject({ event: { day: next, time: "09:00" }, remind_at: { day: tomorrow, time: "20:00" }, planned_on: [next] });
    expect(task.remind_before_min).toBeUndefined();
    await mac.sync();
    expect(mac.world.world().cards[visit.id]).toMatchObject({ at: { day: next, min: 540, roadMin: 0 }, remind: null, bell: { day: tomorrow, min: 1200 } });
    const { task: plain } = await claude.call("update_task", { id: visit.id, event: null, remind_at: null });
    expect(plain.event ?? plain.remind_at).toBeUndefined();

    for (const [bad, why] of [
      [{ event: { day: today, time: "00:00" } }, "already passed"], [{ event: { day: tomorrow, time: "25:00" } }, "24-hour time"],
      [{ remind_at: { day: tomorrow } }, '"time" is required'], [{ event: { day: tomorrow, time: "10:00" }, day: tomorrow }, "its own day"],
      [{ event: { day: tomorrow, time: "10:00" }, done: true }, "done task"],
    ] as const) expect(await claude.call("add_tasks", { tasks: [{ title: "x", ...bad }] })).toContain(why);
  });

  test("справа без точного дня: Claude записує, що відомо, а дата екзамену доходить до поїздки", async () => {
    const inDays = (n: number) => addDays(today, n);
    const { added: [exam] } = await claude.call("add_tasks", { tasks: [{ title: "Останній екзамен" }] });
    const { added: [trip, city, doctor, dream, reply] } = await claude.call("add_tasks", { tasks: [
      { title: "Поїздка з друзями", when: { after_id: exam.id } }, { title: "Кременець", when: { from: inDays(40), to: inDays(70) } },
      { title: "Записатися до стоматолога", when: { important: true } }, { title: "Укулеле", when: { someday: true } }, { title: "Квартира", when: { waiting_for_reply: true } },
    ] });
    expect(trip.when).toEqual({ after_id: exam.id, after: "Останній екзамен" });
    expect(city.when).toEqual({ from: inDays(40), to: inDays(70) });
    expect([doctor.when, dream.when, reply.when]).toEqual([{ important: true }, { someday: true }, { waiting_for_reply: true }]);
    const { tasks: waiting } = await claude.call("list_tasks", { status: "waiting" });
    expect(waiting.map((each: any) => each.title).sort()).toEqual(["Квартира", "Поїздка з друзями"]);

    // Дату дізнались: вона лягає на екзамен, і програма вже знає, про що спитати людину.
    const { task } = await claude.call("update_task", { id: trip.id, when: { awaited_on: inDays(12) } });
    expect(task).toMatchObject({ status: "waiting", when: { after_id: exam.id, awaited_on: inDays(12) } });
    expect((await claude.call("get_plan")).one_question).toMatchObject({ id: trip.id, date: inDays(12), ask: expect.stringContaining("now known") });
    const { days: [plan] } = await claude.call("get_plan", { from: inDays(12) });
    expect(plan.tasks).toMatchObject([{ id: exam.id, starts: "some time that day" }]);
    await claude.call("update_task", { id: trip.id, when: { from: inDays(14), to: inDays(30) } });
    await mac.sync();
    const at = (id: string) => mac.world.world().cards[id]!;
    expect(at(exam.id).at).toEqual({ day: inDays(12), min: 720, roadMin: 0, noHour: true });
    expect(at(trip.id)).toMatchObject({ state: "waiting", due: null, when: { id: exam.id, from: inDays(14), to: inDays(30) } });
    expect((await claude.call("get_plan")).one_question).toBeUndefined();

    // Нічого не відомо: звичайна справа. Чекати можна й без дати.
    expect((await claude.call("update_task", { id: city.id, when: null })).task).toMatchObject({ status: "open" });
    expect((await claude.call("set_task_status", { id: city.id, status: "waiting" })).task.when).toEqual({ waiting_for_reply: true });

    for (const [when, why] of [
      [{ from: inDays(3) }, "go together"], [{ from: inDays(9), to: inDays(3) }, "to is before from"], [{ someday: true, important: true }, "choose one"], [{}, "at least one thing"],
      [{ after_id: "нема" }, "not an open task"], [{ awaited_on: inDays(3) }, "something to wait for"], [{ from: inDays(-9), to: inDays(-3) }, "in the past"],
    ] as const) expect(await claude.call("add_tasks", { tasks: [{ title: "x", when }] })).toContain(why);
    expect(await claude.call("add_tasks", { tasks: [{ title: "x", day: today, when: { important: true } }] })).toContain("no exact day");
    // Коло «перша чекає на другу, друга на першу» неможливе.
    expect(await claude.call("update_task", { id: exam.id, when: { after_id: trip.id } })).toContain("not an open task");
  });

  test("справа на багато днів: частка на день, залишок зі слів, а межа дня та сама", async () => {
    const inDays = (n: number) => addDays(today, n);
    const { added: [exam, book] } = await claude.call("add_tasks", { tasks: [
      { title: "Підготовка до тесту", estimate_min: 600, due: inDays(7), little_by_little: {}, day: today }, { title: "Дочитати книжку", little_by_little: { min_per_day: 30, weekdays: ["Monday", "Thursday"] } },
    ] });
    expect(exam).toMatchObject({ planned_on: today, little_by_little: { share_today_min: expect.any(Number) } });
    expect(exam.little_by_little.share_today_min).toBeLessThan(200);
    expect(exam.little_by_little.coming_days.length).toBeGreaterThan(3);
    expect(book.little_by_little).toMatchObject({ min_per_day: 30, weekdays: ["Monday", "Thursday"] });
    await mac.sync();
    const at = (id: string) => mac.world.world().cards[id]!;
    expect(at(exam.id).pace).toEqual({ min: null, days: null });
    expect(at(book.id).pace).toEqual({ min: 30, days: [0, 3] });
    const share = mac.world.world().placements[`${exam.id}@${today}`]!.portionMin!;
    const { days: [plan] } = await claude.call("get_plan");
    expect(plan.tasks).toMatchObject([{ id: exam.id, portion_min: share }]);
    expect(plan.planned_min).toBeLessThanOrEqual(plan.limit_min);

    // Зробили сьогоднішнє й сказали, скільки ще: частку дня закрито, справа триває.
    const { task } = await claude.call("set_task_status", { id: exam.id, status: "partly_done", actual_min: share, left_min: 300 });
    expect(task).toMatchObject({ status: "open", spent_min: share, left_min: expect.any(Number), little_by_little: { share_today_done: true } });
    expect((await claude.call("get_plan")).days[0].tasks).toMatchObject([{ id: exam.id, portion_done: true }]);
    await mac.sync();
    expect(at(exam.id)).toMatchObject({ state: "open", left: { min: 300, spent: share, by: "min" } });
    // Нова оцінка всієї справи скасовує сказане про залишок.
    await claude.call("update_task", { id: exam.id, estimate_min: 700, little_by_little: { min_per_day: 60 } });
    await mac.sync();
    expect(at(exam.id)).toMatchObject({ estimateMin: 700, left: null, pace: { min: 60, days: null } });
    expect((await claude.call("update_task", { id: exam.id, little_by_little: { min_per_day: 30 } })).task.little_by_little).toMatchObject({ days_fall_short_by_min: expect.any(Number), needed_per_day_min: expect.any(Number) });
    expect((await claude.call("update_task", { id: exam.id, little_by_little: null })).task.little_by_little).toBeUndefined();

    // Без таймера й без слів про залишок записувати нічого.
    const { added: [essay] } = await claude.call("add_tasks", { tasks: [{ title: "Твір", estimate_min: 100 }] });
    expect(await claude.call("set_task_status", { id: essay.id, status: "partly_done" })).toContain("how much is left");
    expect(await claude.call("set_task_status", { id: essay.id, status: "done", left: "about_half" })).toContain("partly_done");
    expect((await claude.call("set_task_status", { id: essay.id, status: "partly_done", left: "about_half" })).task).toMatchObject({ status: "open", spent_min: expect.any(Number) });

    // Часу на день людина не знає, рахує програма: Claude має знати, що це здогад. Сказане людиною вже ні.
    await mac.put([{ table: "me", id: "me", set: { free: null, auto: [0, 1, 2, 3, 4, 5, 6] } }]);
    expect((await claude.call("get_plan", { days: 2 })).days).toMatchObject([{ limit_is_a_guess: true }, { limit_is_a_guess: true }]);
    await mac.put([{ table: "days", id: today, set: { free: 300 } }]);
    const now = await claude.call("get_plan");
    expect(now.days[0].limit_is_a_guess).toBeUndefined();
    const clock = clockOf(Date.now(), ZONE).day; // після півночі це вже не today
    expect(now).toMatchObject({ today, day_ends_at: expect.stringMatching(/^\d\d:\d\d$/) });
    expect(now.clock_date).toBe(clock === today ? undefined : clock);

    // Людина ще не лягала: її день триває, а Claude бачить і дату на годиннику.
    const before = addDays(today, -1);
    await mac.put([{ table: "days", id: before, set: { seen: true, up: { at: Date.now() - 60_000, by: Date.now() + 3 * 3_600_000 } } }]);
    expect(await claude.call("get_plan")).toMatchObject({ today: before, clock_date: clock });
    await mac.put([{ table: "days", id: today, set: { seen: true } }]);
    expect((await claude.call("get_plan")).today).toBe(today);
  });

  test("ритми й поїздка: до свого дня справа спить, поїздка звільняє свої дні", async () => {
    const inDays = (n: number) => addDays(today, n), names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
    const { added: [bins, swim, rent, birthday] } = await claude.call("add_tasks", { tasks: [
      { title: "Винести сміття", repeat: { weekdays: [names[weekday(inDays(2))]] } }, { title: "Басейн", repeat: { times_a_week: 3 } }, { title: "Квартплата", repeat: { day_of_month: 31 } },
      { title: "День народження мами", event: { day: inDays(20) }, repeat: { day_of_month: Number(inDays(20).slice(8)), month: Number(inDays(20).slice(5, 7)) } },
    ] });
    expect(bins).toMatchObject({ comes_back_on: inDays(2) });
    expect(swim).toMatchObject({ unplanned: true });
    await mac.sync();
    const at = (id: string) => mac.world.world().cards[id]!;
    expect(at(bins.id)).toMatchObject({ state: "sleeping", until: inDays(2), due: inDays(2), repeat: { days: [weekday(inDays(2))] } });
    expect(at(swim.id).repeat).toMatchObject({ times: 3 });
    expect(at(rent.id).repeat).toMatchObject({ date: 31 });
    expect(at(birthday.id)).toMatchObject({ at: { day: inDays(20) }, repeat: { month: Number(inDays(20).slice(5, 7)) - 1 } });
    // Дні тижня беремо поза поїздкою, інакше тест падав би залежно від того, якого дня його пустили.
    const swimDays = [weekday(inDays(1)), weekday(inDays(2))].sort().map((n) => names[n]);
    expect((await claude.call("update_task", { id: swim.id, repeat: { weekdays: swimDays } })).task.repeat).toEqual({ weekdays: swimDays });

    const { added: [report] } = await claude.call("add_tasks", { tasks: [{ title: "Звіт", estimate_min: 60, day: inDays(4), due: inDays(5) }] });
    const { added: [trip], days } = await claude.call("add_tasks", { tasks: [{ title: "Карпати", event: { day: inDays(3), until: inDays(6) } }] });
    expect(trip).toMatchObject({ event: { day: inDays(3), until: inDays(6) }, taken_off_those_days: [{ id: report.id, title: "Звіт" }], deadlines_on_those_days: [{ id: report.id }] });
    expect(days.map((each: any) => [each.kind, each.free_from_tasks_because_of])).toEqual(Array(4).fill(["off", "Карпати"]));
    const { days: [plan] } = await claude.call("get_plan", { from: inDays(5), suggest: true });
    expect(plan.suggested).toBeUndefined();
    expect(plan.tasks).toMatchObject([{ id: trip.id, lasts_until: inDays(6) }]);
    // Гості: справи йдуть як завжди.
    await claude.call("update_task", { id: trip.id, event: { day: inDays(3), until: inDays(6), other_tasks_go_on: true } });
    expect((await claude.call("move_tasks", { moves: [{ id: report.id, day: inDays(4) }] })).moves[0]).toMatchObject({ planned_on: inDays(4) });

    for (const [bad, why] of [
      [{ repeat: {} }, "give one of"], [{ repeat: { every_days: 2, times_a_week: 2 } }, "choose one"], [{ repeat: { every_days: 2, month: 2 } }, "needs day_of_month"], [{ repeat: { weekdays: ["Someday"] } }, "expected one of"],
      [{ event: { day: inDays(4), until: inDays(2) } }, "until is before day"], [{ event: { day: inDays(4), other_tasks_go_on: true } }, "give until too"], [{ event: { day: inDays(4) }, little_by_little: {} }, "not for an event"],
    ] as const) expect(await claude.call("add_tasks", { tasks: [{ title: "x", ...bad }] })).toContain(why);
  });

  test("закритий людиною день не відкрити", async () => {
    await mac.put(closeDay(mac.view()).changes);
    const { added: [one] } = await claude.call("add_tasks", { tasks: [{ title: "Ще одна", estimate_min: 10, day: today }] });
    expect(one.not_planned).toContain("closed this day");
    // Але вже зроблене записати можна: це сталося.
    const { added: [two] } = await claude.call("add_tasks", { tasks: [{ title: "Винести сміття", done: true, actual_min: 5 }] });
    expect(two.done).toBe(true);
  });

  test("повтор того самого запиту не подвоює справ", async () => {
    const same = { tasks: [{ title: "Квитки", estimate_min: 15 }] };
    const [first, second] = [await claude.call("add_tasks", same), await claude.call("add_tasks", same)];
    expect(second).toEqual(first);
    const both = await Promise.all([1, 2].map(() => claude.call("add_goal", { title: "Ціль", sections: ["а"] })));
    expect(both[0]).toEqual(both[1]);
    await mac.sync();
    expect(cards(mac)).toHaveLength(1);
    expect(Object.keys(mac.world.world().goals)).toHaveLength(1);
    await server.shift(2 * MINUTE);
    await claude.call("add_tasks", same);
    await server.shift(0);
    expect((await claude.call("list_tasks")).total).toBe(2);

    // Так само з пунктами, відсіками, розпилом на дрібне й відпрацьованим часом.
    const id = second.added[0].id, goal = Object.keys(mac.world.world().goals)[0];
    const parts = ["Знайти", "Порівняти"].map((title) => ({ title, estimate_min: 5 }));
    for (const [name, args] of [
      ["update_task", { id, add_steps: ["паспорт"] }], ["split_task", { id, parts }], ["update_goal", { id: goal, add_sections: ["б"] }],
      ["set_task_status", { id, status: "partly_done", actual_min: 20, left: "about_half" }],
    ] as const) expect(await claude.call(name, args)).toEqual(await claude.call(name, args));
    const [task] = (await claude.call("list_tasks")).tasks.filter((each: any) => each.id === id);
    expect(task).toMatchObject({ spent_min: 20, steps: [{ title: "паспорт" }, { title: "Знайти" }, { title: "Порівняти" }] });
    expect((await claude.call("list_goals")).goals[0].sections).toHaveLength(2);
  });

  test("четверта ціль чекає, доки людина вибере", async () => {
    await mac.put([1, 2, 3].map((n) => newGoal(mac.now(), `g${n}`, `Ціль ${n}`)));
    const { goal, note } = await claude.call("add_goal", { title: "Четверта", sections: ["Початок"] });
    expect([goal.state, note]).toEqual(["asleep", expect.stringContaining("three goals")]);
    expect(await claude.call("update_goal", { id: goal.id, state: "active" })).toContain("The person chooses");

    // Програму кілька днів не відкривали: Claude бачить те саме, що побачила б людина, відкривши її зараз.
    const ago = (n: number) => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10);
    await mac.put([
      newCard(mac.world.world(), mac.now(), "daily", "Ліки", { repeat: { everyDays: 1, from: "calendar" }, due: ago(4) }),
      newCard(mac.world.world(), mac.now(), "trip", "Похід", { at: { day: ago(4), to: ago(2), min: 720, roadMin: 0, noHour: true } }),
    ]);
    expect((await claude.call("list_tasks")).tasks).toMatchObject([{ id: "daily", due: today }]);
  });

  test("усі дії змінити, розділити й перенести", async () => {
    const tomorrow = new Date(Date.parse(today) + DAY).toISOString().slice(0, 10);
    const { added: [a, b] } = await claude.call("add_tasks", { tasks: [{ title: "Стаття", estimate_min: 60, day: today }, { title: "Лист" }] });
    await claude.call("update_task", { id: a.id, title: "Стаття про море", due: tomorrow, done_when: "Надіслано", energy: "heavy", add_steps: ["план"] });
    const { tasks: [found] } = await claude.call("list_tasks", { query: "МОРЕ" });
    expect(found).toMatchObject({ title: "Стаття про море", due: tomorrow, done_when: "Надіслано", planned_on: [today], energy: "heavy", steps: [{ title: "план" }] });
    await claude.call("update_task", { id: a.id, due: null, mark_steps: [{ id: found.steps[0].id, done: true }] });
    const moved = await claude.call("move_tasks", { moves: [{ id: a.id, day: tomorrow }, { id: b.id, day: today }, { id: "нема", day: today }] });
    expect(moved.moves).toMatchObject([{ planned_on: tomorrow }, { planned_on: today }, { not_moved: expect.stringContaining("no task") }]);
    const split = await claude.call("split_task", { id: a.id, parts: [{ title: "Чернетка", estimate_min: 30 }, { title: "Правка", estimate_min: 30 }] });
    expect(split.tasks).toMatchObject([{ title: "Чернетка", planned_on: [tomorrow] }, { title: "Правка" }]);
    expect((await claude.call("set_task_status", { id: b.id, status: "waiting", until: tomorrow })).task).toMatchObject({ status: "waiting", until: tomorrow });
    expect((await claude.call("list_tasks", { status: "waiting" })).total).toBe(1);
    await claude.call("move_tasks", { moves: [{ id: split.tasks[0].id, day: null }] });
    expect((await claude.call("list_tasks", { unplanned: true })).total).toBe(2);
    await mac.sync();
    expect(cards(mac).find((card) => card.id === a.id)).toMatchObject({ due: null, checks: [{ done: true }] });

    // «Десь годину-три»: проміжок доходить до пристрою цілим, а нове число його заступає.
    const { added: [essay] } = await claude.call("add_tasks", { tasks: [{ title: "Твір", estimate_range: { from_min: 60, to_min: 180 } }] });
    await mac.sync();
    const at = () => mac.world.world().cards[essay.id]!;
    expect(at()).toMatchObject({ estimateMin: 105, estimateRange: { from: 60, to: 180 } });
    const seen = (await claude.call("list_tasks", { query: "Твір" })).tasks[0];
    expect(seen).toMatchObject({ estimate_range: { from_min: 60, to_min: 180 }, forecast_min: 150 });
    expect(seen.estimate_min).toBeUndefined();
    expect(await claude.call("update_task", { id: essay.id, estimate_min: 30, estimate_range: { from_min: 60, to_min: 90 } })).toContain("cannot go together");
    expect(await claude.call("add_tasks", { tasks: [{ title: "Лист", estimate_range: { from_min: 60, to_min: 60 } }] })).toContain("greater than from_min");
    const { task: exact } = await claude.call("update_task", { id: essay.id, estimate_min: 45 });
    expect(exact).toMatchObject({ estimate_min: 45 });
    expect(exact.estimate_range).toBeUndefined();
    await mac.sync();
    expect(at()).toMatchObject({ estimateMin: 45, estimateRange: null });
  });

  test("помилки в даних пояснено, і нічого не змінено", async () => {
    for (const [name, args, words] of [
      ["add_tasks", { tasks: [] }, "1 to 30 items"],
      ["add_tasks", { tasks: [{ title: "  " }] }, "must not be empty"],
      ["add_tasks", { tasks: [{ title: "x", day: "2026-02-30" }] }, "real date"],
      ["add_tasks", { tasks: [{ title: "добра" }, { title: "x", day: "2020-01-01" }] }, "in the past"],
      ["add_tasks", { tasks: [{ title: "x", section_id: "constructor" }] }, "no open section"],
      ["add_tasks", { tasks: [{ title: "x", force: true }] }, 'unknown field "force"'],
      ["update_task", { id: "__proto__", title: "x" }, "There is no task"],
      ["update_task", { title: "x" }, '"id" is required'],
      ["set_task_status", { id: "x", status: "deleted" }, "expected one of done"],
      ["get_plan", { days: 1.5 }, "expected integer"],
    ] as const) expect(await claude.call(name, args)).toContain(words);
    await expect(claude.client.callTool({ name: "delete_task", arguments: {} })).rejects.toThrow(/Unknown tool/);
    await mac.sync();
    expect(cards(mac)).toEqual([]);
  });
});

describe("протокол", () => {
  let access: string;
  beforeAll(async () => { access = (await grant(boss)).tokens.access_token; });

  test("без ключа відповідь каже, де взяти дозвіл", async () => {
    for (const method of ["GET", "POST", "DELETE"]) {
      const response = await server.fetch("/mcp", { method });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${server.base}/.well-known/oauth-protected-resource/mcp", scope="plan"`);
    }
    for (const path of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-protected-resource"]) {
      expect(await (await server.fetch(path)).json()).toMatchObject({ resource: `${server.base}/mcp`, authorization_servers: [server.base] });
    }
    const meta = (await (await server.fetch("/.well-known/oauth-authorization-server")).json()) as any;
    expect(meta).toMatchObject({ issuer: server.base, code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] });
    expect((await server.fetch("/.well-known/other")).status).toBe(404);
  });

  test("нове покоління звіряє заголовки з тілом", async () => {
    const version = "2026-07-28";
    const modern = (method: string, params: object = {}) => ({ jsonrpc: "2.0", id: 7, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": version } } });
    const headers = (method: string, extra = {}) => ({ "mcp-protocol-version": version, "mcp-method": method, ...extra });
    expect((await rpc(access, modern("server/discover"), headers("server/discover"))).body.result).toMatchObject({ resultType: "complete", supportedVersions: expect.arrayContaining([version, "2025-11-25"]) });
    expect(await rpc(access, modern("tools/list"), headers("tools/call"))).toMatchObject({ status: 400, body: { id: 7, error: { code: -32020 } } });
    expect(await rpc(access, modern("tools/list"))).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
    expect(await rpc(access, modern("tools/call", { name: "get_plan" }), headers("tools/call", { "mcp-name": "add_tasks" }))).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
    const wrapped = `=?base64?${Buffer.from("get_plan").toString("base64")}?=`;
    expect((await rpc(access, modern("tools/call", { name: "get_plan" }), headers("tools/call", { "mcp-name": wrapped }))).body.result.isError).toBe(false);
    expect(await rpc(access, modern("resources/list"), headers("resources/list"))).toMatchObject({ status: 404, body: { error: { code: -32601 } } });
    const future = { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2099-01-01" } } };
    expect(await rpc(access, future, { "mcp-protocol-version": "2099-01-01" })).toMatchObject({ status: 400, body: { error: { code: -32022, data: { requested: "2099-01-01" } } } });
  });

  test("незвичні запити", async () => {
    expect((await rpc(access, { jsonrpc: "2.0", id: "a", method: "ping" })).body).toEqual({ jsonrpc: "2.0", id: "a", result: {} });
    expect(await rpc(access, { jsonrpc: "2.0", method: "notifications/initialized" })).toMatchObject({ status: 202, body: null });
    expect(await rpc(access, [list])).toMatchObject({ status: 400, body: { error: { code: -32600 } } });
    expect(await rpc(access, { ...list, method: "prompts/list" })).toMatchObject({ status: 200, body: { error: { code: -32601 } } });
    expect((await server.fetch("/mcp", { headers: bearer(access) })).status).toBe(405);
    expect((await server.fetch("/mcp", { method: "POST", headers: { ...bearer(access), "content-type": "application/json" }, body: "{" })).status).toBe(400);
    expect((await rpc(access, add([{ title: "x".repeat(200_000) }]))).status).toBe(413);
    expect((await rpc(access, list, { origin: "https://evil.example" })).status).toBe(403);
    expect((await rpc(access, list, { origin: "https://claude.ai" })).status).toBe(200);
  });

  test("забагато запитів поспіль: зачекай", async () => {
    const { tokens } = await grant(mac);
    const answers = await Promise.all(Array.from({ length: 140 }, () => rpc(tokens.access_token, list)));
    const refused = answers.filter((each) => each.status === 429);
    expect(refused.length).toBeGreaterThan(5);
    expect(Number(refused[0]!.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
