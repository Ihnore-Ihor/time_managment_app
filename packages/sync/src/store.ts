/**
 * Дані програми на цьому пристрої. Працює повністю без сервера.
 *
 * Читання й зміни відбуваються в пам'яті одразу, запис у сховище йде слідом.
 * Синхронізація (engine.ts) лише забирає звідси непідтверджені поля й кладе
 * сюди чужі зміни; екрани про неї нічого не знають.
 */
import { byteLength, newId, randomNode } from "./bytes.ts";
import {
  DELETED, LIMITS, isCollection, isField, isRecordId, opProblem,
  type Op, type OpProblem, type RecordChange, type RejectedOp,
} from "./protocol.ts";
import { isAlive, isDirty, mergeField, mergeRecord, mustSend, recordKey, type Field, type Rec } from "./record.ts";
import { ANCIENT_MS, HybridClock, packStamp, stampAfter, stampMs, stampNode, stampQuiet, isStamp, type Stamp } from "./stamp.ts";
import type { Storage } from "./storage.ts";

/** Опис даних: назва колекції → поля її записів. */
export type Schema = object;
type Coll<S> = keyof S & string;
/** Запис, як його бачать екрани. Поля можуть бути відсутні, якщо їх додала інша версія програми. */
export type Entity<T> = Readonly<{ id: string } & T>;

export interface CollectionOptions<T> {
  /** Значення для полів, яких у записі ще немає. Так нові поля з'являються у старих записах. */
  defaults?: Partial<T>;
  /** Довгі тексти: якщо їх водночас змінили на двох пристроях, друга версія лягає в колекцію conflicts. */
  keepBoth?: readonly (keyof T & string)[];
  /** Поля, зміна яких не повертає видаленого запису (наприклад, порядок у списку). */
  quiet?: readonly (keyof T & string)[];
}

export type StoreOptions<S extends Schema> = {
  storage: Storage;
  collections?: { [C in Coll<S>]?: CollectionOptions<S[C]> };
  /** Годинник пристрою; у тестах його підміняють. */
  wall?: () => number;
  /** Назва каналу між вкладками; без неї вкладки не спілкуються. */
  channel?: string;
};

export interface Tx<S extends Schema> {
  /** Новий запис; повертає його ідентифікатор. */
  create<C extends Coll<S>>(coll: C, fields: Partial<S[C]>, id?: string): string;
  /** `byItself`: лише ці поля записала програма, а не людина; див. `mutate`. */
  set<C extends Coll<S>>(coll: C, id: string, fields: Partial<S[C]>, how?: { byItself?: boolean }): void;
  /** Видалити. Вміст лишається, і `restore` його поверне. */
  remove(coll: Coll<S>, id: string): void;
  restore(coll: Coll<S>, id: string): void;
  /** Стерти вміст назавжди на всіх пристроях і на сервері. Повернути не можна. */
  purge(coll: Coll<S>, id: string): void;
  /** Запис разом зі змінами, зробленими в цій самій дії. */
  get<C extends Coll<S>>(coll: C, id: string): Entity<S[C]> | undefined;
}

interface Staged { c: string; i: string; f: Map<string, string>; quiet: Set<string> }

export interface StoreChange {
  collections: ReadonlySet<string>;
  /** true, якщо зміну зробила людина на цьому пристрої. */
  local: boolean;
}

export class StoreError extends Error {
  constructor(
    readonly code: OpProblem,
    readonly where: string,
  ) {
    super(`${code}: ${where}`);
    this.name = "StoreError";
  }
}

interface Message {
  rev: number;
  keys: string[] | "all";
}

const NOTHING: ReadonlySet<string> = new Set();

export class Store<S extends Schema> {
  readonly clock: HybridClock;
  private colls = new Map<string, Map<string, Rec>>();
  private dirty = new Set<string>();
  private meta = new Map<string, unknown>();
  private rev = 0;

  private entities = new Map<string, unknown>();
  private lists = new Map<string, readonly unknown[]>();
  private listeners = new Set<(change: StoreChange) => void>();

