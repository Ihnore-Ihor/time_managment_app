/**
 * Дробовий ключ порядку: рядок, що сортується за абеткою. Вставка між двома
 * картками змінює лише одну картку, тож перестановки на різних пристроях
 * зливаються без суперечок. Випадковий хвіст розводить картки, які два
 * пристрої без мережі поставили в те саме місце.
 */
import { randomText } from "./bytes.ts";

const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
const TAIL = 3;
/** Ціла частина ключа. Додавання в край списку лише зсуває її, тож ключі не довшають. */
const HEAD = 6;
const HEAD_MAX = 36 ** HEAD - 1;
const STEP = 64;

const tail = () => randomText(TAIL, DIGITS.slice(1));
const headOf = (key: string) => parseInt(key.slice(0, HEAD).padEnd(HEAD, "0"), 36);
const fromHead = (head: number) => head.toString(36).padStart(HEAD, "0") + tail();

/**
 * Ключ строго між `before` і `after`; null означає край списку.
 * Ключ ніколи не закінчується на «0», тому місце перед ним завжди є.
 */
export function keyBetween(before: string | null, after: string | null): string {
  if (before === null && after === null) return fromHead(Math.floor(HEAD_MAX / 2));
  if (before !== null && after !== null && before >= after) throw new Error("order keys are out of order");
  if (after === null && headOf(before!) + STEP <= HEAD_MAX) return fromHead(headOf(before!) + STEP);
  if (before === null && headOf(after!) - STEP >= 0) return fromHead(headOf(after!) - STEP);

  const low = before ?? "";
  let prefix = "";
  for (let n = 0; ; n++) {
    const a = n < low.length ? DIGITS.indexOf(low[n]!) : 0;
    // Щойно префікс став меншим за `after`, верхньої межі більше немає.
    const free = after === null || !after.startsWith(prefix);
    if (!free && n >= after.length) throw new Error("no room between order keys");
    const b = free ? DIGITS.length : DIGITS.indexOf(after[n]!);
    if (b - a > 1) return prefix + DIGITS[(a + b) >> 1] + tail();
    prefix += DIGITS[a];
  }
}

/** Порядок для показу: спершу ключ, за однакових ключів ідентифікатор. */
export function byOrder<T extends { id: string; order?: string | null }>(a: T, b: T): number {
  const left = a.order ?? "";
  const right = b.order ?? "";
  if (left !== right) return left < right ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
