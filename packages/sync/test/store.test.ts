import "fake-indexeddb/auto";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  BackupError, IndexedDbStorage, MemoryStorage, Store, StoreError, exportBackup, importBackup, type Storage,
} from "../src/index.ts";

interface Schema {
  cards: { title: string; minutes: number; energy: string | null; order: string };
  notes: { text: string };
}

let unique = 0;
const open: Store<Schema>[] = [];
async function make(storage: Storage = new MemoryStorage(), extra: { channel?: string; wall?: () => number } = {}) {
  const store = await Store.open<Schema>({ storage, collections: { cards: { defaults: { energy: null }, quiet: ["order"] } }, ...extra });
  open.push(store);
  return store;
}
afterEach(() => {
  for (const store of open.splice(0)) store.close();
});
/** Чекає, доки перевірка справдиться: на зайнятому комп'ютері вкладки обмінюються повільніше. */
const soon = (check: () => void) => vi.waitFor(check, 3000);

describe("сховище на пристрої", () => {
  test("зміну видно одразу, а після перезапуску вона на місці", async () => {
    const name = `db${++unique}`;
    const store = await make(new IndexedDbStorage(name));
    let id = "";
    const saved = store.mutate((tx) => (id = tx.create("cards", { title: "Чай" })));
    expect(store.get("cards", id)).toEqual({ id, title: "Чай", energy: null });
    await saved;
    const again = await make(new IndexedDbStorage(name));
    expect(again.list("cards")).toEqual([{ id, title: "Чай", energy: null }]);
    expect(again.unsent).toBe(1);
  });

  test("недописане можна забрати й злити назад: нічого не губиться й не воскресає", async () => {
    const store = await make();
    await store.mutate((tx) => void tx.create("cards", { title: "Чай" }, "a"));
    expect(store.unsaved()).toEqual([]);
    const saved = store.mutate((tx) => void tx.set("cards", "a", { title: "Кава" }));
    const tail = structuredClone(store.unsaved());
    expect(tail.map((r) => r.i)).toEqual(["a"]);
    await saved;
    const other = await make();
    await other.importRecords(tail);
    expect(other.get("cards", "a")?.title).toBe("Кава");
    await store.mutate((tx) => void tx.set("cards", "a", { title: "Вода" }));
    await store.importRecords(tail);
    expect(store.get("cards", "a")?.title).toBe("Вода");
  });

  test("дія з помилкою не лишає сліду", async () => {
    const store = await make();
    expect(() =>
      store.mutate((tx) => {
        tx.create("cards", { title: "Наполовину" });
        throw new Error("ой");
      }),
    ).toThrow("ой");
    expect(() =>
      store.mutate((tx) => {
        tx.create("cards", { title: "Добра" });
        tx.create("cards", { title: "х".repeat(70_000) });
      }),
    ).toThrow(StoreError);
    expect(store.list("cards")).toEqual([]);
    expect(store.unsent).toBe(0);
  });

  test("списки й записи ті самі об'єкти, доки нічого не змінилося", async () => {
    const store = await make();
    await store.mutate((tx) => {
      tx.create("cards", { title: "А" }, "a");
      tx.create("cards", { title: "Б" }, "b");
    });
    const list = store.list("cards");
    const first = store.get("cards", "a");
    expect(store.list("cards")).toBe(list);
    let calls = 0;
    store.subscribe(() => calls++);
    await store.mutate((tx) => tx.set("cards", "b", { title: "Б" }));
    expect(calls).toBe(0);
    await store.mutate((tx) => tx.set("cards", "b", { title: "В" }));
    expect(calls).toBe(1);
    expect(store.list("cards")).not.toBe(list);
    expect(store.get("cards", "a")).toBe(first);
  });

  test("усередині дії видно її власні зміни", async () => {
    const store = await make();
    await store.mutate((tx) => {
      tx.create("cards", { title: "А", minutes: 5 }, "a");
      tx.set("cards", "a", { minutes: tx.get("cards", "a")!.minutes + 1 });
      tx.remove("cards", "a");
      expect(tx.get("cards", "a")).toBeUndefined();
      tx.restore("cards", "a");
    });
    expect(store.get("cards", "a")?.minutes).toBe(6);
  });

  test("запис на диск не вдався: зміна лишається в пам'яті й дописується згодом", async () => {
    const storage = new MemoryStorage();
    const store = await make(storage);
    const commit = storage.commit.bind(storage);
    let broken = true;
    storage.commit = (change) => (broken ? Promise.reject(new DOMException("full", "QuotaExceededError")) : commit(change));
    await expect(store.mutate((tx) => tx.create("cards", { title: "Не влізло" }, "x"))).rejects.toThrow("full");
    expect(store.storageProblem).not.toBeNull();
    expect(store.get("cards", "x")?.title).toBe("Не влізло");
    broken = false;
    await store.flush();
    expect(store.storageProblem).toBeNull();
    expect((await storage.load()).records).toHaveLength(1);
  });
});