  private pendingRecords = new Set<string>();
  private pendingReplace = false;
  private pendingMeta = new Map<string, unknown>();
  /** Те, що саме зараз записується: у сховищі його ще може не бути. */
  private writing: { keys: string[]; meta: Map<string, unknown>; replace: boolean } | null = null;
  /** У сховищі є чуже, чого в пам'яті ще немає. */
  private behind = false;
  private reloading: Promise<void> | null = null;
  private flushing: Promise<void> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private channel: BroadcastChannel | null = null;
  private readonly quiet: Map<string, ReadonlySet<string>>;
  /** Остання помилка запису на пристрій; null, коли все гаразд. */
  storageProblem: Error | null = null;

  private constructor(
    private readonly options: StoreOptions<S>,
    clock: HybridClock,
  ) {
    this.clock = clock;
    this.quiet = new Map(
      Object.entries((options.collections ?? {}) as Record<string, CollectionOptions<unknown>>).map(
        ([name, config]) => [name, new Set<string>(config.quiet ?? [])],
      ),
    );
  }

  static async open<S extends Schema>(options: StoreOptions<S>): Promise<Store<S>> {
    const snapshot = await options.storage.load();
    let device = snapshot.meta.get("device") as string | undefined;
    const isNew = device === undefined;
    device ??= randomNode(7);
    const offset = (snapshot.meta.get("offset") as number | undefined) ?? 0;
    const store = new Store<S>(options, new HybridClock(device + randomNode(1), options.wall, offset));
    store.adopt(snapshot.records, snapshot.meta, snapshot.rev);
    if (options.channel && typeof BroadcastChannel !== "undefined") {
      store.channel = new BroadcastChannel(options.channel);
      store.channel.onmessage = (event: { data: Message }) => void store.onMessage(event.data);
    }
    if (isNew) store.setMeta({ device });
    // Поки читали, інша вкладка могла записати своє, а повідомлення ми ще не слухали.
    await store.refresh();
    return store;
  }

  // ── Читання ────────────────────────────────────────────────────────────

  get<C extends Coll<S>>(coll: C, id: string): Entity<S[C]> | undefined {
    const record = this.colls.get(coll)?.get(id);
    if (!record || !isAlive(record, this.quietOf(coll))) return undefined;
    return this.entity(record) as Entity<S[C]>;
  }

  /** Усі живі записи колекції. Масив той самий, доки в ній нічого не змінилося. */
  list<C extends Coll<S>>(coll: C): readonly Entity<S[C]>[] {
    let list = this.lists.get(coll);
    if (!list) {
      const quiet = this.quietOf(coll);
      const out: unknown[] = [];
      for (const record of this.colls.get(coll)?.values() ?? []) {
        if (isAlive(record, quiet)) out.push(this.entity(record));
      }
      list = Object.freeze(out);
      this.lists.set(coll, list);
    }
    return list as readonly Entity<S[C]>[];
  }

  /** Видалені записи, які ще можна повернути. */
  trash<C extends Coll<S>>(coll: C): Entity<S[C]>[] {
    const quiet = this.quietOf(coll);
    const out: Entity<S[C]>[] = [];
    for (const record of this.colls.get(coll)?.values() ?? []) {
      const hasContent = Object.entries(record.f).some(([name, field]) => name !== DELETED && field.v !== "null");
      if (hasContent && !isAlive(record, quiet)) out.push(this.entity(record) as Entity<S[C]>);
    }
    return out;
  }

  /** Теперішня мить, виправлена за сервером. Для часу початку й кінця роботи брати її. */
  now(): number {
    return this.clock.now();
  }

  /** Скільки записів ще не дійшло до сервера. */
  get unsent(): number {
    return this.dirty.size;
  }

