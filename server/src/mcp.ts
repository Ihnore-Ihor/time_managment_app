/**
 * Мова, якою говорить Claude: Model Context Protocol поверх звичайних POST.
 *
 * Сервер не пам'ятає розмов: кожен запит має свій ключ і дістає свою відповідь.
 * Тому тут живуть обидва покоління протоколу: нове (2026-07-28), де запит сам
 * каже свою версію, і давніші, що починають з `initialize`.
 */
import type { ErrorCode, Language } from "../../packages/sync/src/protocol.ts";
import type { Result } from "./errors.ts";
import { TOOLS } from "./tools.ts";

const MODERN = ["2026-07-28"];
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const VERSION_KEY = "io.modelcontextprotocol/protocolVersion";

export const MCP_BODY_BYTES = 128 * 1024;

const SERVER = { name: "plavnyk", title: "Плавник · Driftwood", version: "1.0.0" };

const INSTRUCTIONS = `Плавник (Driftwood in English) is this person's own time manager, styled as a small harbour. Tasks without a day float in the Water (Вода). A day is a Sheet (Аркуш) with a time limit. Goals are boats in the Shipyard (Верф), built from sections (відсіки).
- estimate_min, or estimate_range when they are not sure ("an hour or two"), is what the person thinks, in their own hands-on time: hours that a computer, somebody else or you work alone do not take room in their day. It is optional: leave both out when they have not said, and do not press for a number. forecast_min is what the app expects from their history, and that is what takes room in a day.
- The day's limit protects the person from overworking. A task that does not fit is refused, with options. Only the person can go over the limit, in the app. The limit is about plans: work already done is always saved with set_task_status, on a full day and for a task that was not planned too.
- A task with an event has a fixed time (appointment, train). The app reminds about events, deadlines and remind_at on the person's devices by their own notification settings; do not add reminders nobody asked for.
- Many tasks have no exact day, and that is fine. Never invent a date, a deadline or an estimate just to fill a field: put what is known into when (a rough period, what it comes after, waiting for a reply, important, someday). When the awaited date becomes known, save it, and the app works out the rest and asks the person.
- Many tasks take more than one sitting, and nobody works on them around the clock. Give such a task little_by_little, and the app counts each day's share from what is left. Do not make a copy for every day. If something was not finished, use status partly_done with what the person said about how much is left. A missed day or turn is not a debt: never suggest doubling the next one.
- Tasks can be linked in just two ways. One after another: when.after_id with in_order, plus days_after for a pause. By a day before something: due_before, for getting ready for an event whose date may move. Link tasks only when the person says so or the order is plain from the plan; for either-or, or errands done together, one task with steps is simpler.
- A big plan is a pile only if everything in it is open at once. The Water shows the nearest step of each goal and whatever presses now; the rest waits inside its goal and comes up by itself when its turn comes. So write down a long plan with its order: each later step gets when (after_id, or after_item within one call, or a rough period; after_ids or after_items when several things must be done first), and one or two steps per goal stay open. Things shorter than 15 minutes go into steps of one task. When you have added a plan, tell the person the nearest step of each goal (next_steps), not how many tasks there are, unless they ask.
- Nothing can be deleted from here. To drop a task or close a goal, the person uses the app.
- Changes reach the person's devices within about a minute while the app is open.`;

const WHY: Partial<Record<ErrorCode, string>> = {
  blocked: "The owner of this server has paused syncing for this person.",
  "rate-limited": "Too many requests in a row. Wait a few seconds.",
  "daily-limit": "This person has reached the daily limit of changes on the free server. It resets at midnight UTC.",
  "storage-full": "The server is out of space for this person.",
  unauthorized: "The person has disconnected Claude in the app's settings.",
};

type Id = string | number;
interface Call { id?: Id; method: string; params: Record<string, unknown> }

