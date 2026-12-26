/**
 * Вхідні двері. Програму Cloudflare віддає сама, не будячи цей код; сюди
 * доходять лише /api/* і двері для Claude: /mcp та /.well-known/*.
 */
import { hashCode, normalizeCode, INVITE_LENGTH, LINK_LENGTH } from "../../packages/sync/src/codes.ts";
import { sha256Text } from "../../packages/sync/src/bytes.ts";
import { LIMITS, type Language } from "../../packages/sync/src/protocol.ts";
import { failure, reply, respond, type Result } from "./errors.ts";
import { answerMcp, MCP_BODY_BYTES } from "./mcp.ts";
import { askToSignIn, authorize, register, resourceMetadata, serverMetadata, token, unpack, type Doors } from "./oauth.ts";
import { Person } from "./person.ts";
import { isPushAddress, isPushKey } from "./push.ts";
import { Registry } from "./registry.ts";
import type { PushRow } from "./ringer.ts";

export { Person, Registry };

export interface Env {
  PERSON: DurableObjectNamespace<Person>;
  REGISTRY: DurableObjectNamespace<Registry>;
  /** Код, за яким уперше входить власник. Секрет; після входу власника не діє. */
  OWNER_CODE?: string;
}

interface Key {
  person: string;
  device: string;
  hash: string;
  stub: DurableObjectStub<Person>;
}

const HASH_RE = /^[A-Za-z0-9_-]{43}$/;
const DEVICE_RE = /^[0-9a-z]{12}$/;