  subscribe(listener: (change: StoreChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ── Зміни ──────────────────────────────────────────────────────────────

  /**
   * Одна дія людини. Усе всередині застосовується разом або, якщо сталася
   * помилка, не застосовується зовсім. Екран оновлюється одразу; обіцянка
   * виконується, коли зміна лежить у сховищі пристрою.
   *
   * `byItself`: це не людина, а програма прибрала сама (почався новий день). Така зміна поступається
   * всьому, що людина зробила на іншому пристрої, навіть якщо сюди воно ще не дійшло.
   */
  mutate(action: (tx: Tx<S>) => void, options: { byItself?: boolean } = {}): Promise<void> {
    const staged = new Map<string, Staged>();
    const write = (c: string, i: string, name: string, value: unknown, quiet = options.byItself === true) => {
      const key = recordKey(c, i);
      let entry = staged.get(key);
      if (!entry) staged.set(key, (entry = { c, i, f: new Map(), quiet: new Set() }));
      entry.f.set(name, JSON.stringify(value ?? null));
      if (quiet) entry.quiet.add(name);
      else entry.quiet.delete(name);
    };
    const patch = (c: string, i: string, fields: object, quiet?: boolean) => {
      for (const [name, value] of Object.entries(fields)) if (name !== "id") write(c, i, name, value, quiet);
    };
    const tx: Tx<S> = {
      create: (coll, fields, id = newId()) => {
        patch(coll, id, fields);
        if (this.colls.get(coll)?.has(id)) write(coll, id, DELETED, false);
        return id;
      },
      set: (coll, id, fields, how) => {
        patch(coll, id, fields, how?.byItself);
        // Свідомо видалений запис не оживає від випадкової зміни на цьому ж пристрої.
        const record = this.colls.get(coll)?.get(id);
        const pending = staged.get(recordKey(coll, id))?.f.has(DELETED);
        if (record && !pending && !isAlive(record, this.quietOf(coll))) write(coll, id, DELETED, true);
      },
      remove: (coll, id) => {
        const key = recordKey(coll, id);
        if (staged.has(key) || this.colls.get(coll)?.has(id)) write(coll, id, DELETED, true);
      },
      restore: (coll, id) => write(coll, id, DELETED, false),
      purge: (coll, id) => {
        for (const name of Object.keys(this.colls.get(coll)?.get(id)?.f ?? {})) write(coll, id, name, null);
        write(coll, id, DELETED, true);
      },
      get: <C extends Coll<S>>(coll: C, id: string) => {
        const base = this.get(coll, id);
        const extra = staged.get(recordKey(coll, id));
        if (!extra) return base;
        if (extra.f.get(DELETED) === "true") return undefined;
        const fields = Object.fromEntries([...extra.f].map(([name, value]) => [name, JSON.parse(value)]));
        delete fields[DELETED];
        return { ...this.defaultsOf(coll), id, ...base, ...fields } as Entity<S[C]>;
      },
    };
    action(tx);
    const saved = this.write([...staged.values()]);
    // Невдалий запис видно в storageProblem; екран може не чекати на обіцянку.
    saved.catch(() => {});
    return saved;
  }

  private write(entries: Staged[]): Promise<void> {
    const tick = this.clock.tick();
    const writes: { record: Rec; fields: [string, Field][] }[] = [];
    for (const { c, i, f, quiet } of entries) {
      const record = this.colls.get(c)?.get(i) ?? { c, i, f: {} };
      const fields: [string, Field][] = [];
      let size = 0;
      for (const [name, field] of Object.entries(record.f)) if (!f.has(name)) size += byteLength(field.v);
      for (const [name, v] of f) {
        const mine = record.f[name];
        const stamp = quiet.has(name) ? stampQuiet(mine?.s, this.clock.now(), this.clock.node) : tick;
        const problem = opProblem({ c, i, f: name, v, s: stamp, b: "" });
        if (problem) throw new StoreError(problem, `${c}/${i}.${name}`);
        size += byteLength(v);
        // Повторно видалити вже видалене треба: інакше тихе поле було б новіше за видалення.
        if (mine?.v === v && !(name === DELETED && v === "true")) continue;
        fields.push([name, { v, s: stamp, b: mine ? (mine.b ?? mine.s) : "" }]);
      }
      if (size > LIMITS.recordBytes || Object.keys(record.f).length + fields.length > LIMITS.fieldsPerRecord) {
        throw new StoreError("record-size", `${c}/${i}`);
      }
      if (fields.length > 0) writes.push({ record, fields });
    }
    if (writes.length === 0) return this.flush();
    const touched = new Set<string>();
    for (const { record, fields } of writes) {
      this.put({ ...record, f: { ...record.f, ...Object.fromEntries(fields) } });
      this.pendingRecords.add(recordKey(record.c, record.i));
      touched.add(record.c);
    }
    this.notify({ collections: touched, local: true });
    return this.flush();
  }

  // ── Для синхронізації ──────────────────────────────────────────────────

  /** Чергова порція непідтверджених полів. */
  takeUnsent(maxOps: number = LIMITS.opsPerRequest, maxBytes: number = LIMITS.syncBodyBytes * 0.8): Op[] {
    const ops: Op[] = [];
    let bytes = 0;
    for (const key of this.dirty) {
      const record = this.byKey(key);
      if (!record) continue;
      const both = this.collectionOptions(record.c)?.keepBoth as readonly string[] | undefined;
      for (const [f, field] of Object.entries(record.f)) {
        if (!mustSend(field)) continue;
        const op: Op = { c: record.c, i: record.i, f, v: field.v, s: field.s, b: field.b! };
        if (both?.includes(f)) op.k = 1;
        // Рядок усередині JSON довшає через екранування, тому міряємо готовий.
        const size = byteLength(JSON.stringify(op)) + 1;
        if (ops.length >= maxOps || (ops.length > 0 && bytes + size > maxBytes)) return ops;
        ops.push(op);
        bytes += size;
      }
    }
    return ops;
  }

  /** Записати відповідь сервера: підтвердження, чужі зміни й нові позначки однією дією. */
  applyServer(input: {
    sent: Op[];
    rejected: RejectedOp[];
    changes: RecordChange[];
    meta: Record<string, unknown>;
  }): Promise<void> {
    const touched = new Set<string>();
    const refused = new Set(input.rejected.map((op) => `${op.c}/${op.i}/${op.f}/${op.s}`));
    const edits = new Map<string, Rec>();
    const edit = (c: string, i: string): Rec => {
      const key = recordKey(c, i);
      let record = edits.get(key);
      if (!record) {
        const mine = this.colls.get(c)?.get(i);
        edits.set(key, (record = { c, i, f: { ...mine?.f } }));
      }
      return record;
    };
    for (const op of input.sent) {
      const record = edit(op.c, op.i);
      const field = record.f[op.f];
      if (!field || !isDirty(field)) continue;
      const isRefused = refused.has(`${op.c}/${op.i}/${op.f}/${op.s}`);
      if (field.s === op.s && field.v === op.v) {
        record.f[op.f] = isRefused ? { ...field, x: 1 } : { v: field.v, s: field.s };
      } else if (!isRefused) {
        // Поки запит був у дорозі, поле змінили ще раз: сервер тепер знає попередню версію.
        record.f[op.f] = { ...field, b: op.s };
      }
    }
    for (const change of input.changes) {
      if (!isCollection(change.c) || !isRecordId(change.i)) continue;
      const record = edit(change.c, change.i);
      for (const [name, [v, s]] of Object.entries(change.f)) {
        if (!isField(name) || typeof v !== "string" || !isStamp(s)) continue;
        const theirs: Field = { v, s };
        const mine = record.f[name];
        const winner = mine ? mergeField(mine, theirs) : theirs;
        this.clock.observe(s);
        if (winner !== mine) {
          record.f[name] = winner;
          touched.add(change.c);
        }
      }
    }
    for (const [key, record] of edits) {
      this.put(record);
      this.pendingRecords.add(key);
    }
    this.stageMeta(input.meta);
    if (touched.size > 0) this.notify({ collections: touched, local: false });
    return this.flush();
  }

  /**
   * Годинник пристрою помилявся на `delta`. Пересуває мітки непідтверджених
   * змін на справжній час, зберігаючи їхній порядок: жодна не опиниться в
   * майбутньому, раніше за версію, яку вона замінила, чи раніше за те, що
   * могло дійти до сервера в обірваному запиті.
   */
  correctClock(serverNow: number, offset: number): Promise<void> {
    const delta = offset - this.clock.offset;
    this.clock.offset = offset;
    // Найвищі мітки запитів без відповіді. Кожна новіша правка мусить лишитися
    // новішою за них. Запит із мітками з майбутнього сервер точно відхилив.
    const maybeDelivered = (this.getMeta<Stamp[]>("unanswered") ?? [])
      .filter((stamp) => stampMs(stamp) <= serverNow + LIMITS.clockToleranceMs)
      .sort();
    const floors = new Map<Stamp, Stamp>();
    for (const key of this.dirty) {
      for (const field of Object.values(this.byKey(key)?.f ?? {})) {
        if (field.b === undefined) continue;
        const floor = floors.get(field.s) ?? "";
        floors.set(field.s, field.b > floor ? field.b : floor);
      }
    }
    const moved = new Map<Stamp, Stamp>();
    let previous: Stamp = "";
    for (const stamp of [...floors.keys()].sort()) {
      let next = stamp;
      if (stampMs(stamp) >= ANCIENT_MS) {
        const node = stampNode(stamp);
        const ms = Math.min(stampMs(stamp) + delta, serverNow);
        next = packStamp(ms, 0, node);
        for (const floor of [previous, floors.get(stamp), maybeDelivered.findLast((sent) => sent < stamp)]) {
          if (floor && next <= floor) next = stampAfter(floor, node);
        }
      }
      moved.set(stamp, next);
      previous = next;
    }
    return this.restamp(moved, { offset });
  }

  /**
   * Пристрій приєднують до наявного облікового запису. Записи, яких сервер ще
   * ніколи не бачив, дістають найстаріші мітки: нові картки потраплять до
   * спільних, а налаштування за замовчуванням не затруть справжніх.
   */
  yieldToAccount(meta: Record<string, unknown>): Promise<void> {
    const stamps = new Set<Stamp>();
    for (const key of this.dirty) {
      const fields = Object.values(this.byKey(key)?.f ?? {});
      if (fields.every((field) => field.b === "")) for (const field of fields) stamps.add(field.s);
    }
    const moved = new Map([...stamps].sort().map((stamp, n) => [stamp, packStamp(n + 1, 0, stampNode(stamp))]));
    return this.restamp(moved, meta, (record) => Object.values(record.f).every((field) => field.b === ""));
  }

  /** Позначити все як ненадіслане: сервер порожній, інший або пам'ятає менше. */
  markAllUnsent(meta: Record<string, unknown>, known: boolean): Promise<void> {
    this.replaceWhere(() => true, (field) => ({ v: field.v, s: field.s, b: known ? field.s : "" }));
    this.stageMeta(meta);
    return this.flush();
  }

  private restamp(
    moved: Map<Stamp, Stamp>,
    meta: Record<string, unknown>,
    only: (record: Rec) => boolean = () => true,
  ): Promise<void> {
    this.replaceWhere(
      (record) => this.dirty.has(recordKey(record.c, record.i)) && only(record),
      (field) => (field.b === undefined ? field : { ...field, s: moved.get(field.s) ?? field.s }),
    );
    let last: Stamp = "";
    for (const coll of this.colls.values()) {
      for (const record of coll.values()) {
        for (const field of Object.values(record.f)) if (field.s > last) last = field.s;
      }
    }
    this.clock.rewind(last);
    this.stageMeta(meta);
    return this.flush();
  }

  private replaceWhere(match: (record: Rec) => boolean, change: (field: Field) => Field): void {
    const touched = new Set<string>();
    for (const coll of [...this.colls.values()]) {
      for (const record of [...coll.values()]) {
        if (!match(record)) continue;
        const fields = Object.fromEntries(Object.entries(record.f).map(([name, field]) => [name, change(field)]));
        this.put({ ...record, f: fields });
        this.pendingRecords.add(recordKey(record.c, record.i));
        touched.add(record.c);
      }
    }
    this.pendingReplace = true;
    if (touched.size > 0) this.notify({ collections: touched, local: false });
  }

  // ── Копія ──────────────────────────────────────────────────────────────

  /** Усе, що є, разом із видаленим і з полями, яких ця версія не знає. */
  *allRecords(): Iterable<Rec> {
    for (const coll of this.colls.values()) yield* coll.values();
  }

  /** Змінене, що ще не лягло у сховище пристрою. Порожньо майже завжди: запис триває мілісекунди. */
  unsaved(): Rec[] {
    return [...new Set([...this.pendingRecords, ...(this.writing?.keys ?? [])])].flatMap((key) => this.byKey(key) ?? []);
  }

  /** Злити поля з файла копії. Виграші чекають на надсилання, як звичайні зміни. */
  importRecords(records: Rec[]): Promise<void> {
    const touched = new Set<string>();
    for (const theirs of records) {
      const mine = this.colls.get(theirs.c)?.get(theirs.i);
      const fields: Record<string, Field> = { ...mine?.f };
      let changed = false;
      for (const [name, field] of Object.entries(theirs.f)) {
        const current = fields[name];
        if (current && (current.s === field.s || mergeField(current, field) === current)) continue;
        fields[name] = { v: field.v, s: field.s, b: current ? (current.b ?? current.s) : "" };
        this.clock.observe(field.s);
        changed = true;
      }
      if (!changed) continue;
      this.put({ c: theirs.c, i: theirs.i, f: fields });
      this.pendingRecords.add(recordKey(theirs.c, theirs.i));
      touched.add(theirs.c);
    }
    if (touched.size > 0) this.notify({ collections: touched, local: false });
    return this.flush();
  }

  // ── Службові позначки ──────────────────────────────────────────────────

  getMeta<T>(key: string): T | undefined {
    return this.meta.get(key) as T | undefined;
  }

  setMeta(values: Record<string, unknown>): Promise<void> {
    this.stageMeta(values);
    return this.flush();
  }

  private stageMeta(values: Record<string, unknown>): void {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) this.meta.delete(key);
      else this.meta.set(key, value);
      this.pendingMeta.set(key, value);
    }
  }

