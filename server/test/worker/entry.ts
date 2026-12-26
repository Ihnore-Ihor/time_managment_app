/** Той самий сервер, але годинник переводять тести. У справжню збірку не входить. */
import worker, { Person as RealPerson, Registry as RealRegistry, type Env } from "../../src/worker.ts";

let shift = 0;
/** Служби сповіщень Google й Apple у тестах немає: конверти складаємо сюди. */
let posted: { url: string; headers: Record<string, string>; body: string }[] = [];
let answer = 201;

/** Лічить записані рядки так, як їх рахує Cloudflare. */
function counting(sql: SqlStorage, count: { written: number }): SqlStorage {
  return new Proxy(sql, {
    get(target, key) {
      if (key !== "exec") {
        const value = Reflect.get(target, key, target) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      }
      return (query: string, ...bindings: unknown[]) => {
        const cursor = target.exec(query, ...bindings);
        count.written += cursor.rowsWritten;
        return cursor;
      };
    },
  });
}

export class Person extends RealPerson {
  private readonly count = { written: 0 };
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    (this as unknown as { sql: SqlStorage }).sql = counting(ctx.storage.sql, this.count);
  }
  protected override now(): number {
    return Date.now() + shift;
  }
  protected override async post(url: string, init: { headers: Record<string, string>; body: Uint8Array }): Promise<{ status: number }> {
    if (answer === 0) throw new TypeError("network");
    posted.push({ url, headers: init.headers, body: btoa(String.fromCharCode(...init.body)) });
    return { status: answer };
  }
  override async fetch(request: Request): Promise<Response> {
    if (request.url.endsWith("/alarm")) {
      const at = await this.ctx.storage.getAlarm();
      await this.ctx.storage.deleteAlarm();
      await this.alarm();
      return Response.json({ was: at === null ? null : at + shift, next: await this.ctx.storage.getAlarm().then((next) => next === null ? null : next + shift) });
    }
    if (request.url.endsWith("/cost")) return Response.json({ ...this.count, bytes: this.ctx.storage.sql.databaseSize });
    return dump(this.ctx.storage.sql);
  }
}

const TABLES = ["pushes", "heard", "secrets", "people", "invites", "links", "failures", "meta", "devices", "records", "agents", "agent_keys", "agent_adds", "agent_codes"];

function dump(sql: SqlStorage): Response {
  const known = new Set(sql.exec<{ name: string }>("SELECT name FROM sqlite_master").toArray().map((row) => row.name));
  return Response.json(
    Object.fromEntries(TABLES.filter((name) => known.has(name)).map((name) => [name, sql.exec(`SELECT * FROM ${name}`).toArray()])),
  );
}

export class Registry extends RealRegistry {
  protected override now(): number {
    return Date.now() + shift;
  }
  override fetch(): Response {
    return dump(this.ctx.storage.sql);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/test/shift") {
      shift = Number(url.searchParams.get("ms"));
      return new Response(null);
    }
    if (url.pathname === "/test/pushes") {
      const list = posted;
      posted = [];
      answer = Number(url.searchParams.get("answer") ?? 201);
      return Response.json(list);
    }
    if (url.pathname === "/test/alarm") {
      return env.PERSON.get(env.PERSON.idFromString(url.searchParams.get("person")!)).fetch("http://x/alarm");
    }
    if (url.pathname === "/test/cost") {
      return env.PERSON.get(env.PERSON.idFromString(url.searchParams.get("person")!)).fetch("http://x/cost");
    }
    if (url.pathname === "/test/dump") {
      // Усе, що сервер тримає в себе: щоб перевірити, що секретів там немає.
      const person = url.searchParams.get("person");
      return person
        ? env.PERSON.get(env.PERSON.idFromString(person)).fetch("http://x/")
        : env.REGISTRY.get(env.REGISTRY.idFromName("registry")).fetch("http://x/");
    }
    return (worker as unknown as { fetch(r: Request, e: Env, c: ExecutionContext): Promise<Response> }).fetch(request, env, ctx);
  },
};
