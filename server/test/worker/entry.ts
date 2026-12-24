/** Той самий сервер, але годинник переводять тести. У справжню збірку не входить. */
import worker, { Person as RealPerson, Registry as RealRegistry, type Env } from "../../src/worker.ts";

let shift = 0;

export class Person extends RealPerson {
  protected override now(): number {
    return Date.now() + shift;
  }
  override fetch(): Response {
    return dump(this.ctx.storage.sql);
  }
}

const TABLES = ["people", "invites", "links", "failures", "meta", "devices", "records"];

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