describe("дві вкладки", () => {
  async function tabs() {
    const name = `tabs${++unique}`;
    const wall = () => Date.now();
    return [
      await make(new IndexedDbStorage(name), { channel: name, wall }),
      await make(new IndexedDbStorage(name), { channel: name, wall }),
    ] as const;
  }

  test("зміна з однієї з'являється в іншій", async () => {
    const [one, two] = await tabs();
    await one.mutate((tx) => tx.create("cards", { title: "З першої" }, "a"));
    await soon(() => expect(two.get("cards", "a")?.title).toBe("З першої"));
    await two.mutate((tx) => tx.set("cards", "a", { minutes: 3 }));
    await soon(() => expect(one.get("cards", "a")).toMatchObject({ title: "З першої", minutes: 3 }));
  });

  test("одночасний запис нічого не затирає", async () => {
    const [one, two] = await tabs();
    await one.mutate((tx) => tx.create("cards", { title: "Спільна" }, "a"));
    await soon(() => expect(two.get("cards", "a")).toBeDefined());
    await Promise.all([
      ...Array.from({ length: 20 }, (_, n) => one.mutate((tx) => tx.create("cards", { title: `1-${n}` }))),
      ...Array.from({ length: 20 }, (_, n) => two.mutate((tx) => tx.create("cards", { title: `2-${n}` }))),
      one.mutate((tx) => tx.set("cards", "a", { title: "Нова назва" })),
      two.mutate((tx) => tx.set("cards", "a", { minutes: 9 })),
    ]);
    await soon(() => {
      for (const store of [one, two]) {
        expect(store.list("cards")).toHaveLength(41);
        expect(store.get("cards", "a")).toMatchObject({ title: "Нова назва", minutes: 9 });
      }
    });
  });

  test("вкладка, що проспала повідомлення, наздоганяє сама", async () => {
    const name = `sleep${++unique}`;
    const awake = await make(new IndexedDbStorage(name));
    const asleep = await make(new IndexedDbStorage(name));
    await awake.mutate((tx) => tx.create("cards", { title: "Поки спала" }, "a"));
    expect(asleep.get("cards", "a")).toBeUndefined();
    await asleep.refresh();
    expect(asleep.get("cards", "a")?.title).toBe("Поки спала");
  });

  test("очищення в одній вкладці очищує й іншу", async () => {
    const [one, two] = await tabs();
    await one.mutate((tx) => tx.create("cards", { title: "Щезне" }));
    await soon(() => expect(two.list("cards")).toHaveLength(1));
    await one.wipe();
    await soon(() => expect(two.list("cards")).toEqual([]));
    expect(two.unsent).toBe(0);
  });
});

