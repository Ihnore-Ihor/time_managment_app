/**
 * Обліковий запис: вхід за запрошенням, ключ відновлення, інші пристрої.
 *
 * Ключ пристрою створює сам пристрій; серверу йде лише відбиток. Так само
 * дванадцять слів ніколи не залишають пристрою. Усі дії, що витрачають
 * одноразовий код, можна безпечно повторити після обриву зв'язку.
 */
import { randomBytes, randomNode, sha256Text, toBase64Url } from "./bytes.ts";
import { INVITE_LENGTH, LINK_LENGTH, normalizeCode } from "./codes.ts";
import type { Language } from "./protocol.ts";
import type { SyncEngine } from "./engine.ts";
import type { Schema, Store } from "./store.ts";
import { HttpTransport, ServerError, type Credentials } from "./transport.ts";
import { entropyToWords, newEntropy, parseWords, recoveryProof, type WordsProblem } from "./words.ts";

export interface AccountInfo {
  person: string;
  name: string;
  role: "owner" | "friend";
  device: string;
  deviceName: string;
}

export interface DeviceInfo {
  id: string;
  name: string;
  created: number;
  /** Коли востаннє звертався до сервера, з точністю до години. */
  seen: number;
  current: boolean;
}

/** Підключення Claude: читає план і вносить зміни від імені людини. */
export interface AgentInfo {
  id: string;
  /** Куди віддано дозвіл: `claude.ai` або `localhost` (програма на комп'ютері). */
  host: string;
  created: number;
  seen: number;
}

export interface InviteInfo {
  id: string;
  note: string;
  created: number;
  expires: number;
  /** Хто скористався, або null. */
  usedBy: string | null;
}

export interface PersonInfo {
  id: string;
  name: string;
  role: "owner" | "friend";
  created: number;
  blocked: boolean;
}

/** Підписка браузера на сповіщення. names: чи можна писати назви справ. */
export interface PushTo {
  endpoint: string;
  p256dh: string;
  auth: string;
  language: Language;
  names: boolean;
  zone: string;
}

export type AccountProblem =
  /** Код запрошення або пристрою написано не повністю чи з чужими знаками. */
  | "bad-code-shape"
  /** На пристрої лежать дані іншої людини: спершу копія й очищення. */
  | "other-person"
  | "already-signed-in"
  /** Стирати рано: не все ще дійшло до сервера. */
  | "unsent"
  | "not-signed-in";

export class AccountError extends Error {
  constructor(readonly code: AccountProblem) {
    super(code);
    this.name = "AccountError";
  }
}

export class RecoveryWordsError extends Error {
  constructor(readonly problem: WordsProblem) {
    super(problem.kind);
    this.name = "RecoveryWordsError";
  }
}

interface SavedAccount {
  credentials: Credentials;
  name: string;
  role: "owner" | "friend";
  deviceName: string;
}

interface Attempt {
  /** Код або доказ, для якого створено ключі: повтор із тим самим кодом бере ті самі. */
  key: string;
  device: string;
  secret: string;
  words: string[] | null;
}

interface Entered {
  person: string;
  name: string;
  role: "owner" | "friend";
}

export class Account<S extends Schema> {
  constructor(
    private readonly store: Store<S>,
    private readonly http: HttpTransport,
    private readonly engine?: SyncEngine<S>,
  ) {}

  info(): AccountInfo | null {
    const saved = this.saved();
    if (!saved) return null;
    const { credentials, name, role, deviceName } = saved;
    return { person: credentials.person, name, role, device: credentials.device, deviceName };
  }

  /** Чи відповідає сервер за цією адресою і чи має він уже власника. */
  server(): Promise<{ ok: true; owner: boolean; ready: boolean }> {
    return this.http.call("GET", "/api/health");
  }

  /**
   * Перший вхід за одноразовим запрошенням (або власницьким кодом). Повертає
   * 12 слів, які людина має записати. Доки вона не підтвердить це через
   * `confirmWordsSaved`, слова можна показати знову (`unsavedWords`).
   *
   * Дані, що вже є на пристрої, переходять у новий обліковий запис. Якщо вони
   * належали іншому обліковому запису, потрібна явна згода `keepData`.
   */
  async join(input: { code: string; name: string; deviceName: string; keepData?: boolean }): Promise<string[]> {
    const code = normalizeCode(input.code, INVITE_LENGTH);
    if (!code) throw new AccountError("bad-code-shape");
    this.requireSignedOut();
    if (this.owner() !== undefined && !input.keepData) throw new AccountError("other-person");
    const attempt = await this.attempt(`join:${code}`, true);
    const words = attempt.words!;
    const parsed = await parseWords(words.join(" "));
    if (!parsed.ok) throw new Error("bad generated words");
    const entered = await this.http.call<Entered>("POST", "/api/join", {
      body: {
        code,
        name: input.name.trim(),
        recovery: await recoveryProof(parsed.entropy),
        ...(await this.devicePart(attempt, input.deviceName)),
      },
    });
    // Новий запис порожній, тож усе, що тут є, треба надіслати, навіть якщо колись воно було на іншому.
    await this.store.markAllUnsent({ ...this.signedIn(entered, attempt, input.deviceName), words }, false);
    void this.engine?.sync();
    return words;
  }

