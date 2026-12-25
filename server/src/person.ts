/**
 * База однієї людини. Кожна людина має власний об'єкт із власною SQLite, тож
 * запит з чужим ключем фізично не дістається до цих даних.
 *
 * Сервер не розуміє, що таке картка: він зливає поля за мітками часу й
 * роздає зміни за номерами.
 */
import { DurableObject } from "cloudflare:workers";
import {
  CONFLICTS, LIMITS, PROTOCOL_VERSION, opProblem,
  type Op, type RecordChange, type RejectedOp, type SyncRequest, type SyncResponse,
} from "../../packages/sync/src/protocol.ts";
import { stampDevice, stampMs, wins, type Stamp } from "../../packages/sync/src/stamp.ts";
import { Agents, type Agent, type NewAgent } from "./agents.ts";
import { Desk } from "./desk.ts";
import { failure, type Result } from "./errors.ts";
import type { Post, Vapid } from "./push.ts";
import { Ringer, type PushRow } from "./ringer.ts";

/** Поле в базі: значення, мітка, номер зміни і, для довгих текстів, мітка попередньої версії. */
type StoredField = [value: string, stamp: Stamp, seq: number, base?: Stamp | ""];
type StoredFields = Record<string, StoredField>;

export interface NewDevice {
  id: string;
  name: string;
  hash: string;
}

export interface DeviceRow {
  id: string;
  name: string;
  created: number;
  seen: number;
}

export interface Session {
  device: string;
  role: "owner" | "friend";
  name: string;
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const encoder = new TextEncoder();

export class Person extends DurableObject<unknown> {
  private readonly sql: SqlStorage;
  private ready = false;
  /** Відра частоти: у пам'яті, бо після сну об'єкта все одно минув час. */
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  private readonly agents = new Agents(() => this.sql, () => this.now());
  private desk: Desk | null = null;
  private readonly ringer = new Ringer(() => this.sql, {
    now: () => this.now(),
    arm: (at) => this.arm(at),
    look: async (zone) => (this.sql.databaseSize > Desk.maxBytes ? null : this.table().see(zone)),
    vapid: () => JSON.parse(this.meta("vapid") ?? "null") as Vapid | null,
    post: (url, init) => this.post(url, init),
  });

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
  }

  protected now(): number {
    return Date.now();
  }

  protected post(...[url, init]: Parameters<Post>): ReturnType<Post> {
    return fetch(url, { ...init, redirect: "manual", signal: AbortSignal.timeout(10_000) });
  }

  /** Об'єкт без бази не створює її від самого запиту: чужі спроби не залишають сліду. */
  private exists(): boolean {
    if (!this.ready && this.sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'meta'").toArray().length > 0) {
      // Таблиці, яких не було в першій версії: у давніших баз вони з'являються тут.
      this.sql.exec(Agents.schema + Ringer.schema);
      this.ready = true;
    }
    return this.ready;
  }

  private meta(key: string): string | null {
    const row = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = ?", key).toArray()[0];
    return row?.value ?? null;
  }