describe("копія у файл", () => {
  async function filled() {
    const store = await make();
    await store.mutate((tx) => {
      tx.create("cards", { title: "Їжак «у тумані» 🦔", minutes: 25, order: "m" }, "a");
      tx.create("cards", { title: "Видалена" }, "b");
      tx.create("notes", { text: "рядок\nдругий" }, "n");
    });
    await store.mutate((tx) => tx.remove("cards", "b"));
    await store.setMeta({ account: { credentials: { person: "p", device: "d", secret: "НЕ-ДЛЯ-ФАЙЛА" } } });
    return store;
  }
  const fields = (store: Store<Schema>) =>
    [...store.allRecords()].map(({ c, i, f }) => [c, i, Object.entries(f).map(([name, { v, s }]) => [name, v, s]).sort()]).sort();

  test("копія → порожня програма → те саме, до останнього поля", async () => {
    const store = await filled();
    const file = exportBackup(store);
    expect(file).not.toContain("НЕ-ДЛЯ-ФАЙЛА");
    const empty = await make(new IndexedDbStorage(`backup${++unique}`));
    expect(await importBackup(empty, file)).toEqual({ total: 3, added: 3, changed: 0, kept: 0 });
    expect(fields(empty)).toEqual(fields(store));
    expect(empty.unsent).toBe(3);
    expect(await importBackup(empty, file)).toEqual({ total: 3, added: 0, changed: 0, kept: 0 });
  });

  test("повернення зливає: новіше на пристрої лишається", async () => {
    const store = await filled();
    const file = exportBackup(store);
    await store.mutate((tx) => {
      tx.set("cards", "a", { title: "Нова назва" });
      tx.create("cards", { title: "Після копії" }, "c");
      tx.remove("notes", "n");
    });
    // Змінене й видалене після копії лишається, і програма може про це сказати.
    expect(await importBackup(store, file)).toEqual({ total: 3, added: 0, changed: 0, kept: 2 });
    expect(store.get("notes", "n")).toBeUndefined();
    expect(store.get("cards", "a")?.title).toBe("Нова назва");
    expect(store.get("cards", "c")).toBeDefined();
  });

  test("«поверни, як було»: значення з файла перемагають, видалене оживає, нове лишається", async () => {
    const store = await filled();
    const file = exportBackup(store);
    await store.mutate((tx) => {
      tx.set("cards", "a", { title: "Зіпсовано", minutes: 1 });
      tx.remove("notes", "n");
      tx.set("cards", "b", { title: "Інша" });
      tx.create("cards", { title: "Після копії" }, "c");
    });
    expect(await importBackup(store, file, "restore")).toMatchObject({ kept: 0 });
    expect(store.get("cards", "a")).toMatchObject({ title: "Їжак «у тумані» 🦔", minutes: 25 });
    expect(store.get("notes", "n")?.text).toBe("рядок\nдругий");
    expect(store.get("cards", "b")).toBeUndefined();
    expect(store.trash("cards").find((card) => card.id === "b")?.title).toBe("Видалена");
    expect(store.get("cards", "c")).toBeDefined();
  });

  test("чужий, обрізаний або новіший файл нічого не змінює", async () => {
    const store = await filled();
    const before = fields(store);
    const file = exportBackup(store);
    const attempt = (text: string) => importBackup(store, text).then(() => "ok", (error: BackupError) => error.code);
    expect(await attempt("привіт")).toBe("not-a-backup");
    expect(await attempt("null")).toBe("not-a-backup");
    expect(await attempt(file.slice(0, -40))).toBe("not-a-backup");
    expect(await attempt(file.replace('"version": 1', '"version": 2'))).toBe("newer-version");
    expect(await attempt(file.replace('"count": 3', '"count": 4'))).toBe("damaged");
    expect(await attempt(file.replace('"cards"', '"__proto__"'))).toBe("damaged");
    expect(fields(store)).toEqual(before);
  });

  test("файл із пристрою, чий годинник поспішав, не перемагає назавжди", async () => {
    const fast = await make(new MemoryStorage(), { wall: () => Date.now() + 1e11 });
    await fast.mutate((tx) => tx.create("cards", { title: "З майбутнього" }, "a"));
    let now = Date.now();
    const store = await make(new MemoryStorage(), { wall: () => now });
    await importBackup(store, exportBackup(fast));
    expect(store.get("cards", "a")?.title).toBe("З майбутнього");
    now += 1000;
    await store.mutate((tx) => tx.set("cards", "a", { title: "Теперішнє" }));
    now += 60_000;
    await importBackup(store, exportBackup(fast));
    expect(store.get("cards", "a")?.title).toBe("Теперішнє");
    await importBackup(store, exportBackup(fast), "restore");
    expect(store.get("cards", "a")?.title).toBe("З майбутнього");
  });
});
