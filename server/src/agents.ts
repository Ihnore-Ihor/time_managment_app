/**
 * Дозволи для Claude в базі однієї людини: хто підключений і які ключі діють.
 *
 * Ключі трьох видів. Код дозволу живе п'ять хвилин і міняється на пару ключів;
 * ключ доступу діє годину; ключ поновлення дає нову пару й більше не потрібен.
 * У базі лежать лише відбитки. Ключ пристрою тут не діє, а ці ключі не діють
 * там, де входять пристрої.
 */
import { LIMITS, type Language } from "../../packages/sync/src/protocol.ts";
import type { AgentOrigin } from "./registry.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const ACCESS_SECONDS = 3600;
const CODE_MS = 5 * MINUTE;
/** Стільки можна не користуватися підключенням, перш ніж воно згасне саме. */
const REFRESH_MS = 180 * DAY;
/** Claude поновлює ключ із кількох машин, а відповіді губляться: старий ключ ще мить діє після появи нового. */
const GRACE_MS = 2 * MINUTE;
/** Так довго повтор того самого «додай» вважаємо відлунням, а не новим проханням. */
const ECHO_MS = MINUTE;

export interface Agent {
  id: string;
  host: string;
  zone: string;
  language: Language;
}

export interface NewAgent extends AgentOrigin {
  id: string;
  /** Куди повернути людину після дозволу. */
  redirect: string;
  host: string;
  client: string;
  /** Відбиток ключа, який має показати той, хто просив дозвіл (PKCE S256). */
  challenge: string;
  code: string;
}

type Key = { agent: string; parent: string | null; expires: number; spent: number | null; extra: string | null };

export class Agents {
  constructor(
    /** Функція, а не саме сховище: у тестах його підмінюють після створення об'єкта. */
    private readonly db: () => SqlStorage,
    private readonly now: () => number,
  ) {}

  static readonly schema = `
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY, host TEXT NOT NULL, device TEXT NOT NULL, zone TEXT NOT NULL, language TEXT NOT NULL,
      created INTEGER NOT NULL, seen INTEGER
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS agent_keys (
      hash TEXT PRIMARY KEY, kind TEXT NOT NULL, agent TEXT NOT NULL, parent TEXT,
      expires INTEGER NOT NULL, spent INTEGER, extra TEXT
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS agent_adds (hash TEXT PRIMARY KEY, at INTEGER NOT NULL, answer TEXT NOT NULL) WITHOUT ROWID;
  `;

  private agent(id: string): Agent | undefined {
    return this.db().exec<{ id: string; host: string; zone: string; language: Language }>(
      "SELECT id, host, zone, language FROM agents WHERE id = ?", id,
    ).toArray()[0];
  }

  private key(kind: "code" | "access" | "refresh", hash: string): Key | undefined {
    return this.db().exec<Key>("SELECT agent, parent, expires, spent, extra FROM agent_keys WHERE hash = ? AND kind = ?", hash, kind).toArray()[0];
  }

  /** Записати дозвіл і код до нього. Повтор того самого запиту лише додає ще один код. */
  add(input: NewAgent): void {
    const now = this.now();
    this.tidy(now);
    if (!this.agent(input.id)) {
      const old = this.db().exec<{ id: string }>("SELECT id FROM agents ORDER BY coalesce(seen, created) DESC LIMIT -1 OFFSET ?", LIMITS.agents - 1).toArray();
      for (const { id } of old) this.drop(id);
      this.db().exec(
        "INSERT INTO agents (id, host, device, zone, language, created) VALUES (?, ?, ?, ?, ?, ?)",
        input.id, input.host, input.device, input.zone, input.language, now,
      );
    }
    this.db().exec(
      "INSERT INTO agent_keys (hash, kind, agent, expires, extra) VALUES (?, 'code', ?, ?, ?)",
      input.code, input.id, now + CODE_MS, proof(input),
    );
  }

  /** Обміняти код на пару ключів. Код, показаний удруге, гасить усе підключення: його хтось перехопив. */
  redeem(code: string, claim: { client: string; redirect: string; challenge: string }, next: { access: string; refresh: string }): boolean {
    const row = this.key("code", code);
    if (!row || row.expires <= this.now()) return false;
    if (row.spent !== null) {
      this.drop(row.agent);
      return false;
    }
    if (row.extra !== proof(claim)) return false;
    this.db().exec("UPDATE agent_keys SET spent = ? WHERE hash = ?", this.now(), code);
    this.issue(row.agent, null, next);
    return true;
  }

