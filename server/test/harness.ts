import { createTestHarness, type TestHarness } from "wrangler";
import {
  Account, HttpTransport, MemoryStorage, Store, SyncEngine, type CollectionOptions, type Storage,
} from "../../packages/sync/src/index.ts";

export const OWNER_CODE = "TEST-0WNR-C0DE";

export interface Schema {
  cards: { title: string; note: string; minutes: number; order: string; color: string };
  settings: { hours: number };
  conflicts: { of: { coll: string; id: string; field: string }; value: string };
}

const collections: { [C in keyof Schema]?: CollectionOptions<Schema[C]> } = {
  cards: { keepBoth: ["note"], quiet: ["order"] },
};

/** Те, що може статися з одним запитом у дорозі. */
export type Mishap = "lost-request" | "lost-response" | "html-instead" | null;

export class TestServer {
  private constructor(
    private readonly harness: TestHarness,
    private readonly base: string,
  ) {}

  static async start(options: { ownerCode?: string | null } = {}): Promise<TestServer> {
    const ownerCode = options.ownerCode === undefined ? OWNER_CODE : options.ownerCode;
    const harness = createTestHarness({
      workers: [
        {
          configPath: new URL("./worker/wrangler.jsonc", import.meta.url),
          secrets: ownerCode === null ? {} : { OWNER_CODE: ownerCode },
        },
      ],
    });
    const { url } = await harness.listen();
    return new TestServer(harness, url.origin);
  }

  stop(): Promise<void> {
    return this.harness.close();
  }

  /** Перевести годинник сервера. */
  async shift(ms: number): Promise<void> {
    await this.fetch(`/test/shift?ms=${ms}`);
  }

  async dump(person?: string): Promise<Record<string, Record<string, unknown>[]>> {
    const response = await this.fetch(`/test/dump${person ? `?person=${person}` : ""}`);
    return (await response.json()) as Record<string, Record<string, unknown>[]>;
  }

  fetch(path: string, init: RequestInit = {}, ip = "10.0.0.1"): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("cf-connecting-ip", ip);
    return fetch(this.base + path, { ...init, headers });
  }
}

export interface Client {
  store: Store<Schema>;
  engine: SyncEngine<Schema>;
  account: Account<Schema>;
  storage: Storage;
  /** Лихо для наступних запитів, по одному на запит. */
  mishaps: Mishap[];
  online: boolean;
  /** Наскільки помиляється годинник пристрою. */
  skew: number;
  requests: number;
  sync(): Promise<void>;
  titles(): string[];
}

export async function makeClient(
  server: TestServer,
  options: { skew?: number; ip?: string; storage?: Storage; wall?: () => number } = {},
): Promise<Client> {
  const storage = options.storage ?? new MemoryStorage();
  const client = { storage, mishaps: [] as Mishap[], online: true, skew: options.skew ?? 0, requests: 0 } as unknown as Client;
  const wall = options.wall ?? Date.now;
  client.store = await Store.open<Schema>({ storage, collections, wall: () => wall() + client.skew });
  const fetcher = (async (path: string, init: RequestInit) => {
    if (!client.online) throw new TypeError("offline");
    client.requests++;
    const mishap = client.mishaps.shift() ?? null;
    if (mishap === "lost-request") throw new TypeError("connection reset");
    const { signal: _signal, credentials: _credentials, cache: _cache, ...rest } = init;
    const response = await server.fetch(path, rest, options.ip);
    const text = await response.text();
    if (mishap === "lost-response") throw new TypeError("connection reset");
    if (mishap === "html-instead") return new Response("<html>Увійдіть у Wi-Fi</html>");
    return new Response(text, { status: response.status });
  }) as typeof fetch;
  const http = new HttpTransport({ fetch: fetcher });
  client.engine = new SyncEngine(client.store, http);
  client.account = new Account(client.store, http, client.engine);
  client.sync = () => client.engine.sync();
  client.titles = () => client.store.list("cards").map((card) => card.title).sort();
  return client;
}

/** Власник із одним пристроєм. */
export async function owner(server: TestServer, options?: Parameters<typeof makeClient>[1]): Promise<Client> {
  const client = await makeClient(server, options);
  await client.account.join({ code: OWNER_CODE, name: "Власник", deviceName: "Mac" });
  await client.sync();
  return client;
}

/** Ще один пристрій тієї самої людини. */
export async function second(server: TestServer, first: Client, options?: Parameters<typeof makeClient>[1]): Promise<Client> {
  const client = await makeClient(server, options);
  const { code } = await first.account.createLinkCode();
  await client.account.link({ code, deviceName: "iPhone" });
  await client.sync();
  return client;
}

/** Друг за запрошенням. */
export async function friend(server: TestServer, host: Client, options?: Parameters<typeof makeClient>[1]): Promise<Client> {
  const client = await makeClient(server, options);
  const { code } = await host.account.createInvite("друг");
  await client.account.join({ code, name: "Друг", deviceName: "Windows" });
  await client.sync();
  return client;
}

/** Кілька кіл, щоб усі побачили все. */
export async function settle(...clients: Client[]): Promise<void> {
  for (let n = 0; n < 2; n++) for (const client of clients) await client.sync();
}

/** Стан пристрою без ідентифікаторів його власних міток: для порівняння двох пристроїв. */
export function contents(client: Client): string {
  const out: Record<string, unknown> = {};
  for (const record of client.store.allRecords()) {
    out[`${record.c}/${record.i}`] = Object.fromEntries(
      Object.entries(record.f).sort().map(([name, field]) => [name, [field.v, field.s]]),
    );
  }
  return JSON.stringify(Object.fromEntries(Object.entries(out).sort()));
}