  // ── Сховище та інші вкладки ────────────────────────────────────────────

  /** Чекає, доки все змінене ляже у сховище пристрою. */
  flush(): Promise<void> {
    this.flushing ??= this.runFlush().finally(() => (this.flushing = null));
    return this.flushing;
  }

  private async runFlush(): Promise<void> {
    // Дати кільком змінам поспіль лягти одним записом.
    await Promise.resolve();
    while (this.pendingRecords.size > 0 || this.pendingMeta.size > 0) {
      const keys = [...this.pendingRecords];
      const meta = this.pendingMeta;
      const replace = this.pendingReplace;
      this.pendingRecords = new Set();
      this.pendingMeta = new Map();
      this.pendingReplace = false;
      const records = keys.flatMap((key) => this.byKey(key) ?? []);
      this.writing = { keys, meta, replace };
      try {
        const rev = await this.options.storage.commit({ [replace ? "replace" : "merge"]: records, meta });
        if (this.storageProblem) {
          this.storageProblem = null;
          this.notify({ collections: NOTHING, local: false });
        }
        this.channel?.postMessage({ rev, keys: replace ? "all" : keys } satisfies Message);
        // Між нашими записами писала інша вкладка, а її повідомлення ще в дорозі.
        if (rev !== this.rev + 1) this.behind = true;
        this.rev = Math.max(this.rev, rev);
        this.writing = null;
        if (this.behind) await this.reload();
      } catch (error) {
        for (const key of keys) this.pendingRecords.add(key);
        for (const [key, value] of meta) if (!this.pendingMeta.has(key)) this.pendingMeta.set(key, value);
        this.pendingReplace ||= replace;
        this.writing = null;
        this.storageProblem = error as Error;
        this.retryLater();
        this.notify({ collections: NOTHING, local: false });
        throw error;
      }
    }
  }