export default {
  async fetch(request, env): Promise<Response> {
    try {
      return await route(request, env);
    } catch (error) {
      // Повний слід лише у власному журналі сервера; назовні жодних подробиць.
      console.error("unhandled", error instanceof Error ? error.stack : String(error));
      return respond(failure("server"));
    }
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const [root, area, item, ...rest] = url.pathname.split("/").slice(1);
  if (url.pathname === "/mcp") return mcp(request, env, url.origin);
  if (root === ".well-known" && request.method === "GET") return wellKnown(url);
  if (root !== "api" || rest.length > 0) return respond(failure("not-found"));
  const what = `${request.method} ${area}${item === undefined ? "" : "/*"}`;
  const registry = env.REGISTRY.get(env.REGISTRY.idFromName("registry"));
  if (area === "oauth") return oauth(request, env, registry, `${request.method} ${item}`);

  switch (what) {
    case "GET health":
      return reply({ ok: true, ready: Boolean(env.OWNER_CODE), ...(await registry.health()) });
    case "POST join":
      return respond(await join(request, env, registry));
    case "POST link":
      return respond(await link(request, env, registry));
    case "POST recover":
      return respond(await recover(request, env, registry));
  }

  const key = await readKey(request, env);
  if (!key) return respond(failure("unauthorized"));

  if (what === "POST sync") {
    const body = await readBody(request, LIMITS.syncBodyBytes);
    if (body.error) return respond(body);
    const answer = await key.stub.sync(key.device, key.hash, body.ok);
    return answer.error ? respond(answer) : reply(answer.ok);
  }
  if (what === "GET devices") return respond(await key.stub.devices(key.device, key.hash));
  if (what === "DELETE devices/*") {
    const answer = await key.stub.revoke(key.device, key.hash, item!, url.searchParams.get("wipe") === "1");
    // Відключений пристрій міг щойно видати код для ще одного: такий код теж гасимо.
    if (!answer.error) await registry.dropLinks(key.person);
    return respond(answer);
  }

  if (what === "GET agents") return respond(await key.stub.agentList(key.device, key.hash));
  if (what === "DELETE agents/*") return respond(await key.stub.dropAgent(key.device, key.hash, item!));

  const kind = what === "DELETE me" ? "leaving" : request.method === "GET" ? "usual" : "rare";
  const session = await key.stub.authorize(key.device, key.hash, kind);
  if (session.error) return respond(session);

  switch (what) {
    case "GET me":
      return reply({ person: key.person, ...session.ok });
    case "POST link-codes":
      return reply(await registry.createLink(key.person));
    case "POST agent-codes": {
      const body = await readJson(request);
      if (body.error) return respond(body);
      const { zone, language } = body.ok;
      if (!isZone(zone) || (language !== "uk" && language !== "en")) return respond(failure("bad-request"));
      return reply(await registry.createAgentCode(key.person, { device: key.device, zone, language }));
    }
    case "GET push":
      return reply({ key: (await registry.vapid()).key });
    case "PUT push": {
      const body = await readJson(request);
      if (body.error) return respond(body);
      const { endpoint, p256dh, auth, language, names, zone } = body.ok;
      if (!isPushAddress(endpoint) || !isPushKey(p256dh, 65) || !isPushKey(auth, 16)) return respond(failure("bad-request"));
      if ((language !== "uk" && language !== "en") || typeof names !== "boolean" || !isZone(zone)) return respond(failure("bad-request"));
      const row: PushRow = { device: key.device, endpoint, p256dh, auth, language: language as Language, names: names ? 1 : 0, zone, origin: url.origin };
      await key.stub.setPush(row, await registry.vapid());
      return reply({ done: true });
    }
    case "DELETE push":
      await key.stub.dropPush(key.device);
      return reply({ done: true });
    case "POST push/*":
      return item === "test" ? respond(await key.stub.testPush(key.device)) : respond(failure("not-found"));
    case "PUT recovery": {
      const body = await readJson(request);
      if (body.error) return respond(body);
      const { recovery } = body.ok;
      if (!isHash(recovery)) return respond(failure("bad-request"));
      return respond(await registry.setRecovery(key.person, await sha256Text(recovery)));
    }
    case "DELETE me":
      // Дані стираємо останніми: якщо обірветься раніше, ключ ще діє й можна повторити.
      await registry.removePerson(key.person);
      await key.stub.destroy();
      return reply({ done: true });
  }

  if (!["invites", "people"].includes(area ?? "")) return respond(failure("not-found"));
  if (session.ok.role !== "owner") return respond(failure("forbidden"));

  switch (what) {
    case "GET invites":
      return reply(await registry.invites());
    case "POST invites": {
      const body = await readJson(request);
      if (body.error) return respond(body);
      return respond(await registry.createInvite(cleanName(body.ok["note"]) ?? ""));
    }
    case "DELETE invites/*":
      return respond(await registry.cancelInvite(item!));
    case "GET people":
      return reply(await registry.people());
    case "PUT people/*": {
      const body = await readJson(request);
      if (body.error) return respond(body);
      const { blocked } = body.ok;
      const stub = personStub(env, item!);
      if (typeof blocked !== "boolean" || !stub) return respond(failure("bad-request"));
      const answer = await registry.setBlocked(item!, blocked);
      if (!answer.error) await stub.setBlocked(blocked);
      return respond(answer);
    }
  }
  return respond(failure("not-found"));
}

// ── Claude ───────────────────────────────────────────────────────────────

function wellKnown(url: URL): Response {
  if (["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"].includes(url.pathname)) return resourceMetadata(url.origin);
  if (url.pathname === "/.well-known/oauth-authorization-server") return serverMetadata(url.origin);
  return respond(failure("not-found"));
}

async function oauth(request: Request, env: Env, registry: RegistryStub, what: string): Promise<Response> {
  const doors: Doors = { registry, person: (id) => personStub(env, id), address: () => addressOf(request) };
  if (what === "GET authorize") return authorize(request, null, doors);
  if (what === "POST register") {
    const body = await readJson(request);
    return body.error ? respond(body) : register(body.ok);
  }
  if (what !== "POST authorize" && what !== "POST token") return respond(failure("not-found"));
  const body = await readBody(request, LIMITS.smallBodyBytes, "application/x-www-form-urlencoded");
  if (body.error) return respond(body);
  const form = new URLSearchParams(body.ok);
  return what === "POST token" ? token(new URL(request.url).origin, form, doors) : authorize(request, form, doors);
}

/** Сюди пише Claude. Чужа сторінка в браузері теж могла б, тому незнайоме походження відкидаємо. */
async function mcp(request: Request, env: Env, origin: string): Promise<Response> {
  const from = request.headers.get("origin");
  if (from !== null && ![origin, "https://claude.ai", "https://claude.com"].includes(from) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(from)) {
    return respond(failure("forbidden"));
  }
  const header = request.headers.get("authorization");
  const key = unpack("pa", /^Bearer +(\S+)$/i.exec(header ?? "")?.[1] ?? "");
  const stub = key && personStub(env, key.person);
  if (!key || !stub) return askToSignIn(origin, header !== null);
  const access = await sha256Text(key.secret);
  const agent = await stub.agent(access);
  if (agent.error) return agent.error.code === "unauthorized" ? askToSignIn(origin, true) : respond(agent);

  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  const body = await readBody(request, MCP_BODY_BYTES);
  if (body.error) return respond(body);
  return answerMcp(request, body.ok, { language: agent.ok.language, act: (tool, args) => stub.act(access, tool, args) });
}

function isZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 64) return false;
  try {
    return Boolean(new Intl.DateTimeFormat("en", { timeZone: value }));
  } catch {
    return false;
  }
}

// ── Вхід ─────────────────────────────────────────────────────────────────

type RegistryStub = DurableObjectStub<Registry>;

interface Entered {
  person: string;
  name: string;
  role: "owner" | "friend";
}

