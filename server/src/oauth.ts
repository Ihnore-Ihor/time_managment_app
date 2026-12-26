/**
 * Дозвіл для Claude (OAuth 2.1): людина вводить код зі своєї програми на
 * сторінці, яку відкрив Claude, і Claude дістає ключі лише до її даних.
 *
 * Дозвіл можна віддати тільки за адресами з `clientOf`: у хмару Claude або
 * програмі на цьому ж комп'ютері. Тому реєстрація нічого не запам'ятовує, а
 * чужий сайт не може прикинутися Claude.
 */
import { hashCode, normalizeCode, LINK_LENGTH } from "../../packages/sync/src/codes.ts";
import { randomBytes, sha256Text, toBase64Url } from "../../packages/sync/src/bytes.ts";
import { ACCESS_SECONDS } from "./agents.ts";
import type { Person } from "./person.ts";
import { brokenPage, consentPage, languageOf, type Trouble } from "./page.ts";
import type { Registry } from "./registry.ts";

export const SCOPE = "plan";

const CLOUD = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

export const mcpUrl = (origin: string) => `${origin}/mcp`;

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
const refuse = (error: string, description: string, status = 400) => json({ error, error_description: description }, status);

// ── Що Claude читає перед першим входом ──────────────────────────────────

export function resourceMetadata(origin: string): Response {
  return json({
    resource: mcpUrl(origin), authorization_servers: [origin], scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"], resource_name: "Плавник · Driftwood",
  });
}