  private retryLater(): void {
    if (this.retry !== null || this.closed) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.flush().catch(() => {});
    }, 5000);
  }

  /** Перечитати сховище, якщо інша вкладка щось записала, поки ця спала. */
  async refresh(): Promise<void> {
    await this.flush();
    if (this.behind || (await this.options.storage.rev()) !== this.rev) await this.reload();
  }

  private reload(): Promise<void> {
    this.behind = true;
    this.reloading ??= this.runReload().finally(() => (this.reloading = null));
    return this.reloading;
  }

  private async runReload(): Promise<void> {
    while (this.behind && !this.closed) {
      this.behind = false;
      const snapshot = await this.options.storage.load().catch((error: unknown) => {
        this.behind = true;
        throw error;
      });
      // Поки читали, хтось записав новіше: старий знімок відкотив би вже видиму зміну.
      if (snapshot.rev < this.rev) {
        this.behind = true;
        continue;
      }
      this.adopt(snapshot.records, snapshot.meta, snapshot.rev);
      this.notify({ collections: new Set(this.colls.keys()), local: false });
    }
  }

  /** Замінити пам'ять знімком, зберігши зміни, які ще не лягли у сховище. */
  private adopt(records: Rec[], meta: Map<string, unknown>, rev: number): void {
    const keys = new Set([...(this.writing?.keys ?? []), ...this.pendingRecords]);
    const replace = this.pendingReplace || this.writing?.replace === true;
    const pending = [...keys].flatMap((key) => this.byKey(key) ?? []);
    this.colls.clear();
    this.dirty.clear();
    this.entities.clear();
    this.lists.clear();
    for (const record of records) this.put(record);
    for (const record of pending) {
      const stored = replace ? undefined : this.colls.get(record.c)?.get(record.i);
      this.put(mergeRecord(stored, record));
    }
    for (const record of this.allRecords()) {
      for (const field of Object.values(record.f)) this.clock.observe(field.s);
    }
    this.meta = this.withUnsaved(meta);
    this.clock.offset = this.getMeta<number>("offset") ?? this.clock.offset;
    this.rev = rev;
  }

  private withUnsaved(meta: Map<string, unknown>): Map<string, unknown> {
    return new Map([...meta, ...(this.writing?.meta ?? []), ...this.pendingMeta]);
  }

  private async onMessage(message: Message): Promise<void> {
    if (message.rev <= this.rev) return;
    if (message.keys === "all" || message.rev !== this.rev + 1) return this.reload();
    const { records, meta, rev } = await this.options.storage.read(message.keys);
    if (rev !== message.rev || message.rev !== this.rev + 1) return this.reload();
    const touched = new Set<string>();
    for (const record of records) {
      for (const field of Object.values(record.f)) this.clock.observe(field.s);
      this.put(mergeRecord(this.colls.get(record.c)?.get(record.i), record));
      touched.add(record.c);
    }
    this.meta = this.withUnsaved(meta);
    this.clock.offset = this.getMeta<number>("offset") ?? this.clock.offset;
    this.rev = rev;
    this.notify({ collections: touched, local: false });
  }

  /** Стерти все на цьому пристрої. */
  async wipe(): Promise<void> {
    await this.flush().catch(() => {});
    this.pendingRecords.clear();
    this.pendingMeta.clear();
    await this.options.storage.clear();
    const touched = new Set(this.colls.keys());
    this.adopt([], new Map(), await this.options.storage.rev());
    this.channel?.postMessage({ rev: this.rev, keys: "all" } satisfies Message);
    this.notify({ collections: touched, local: false });
    await this.setMeta({ device: stampNode(this.clock.tick()).slice(0, 7) });
  }

  close(): void {
    this.closed = true;
    if (this.retry !== null) clearTimeout(this.retry);
    this.channel?.close();
    this.options.storage.close();
  }

  // ── Дрібниці ───────────────────────────────────────────────────────────

  private notify(change: StoreChange): void {
    for (const listener of [...this.listeners]) listener(change);
  }

  private byKey(key: string): Rec | undefined {
    const slash = key.indexOf("/");
    return this.colls.get(key.slice(0, slash))?.get(key.slice(slash + 1));
  }

  private put(record: Rec): void {
    let coll = this.colls.get(record.c);
    if (!coll) this.colls.set(record.c, (coll = new Map()));
    coll.set(record.i, record);
    const key = recordKey(record.c, record.i);
    if (Object.values(record.f).some(mustSend)) this.dirty.add(key);
    else this.dirty.delete(key);
    this.entities.delete(key);
    this.lists.delete(record.c);
  }

  private collectionOptions(coll: string): CollectionOptions<unknown> | undefined {
    return (this.options.collections as Record<string, CollectionOptions<unknown>> | undefined)?.[coll];
  }

  /** Поля, зміна яких не є працею людини: порядок у списку, позначка «торкався». */
  quietOf(coll: string): ReadonlySet<string> {
    return this.quiet.get(coll) ?? NOTHING;
  }

  private defaultsOf(coll: string): object {
    return this.collectionOptions(coll)?.defaults ?? {};
  }

  private entity(record: Rec): unknown {
    const key = recordKey(record.c, record.i);
    let entity = this.entities.get(key);
    if (!entity) {
      const out: Record<string, unknown> = { ...this.defaultsOf(record.c), id: record.i };
      for (const [name, field] of Object.entries(record.f)) {
        if (name === DELETED || name === "id") continue;
        try {
          out[name] = JSON.parse(field.v);
        } catch {
          // Зіпсоване значення не має ламати екран; у сховищі воно лишається.
        }
      }
      entity = Object.freeze(out);
      this.entities.set(key, entity);
    }
    return entity;
  }
}