const HEADERS = { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const send = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const fail = (status: number, id: Id | null, code: number, message: string, data?: object) =>
  send(status, { jsonrpc: "2.0", id, error: { code, message, ...(data && { data }) } });

export interface Caller {
  language: Language;
  act(tool: string, args: string): Promise<Result<{ text: string; failed: boolean }>>;
}

export async function answerMcp(request: Request, body: string, caller: Caller): Promise<Response> {
  let call: Call;
  try {
    call = readCall(JSON.parse(body));
  } catch (error) {
    return error instanceof SyntaxError ? fail(400, null, -32700, "Parse error") : fail(400, null, -32600, "Invalid request: expected one JSON-RPC request");
  }
  // Сповіщення відповіді не потребують, а розмов тут не пам'ятають.
  if (call.id === undefined) return new Response(null, { status: 202 });

  const { id, method, params } = call;
  const meta = (params["_meta"] ?? {}) as Record<string, unknown>;
  const header = request.headers.get("mcp-protocol-version");
  const modern = meta[VERSION_KEY] !== undefined || (header !== null && !LEGACY.includes(header));
  if (modern) {
    const version = meta[VERSION_KEY] ?? header;
    if (header !== version) return fail(400, id, -32020, "Header mismatch: MCP-Protocol-Version does not match the request");
    if (!MODERN.includes(version as string)) return fail(400, id, -32022, "Unsupported protocol version", { supported: [...MODERN, ...LEGACY], requested: version });
    if (request.headers.get("mcp-method") !== method) return fail(400, id, -32020, "Header mismatch: Mcp-Method does not match the request");
    if (method === "tools/call" && readName(request) !== params["name"]) return fail(400, id, -32020, "Header mismatch: Mcp-Name does not match the request");
  }
  const reply = (result: object) => send(200, {
    jsonrpc: "2.0", id,
    result: modern ? { resultType: "complete", ...result, _meta: { "io.modelcontextprotocol/serverInfo": SERVER } } : result,
  });
  const cached = modern ? { ttlMs: 300_000, cacheScope: "private" } : {};

  if (modern && method === "server/discover") {
    return reply({ supportedVersions: [...MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...cached });
  }
  if (!modern && method === "initialize") {
    const asked = params["protocolVersion"] as string;
    return reply({ protocolVersion: LEGACY.includes(asked) ? asked : LEGACY[0], capabilities: { tools: {} }, serverInfo: SERVER, instructions: INSTRUCTIONS });
  }
  if (!modern && method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools: describe(caller.language), ...cached });
  if (method === "tools/call") {
    const { name, arguments: args = {} } = params;
    if (!TOOLS.some((tool) => tool.name === name)) return fail(200, id, -32602, `Unknown tool: ${String(name).slice(0, 100)}`);
    if (typeof args !== "object" || args === null || Array.isArray(args)) return fail(200, id, -32602, "Tool arguments must be an object");
    const answer = await caller.act(name as string, JSON.stringify(args));
    const { text, failed } = answer.error ? { text: `${WHY[answer.error.code] ?? "Something broke on the server. Try once more."} Nothing was changed.`, failed: true } : answer.ok;
    return reply({ content: [{ type: "text", text }], isError: failed });
  }
  return fail(modern ? 404 : 200, id, -32601, `Method not found: ${method.slice(0, 100)}`);
}

function readCall(value: unknown): Call {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new TypeError();
  const { jsonrpc, id, method, params = {} } = value as Record<string, unknown>;
  const idFits = id === undefined || typeof id === "string" || Number.isInteger(id);
  if (jsonrpc !== "2.0" || typeof method !== "string" || !idFits || typeof params !== "object" || params === null || Array.isArray(params)) throw new TypeError();
  return { method, params: params as Record<string, unknown>, ...(id !== undefined && { id: id as Id }) };
}

/** Не-ASCII у заголовку приходить загорнутим у base64. */
function readName(request: Request): string | null {
  const value = request.headers.get("mcp-name");
  const wrapped = value && /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(value);
  if (!wrapped) return value;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(wrapped[1]!), (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

function describe(language: Language): object[] {
  return TOOLS.map((tool) => ({
    name: tool.name, title: tool.title[language], description: tool.description, inputSchema: tool.input,
    // Чесно: заміна написаного тексту не є «лише додаванням», тож про неї Claude питає щоразу.
    annotations: { title: tool.title[language], readOnlyHint: tool.reads === true, destructiveHint: tool.replaces === true, idempotentHint: !tool.adds, openWorldHint: false },
  }));
}
