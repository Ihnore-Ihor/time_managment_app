import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf8");
const read = (sel: string) => Object.fromEntries([...css.matchAll(new RegExp(`:where\\(${sel}\\) \\{([^}]*)\\}`, "g"))].flatMap((m) => [...m[1]!.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\b/g)].map((x) => [x[1]!, x[2]!] as const)));
const night = read(":root");
const day = { ...night, ...read('\\[data-theme="day"\\]') };
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

/** Що на чому написано в цьому пакеті. */
const TEXT = [
  ["--ink", "--paper"], ["--ink-2", "--paper"], ["--rust-ink", "--paper"], ["--paper", "--ink"],
  ["--on-sheet", "--sheet"], ["--on-sheet-2", "--sheet"], ["--rust-text", "--sheet"],
  ["--tc-wood-ink", "--wood"], ["--lamp-ink", "--lamp"],
  ["--pixel-text", "--tc-bark-0"], ["--pixel-text", "--tc-bark-1"], ["--pixel-text", "--tc-bark-2"],
] as const;
/** Рамка вибору та фокуса, знак на зрізі колоди. */
const MARKS = [["--lamp", "--sheet"], ["--ink", "--paper"], ["--tc-bark-0", "--tc-cut-1"]] as const;

for (const [name, t] of [["ніч", night], ["день", day]] as const)
  describe(`контраст, ${name}`, () => {
    it.each(TEXT)("текст %s на %s ≥ 4,5", (a, b) => expect(ratio(t[a]!, t[b]!)).toBeGreaterThanOrEqual(4.5));
    it.each(MARKS)("знак %s на %s ≥ 3", (a, b) => expect(ratio(t[a]!, t[b]!)).toBeGreaterThanOrEqual(3));
  });

it("значення ті самі, що в DESIGN.md", () => {
  const design = readFileSync(new URL("../../../DESIGN.md", import.meta.url), "utf8");
  const known = new Set(design.toLowerCase().match(/#[0-9a-f]{6}/g));
  const own = Object.entries({ ...night, ...day }).filter(([k]) => !k.startsWith("--tc-"));
  expect(own.filter(([, v]) => !known.has(v)).map(([k, v]) => `${k} ${v}`)).toEqual([]);
});
