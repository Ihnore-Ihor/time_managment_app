/**
 * Рушій синхронізації: надсилає своє, забирає чуже, чекає, коли мережі немає.
 *
 * На iPhone немає роботи у фоні, тому він діє лише поки програма відкрита:
 * під час відкриття, після зміни, після появи мережі й раз на хвилину.
 */
import { PROTOCOL_VERSION, type ErrorCode } from "./protocol.ts";
import type { Stamp } from "./stamp.ts";
import type { Schema, Store } from "./store.ts";
import { NetworkError, ServerError, type Credentials, type SyncTransport } from "./transport.ts";

export type SyncPhase =
  /** Облікового запису немає: усе працює лише на цьому пристрої. */
  | "local"
  | "idle"
  | "syncing"
  /** Немає зв'язку; спробуємо ще. */
  | "offline"
  /** Сервер просить зачекати або сам має клопіт. */
  | "waiting"
  /** Доступ цього пристрою скасовано. Дані лишилися на місці. */
  | "signed-out"
  /** Власник призупинив цей обліковий запис. */
  | "blocked"
  /** Програму треба оновити. */
  | "outdated";

export interface SyncStatus {
  phase: SyncPhase;
  /** Скільки записів ще не на сервері. */
  unsent: number;
  /** Коли востаннє все збіглося із сервером, мс. */
  lastSync: number | null;
  /** Пояснення від сервера, якщо є. Українською; за кодом програма скаже своєю мовою. */
  message: string | null;
  code: ErrorCode | null;
}

/** Те, з чого складаються таймери й події браузера; у тестах підміняють. */
export interface EngineOptions {
  /** Затримка після зміни, щоб кілька поспіль пішли одним запитом. */
  afterChangeMs?: number;
  everyMs?: number;
  /** Назва замка: лише одна вкладка синхронізує водночас. */
  lock?: string;
}

const MAX_ROUNDS = 1000;
const MAX_CLOCK_FIXES = 3;

export class SyncEngine<S extends Schema> {
  private phase: SyncPhase;
  private message: string | null = null;
  private code: ErrorCode | null = null;
  private failures = 0;
  private running: Promise<void> | null = null;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private started = false;
  private readonly listeners = new Set<(status: SyncStatus) => void>();
  private readonly cleanups: (() => void)[] = [];
  private snapshot: SyncStatus | null = null;
  private announced: SyncStatus | null = null;
  private retryAfterMs = 0;
  private wakeAt = 0;

  constructor(
    private readonly store: Store<S>,
    private readonly transport: SyncTransport,
    private readonly options: EngineOptions = {},
  ) {
    this.phase = this.credentials() ? "idle" : "local";
  }

  status(): SyncStatus {
    const next: SyncStatus = {
      phase: this.phase,
      unsent: this.store.unsent,
      lastSync: this.store.getMeta<number>("lastSync") ?? null,
      message: this.message,
      code: this.code,
    };
    const old = this.snapshot;
    // Той самий об'єкт, доки нічого не змінилося: так зручніше екранам на React.
    if (old && (Object.keys(next) as (keyof SyncStatus)[]).every((key) => old[key] === next[key])) return old;
    return (this.snapshot = next);
  }

  subscribe(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Увімкнути самостійну роботу. Безпечно викликати й без облікового запису. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.cleanups.push(
      this.store.subscribe((change) => {
        this.emit();
        if (change.local) this.schedule(this.options.afterChangeMs ?? 1500);
      }),
    );
    if (typeof document !== "undefined") {
      const onVisible = () => {
        if (document.visibilityState !== "visible") return;
        void this.store.refresh().then(() => this.kick(), () => {});
      };
      const onOnline = () => this.kick();
      document.addEventListener("visibilitychange", onVisible);
      addEventListener("online", onOnline);
      this.cleanups.push(() => {
        document.removeEventListener("visibilitychange", onVisible);
        removeEventListener("online", onOnline);
      });
    }
    this.kick();
  }

