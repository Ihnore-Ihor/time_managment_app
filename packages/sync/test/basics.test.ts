import { describe, expect, test } from "vitest";
import { byOrder, keyBetween, normalizeCode, formatCode, parseWords, suggestWords } from "../src/index.ts";
import { newCode } from "../src/codes.ts";
import { opProblem } from "../src/protocol.ts";
import { ANCIENT_MS, HybridClock, isStamp, packStamp, stampAfter, stampMs, stampQuiet, wins } from "../src/stamp.ts";
import { WORDS, WORDS_EN, entropyToWords, newEntropy, recoveryProof } from "../src/words.ts";

describe("мітка часу", () => {
  test("рядки сортуються як час", () => {
    const moments = [0, 1, 35, 36, 1e12, Date.now(), Date.now() + 1, 9e13];
    const stamps = moments.map((ms) => packStamp(ms, 0, "abcdefgh"));
    expect([...stamps].sort()).toEqual(stamps);
    expect(stamps.map(stampMs)).toEqual(moments);
    expect(stamps.every(isStamp)).toBe(true);
  });

  test("годинник ніколи не йде назад, навіть якщо його перевели", () => {
    let wall = 2_000_000_000_000;
    const clock = new HybridClock("abcdefgh", () => wall);
    const ticks = [clock.tick(), clock.tick()];
    wall -= 86_400_000;
    ticks.push(clock.tick());
    clock.observe(packStamp(2_000_000_005_000, 0, "zzzzzzzz"));
    ticks.push(clock.tick());
    expect([...ticks].sort()).toEqual(ticks);
    expect(new Set(ticks).size).toBe(ticks.length);
  });

  test("лічильник переходить у наступну мілісекунду", () => {
    let stamp = packStamp(1000, 36 ** 3 - 2, "abcdefgh");
    const next = stampAfter(stamp, "abcdefgh");
    expect(next > stamp).toBe(true);
    expect(stampAfter(next, "abcdefgh") > next).toBe(true);
    expect(stampMs(stampAfter(next, "abcdefgh"))).toBe(1001);
  });

  test("однакова мітка з різними значеннями вирішується однаково з обох боків", () => {
    expect(wins("a", "1", "a", "2")).toBe(false);
    expect(wins("a", "2", "a", "1")).toBe(true);
    expect(wins("a", "1", "a", "1")).toBe(false);
  });
});

describe("коди", () => {
  test("терплять пробіли, малі літери, схожі знаки й українську розкладку", () => {
    expect(normalizeCode(" abcd-1o1l ", 8)).toBe("ABCD1011");
    expect(normalizeCode("АВСЕ-НКМТ", 8)).toBe("ABCEHKMT");
    expect(normalizeCode("abcd", 8)).toBeNull();
    expect(normalizeCode("ABCD-123Ю", 8)).toBeNull();
    for (let n = 0; n < 200; n++) {
      const code = newCode(12);
      expect(normalizeCode(formatCode(code).toLowerCase(), 12)).toBe(code);
    }
  });
});

describe("12 слів", () => {
  test.each([["український", WORDS], ["англійський", WORDS_EN]])("%s словник: 512 слів, перші чотири літери унікальні, кожна пара різниться двома літерами", (_, WORDS) => {
    expect(WORDS).toHaveLength(512);
    expect(new Set(WORDS.map((word) => word.slice(0, 4))).size).toBe(512);
    const distance = (a: string, b: string) => {
      let row = Array.from({ length: b.length + 1 }, (_, n) => n);
      for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let j = 1; j <= b.length; j++) {
          next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1]));
        }
        row = next;
      }
      return row[b.length]!;
    };
    for (const [n, word] of WORDS.entries()) {
      for (const other of WORDS.slice(n + 1)) if (distance(word, other) < 2) throw new Error(`${word} ~ ${other}`);
    }
  });

  test("слова → ключ → ті самі слова", async () => {
    for (let n = 0; n < 50; n++) {
      const entropy = newEntropy();
      const words = await entropyToWords(entropy);
      const parsed = await parseWords(words.join(" "));
      expect(parsed).toEqual({ ok: true, entropy });
      const short = await parseWords(words.map((word, i) => `${i + 1}) ${word.slice(0, 4).toUpperCase()}`).join(", "));
      expect(short).toEqual({ ok: true, entropy });
    }
  });

  test("відомий приклад: ключі, видані сьогодні, читатимуться завжди", async () => {
    const entropy = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect((await entropyToWords(entropy)).join(" ")).toMatchInlineSnapshot(`"адреса архів блиск вода квартал ступка супутник атлас береза ватра гусениця альбом"`);
    expect(await recoveryProof(entropy)).toMatchInlineSnapshot(`"f4H-MF5M_Fcz4m2AcfsiOHxo9uMP3CPHcpezaX1oHQo"`);
  });

  test("англійські слова є тим самим ключем, і мову видно з літер", async () => {
    const entropy = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const words = await entropyToWords(entropy, "en");
    expect(words.join(" ")).toMatchInlineSnapshot(`"album ankle banana cheese hive soccer sonnet antler bagel burrow deer anchor"`);
    expect(await parseWords(words.join(" "))).toEqual({ ok: true, entropy });
    expect(await parseWords(words.map((word, i) => `${i + 1}. ${word.slice(0, 4).toUpperCase()}`).join("\n"))).toEqual({ ok: true, entropy });
    expect(await parseWords((await entropyToWords(entropy, "uk")).join(" "))).toEqual({ ok: true, entropy });
    expect(suggestWords("hiv")).toEqual(["hive"]);
  });

  test("описки видно без сервера", async () => {
    const words = await entropyToWords(newEntropy());
    expect(await parseWords(words.slice(1).join(" "))).toEqual({ ok: false, problem: { kind: "count", found: 11 } });
    expect(await parseWords([...words.slice(0, 11), "синхрофазотрон"].join(" "))).toEqual({
      ok: false, problem: { kind: "unknown", index: 11, word: "синхрофазотрон" },
    });
    let caught = 0;
    for (let n = 0; n < 200; n++) {
      const wrong = [...words];
      wrong[n % 12] = WORDS[(WORDS.indexOf(wrong[n % 12]!) + 1 + n) % 512]!;
      if (!(await parseWords(wrong.join(" "))).ok) caught++;
    }
    expect(caught).toBeGreaterThan(195);
  });

  test("підказки за початком слова", () => {
    expect(suggestWords("мая")).toEqual(["маяк"]);
    expect(suggestWords("")).toEqual([]);
  });
});