  refresh(refresh: string, next: { access: string; refresh: string }): boolean {
    const now = this.now();
    const row = this.key("refresh", refresh);
    if (!row || row.expires <= now) return false;
    if (row.spent !== null && now - row.spent > GRACE_MS) {
      this.drop(row.agent);
      return false;
    }
    this.confirm(refresh, row);
    this.issue(row.agent, refresh, next);
    return true;
  }

  /** Кому належить ключ доступу, або null. */
  find(access: string): Agent | null {
    const now = this.now();
    const row = this.key("access", access);
    if (!row || row.expires <= now) return null;
    this.confirm(access, row);
    const seen = this.db().exec<{ seen: number | null }>("SELECT seen FROM agents WHERE id = ?", row.agent).toArray()[0]?.seen ?? 0;
    if (now - seen > HOUR) this.db().exec("UPDATE agents SET seen = ? WHERE id = ?", now, row.agent);
    return this.agent(row.agent) ?? null;
  }

  /** Новим ключем уже скористались, отже він дійшов, і попередній більше не потрібен. */
  private confirm(hash: string, row: Key): void {
    if (row.parent === null) return;
    this.db().exec("UPDATE agent_keys SET spent = ? WHERE hash = ? AND spent IS NULL", this.now(), row.parent);
    this.db().exec("UPDATE agent_keys SET parent = NULL WHERE hash = ?", hash);
  }

  private issue(agent: string, parent: string | null, next: { access: string; refresh: string }): void {
    const now = this.now();
    this.tidy(now);
    const add = (hash: string, kind: string, expires: number) =>
      this.db().exec("INSERT INTO agent_keys (hash, kind, agent, parent, expires) VALUES (?, ?, ?, ?, ?)", hash, kind, agent, parent, expires);
    add(next.access, "access", now + ACCESS_SECONDS * 1000);
    add(next.refresh, "refresh", now + REFRESH_MS);
    this.db().exec("UPDATE agents SET seen = ? WHERE id = ?", now, agent);
  }

  /** Підключення без жодного живого ключа вже нічого не може, тож і показувати його нема чого. */
  private tidy(now: number): void {
    // Витрачені ключі ще тиждень пам'ятаємо, щоб упізнати крадений.
    this.db().exec("DELETE FROM agent_keys WHERE expires <= ? OR (kind = 'refresh' AND spent <= ?)", now, now - 7 * DAY);
    this.db().exec("DELETE FROM agents WHERE id NOT IN (SELECT agent FROM agent_keys)");
  }

  list(): { id: string; host: string; created: number; seen: number }[] {
    return this.db().exec<{ id: string; host: string; created: number; seen: number }>(
      `SELECT id, host, created, seen FROM agents WHERE seen IS NOT NULL
       AND id IN (SELECT agent FROM agent_keys WHERE kind = 'refresh' AND spent IS NULL AND expires > ?) ORDER BY created, id`, this.now(),
    ).toArray();
  }

  drop(id: string): boolean {
    this.db().exec("DELETE FROM agent_keys WHERE agent = ?", id);
    return this.db().exec("DELETE FROM agents WHERE id = ?", id).rowsWritten > 0;
  }

  /** Загублений пристрій: гаснуть і дозволи, які з нього дали. */
  dropFrom(device: string): void {
    for (const { id } of this.db().exec<{ id: string }>("SELECT id FROM agents WHERE device = ?", device).toArray()) this.drop(id);
  }

  /** Той самий запит удруге за хвилину: відповідь загубилась, а справи вже є. */
  answered(hash: string): string | null {
    const since = this.now() - ECHO_MS;
    return this.db().exec<{ answer: string }>("SELECT answer FROM agent_adds WHERE hash = ? AND at > ?", hash, since).toArray()[0]?.answer ?? null;
  }

  remember(hash: string, answer: string): void {
    const now = this.now();
    this.db().exec("DELETE FROM agent_adds WHERE at <= ?", now - ECHO_MS);
    this.db().exec("INSERT INTO agent_adds (hash, at, answer) VALUES (?, ?, ?) ON CONFLICT (hash) DO UPDATE SET at = excluded.at, answer = excluded.answer", hash, now, answer);
  }
}

const proof = ({ client, redirect, challenge }: { client: string; redirect: string; challenge: string }) =>
  JSON.stringify([client, redirect, challenge]);