async function join(request: Request, env: Env, registry: RegistryStub): Promise<Result<Entered>> {
  const body = await readJson(request);
  if (body.error) return body;
  const code = typeof body.ok["code"] === "string" ? normalizeCode(body.ok["code"], INVITE_LENGTH) : null;
  const name = cleanName(body.ok["name"]);
  const device = readDevice(body.ok);
  const recovery = body.ok["recovery"];
  if (!code || !name || !device || !isHash(recovery)) return failure("bad-request");
  const ownerCode = env.OWNER_CODE ? normalizeCode(env.OWNER_CODE, INVITE_LENGTH) : null;
  const place = await registry.join({
    codeHash: await hashCode("invite", code),
    ownerHash: ownerCode ? await hashCode("invite", ownerCode) : null,
    // Такий ідентифікатор неможливо вгадати чи підробити: чужий рядок Cloudflare відкидає сама.
    person: env.PERSON.newUniqueId().toString(),
    name,
    recovery: await sha256Text(recovery),
    address: await addressOf(request),
  });
  if (place.error) return place;
  const stub = personStub(env, place.ok.person)!;
  await stub.create({ name, role: place.ok.role });
  return enter(stub, place.ok.person, device);
}

async function link(request: Request, env: Env, registry: RegistryStub): Promise<Result<Entered>> {
  const body = await readJson(request);
  if (body.error) return body;
  const code = typeof body.ok["code"] === "string" ? normalizeCode(body.ok["code"], LINK_LENGTH) : null;
  const device = readDevice(body.ok);
  if (!code || !device) return failure("bad-request");
  const found = await registry.useLink({
    codeHash: await hashCode("link", code), device: device.id, address: await addressOf(request),
  });
  if (found.error) return found;
  return enter(personStub(env, found.ok.person)!, found.ok.person, device);
}

async function recover(request: Request, env: Env, registry: RegistryStub): Promise<Result<Entered>> {
  const body = await readJson(request);
  if (body.error) return body;
  const recovery = body.ok["recovery"];
  const device = readDevice(body.ok);
  if (!isHash(recovery) || !device) return failure("bad-request");
  const found = await registry.findByRecovery({ recovery: await sha256Text(recovery), address: await addressOf(request) });
  if (found.error) return found;
  return enter(personStub(env, found.ok.person)!, found.ok.person, device);
}

async function enter(
  stub: DurableObjectStub<Person>,
  person: string,
  device: { id: string; name: string; hash: string },
): Promise<Result<Entered>> {
  const added = await stub.addDevice(device);
  return added.error ? added : { ok: { person, ...added.ok } };
}

// ── Читання запиту ───────────────────────────────────────────────────────

function personStub(env: Env, id: string): DurableObjectStub<Person> | null {
  try {
    return env.PERSON.get(env.PERSON.idFromString(id));
  } catch {
    return null;
  }
}

async function readKey(request: Request, env: Env): Promise<Key | null> {
  const match = /^Bearer ([0-9a-f]{64})\.([0-9a-z]{12})\.([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") ?? "");
  if (!match) return null;
  const [, person, device, secret] = match as unknown as [string, string, string, string];
  const stub = personStub(env, person);
  return stub && { person, device, hash: await sha256Text(secret), stub };
}

/** Читає не більше, ніж дозволено, хоч би що казав заголовок. */
async function readBody(request: Request, limit: number, type = "application/json"): Promise<Result<string>> {
  // Зазвичай лише JSON: звичайна форма на чужому сайті такого запиту надіслати не може.
  if (!request.headers.get("content-type")?.toLowerCase().startsWith(type)) return failure("bad-request");
  if (Number(request.headers.get("content-length") ?? 0) > limit) return failure("too-large");
  if (!request.body) return failure("bad-request");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > limit) return failure("too-large");
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { ok: new TextDecoder().decode(bytes) };
}

async function readJson(request: Request): Promise<Result<Record<string, unknown>>> {
  const body = await readBody(request, LIMITS.smallBodyBytes);
  if (body.error) return body;
  try {
    const value: unknown = JSON.parse(body.ok);
    if (typeof value === "object" && value !== null && !Array.isArray(value)) return { ok: value as Record<string, unknown> };
  } catch {
    // нижче
  }
  return failure("bad-request");
}

function isHash(value: unknown): value is string {
  return typeof value === "string" && HASH_RE.test(value);
}

function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // Без керівних і невидимих знаків, що перевертають текст.
  const clean = value.replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
  return clean === "" ? null : [...clean].slice(0, LIMITS.name).join("");
}

function readDevice(body: Record<string, unknown>): { id: string; name: string; hash: string } | null {
  const { device, deviceName, secretHash } = body;
  if (typeof device !== "string" || !DEVICE_RE.test(device) || !isHash(secretHash)) return null;
  return { id: device, name: cleanName(deviceName) ?? "Пристрій", hash: secretHash };
}

/** Адресу мережі зберігаємо лише відбитком і лише на 10 хвилин після невдалої спроби. */
async function addressOf(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  let network = ip;
  if (ip.includes(":")) {
    // У IPv6 одна людина має цілу підмережу /64: перші чотири групи, «::» розгортаємо.
    const [head = "", tail] = ip.split("::");
    const left = head === "" ? [] : head.split(":");
    const right = tail ? tail.split(":") : [];
    const zeros = tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0");
    network = [...left, ...zeros, ...right].slice(0, 4).join(":");
  }
  return sha256Text(`address-v1:${network}`);
}
