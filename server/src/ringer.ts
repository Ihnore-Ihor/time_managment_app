/**
 * Дзвінок однієї людини: які пристрої просили сповіщень, що вже сказано й коли подивитись знову.
 * Що саме казати, вирішують ті самі правила, що й у програмі; тут лише будильник, журнал і поштар.
 * Світ щоразу береться з бази, тож зроблене чи пересунуте на одному пристрої на іншому вже не дзвонить.
 */
import { setLang } from "../../packages/lang/src/index.ts";
import { noticeText, tryText } from "../../packages/lang/src/notice.ts";
import { keysOf, nextRing, ringing, saidToday, type Notice, type View } from "../../packages/rules/src/index.ts";
import type { Language } from "../../packages/sync/src/protocol.ts";
import { sendPush, type Address, type Post, type Sent, type Vapid } from "./push.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** Після змін трохи чекаємо: людина складає день десятком дотиків поспіль. */
const SETTLE = 20_000;
/** Журнал сказаного тримаємо довше, ніж живе будь-яке нагадування. */
const KEEP = 60 * DAY;
/** Стільки відмов поспіль, і підписку вважаємо зламаною: програма підпишеться наново. */
const PATIENCE = 5;

export interface PushRow extends Address {
  device: string;
  language: Language;
  /** 0: на замкненому екрані жодних назв. */
  names: number;
  zone: string;
  /** Адреса програми: туди веде дотик до сповіщення. */
  origin: string;
}

export interface Bell {
  now(): number;
  /** Прокинутись не пізніше за цю мить. */
  arm(at: number): Promise<void>;
  look(zone: string): Promise<View | null>;
  vapid(): Vapid | null;
  post: Post;
}

export class Ringer {
  constructor(private readonly db: () => SqlStorage, private readonly bell: Bell) {}

  static readonly schema = `
    CREATE TABLE IF NOT EXISTS pushes (
      device TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
      language TEXT NOT NULL, names INTEGER NOT NULL, zone TEXT NOT NULL, origin TEXT NOT NULL,
      fails INTEGER NOT NULL DEFAULT 0
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS heard (key TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID;
  `;

  private rows(): (PushRow & { fails: number })[] {
    return this.db().exec<PushRow & { fails: number } & Record<string, SqlStorageValue>>("SELECT * FROM pushes ORDER BY device").toArray();
  }
  get wanted(): boolean {
    return this.db().exec("SELECT 1 FROM pushes LIMIT 1").toArray().length > 0;
  }

  async add(row: PushRow): Promise<void> {
    // Той самий браузер після нового входу: стара підписка дзвонила б двічі.
    this.db().exec("DELETE FROM pushes WHERE endpoint = ? AND device <> ?", row.endpoint, row.device);
    this.db().exec(
      `INSERT INTO pushes (device, endpoint, p256dh, auth, language, names, zone, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (device) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
         language = excluded.language, names = excluded.names, zone = excluded.zone, origin = excluded.origin, fails = 0`,
      row.device, row.endpoint, row.p256dh, row.auth, row.language, row.names, row.zone, row.origin,
    );
    await this.changed();
  }

  drop(device: string): void {
    this.db().exec("DELETE FROM pushes WHERE device = ?", device);
  }

  /** Щось змінилось: перерахувати, коли все вляжеться. */
  async changed(): Promise<void> {
    if (this.wanted) await this.bell.arm(this.bell.now() + SETTLE);
  }

  /** Спрацював будильник. Повтор нічого не подвоює: сказане лежить у журналі. */
  async ring(): Promise<void> {
    const rows = this.rows();
    if (rows.length === 0) return;
    const view = await this.bell.look(rows[0]!.zone);
    if (!view) return;
    const now = view.now.at;
    this.db().exec("DELETE FROM heard WHERE at < ?", now - KEEP);
    const log = new Map(this.db().exec<{ key: string; at: number }>("SELECT key, at FROM heard").toArray().map((row) => [row.key, row.at]));
    const heard = (key: string) => log.has(key);
    let next = Infinity;
    for (const notice of ringing(view, heard, saidToday(view, log))) {
      const keys = keysOf(notice).filter((key) => !log.has(key));
      for (const key of keys) {
        log.set(key, now);
        this.db().exec("INSERT INTO heard (key, at) VALUES (?, ?) ON CONFLICT (key) DO NOTHING", key, now);
      }
      const sent = await Promise.all(rows.map((row) => this.tell(row, view, notice)));
      // Жодна служба не прийняла, але обіцяє згодом: пробуємо ще, доки є сенс.
      if (!sent.includes("ok") && sent.includes("later") && now + 2 * MINUTE < notice.till) {
        for (const key of keys) this.db().exec("DELETE FROM heard WHERE key = ?", key);
        next = now + MINUTE;
      }
    }
    if (this.wanted) await this.bell.arm(Math.min(next, nextRing(view, heard)));
  }

  private async tell(row: PushRow & { fails: number }, view: View, notice: Notice): Promise<Sent> {
    const text = inLanguage(row.language, () => noticeText(view, notice, row.names === 1));
    const urgent = notice.kind === "event" || notice.kind === "bell";
    return this.send(row, notice.id, text, { ttl: (notice.till - view.now.at) / 1000, urgent });
  }

  /** Пробне: одразу й лише на той пристрій, який просить. */
  async test(device: string): Promise<boolean> {
    const row = this.rows().find((each) => each.device === device);
    if (!row) return false;
    return (await this.send(row, "try", inLanguage(row.language, tryText), { ttl: 60, urgent: true })) === "ok";
  }

  private async send(row: PushRow & { fails: number }, id: string, text: { title: string; body: string }, how: { ttl: number; urgent: boolean }): Promise<Sent> {
    const vapid = this.bell.vapid();
    if (!vapid) return "bad";
    // Safari читає цей запис сам (Declarative Web Push), решті його показує service worker.
    const message = JSON.stringify({
      web_push: 8030,
      notification: { ...text, navigate: `${row.origin}/#remind=${encodeURIComponent(id)}`, lang: row.language, dir: "ltr", tag: id, silent: false },
      id,
    });
    const sent = await sendPush(this.bell.post, row, message, { vapid, contact: row.origin, now: this.bell.now(), ...how });
    if (sent === "gone" || sent === "bad" && row.fails + 1 >= PATIENCE) this.db().exec("DELETE FROM pushes WHERE device = ? AND endpoint = ?", row.device, row.endpoint);
    else if (sent === "bad") this.db().exec("UPDATE pushes SET fails = fails + 1 WHERE device = ?", row.device);
    else if (sent === "ok" && row.fails > 0) this.db().exec("UPDATE pushes SET fails = 0 WHERE device = ?", row.device);
    return sent;
  }
}

/** Мова програми спільна на весь процес, тож перемикаємо її лише на час одного речення й без жодного await. */
function inLanguage<T>(language: Language, say: () => T): T {
  setLang(language);
  try {
    return say();
  } finally {
    setLang("uk");
  }
}