  /** Другий пристрій: код із першого, 8 знаків, діє 10 хвилин. */
  async link(input: { code: string; deviceName: string }): Promise<AccountInfo> {
    const code = normalizeCode(input.code, LINK_LENGTH);
    if (!code) throw new AccountError("bad-code-shape");
    return this.enter(`link:${code}`, "/api/link", { code }, input.deviceName);
  }

  /** Повернути доступ за 12 словами. */
  async recover(input: { words: string; deviceName: string }): Promise<AccountInfo> {
    const parsed = await parseWords(input.words);
    if (!parsed.ok) throw new RecoveryWordsError(parsed.problem);
    const recovery = await recoveryProof(parsed.entropy);
    return this.enter(`recover:${recovery}`, "/api/recover", { recovery }, input.deviceName);
  }

  unsavedWords(): string[] | null {
    return this.store.getMeta<string[]>("words") ?? null;
  }

  /** Людина записала слова: з пристрою їх прибираємо. */
  confirmWordsSaved(): Promise<void> {
    return this.store.setMeta({ words: undefined });
  }

  /** Новий ключ відновлення; старий одразу перестає діяти. */
  async replaceWords(): Promise<string[]> {
    const entropy = newEntropy();
    const words = await entropyToWords(entropy);
    // Спершу зберігаємо слова тут: якщо відповідь загубиться, вони не пропадуть.
    await this.store.setMeta({ words });
    await this.authed("PUT", "/api/recovery", { recovery: await recoveryProof(entropy) });
    return words;
  }

  // ── Пристрої ───────────────────────────────────────────────────────────

  /** Код, який вводять на новому пристрої. */
  createLinkCode(): Promise<{ code: string; expires: number }> {
    return this.authed("POST", "/api/link-codes", {});
  }

  devices(): Promise<DeviceInfo[]> {
    return this.authed<{ devices: DeviceInfo[] }>("GET", "/api/devices").then((body) => body.devices);
  }

  /**
   * Відключити пристрій. З `wipe` він ще й зітре свої дані, щойно вийде на
   * зв'язок: для загубленого телефона.
   */
  async revokeDevice(id: string, wipe = false): Promise<void> {
    await this.authed("DELETE", `/api/devices/${encodeURIComponent(id)}${wipe ? "?wipe=1" : ""}`);
  }

  // ── Claude ─────────────────────────────────────────────────────────────

  /**
   * Код, яким людина дозволяє Claude бачити план і вносити зміни: 8 знаків,
   * 10 хвилин, один раз. Його вводять на сторінці, яку відкриє Claude.
   */
  createAgentCode(language: Language): Promise<{ code: string; expires: number }> {
    const { timeZone: zone } = Intl.DateTimeFormat().resolvedOptions();
    return this.authed("POST", "/api/agent-codes", { zone, language });
  }

  agents(): Promise<AgentInfo[]> {
    return this.authed<{ agents: AgentInfo[] }>("GET", "/api/agents").then((body) => body.agents);
  }

  /** Забрати в Claude доступ. Діє одразу; те, що він уже записав, лишається. */
  async disconnectAgent(id: string): Promise<void> {
    await this.authed("DELETE", `/api/agents/${encodeURIComponent(id)}`);
  }

  // ── Сповіщення ────────────────────────────────────────────────────────

  /** Ключ, яким браузер упізнає саме цей сервер. */
  pushKey(): Promise<string> {
    return this.authed<{ key: string }>("GET", "/api/push").then((body) => body.key);
  }

  /** Куди надсилати сповіщення на цей пристрій. Повторний виклик замінює попередній. */
  async setPush(to: PushTo): Promise<void> {
    await this.authed("PUT", "/api/push", to);
  }

  async dropPush(): Promise<void> {
    await this.authed("DELETE", "/api/push");
  }

  /** Надіслати на цей пристрій одне пробне. */
  async testPush(): Promise<void> {
    await this.authed("POST", "/api/push/test", {});
  }

  /**
   * Вийти на цьому пристрої. Дані лишаються, якщо не попросити стерти. Перед стиранням надсилає
   * останні зміни; якщо не вдалося, відмовляє ("unsent"), доки людина не підтвердить через `lose`.
   */
  async signOut(options: { wipe: boolean; lose?: boolean }): Promise<void> {
    const saved = this.saved();
    if (saved && options.wipe && !options.lose) {
      await this.engine?.sync();
      if (this.store.unsent > 0) throw new AccountError("unsent");
    }
    if (saved) {
      // Без мережі теж можна вийти: пристрій однаково забуде свій ключ.
      await this.revokeDevice(saved.credentials.device).catch(() => {});
    }
    if (options.wipe) await this.store.wipe();
    else await this.store.setMeta({ account: undefined, words: undefined, attempt: undefined });
    void this.engine?.sync();
  }