export function serverMetadata(origin: string): Response {
  return json({
    issuer: origin,
    authorization_endpoint: `${origin}/api/oauth/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    response_types_supported: ["code"], response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"], code_challenge_methods_supported: ["S256"],
    scopes_supported: [SCOPE, "offline_access"], authorization_response_iss_parameter_supported: true,
  });
}

/** Відмова, з якої Claude дізнається, де просити дозвіл. */
export function askToSignIn(origin: string, hadKey: boolean): Response {
  const parts = [...(hadKey ? ['error="invalid_token"'] : []), `resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`, `scope="${SCOPE}"`];
  const response = refuse(hadKey ? "invalid_token" : "unauthorized", "Sign in to use this server", 401);
  response.headers.set("www-authenticate", `Bearer ${parts.join(", ")}`);
  return response;
}

/** Кому належить адреса повернення: хмарі Claude, програмі на цьому комп'ютері чи нікому з них. */
function clientOf(redirect: string): "claude" | "local" | null {
  if (CLOUD.includes(redirect)) return "claude";
  if (redirect.length > 500 || !URL.canParse(redirect)) return null;
  const { protocol, hostname, username, password, hash } = new URL(redirect);
  const loopback = protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  return loopback && !username && !password && !hash ? "local" : null;
}

export function register(body: Record<string, unknown>): Response {
  const uris = body["redirect_uris"];
  const clients = Array.isArray(uris) && uris.length > 0 && uris.length <= 10 ? uris.map((uri) => (typeof uri === "string" ? clientOf(uri) : null)) : [null];
  if (clients.some((client) => client === null || client !== clients[0])) return refuse("invalid_redirect_uri", "Only Claude and programs on this computer can connect");
  return json({
    client_id: clients[0], client_id_issued_at: Math.floor(Date.now() / 1000), redirect_uris: uris,
    ...(typeof body["client_name"] === "string" && { client_name: body["client_name"].slice(0, 100) }),
    grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: SCOPE,
  }, 201);
}

// ── Сторінка дозволу ─────────────────────────────────────────────────────

export interface Doors {
  registry: DurableObjectStub<Registry>;
  person(id: string): DurableObjectStub<Person> | null;
  address(): Promise<string>;
}

export async function authorize(request: Request, form: URLSearchParams | null, doors: Doors): Promise<Response> {
  const url = new URL(request.url);
  const ask = (name: string) => url.searchParams.get(name) ?? "";
  const language = languageOf(request, url);
  const redirect = ask("redirect_uri");
  const client = clientOf(redirect);
  // Невідомій адресі нічого не повертаємо, навіть помилки.
  if (!client || ask("client_id") !== client) return brokenPage(language);

  const back = (params: Record<string, string>) => {
    const target = new URL(redirect);
    for (const [name, value] of Object.entries({ ...params, state: ask("state"), iss: url.origin })) if (value) target.searchParams.set(name, value);
    return new Response(null, { status: 303, headers: { location: target.href, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  };
  if (ask("response_type") !== "code") return back({ error: "unsupported_response_type" });
  const challenge = ask("code_challenge");
  if (ask("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back({ error: "invalid_request", error_description: "PKCE with S256 is required" });
  if (!forUs(ask("resource"), url.origin)) return back({ error: "invalid_target" });

  const host = new URL(redirect).host;
  const typed = form?.get("code")?.slice(0, 20) ?? "";
  const show = (trouble?: Trouble) => consentPage({ language, url, client, host, typed, ...(trouble && { trouble }) });
  if (!form) return show();
  if (form.get("answer") === "no") return back({ error: "access_denied" });
  const code = normalizeCode(typed, LINK_LENGTH);
  if (!code) return show("shape");

  const codeHash = await hashCode("agent", code);
  const request_ = await sha256Text(JSON.stringify([challenge, redirect]));
  const found = await doors.registry.useAgentCode({ codeHash, request: request_, address: await doors.address() });
  if (found.error) return show(found.error.code);
  const { person, ...from } = found.ok;
  // Той самий код і той самий запит дають те саме підключення, навіть якщо кнопку натиснули двічі.
  const id = (await sha256Text(`agent:${codeHash}:${request_}`)).toLowerCase().replace(/[^0-9a-z]/g, "").slice(0, 12).padEnd(12, "0");
  const secret = newSecret();
  const added = await doors.person(person)!.addAgent({ ...from, id, redirect, host: client === "claude" ? host : "localhost", client, challenge, code: await sha256Text(secret) });
  if (added.error) return show(added.error.code);
  return back({ code: pack("pc", person, secret) });
}

// ── Ключі ────────────────────────────────────────────────────────────────

const newSecret = () => toBase64Url(randomBytes(32));
/** Перша частина каже, що це за ключ, друга в чиїй базі його шукати. */
const pack = (kind: "pa" | "pr" | "pc", person: string, secret: string) => `${kind}.${person}.${secret}`;

export function unpack(kind: "pa" | "pr" | "pc", token: string): { person: string; secret: string } | null {
  const match = /^(p[arc])\.([0-9a-f]{64})\.([A-Za-z0-9_-]{43})$/.exec(token);
  return match && match[1] === kind ? { person: match[2]!, secret: match[3]! } : null;
}

/** Ключ діє лише для цього сервера; якщо просять для іншого, це не до нас. */
const forUs = (resource: string, origin: string) => resource === "" || [mcpUrl(origin), origin, `${origin}/`].includes(resource);

export async function token(origin: string, form: URLSearchParams, doors: Doors): Promise<Response> {
  const field = (name: string) => form.get(name) ?? "";
  if (!forUs(field("resource"), origin)) return refuse("invalid_target", "This server issues keys only for itself");
  const invalid = () => refuse("invalid_grant", "The person needs to allow access again");
  const next = { access: newSecret(), refresh: newSecret() };
  const hashes = { access: await sha256Text(next.access), refresh: await sha256Text(next.refresh) };

  let from: Parameters<Person["renewAgent"]>[0];
  let owner: { person: string; secret: string } | null;
  if (field("grant_type") === "authorization_code") {
    owner = unpack("pc", field("code"));
    if (!owner) return invalid();
    from = {
      code: await sha256Text(owner.secret), client: field("client_id"), redirect: field("redirect_uri"),
      challenge: await sha256Text(field("code_verifier")),
    };
  } else if (field("grant_type") === "refresh_token") {
    owner = unpack("pr", field("refresh_token"));
    if (!owner) return invalid();
    from = { refresh: await sha256Text(owner.secret) };
  } else return refuse("unsupported_grant_type", "Expected authorization_code or refresh_token");

  const renewed = await doors.person(owner.person)?.renewAgent(from, hashes);
  if (!renewed) return invalid();
  return json({
    access_token: pack("pa", owner.person, next.access), token_type: "Bearer", expires_in: ACCESS_SECONDS,
    refresh_token: pack("pr", owner.person, next.refresh), scope: SCOPE,
  });
}