  stop(): void {
    this.started = false;
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Синхронізувати зараз. Не кидає помилок: результат видно у статусі. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => {
      this.running = null;
      if (this.started) this.scheduleNext();
    });
    return this.running;
  }

  private kick(): void {
    this.failures = 0;
    void this.sync();
  }

  private credentials(): Credentials | null {
    return this.store.getMeta<{ credentials: Credentials }>("account")?.credentials ?? null;
  }

  private async run(): Promise<void> {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    const work = async () => {
      do {
        this.again = false;
        await this.exchange();
      } while (this.again && this.phase === "idle");
    };
    if (!this.options.lock || !locks) return work();
    await locks.request(this.options.lock, { ifAvailable: true }, async (lock) => {
      // Інша вкладка вже синхронізує; її результат прийде сюди сам.
      if (lock) await work();
    });
  }

  private async exchange(): Promise<void> {
    if (!this.credentials()) return this.settle("local");
    this.settle("syncing");
    try {
      await this.store.refresh();
      await this.rounds();
      this.failures = 0;
      await this.store.setMeta({ lastSync: this.store.now() });
      this.settle("idle");
    } catch (error) {
      await this.fail(error);
    }
  }

  private async rounds(): Promise<void> {
    let fixes = 0;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const credentials = this.credentials();
      if (!credentials) return;
      const store = this.store;
      const ops = store.takeUnsent();
      const cursor = store.getMeta<number>("cursor") ?? 0;
      // Якщо відповідь загубиться, пам'ятаємо, що надіслане вже могло дійти.
      const unanswered = store.getMeta<Stamp[]>("unanswered") ?? [];
      const highest = ops.reduce((max, op) => (op.s > max ? op.s : max), "");
      const isNew = highest !== "" && !unanswered.includes(highest);
      if (isNew) await store.setMeta({ unanswered: [...unanswered, highest].slice(-200) });
      const sentAt = store.clock.rawNow();
      let response;
      try {
        response = await this.transport.sync(credentials, { v: PROTOCOL_VERSION, clock: store.now(), cursor, ops });
      } catch (error) {
        // Сервер відповів відмовою: цього разу точно нічого не записано.
        if (isNew && error instanceof ServerError) await store.setMeta({ unanswered });
        if (error instanceof ServerError && error.code === "clock" && error.details.now !== undefined) {
          if (++fixes > MAX_CLOCK_FIXES) throw error;
          await store.correctClock(error.details.now, this.measureOffset(error.details.now, sentAt));
          continue;
        }
        throw error;
      }
      if (response.reset) {
        await store.markAllUnsent({ cursor: 0, unanswered: undefined }, true);
        continue;
      }
      const offset = this.measureOffset(response.now, sentAt);
      if (offset !== store.clock.offset) store.clock.offset = offset;
      await store.applyServer({
        sent: ops,
        rejected: response.rejected,
        changes: response.changes,
        meta: { cursor: response.cursor, offset, unanswered },
      });
      this.emit();
      if (store.takeUnsent(1).length > 0) continue;
      await store.setMeta({ unanswered: undefined });
      if (!response.more) return;
    }
    throw new Error("sync did not settle");
  }

  /** Різниця з годинником сервера; дрібні відхилення в межах тривалості запиту не чіпаємо. */
  private measureOffset(serverNow: number, sentAt: number): number {
    const receivedAt = this.store.clock.rawNow();
    const current = this.store.clock.offset;
    const lowest = serverNow - receivedAt;
    const highest = serverNow - sentAt;
    if (current >= lowest - 500 && current <= highest + 500) return current;
    return Math.round((lowest + highest) / 2);
  }

  private async fail(error: unknown): Promise<void> {
    this.failures++;
    if (error instanceof ServerError) {
      this.code = error.code;
      switch (error.code) {
        case "revoked":
          if (error.details.wipe) await this.store.wipe();
          return this.settle(error.details.wipe ? "local" : "signed-out", error.message);
        case "unauthorized":
          return this.settle("signed-out", error.message);
        case "blocked":
          return this.settle("blocked", error.message);
        case "update-required":
          return this.settle("outdated", error.message);
        default:
          this.retryAfterMs = (error.details.retryAfter ?? 0) * 1000;
          return this.settle("waiting", error.message);
      }
    }
    this.code = null;
    this.settle(error instanceof NetworkError ? "offline" : "waiting");
  }

  private settle(phase: SyncPhase, message: string | null = null): void {
    this.phase = phase;
    this.message = message;
    if (message === null) this.code = null;
    this.emit();
  }

  private emit(): void {
    const status = this.status();
    if (status === this.announced) return;
    this.announced = status;
    for (const listener of [...this.listeners]) listener(status);
  }

  /** Коли прокинутися: раз на хвилину, а після невдач дедалі рідше, до п'яти хвилин. */
  private scheduleNext(): void {
    if (this.phase === "local" || this.phase === "signed-out" || this.phase === "outdated") return;
    const every = this.options.everyMs ?? 60_000;
    let delay = every;
    if (this.phase === "blocked") delay = 60 * 60_000;
    else if (this.failures > 0) {
      const backoff = Math.min(5000 * 2 ** (this.failures - 1), 5 * 60_000);
      // Розкид, щоб пристрої не поверталися всі в одну мить.
      delay = Math.max(this.retryAfterMs, backoff * (0.75 + Math.random() / 2));
    }
    this.retryAfterMs = 0;
    this.schedule(delay, false);
  }

  private schedule(delay: number, sooner = true): void {
    if (!this.started || this.phase === "local" || this.phase === "signed-out" || this.phase === "outdated") return;
    // Після невдачі нові зміни не прискорюють спроб: мережі однаково немає.
    if (sooner && this.failures > 0 && this.timer !== null) return;
    const wakeAt = Date.now() + delay;
    if (this.timer !== null) {
      if (sooner && this.wakeAt <= wakeAt) return;
      clearTimeout(this.timer);
    }
    this.wakeAt = wakeAt;
    this.timer = setTimeout(() => {
      this.timer = null;
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      // Поки програму не видно, надсилаємо лише своє; повернення на екран розбудить решту.
      if (hidden && this.store.unsent === 0) return;
      void this.sync();
    }, Math.min(delay, 2 ** 31 - 1));
  }
}