  /** Стерти те, що лежить на цьому пристрої, коли в запис уже не ввійдено: щоб сюди могла ввійти інша людина. */
  async eraseHere(): Promise<void> {
    this.requireSignedOut();
    await this.store.wipe();
    void this.engine?.sync();
  }

  /** Стерти обліковий запис і всі дані на сервері. Дані на цьому пристрої лишаються. */
  async deleteAccount(): Promise<void> {
    await this.authed("DELETE", "/api/me");
    await this.detach();
  }

  /**
   * Забути про сервер і лишити дані лише тут. Потрібно, якщо сервер зник або
   * переїхав: після цього можна увійти за новим запрошенням.
   */
  async detach(): Promise<void> {
    await this.store.markAllUnsent(
      { account: undefined, owner: undefined, words: undefined, attempt: undefined, cursor: 0, unanswered: undefined, lastSync: undefined },
      false,
    );
    void this.engine?.sync();
  }

  // ── Лише для власника ──────────────────────────────────────────────────

  /** Одноразове запрошення на 7 днів. Код показують один раз: сервер його не пам'ятає. */
  createInvite(note = ""): Promise<{ id: string; code: string; expires: number }> {
    return this.authed("POST", "/api/invites", { note: note.trim() });
  }

  invites(): Promise<InviteInfo[]> {
    return this.authed<{ invites: InviteInfo[] }>("GET", "/api/invites").then((body) => body.invites);
  }

  async cancelInvite(id: string): Promise<void> {
    await this.authed("DELETE", `/api/invites/${encodeURIComponent(id)}`);
  }

  people(): Promise<PersonInfo[]> {
    return this.authed<{ people: PersonInfo[] }>("GET", "/api/people").then((body) => body.people);
  }

  async setBlocked(person: string, blocked: boolean): Promise<void> {
    await this.authed("PUT", `/api/people/${encodeURIComponent(person)}`, { blocked });
  }

  // ── Внутрішнє ──────────────────────────────────────────────────────────

  private saved(): SavedAccount | undefined {
    return this.store.getMeta<SavedAccount>("account");
  }

  /** Чиї дані лежать на пристрої, навіть якщо людина вже вийшла. */
  private owner(): string | undefined {
    return this.store.getMeta<string>("owner");
  }

  /** Пристрій, який сервер уже відключив, може входити знову без окремого виходу. */
  private requireSignedOut(): void {
    if (this.saved() && this.engine?.status().phase !== "signed-out") throw new AccountError("already-signed-in");
  }

  private authed<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
    const credentials = this.saved()?.credentials;
    if (!credentials) return Promise.reject(new AccountError("not-signed-in"));
    return this.http.call<T>(method, path, { credentials, body });
  }

  private async attempt(key: string, withWords: boolean): Promise<Attempt> {
    const old = this.store.getMeta<Attempt>("attempt");
    if (old?.key === key) return old;
    const attempt: Attempt = {
      key,
      device: randomNode(12),
      secret: toBase64Url(randomBytes(32)),
      words: withWords ? await entropyToWords(newEntropy()) : null,
    };
    await this.store.setMeta({ attempt });
    return attempt;
  }

  private async devicePart(attempt: Attempt, deviceName: string) {
    return {
      device: attempt.device,
      deviceName: deviceName.trim(),
      secretHash: await sha256Text(attempt.secret),
    };
  }

  private signedIn(entered: Entered, attempt: Attempt, deviceName: string): Record<string, unknown> {
    const account: SavedAccount = {
      credentials: { person: entered.person, device: attempt.device, secret: attempt.secret },
      name: entered.name,
      role: entered.role,
      deviceName: deviceName.trim(),
    };
    const samePerson = this.owner() === entered.person;
    return {
      account,
      owner: entered.person,
      attempt: undefined,
      ...(samePerson ? {} : { cursor: 0, unanswered: undefined }),
    };
  }

  private async enter(key: string, path: string, proof: object, deviceName: string): Promise<AccountInfo> {
    this.requireSignedOut();
    const attempt = await this.attempt(key, false);
    const entered = await this.http.call<Entered>("POST", path, {
      body: { ...proof, ...(await this.devicePart(attempt, deviceName)) },
    });
    const owner = this.owner();
    if (owner !== undefined && owner !== entered.person) {
      // Не змішувати двох людей: щойно доданий пристрій одразу відключаємо.
      const credentials = { person: entered.person, device: attempt.device, secret: attempt.secret };
      await this.http
        .call("DELETE", `/api/devices/${attempt.device}`, { credentials })
        .catch((error: unknown) => {
          if (!(error instanceof ServerError)) throw error;
        });
      await this.store.setMeta({ attempt: undefined });
      throw new AccountError("other-person");
    }
    await this.store.yieldToAccount(this.signedIn(entered, attempt, deviceName));
    void this.engine?.sync();
    return this.info()!;
  }
}