  private setMeta(key: string, value: string): void {
    this.sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value);
  }

  /** Створити базу. Повторний виклик нічого не псує. */
  create(input: { name: string; role: "owner" | "friend" }): void {
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS devices (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, hash TEXT NOT NULL,
          created INTEGER NOT NULL, seen INTEGER NOT NULL,
          revoked INTEGER NOT NULL DEFAULT 0, wipe INTEGER NOT NULL DEFAULT 0
        ) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS records (
          coll TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, fields TEXT NOT NULL,
          PRIMARY KEY (coll, id)
        ) WITHOUT ROWID;
        CREATE UNIQUE INDEX IF NOT EXISTS records_seq ON records (seq);
      `);
      if (this.meta("schema") !== null) return;
      this.setMeta("schema", "1");
      this.setMeta("name", input.name);
      this.setMeta("role", input.role);
    });
  }

  /** Додати пристрій. Той самий пристрій із тим самим відбитком можна додати знову: відповідь могла загубитися. */
  addDevice(device: NewDevice): Result<{ name: string; role: "owner" | "friend" }> {
    if (!this.exists()) return failure("unauthorized");
    if (this.meta("blocked") === "1") return failure("blocked");
    const row = this.sql
      .exec<{ hash: string; revoked: number }>("SELECT hash, revoked FROM devices WHERE id = ?", device.id)
      .toArray()[0];
    if (row && (row.hash !== device.hash || row.revoked)) return failure("bad-request");
    if (!row) {
      const count = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM devices WHERE revoked = 0").one().n;
      if (count >= LIMITS.devices) return failure("too-many-devices");
      const now = this.now();
      this.sql.exec(
        "INSERT INTO devices (id, name, hash, created, seen) VALUES (?, ?, ?, ?, ?)",
        device.id, device.name, device.hash, now, now,
      );
    }
    return { ok: { name: this.meta("name")!, role: this.role() } };
  }

  private role(): "owner" | "friend" {
    return this.meta("role") === "owner" ? "owner" : "friend";
  }

  /**
   * Перевірка ключа пристрою. Єдиний вхід до даних.
   * `rare`: дії, які людина робить кілька разів на рік; `leaving`: піти й забрати
   * своє можна навіть тоді, коли власник призупинив доступ.
   */
  authorize(device: string, hash: string, kind: "usual" | "rare" | "leaving" = "usual"): Result<Session> {
    if (!this.exists()) return failure("unauthorized");
    const row = this.sql
      .exec<{ hash: string; seen: number; revoked: number; wipe: number }>(
        "SELECT hash, seen, revoked, wipe FROM devices WHERE id = ?", device,
      )
      .toArray()[0];
    if (!row || !sameText(row.hash, hash)) return failure("unauthorized");
    if (row.revoked) return failure("revoked", { wipe: row.wipe === 1 });
    const wait = kind === "rare" ? this.takeToken(`rare:${device}`, 40, 1 / 30) : this.takeToken(device, 240, 2);
    if (wait > 0) return failure("rate-limited", { retryAfter: wait });
    if (kind !== "leaving" && this.meta("blocked") === "1") return failure("blocked");
    const now = this.now();
    if (now - row.seen > HOUR) this.sql.exec("UPDATE devices SET seen = ? WHERE id = ?", now, device);
    return { ok: { device, role: this.role(), name: this.meta("name")! } };
  }

  /** `size` запитів одразу, далі `perSecond`. Повертає, скільки секунд чекати, або 0. */
  private takeToken(key: string, size: number, perSecond: number): number {
    const now = this.now();
    const bucket = this.buckets.get(key) ?? { tokens: size, at: now };
    bucket.tokens = Math.min(size, bucket.tokens + (Math.max(0, now - bucket.at) / 1000) * perSecond);
    bucket.at = now;
    this.buckets.set(key, bucket);
    if (bucket.tokens < 1) return Math.max(10, Math.ceil((1 - bucket.tokens) / perSecond));
    bucket.tokens -= 1;
    return 0;
  }

  // ── Пристрої ───────────────────────────────────────────────────────────

  devices(device: string, hash: string): Result<{ devices: (DeviceRow & { current: boolean })[] }> {
    const session = this.authorize(device, hash);
    if (session.error) return session;
    const rows = this.sql
      .exec<{ id: string; name: string; created: number; seen: number }>(
        "SELECT id, name, created, seen FROM devices WHERE revoked = 0 ORDER BY created, id",
      )
      .toArray();
    return { ok: { devices: rows.map((row) => ({ ...row, current: row.id === device })) } };
  }

  revoke(device: string, hash: string, target: string, wipe: boolean): Result<{ done: true }> {
    const session = this.authorize(device, hash);
    if (session.error) return session;
    const known = this.sql.exec("SELECT 1 FROM devices WHERE id = ?", target).toArray().length > 0;
    if (!known) return failure("not-found");
    // Прохання стерти можна додати й згодом, але не зняти.
    this.sql.exec("UPDATE devices SET revoked = 1, wipe = max(wipe, ?) WHERE id = ?", wipe ? 1 : 0, target);
    if (wipe) this.agents.dropFrom(target);
    this.ringer.drop(target);
    this.buckets.delete(target);
    return { ok: { done: true } };
  }

  async setBlocked(blocked: boolean): Promise<void> {
    if (!this.exists()) return;
    this.setMeta("blocked", blocked ? "1" : "0");
    if (!blocked) await this.ringer.changed();
  }

  /** Стерти все. Після цього жоден ключ не діє. */
  async destroy(): Promise<void> {
    this.ready = false;
    this.desk = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ── Claude ─────────────────────────────────────────────────────────────

  addAgent(agent: NewAgent): Result<{ done: true }> {
    if (!this.exists()) return failure("unauthorized");
    if (this.meta("blocked") === "1") return failure("blocked");
    this.ctx.storage.transactionSync(() => this.agents.add(agent));
    return { ok: { done: true } };
  }

  /** Код або ключ поновлення на нову пару ключів. false: не діє, людина має дозволити знову. */
  renewAgent(
    from: { code: string; client: string; redirect: string; challenge: string } | { refresh: string },
    next: { access: string; refresh: string },
  ): boolean {
    if (!this.exists()) return false;
    return this.ctx.storage.transactionSync(() =>
      "code" in from ? this.agents.redeem(from.code, from, next) : this.agents.refresh(from.refresh, next));
  }

  agent(access: string): Result<Agent> {
    const agent = this.exists() ? this.agents.find(access) : null;
    if (!agent) return failure("unauthorized");
    const wait = this.takeToken(`agent:${agent.id}`, 120, 1);
    return wait > 0 ? failure("rate-limited", { retryAfter: wait }) : { ok: agent };
  }

  agentList(device: string, hash: string): Result<{ agents: ReturnType<Agents["list"]> }> {
    const session = this.authorize(device, hash);
    return session.error ? session : { ok: { agents: this.agents.list() } };
  }

  dropAgent(device: string, hash: string, id: string): Result<{ done: true }> {
    const session = this.authorize(device, hash);
    if (session.error) return session;
    return this.agents.drop(id) ? { ok: { done: true } } : failure("not-found");
  }

  /** Одна дія Claude: ті самі правила й те саме злиття, що й для пристрою людини. */
  async act(access: string, tool: string, args: string): Promise<Result<{ text: string; failed: boolean }>> {
    const found = this.agent(access);
    if (found.error) return found;
    if (this.meta("blocked") === "1") return failure("blocked");
    if (this.sql.databaseSize > Desk.maxBytes) return failure("storage-full");
    return this.table().run(tool, args, found.ok.zone);
  }

  private table(): Desk {
    return (this.desk ??= new Desk({
      now: () => this.now(),
      exchange: (cursor, ops) => this.ctx.storage.transactionSync(() => this.exchange(cursor, ops, this.now())),
      answered: (key) => this.agents.answered(key),
      remember: (key, answer) => this.agents.remember(key, answer),
    }));
  }

  // ── Сповіщення ─────────────────────────────────────────────────────────

  /** Ключі сервера приходять із запитом: будильник дзвонить сам, без вхідних дверей. */
  async setPush(row: PushRow, vapid: Vapid): Promise<void> {
    this.setMeta("vapid", JSON.stringify(vapid));
    await this.ringer.add(row);
  }

  dropPush(device: string): void {
    this.ringer.drop(device);
  }

  async testPush(device: string): Promise<Result<{ done: true }>> {
    return (await this.ringer.test(device)) ? { ok: { done: true } } : failure("push-failed");
  }

  /** Будильник у людини один, тож ставимо його на найближче з потрібного. */
  private async arm(at: number): Promise<void> {
    const real = Date.now() + Math.max(0, at - this.now());
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > real) await this.ctx.storage.setAlarm(real);
  }

  override async alarm(): Promise<void> {
    if (!this.exists() || this.meta("blocked") === "1") return;
    try {
      await this.ringer.ring();
    } catch (error) {
      // Cloudflare повторила б лише шість разів, а нагадування мають жити й після збою.
      console.error("ring", error instanceof Error ? error.stack : String(error));
      await this.arm(this.now() + 10 * 60_000);
    }
  }

  // ── Синхронізація ──────────────────────────────────────────────────────

  /** Тіло приходить текстом і розбирається тут: у звичайного Worker лише 10 мс процесора. */
  sync(device: string, hash: string, body: string): Result<string> {
    const session = this.authorize(device, hash);
    if (session.error) return session;
    let request: SyncRequest;
    try {
      request = JSON.parse(body) as SyncRequest;
    } catch {
      return failure("bad-request");
    }
    if (typeof request !== "object" || request === null) return failure("bad-request");
    const { v, clock, cursor, ops } = request;
    if (typeof v !== "number") return failure("bad-request");
    if (v !== PROTOCOL_VERSION) return failure("update-required");
    if (typeof clock !== "number" || !Number.isSafeInteger(cursor) || cursor < 0 || !Array.isArray(ops)) {
      return failure("bad-request");
    }
    if (ops.length > LIMITS.opsPerRequest) return failure("too-large");

    const now = this.now();
    if (!(Math.abs(clock - now) <= LIMITS.clockToleranceMs)) return failure("clock", { now });
    const latest = now + LIMITS.clockToleranceMs;
    for (const op of ops) {
      // Мітка з майбутнього перемагала б усіх, доки той час не настане.
      if (typeof op?.s === "string" && opProblem(op) === null && stampMs(op.s) > latest) return failure("clock", { now });
    }
    const answer = this.ctx.storage.transactionSync(() => this.exchange(cursor, ops, now));
    return answer.error ? answer : { ok: JSON.stringify(answer.ok) };
  }

  /** Прийняти зміни й віддати те, чого той, хто питає, ще не бачив. */
  private exchange(cursor: number, ops: Op[], now: number): Result<SyncResponse> {
    // Записи ніколи не зникають, тож найбільший номер і є лічильником.
    const last = this.sql.exec<{ last: number | null }>("SELECT max(seq) AS last FROM records").one().last ?? 0;
    if (cursor > last) return { ok: { now, cursor: 0, more: false, reset: true, changes: [], rejected: [] } };
    const pushed = this.push(ops, last, now);
    if (pushed.error) return pushed;
    const page = this.pull(cursor, pushed.ok.echo);
    return {
      ok: {
        now, cursor: page.cursor, more: page.more,
        changes: [...pushed.ok.corrections, ...page.changes], rejected: pushed.ok.rejected,
      },
    };
  }

  private push(
    ops: Op[],
    last: number,
    now: number,
  ): Result<{ echo: Map<string, Map<string, Stamp>>; corrections: RecordChange[]; rejected: RejectedOp[] }> {
    const rejected: RejectedOp[] = [];
    const corrections: RecordChange[] = [];
    const echo = new Map<string, Map<string, Stamp>>();
    if (ops.length === 0) return { ok: { echo, corrections, rejected } };

    const touched = new Map<string, { c: string; i: string; fields: StoredFields; size: number; changed: boolean }>();
    const open = (c: string, i: string) => {
      const key = `${c}/${i}`;
      let record = touched.get(key);
      if (!record) {
        const row = this.sql.exec<{ fields: string }>("SELECT fields FROM records WHERE coll = ? AND id = ?", c, i).toArray()[0];
        record = { c, i, fields: row ? (JSON.parse(row.fields) as StoredFields) : {}, size: row ? encoder.encode(row.fields).length : 0, changed: false };
        touched.set(key, record);
      }
      return record;
    };
    // Справжній номер запис дістане наприкінці; поки що позначаємо змінені поля.
    const FRESH = -1;

    for (const op of ops) {
      const problem = opProblem(op);
      if (problem) {
        const { c, i, f, s } = (op ?? {}) as Partial<Op>;
        rejected.push({ c: String(c), i: String(i), f: String(f), s: String(s), reason: problem });
        continue;
      }
      const record = open(op.c, op.i);
      const mine = record.fields[op.f];
      if (mine && mine[1] === op.s && mine[0] === op.v) {
        this.remember(echo, op);
        continue; // Повтор запиту, відповідь на який загубилася.
      }
      const newer = !mine || wins(op.s, op.v, mine[1], mine[0]);
      if (op.k && mine) this.keepLoser(open, op, mine, newer);
      if (!newer) {
        corrections.push({ c: op.c, i: op.i, f: { [op.f]: [mine![0], mine![1]] } });
        continue;
      }
      const grows = encoder.encode(op.v).length + 60;
      const isNew = !mine && Object.keys(record.fields).length >= LIMITS.fieldsPerRecord;
      if (isNew || record.size + grows > LIMITS.recordBytes * 1.5) {
        rejected.push({ c: op.c, i: op.i, f: op.f, s: op.s, reason: "record-size" });
        continue;
      }
      record.size += grows - (mine ? encoder.encode(mine[0]).length + 60 : 0);
      record.fields[op.f] = op.k ? [op.v, op.s, FRESH, op.b] : [op.v, op.s, FRESH];
      record.changed = true;
      this.remember(echo, op);
    }

    const changed = [...touched.values()].filter((record) => record.changed);
    if (changed.length > 0) {
      const onlyErasing = ops.every((op) => op?.v === "null" || op?.f === "deleted");
      if (!onlyErasing && this.sql.databaseSize > LIMITS.personBytes) return failure("storage-full");
      const today = Math.floor(now / DAY);
      const [day, used] = (this.meta("writes") ?? "0:0").split(":").map(Number) as [number, number];
      const total = (day === today ? used : 0) + changed.length;
      if (total > LIMITS.recordsPerDay) {
        return failure("daily-limit", { retryAfter: Math.ceil(((today + 1) * DAY - now) / 1000) + 60 });
      }
      this.setMeta("writes", `${today}:${total}`);
      void this.ringer.changed().catch((error: unknown) => console.error("arm", String(error)));
      let seq = last;
      for (const record of changed) {
        seq++;
        for (const field of Object.values(record.fields)) if (field[2] === FRESH) field[2] = seq;
        this.sql.exec(
          "INSERT INTO records (coll, id, seq, fields) VALUES (?, ?, ?, ?) ON CONFLICT (coll, id) DO UPDATE SET seq = excluded.seq, fields = excluded.fields",
          record.c, record.i, seq, JSON.stringify(record.fields),
        );
      }
    }
    return { ok: { echo, corrections, rejected } };
  }

  private remember(echo: Map<string, Map<string, Stamp>>, op: Op): void {
    const key = `${op.c}/${op.i}`;
    let fields = echo.get(key);
    if (!fields) echo.set(key, (fields = new Map()));
    fields.set(op.f, op.s);
  }

  /**
   * Довгий текст змінили на двох пристроях, які не бачили змін одне одного.
   * Перемогла одна версія; другу кладемо поруч окремим записом.
   */
  private keepLoser(
    open: (c: string, i: string) => { fields: StoredFields; changed: boolean },
    op: Op,
    mine: StoredField,
    newer: boolean,
  ): void {
    const [value, stamp, , base] = mine;
    const knewEachOther = op.b === stamp || base === op.s || stampDevice(stamp) === stampDevice(op.s);
    const [lostValue, lostStamp] = newer ? [value, stamp] : [op.v, op.s];
    const trivial = value === op.v || lostValue === "null" || lostValue === '""';
    if (knewEachOther || trivial) return;
    const id = `${op.c}.${op.i}.${op.f}.${lostStamp}`;
    // Не вийшло скласти законне ім'я: краще втратити копію, ніж зламати синхронізацію.
    if (opProblem({ c: CONFLICTS, i: id, f: "value", v: lostValue, s: lostStamp, b: "" })) return;
    const record = open(CONFLICTS, id);
    if (Object.keys(record.fields).length > 0) return;
    record.fields["of"] = [JSON.stringify({ coll: op.c, id: op.i, field: op.f }), lostStamp, -1];
    record.fields["value"] = [lostValue, lostStamp, -1];
    record.changed = true;
  }

  private pull(cursor: number, echo: Map<string, Map<string, Stamp>>): { changes: RecordChange[]; cursor: number; more: boolean } {
    const changes: RecordChange[] = [];
    let bytes = 0;
    let reached = cursor;
    const rows = this.sql.exec<{ coll: string; id: string; seq: number; fields: string }>(
      "SELECT coll, id, seq, fields FROM records WHERE seq > ? ORDER BY seq LIMIT ?", cursor, LIMITS.pageRecords + 1,
    );
    let count = 0;
    for (const row of rows) {
      if (count >= LIMITS.pageRecords || bytes >= LIMITS.pageBytes) return { changes, cursor: reached, more: true };
      const known = echo.get(`${row.coll}/${row.id}`);
      const f: RecordChange["f"] = {};
      let any = false;
      for (const [name, [value, stamp, seq]] of Object.entries(JSON.parse(row.fields) as StoredFields)) {
        // Щойно надіслане самим пристроєм назад не повертаємо.
        if (seq <= cursor || known?.get(name) === stamp) continue;
        f[name] = [value, stamp];
        bytes += value.length + 40;
        any = true;
      }
      if (any) changes.push({ c: row.coll, i: row.id, f });
      bytes += 40;
      count++;
      reached = row.seq;
    }
    return { changes, cursor: reached, more: false };
  }
}

/** Порівняння без підказок часом: обидва рядки є відбитками однакової довжини. */
function sameText(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  return left.length === right.length && crypto.subtle.timingSafeEqual(left, right);
}
