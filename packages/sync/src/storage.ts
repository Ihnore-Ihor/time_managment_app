/** Де лежать дані на пристрої. Застосунок працює з пам'яттю, а сюди пише слідом. */
import { mergeRecord, recordKey, type Rec } from "./record.ts";

export interface Commit {
  /** Злити з тим, що вже лежить (інша вкладка могла записати своє). */
  merge?: Rec[];
  /** Замінити повністю: лише для виправлення міток часу. */
  replace?: Rec[];
  /** undefined видаляє ключ. */
  meta?: Map<string, unknown>;
}

export interface Snapshot {
  records: Rec[];
  meta: Map<string, unknown>;
  /** Номер останнього запису в сховище; зростає щоразу, хоч би яка вкладка писала. */
  rev: number;
}

export interface Storage {
  load(): Promise<Snapshot>;
  read(keys: string[]): Promise<{ records: Rec[]; meta: Map<string, unknown>; rev: number }>;
  rev(): Promise<number>;
  /** Усе або нічого. Повертає новий номер запису. */
  commit(change: Commit): Promise<number>;
  clear(): Promise<void>;
  close(): void;
}

/** Для тестів і приватного вікна, де IndexedDB недоступна. */
export class MemoryStorage implements Storage {
  private records = new Map<string, Rec>();
  private meta = new Map<string, unknown>();
  private revision = 0;

  async load(): Promise<Snapshot> {
    return structuredClone({ records: [...this.records.values()], meta: this.meta, rev: this.revision });
  }

  async read(keys: string[]) {
    const records = keys.flatMap((key) => this.records.get(key) ?? []);
    return structuredClone({ records, meta: this.meta, rev: this.revision });
  }

  async rev() {
    return this.revision;
  }

  async commit(change: Commit) {
    const { merge = [], replace = [], meta } = structuredClone(change);
    for (const record of replace) this.records.set(recordKey(record.c, record.i), record);
    for (const record of merge) {
      const key = recordKey(record.c, record.i);
      this.records.set(key, mergeRecord(this.records.get(key), record));
    }
    for (const [key, value] of meta ?? []) {
      if (value === undefined) this.meta.delete(key);
      else this.meta.set(key, value);
    }
    return ++this.revision;
  }

  async clear() {
    this.records.clear();
    this.meta.clear();
    this.revision++;
  }

  close() {}
}

const RECORDS = "records";
const META = "meta";
const REV = "rev";

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
  });
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export class IndexedDbStorage implements Storage {
  private db: IDBDatabase | null = null;

  constructor(
    readonly name: string,
    private readonly factory: IDBFactory = indexedDB,
  ) {}

  private async open(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    const request = this.factory.open(this.name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(RECORDS);
      request.result.createObjectStore(META);
    };
    const db = await result(request);
    db.onversionchange = () => this.close();
    db.onclose = () => (this.db = null);
    this.db = db;
    return db;
  }

  /**
   * Safari інколи рве з'єднання зі сховищем, поки програма у фоні.
   * Тоді відкриваємо його заново й пробуємо ще раз.
   */
  private async withDb<T>(work: (db: IDBDatabase) => Promise<T>): Promise<T> {
    try {
      return await work(await this.open());
    } catch (error) {
      const name = (error as DOMException | undefined)?.name;
      if (name !== "InvalidStateError" && name !== "UnknownError") throw error;
      this.close();
      return work(await this.open());
    }
  }

  load(): Promise<Snapshot> {
    return this.withDb(async (db) => {
      const tx = db.transaction([RECORDS, META], "readonly");
      const [records, meta] = await Promise.all([
        result(tx.objectStore(RECORDS).getAll()) as Promise<Rec[]>,
        this.readMeta(tx),
      ]);
      return { records, ...meta };
    });
  }

  read(keys: string[]) {
    return this.withDb(async (db) => {
      const tx = db.transaction([RECORDS, META], "readonly");
      const store = tx.objectStore(RECORDS);
      const [found, meta] = await Promise.all([
        Promise.all(keys.map((key) => result(store.get(key)) as Promise<Rec | undefined>)),
        this.readMeta(tx),
      ]);
      return { records: found.flatMap((record) => record ?? []), ...meta };
    });
  }

  private async readMeta(tx: IDBTransaction): Promise<{ meta: Map<string, unknown>; rev: number }> {
    const store = tx.objectStore(META);
    const [keys, values] = await Promise.all([result(store.getAllKeys()), result(store.getAll())]);
    const meta = new Map(keys.map((key, n) => [String(key), values[n] as unknown]));
    const rev = (meta.get(REV) as number | undefined) ?? 0;
    meta.delete(REV);
    return { meta, rev };
  }

  rev(): Promise<number> {
    return this.withDb(async (db) => {
      const request = db.transaction(META, "readonly").objectStore(META).get(REV);
      return ((await result(request)) as number | undefined) ?? 0;
    });
  }

  commit(change: Commit): Promise<number> {
    return this.withDb(async (db) => {
      const tx = db.transaction([RECORDS, META], "readwrite");
      const finished = done(tx);
      let next: { value: number };
      try {
        next = this.put(tx, change);
      } catch (error) {
        finished.catch(() => {});
        tx.abort();
        throw error;
      }
      await finished;
      return next.value;
    });
  }

  private put(tx: IDBTransaction, change: Commit): { value: number } {
    const records = tx.objectStore(RECORDS);
    const meta = tx.objectStore(META);
    for (const record of change.replace ?? []) records.put(record, recordKey(record.c, record.i));
    for (const record of change.merge ?? []) {
      const key = recordKey(record.c, record.i);
      const request = records.get(key);
      request.onsuccess = () => records.put(mergeRecord(request.result as Rec | undefined, record), key);
    }
    for (const [key, value] of change.meta ?? []) {
      if (value === undefined) meta.delete(key);
      else meta.put(value, key);
    }
    return this.bumpRev(meta);
  }

  private bumpRev(meta: IDBObjectStore): { value: number } {
    const next = { value: 0 };
    const request = meta.get(REV);
    request.onsuccess = () => {
      next.value = ((request.result as number | undefined) ?? 0) + 1;
      meta.put(next.value, REV);
    };
    return next;
  }

  clear(): Promise<void> {
    return this.withDb(async (db) => {
      const tx = db.transaction([RECORDS, META], "readwrite");
      const finished = done(tx);
      tx.objectStore(RECORDS).clear();
      // Номер запису зберігаємо, щоб інші вкладки помітили очищення.
      const meta = tx.objectStore(META);
      const request = meta.get(REV);
      request.onsuccess = () => {
        meta.clear();
        meta.put(((request.result as number | undefined) ?? 0) + 1, REV);
      };
      await finished;
    });
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }
}