describe("порядок", () => {
  test("ключ завжди строго між сусідами", () => {
    const keys: string[] = [];
    for (let n = 0; n < 3000; n++) {
      // Половина вставок б'є в те саме місце: найгірший випадок.
      const at = n % 2 ? Math.min(3, keys.length) : (n * 7919) % (keys.length + 1);
      const key = keyBetween(keys[at - 1] ?? null, keys[at] ?? null);
      keys.splice(at, 0, key);
    }
    expect([...keys].sort()).toEqual(keys);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("тисяча додавань у кінець і на початок не роблять ключ довшим", () => {
    let last = keyBetween(null, null);
    let first = last;
    for (let n = 0; n < 1000; n++) {
      const next = keyBetween(last, null);
      expect(next > last).toBe(true);
      last = next;
      const before = keyBetween(null, first);
      expect(before < first).toBe(true);
      first = before;
    }
    expect(last).toHaveLength(9);
    expect(first).toHaveLength(9);
  });

  test("однакові ключі розводить ідентифікатор", () => {
    const list = [{ id: "b", order: "m" }, { id: "a", order: "m" }, { id: "c" }];
    expect(list.sort(byOrder).map((item) => item.id)).toEqual(["c", "a", "b"]);
  });
});

test("перевірка зміни", () => {
  const good = { c: "cards", i: "x", f: "title", v: '"а"', s: packStamp(1, 0, "abcdefgh"), b: "" };
  expect(opProblem(good)).toBeNull();
  expect(opProblem({ ...good, i: "abc@2026-12-24" })).toBeNull();
  expect(opProblem({ ...good, i: "abc~2026-12-24" })).toBeNull();
  expect(opProblem({ ...good, f: "toString" })).toBe("name");
  expect(opProblem({ ...good, i: "a/b" })).toBe("name");
  expect(opProblem({ ...good, v: 5 })).toBe("value");
  expect(opProblem({ ...good, s: "x" })).toBe("stamp");
  expect(opProblem({ ...good, v: JSON.stringify("ї".repeat(40_000)) })).toBe("value-size");
});

test("зроблене самою програмою поступається людині, а з двох таких перемагає пізніше", () => {
  const hour = 3_600_000, base = packStamp(5000 * hour, 7, "macmacm0"), later = 5000 * hour + 50 * hour;
  const human = packStamp(5000 * hour + 1, 0, "aaaaaaa0"), quiet = stampQuiet(base, later, "phonephn"), quieter = stampQuiet(base, later + 24 * hour, "aaaaaaa0");
  expect(quiet > base).toBe(true);
  expect(human > quiet).toBe(true);
  expect(quieter > quiet).toBe(true);
  expect(human > quieter).toBe(true);
  expect(stampQuiet(quiet, later, "phonephn") > quiet).toBe(true);
  // Нове: старіше за все, що зробила людина.
  const now = Date.UTC(2026, 11, 27), fresh = stampQuiet(undefined, now, "zzzzzzz0");
  expect(stampMs(fresh)).toBeLessThan(ANCIENT_MS);
  expect(stampQuiet(undefined, now + 24 * hour, "aaaaaaa0") > fresh).toBe(true);
  expect(isStamp(quieter) && isStamp(fresh)).toBe(true);
});
