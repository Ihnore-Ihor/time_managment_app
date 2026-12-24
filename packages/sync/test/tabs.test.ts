import "fake-indexeddb/auto";
import { describe, expect, test, vi } from "vitest";
import { IndexedDbStorage, Store, type Storage } from "../src/index.ts";

/** Багато вкладок одночасно: своє видно завжди, а наприкінці всі бачать те саме, що лежить у сховищі. */
interface Schema { cards: { title: string; minutes: number } }

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Сховище, у якому читання й запис тривають довго й по-різному. */
function slow(storage: Storage, rnd: () => number): Storage {
  const late = <A extends unknown[], R>(run: (...args: A) => Promise<R>) => async (...args: A) => {
    await new Promise((resolve) => setTimeout(resolve, rnd() * 4));
    const result = await run(...args);
    await new Promise((resolve) => setTimeout(resolve, rnd() * 4));
    return result;
  };
  return {
    load: late(() => storage.load()), read: late((keys) => storage.read(keys)), rev: late(() => storage.rev()),
    commit: late((batch) => storage.commit(batch)), clear: late(() => storage.clear()), close: () => storage.close(),
  };
}

describe("кілька вкладок із повільним сховищем", () => {
  test.each(Array.from({ length: 12 }, (_, n) => n + 1))("сценарій %i", async (seed) => {
    const rnd = random(seed);
    const name = `tabs-fuzz-${seed}`;
    // Кожен крок має свою мілісекунду. Зі справжнім годинником два кроки інколи потрапляли в одну,
    // і тоді чесно перемагала вкладка з більшим номером, а не остання.
    let now = Date.UTC(2027, 0, 1);
    const make = () => Store.open<Schema>({ storage: slow(new IndexedDbStorage(name), rnd), collections: {}, channel: name, wall: () => now });
    const tabs = [await make(), await make()];
    const joining = make();
    const ids = ["a", "b", "c"];
    for (let step = 0; step < 60; step++) {
      now++;
      const tab = tabs[Math.floor(rnd() * tabs.length)]!;
      const id = ids[Math.floor(rnd() * ids.length)]!;
      const exists = tab.get("cards", id) !== undefined;
      const minutes = step + 1;
      void tab.mutate((tx) => (exists ? tx.set("cards", id, { minutes }) : tx.create("cards", { title: `${id}${step}`, minutes }, id)));
      if (step === 20) tabs.push(await joining);
      await new Promise((resolve) => setTimeout(resolve, rnd() * 3));
      // Чужа новіша зміна може перекрити свою, але давнішої за свою бути не може.
      expect(tab.get("cards", id)?.minutes, `крок ${step}`).toBeGreaterThanOrEqual(minutes);
    }
    await Promise.all(tabs.map((tab) => tab.flush()));
    const stored = await new IndexedDbStorage(name).load();
    const truth = Object.fromEntries(stored.records.map((r) => [r.i, [JSON.parse(r.f.title!.v), JSON.parse(r.f.minutes!.v)]]));
    await vi.waitFor(() => {
      for (const tab of tabs) {
        expect(Object.fromEntries(tab.list("cards").map((c) => [c.id, [c.title, c.minutes]]))).toEqual(truth);
      }
    }, 3000);
    for (const tab of tabs) tab.close();
  });
});
