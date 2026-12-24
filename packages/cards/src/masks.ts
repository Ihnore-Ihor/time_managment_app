/**
 * Маски розсипу: ними папір стає пікселями й навпаки. Упорядкований візерунок 4×4,
 * клітинка 6 px. Рядки сталі, тож браузер розбирає кожну маску один раз.
 */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const STEPS = 8;
const CELL = 6;

const svg = (w: number, h: number, d: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" shape-rendering="crispEdges"><path d="${d}"/></svg>`)}")`;

/** Пари [показати, сховати] для кроків 0…8. На кожному кроці пара разом закриває все поле. */
export const MASKS: readonly (readonly [string, string])[] = Array.from({ length: STEPS + 1 }, (_, k) => {
  const cells = (on: boolean) => BAYER.map((v, i) => ((v + 0.5) / 16 < k / STEPS) === on ? `M${(i % 4) * CELL} ${Math.floor(i / 4) * CELL}h${CELL}v${CELL}h-${CELL}z` : "").join("");
  return [svg(24, 24, cells(true)), svg(24, 24, cells(false))] as const;
});

const cache = new Map<number, string>();
/**
 * Маска того, що вже розсипалось: згори поодинокі клітинки, знизу майже все.
 * `px` округлюється до цілих клітинок, щоб вони лишалися квадратними.
 */
export function meltMask(px: number): { url: string; w: number; h: number } {
  const rows = Math.max(1, Math.min(40, Math.round(px / CELL)));
  const cols = 60;
  let url = cache.get(rows);
  if (!url) {
    let s = 7 + rows;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    let d = "";
    for (let y = 0; y < rows; y++) {
      const p = 0.12 + ((y + 0.5) / rows) ** 0.8 * 0.76;
      let run = 0;
      for (let x = 0; x <= cols; x++) {
        const on = x < cols && rnd() < p;
        if (on) run += 1;
        else if (run) { d += `M${(x - run) * CELL} ${y * CELL}h${run * CELL}v${CELL}h-${run * CELL}z`; run = 0; }
      }
    }
    cache.set(rows, (url = svg(cols * CELL, rows * CELL, d)));
  }
  return { url, w: cols * CELL, h: rows * CELL };
}
