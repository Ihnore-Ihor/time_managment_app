/**
 * Один спільний об'єкт: хто запрошений, які коди діють, чий ключ відновлення.
 * Даних людей тут немає, лише імена. Коди й ключі зберігаються відбитками.
 */
import { DurableObject } from "cloudflare:workers";
import { newCode, hashCode, INVITE_LENGTH, LINK_LENGTH } from "../../packages/sync/src/codes.ts";
import { randomNode } from "../../packages/sync/src/bytes.ts";
import { LIMITS, type Language } from "../../packages/sync/src/protocol.ts";
import { failure, type Result } from "./errors.ts";
import { newVapid, type Vapid } from "./push.ts";

export type Role = "owner" | "friend";

export interface PersonRow {
  id: string;
  name: string;
  role: Role;
  created: number;
  blocked: boolean;
}

export interface InviteRow {
  id: string;
  note: string;
  created: number;
  expires: number;
  usedBy: string | null;
}

/** Звідки взявся дозвіл: який пристрій його дав, де живе людина і якою мовою вона читає. */
export interface AgentOrigin {
  device: string;
  zone: string;
  language: Language;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Скільки невдалих спроб дозволено за 10 хвилин. */
const TRIES_PER_ADDRESS = 10;
const TRIES_TOTAL = 1000;
const WINDOW = 10 * MINUTE;

export class Registry extends DurableObject<unknown> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, created INTEGER NOT NULL,
        recovery TEXT NOT NULL UNIQUE, blocked INTEGER NOT NULL DEFAULT 0
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS invites (
        id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, note TEXT NOT NULL,
        created INTEGER NOT NULL, expires INTEGER NOT NULL, person TEXT
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS links (
        code TEXT PRIMARY KEY, person TEXT NOT NULL, expires INTEGER NOT NULL, device TEXT
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS agent_codes (
        code TEXT PRIMARY KEY, person TEXT NOT NULL, expires INTEGER NOT NULL,
        device TEXT NOT NULL, zone TEXT NOT NULL, language TEXT NOT NULL, request TEXT
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS failures (
        address TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL
      ) WITHOUT ROWID;
    `);
  }

  protected now(): number {
    return Date.now();
  }

  health(): { owner: boolean } {
    return { owner: this.hasOwner() };
  }

  /** Ключі для сповіщень сервер робить собі сам, коли їх уперше просять. Міняти їх не можна: злетять усі підписки. */
  async vapid(): Promise<Vapid> {
    const read = () => this.sql.exec<{ value: string }>("SELECT value FROM secrets WHERE name = 'vapid'").toArray()[0]?.value;
    if (read() === undefined) {
      const made = JSON.stringify(await newVapid());
      this.sql.exec("INSERT INTO secrets (name, value) VALUES ('vapid', ?) ON CONFLICT (name) DO NOTHING", made);
    }
    return JSON.parse(read()!) as Vapid;
  }

  private hasOwner(): boolean {
    return this.sql.exec("SELECT 1 FROM people WHERE role = 'owner'").toArray().length > 0;
  }

  // ── Вхід ───────────────────────────────────────────────────────────────

  /**
   * Обміняти код на місце. `person` є заготовленим ідентифікатором нової бази.
   * Повтор із тим самим кодом і тим самим ключем відновлення повертає те саме.
   */
  join(input: {
    codeHash: string; ownerHash: string | null; person: string; name: string; recovery: string; address: string;
  }): Result<{ person: string; role: Role }> {
    const wait = this.locked(input.address);
    if (wait > 0) return failure("rate-limited", { retryAfter: wait });
    return this.ctx.storage.transactionSync((): Result<{ person: string; role: Role }> => {
      const now = this.now();
      const mine = this.sql
        .exec<{ id: string; role: Role }>("SELECT id, role FROM people WHERE recovery = ?", input.recovery)
        .toArray()[0];
      const isOwnerCode = input.ownerHash !== null && input.codeHash === input.ownerHash;
      if (isOwnerCode) {
        if (mine?.role === "owner") return { ok: { person: mine.id, role: "owner" } };
        // Власницький код діє один раз: доки власника немає.
        if (this.hasOwner()) return this.failed(input.address, "used-code");
        if (mine) return failure("bad-request");
        this.addPerson(input, "owner", now);
        return { ok: { person: input.person, role: "owner" } };
      }
      const invite = this.sql
        .exec<{ id: string; expires: number; person: string | null }>(
          "SELECT id, expires, person FROM invites WHERE code = ?", input.codeHash,
        )
        .toArray()[0];
      if (!invite) return this.failed(input.address, "bad-code");
      if (invite.person !== null) {
        if (mine && mine.id === invite.person) return { ok: { person: mine.id, role: mine.role } };
        return this.failed(input.address, "used-code");
      }
      if (invite.expires <= now) return this.failed(input.address, "expired-code");
      if (mine) return failure("bad-request");
      const people = this.sql.exec<{ n: number }>("SELECT count(*) AS n FROM people").one().n;
      if (people >= LIMITS.people) return failure("too-many-people");
      this.addPerson(input, "friend", now);
      this.sql.exec("UPDATE invites SET person = ? WHERE id = ?", input.person, invite.id);
      return { ok: { person: input.person, role: "friend" } };
    });
  }

  private addPerson(input: { person: string; name: string; recovery: string }, role: Role, now: number): void {
    this.sql.exec(
      "INSERT INTO people (id, name, role, created, recovery) VALUES (?, ?, ?, ?, ?)",
      input.person, input.name, role, now, input.recovery,
    );
  }

  /** Код другого пристрою. Спрацьовує для одного пристрою; той самий пристрій може повторити. */
  useLink(input: { codeHash: string; device: string; address: string }): Result<{ person: string }> {
    const wait = this.locked(input.address);
    if (wait > 0) return failure("rate-limited", { retryAfter: wait });
    const link = this.sql
      .exec<{ person: string; expires: number; device: string | null }>(
        "SELECT person, expires, device FROM links WHERE code = ?", input.codeHash,
      )
      .toArray()[0];
    if (!link) return this.failed(input.address, "bad-code");
    if (link.expires <= this.now()) return this.failed(input.address, "expired-code");
    if (link.device !== null && link.device !== input.device) return this.failed(input.address, "used-code");
    if (link.device === null) this.sql.exec("UPDATE links SET device = ? WHERE code = ?", input.device, input.codeHash);
    return { ok: { person: link.person } };
  }

  /** Знайти людину за ключем відновлення. */
  findByRecovery(input: { recovery: string; address: string }): Result<{ person: string }> {
    const wait = this.locked(input.address);
    if (wait > 0) return failure("rate-limited", { retryAfter: wait });
    const row = this.sql.exec<{ id: string }>("SELECT id FROM people WHERE recovery = ?", input.recovery).toArray()[0];
    return row ? { ok: { person: row.id } } : this.failed(input.address, "bad-recovery");
  }

  /** Невдалі спроби рахуємо в базі: пам'ять об'єкта зникає щойно він засне. */
  private failed(address: string, code: "bad-code" | "expired-code" | "used-code" | "bad-recovery") {
    const now = this.now();
    this.sql.exec("DELETE FROM failures WHERE until <= ?", now);
    for (const key of [address, "*"]) {
      this.sql.exec(
        "INSERT INTO failures (address, count, until) VALUES (?, 1, ?) ON CONFLICT (address) DO UPDATE SET count = count + 1",
        key, now + WINDOW,
      );
    }
    return failure(code);
  }

  private locked(address: string): number {
    const now = this.now();
    const rows = this.sql
      .exec<{ address: string; count: number; until: number }>(
        "SELECT address, count, until FROM failures WHERE address IN (?, '*') AND until > ?", address, now,
      )
      .toArray();
    for (const row of rows) {
      if (row.count >= (row.address === "*" ? TRIES_TOTAL : TRIES_PER_ADDRESS)) return Math.ceil((row.until - now) / 1000);
    }
    return 0;
  }

  // ── Для тих, хто вже ввійшов (перевірку зробила база людини) ────────────

  async createLink(person: string): Promise<{ code: string; expires: number }> {
    const code = newCode(LINK_LENGTH);
    const hash = await hashCode("link", code);
    const now = this.now();
    const expires = now + LIMITS.linkMinutes * MINUTE;
    // Новий код скасовує попередній невикористаний, а застарілі прибирає.
    this.sql.exec("DELETE FROM links WHERE expires <= ? OR (person = ? AND device IS NULL)", now, person);
    this.sql.exec("INSERT INTO links (code, person, expires) VALUES (?, ?, ?)", hash, person, expires);
    return { code, expires };
  }

  dropLinks(person: string): void {
    this.sql.exec("DELETE FROM links WHERE person = ? AND device IS NULL", person);
    this.sql.exec("DELETE FROM agent_codes WHERE person = ? AND request IS NULL", person);
  }

  /** Код, яким людина дозволяє Claude працювати зі своїми справами. */
  async createAgentCode(person: string, from: AgentOrigin): Promise<{ code: string; expires: number }> {
    const code = newCode(LINK_LENGTH);
    const hash = await hashCode("agent", code);
    const now = this.now();
    const expires = now + LIMITS.linkMinutes * MINUTE;
    this.sql.exec("DELETE FROM agent_codes WHERE expires <= ? OR (person = ? AND request IS NULL)", now, person);
    this.sql.exec(
      "INSERT INTO agent_codes (code, person, expires, device, zone, language) VALUES (?, ?, ?, ?, ?, ?)",
      hash, person, expires, from.device, from.zone, from.language,
    );
    return { code, expires };
  }

  /** `request` є відбитком запиту на дозвіл: двічі натиснута кнопка не спалює коду, а інший запит його вже не візьме. */
  useAgentCode(input: { codeHash: string; request: string; address: string }): Result<{ person: string } & AgentOrigin> {
    const wait = this.locked(input.address);
    if (wait > 0) return failure("rate-limited", { retryAfter: wait });
    const row = this.sql
      .exec<{ person: string; expires: number; device: string; zone: string; language: Language; request: string | null }>(
        "SELECT person, expires, device, zone, language, request FROM agent_codes WHERE code = ?", input.codeHash,
      )
      .toArray()[0];
    if (!row) return this.failed(input.address, "bad-code");
    if (row.expires <= this.now()) return this.failed(input.address, "expired-code");
    if (row.request !== null && row.request !== input.request) return this.failed(input.address, "used-code");
    if (row.request === null) this.sql.exec("UPDATE agent_codes SET request = ? WHERE code = ?", input.request, input.codeHash);
    const { person, device, zone, language } = row;
    return { ok: { person, device, zone, language } };
  }

  setRecovery(person: string, recovery: string): Result<{ done: true }> {
    const taken = this.sql.exec<{ id: string }>("SELECT id FROM people WHERE recovery = ?", recovery).toArray()[0];
    if (taken && taken.id !== person) return failure("bad-request");
    this.sql.exec("UPDATE people SET recovery = ? WHERE id = ?", recovery, person);
    return { ok: { done: true } };
  }

  removePerson(person: string): void {
    this.sql.exec("DELETE FROM links WHERE person = ?", person);
    this.sql.exec("DELETE FROM agent_codes WHERE person = ?", person);
    this.sql.exec("DELETE FROM people WHERE id = ?", person);
  }

  // ── Лише для власника ──────────────────────────────────────────────────

  async createInvite(note: string): Promise<Result<{ id: string; code: string; expires: number }>> {
    const code = newCode(INVITE_LENGTH);
    const hash = await hashCode("invite", code);
    const now = this.now();
    // Застарілі лишаються видимими ще місяць, щоб власник бачив, що не спрацювало.
    this.sql.exec("DELETE FROM invites WHERE person IS NULL AND expires <= ?", now - 30 * DAY);
    const active = this.sql
      .exec<{ n: number }>("SELECT count(*) AS n FROM invites WHERE person IS NULL AND expires > ?", now)
      .one().n;
    if (active >= LIMITS.activeInvites) return failure("too-many-invites");
    const id = randomNode(12);
    const expires = now + LIMITS.inviteDays * DAY;
    this.sql.exec("INSERT INTO invites (id, code, note, created, expires) VALUES (?, ?, ?, ?, ?)", id, hash, note, now, expires);
    return { ok: { id, code, expires } };
  }

  invites(): { invites: InviteRow[] } {
    const rows = this.sql
      .exec<{ id: string; note: string; created: number; expires: number; person: string | null; name: string | null }>(
        "SELECT i.id, i.note, i.created, i.expires, i.person, p.name FROM invites i LEFT JOIN people p ON p.id = i.person ORDER BY i.created DESC, i.id",
      )
      .toArray();
    return {
      invites: rows.map(({ id, note, created, expires, person, name }) => ({
        id, note, created, expires, usedBy: person === null ? null : (name ?? ""),
      })),
    };
  }

  cancelInvite(id: string): Result<{ done: true }> {
    const { rowsWritten } = this.sql.exec("DELETE FROM invites WHERE id = ? AND person IS NULL", id);
    return rowsWritten > 0 ? { ok: { done: true } } : failure("not-found");
  }

  people(): { people: PersonRow[] } {
    const rows = this.sql
      .exec<{ id: string; name: string; role: Role; created: number; blocked: number }>(
        "SELECT id, name, role, created, blocked FROM people ORDER BY created, id",
      )
      .toArray();
    return { people: rows.map((row) => ({ ...row, blocked: row.blocked === 1 })) };
  }

  setBlocked(person: string, blocked: boolean): Result<{ done: true }> {
    const row = this.sql.exec<{ role: Role }>("SELECT role FROM people WHERE id = ?", person).toArray()[0];
    if (!row) return failure("not-found");
    if (row.role === "owner") return failure("last-owner");
    this.sql.exec("UPDATE people SET blocked = ? WHERE id = ?", blocked ? 1 : 0, person);
    return { ok: { done: true } };
  }
}
