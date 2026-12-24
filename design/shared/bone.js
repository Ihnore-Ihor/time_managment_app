// Велика кістка для екрана «кістка в горлі»: справа в голові, причини на ребрах.
// Малюється гранями двох-трьох тонів, лежить горизонтально (широкий екран) або сторч (телефон).
const T = { hi: 'var(--bone-hi)', mid: 'var(--bone)', lo: 'var(--bone-lo)', gap: 'var(--bone-gap)' }
const P = (pts, f) => `<path fill="${f}" d="M${pts.map((p) => p.map((v) => +v.toFixed(1)).join(' ')).join('L')}Z"/>`
export function bone({ vertical = false, L = 900, half = 210, ribs = [], head = 230 }) {
  // координати: x уздовж хребта від голови до хвоста, y упоперек
  const m = vertical ? ([x, y]) => [y, x] : ([x, y]) => [x, y]
  const poly = (pts, f) => P(pts.map(m), f), k = head / 34, H = (pts) => pts.map(([x, y]) => [x * k, (y - 24) * k])
  let o = ''
  const x0 = head * 0.98, x1 = L * 0.88, bend = (x) => Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * -half * 0.05
  // хвіст
  const tx = x1 - 8, ty = bend(x1)
  for (const [a, w, f] of [[-0.62, 0.3, T.mid], [-0.3, 0.2, T.lo], [0.02, 0.16, T.mid], [0.34, 0.2, T.lo], [0.66, 0.3, T.lo]]) { const len = (L - x1) * (0.8 + Math.abs(a) * 0.55), c = Math.cos(a), s = Math.sin(a), q = 9 + w * 34; o += poly([[tx, ty - 3], [tx + c * len * 0.55 - s * -q * 0.45, ty + s * len * 0.55 - c * q * 0.45], [tx + c * len + s * q * 0.5, ty + s * len - c * q * 0.5], [tx + c * len * 0.95 - s * q * 0.5, ty + s * len * 0.95 + c * q * 0.5], [tx + c * len * 0.5 - s * q * 0.4, ty + s * len * 0.5 + c * q * 0.4], [tx, ty + 3]], f) }
  // ребра: вигнутий клин із двох граней
  ribs.forEach(({ x, side, len, on }, i) => {
    const w = 15, y0 = bend(x) + side * 8, q = (t) => [x + (len * 0.62) * t ** 1.35, y0 + side * len * Math.sin(t * Math.PI / 2) ** 0.9 * 0.98], n = 7, A = [], B = [], M = []
    for (let j = 0; j <= n; j++) { const t = j / n, [a, b] = q(t), [c, d] = q(Math.min(1, t + 0.02)), [e, f] = q(Math.max(0, t - 0.02)), dx = c - e, dy = d - f, h = Math.hypot(dx, dy) || 1, ww = w * (1 - t * 0.82); A.push([a - (dy / h) * ww * side * 0.5, b + (dx / h) * ww * side * 0.5]); B.unshift([a + (dy / h) * ww * side * 0.5, b - (dx / h) * ww * side * 0.5]); M.push([a, b]) }
    o += `<g class="rib" data-rib="${i}">${poly([...A, ...[...M].reverse()], side < 0 ? T.mid : T.lo)}${poly([...M, ...B], side < 0 ? T.hi : T.mid)}</g>`
  })
  // хребці
  const n = Math.round((x1 - x0) / 27)
  for (let i = 0; i < n; i++) { const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n - 3, r = 15 * (1 - 0.52 * (i / n)), y = bend((a + b) / 2), c = (a + b) / 2; o += poly([[a, y - r], [c, y - r * 0.62], [b, y - r], [b, y], [a, y]], T.hi) + poly([[a, y], [b, y], [b, y + r], [c, y + r * 0.62], [a, y + r]], T.lo); if (i % 2 && i > 1 && i < n - 2) o += poly([[a + 4, y - r], [b + 4, y - r * 2.3], [b, y - r]], T.mid) }
  // череп: грані
  o += poly(H([[2, 26], [8, 17], [16, 10], [25, 7], [32, 10], [35, 18], [34, 27], [35, 34], [29, 40], [22, 41], [18, 37], [24, 33], [24, 31], [15, 31], [6, 29]]), T.mid)
  o += poly(H([[2, 26], [8, 17], [16, 10], [25, 7], [32, 10], [27, 13], [19, 13], [12, 18], [8, 24]]), T.hi)
  o += poly(H([[2, 26], [8, 24], [16, 26], [24, 31], [15, 31], [6, 29]]), T.lo)
  o += poly(H([[27, 13], [32, 10], [35, 18], [34, 27], [31, 24], [29, 17]]), T.lo)
  o += poly(H([[27, 15], [31, 24], [34, 27], [35, 34], [29, 40], [25.500, 35], [28, 28], [26, 20]]), T.hi)
  o += poly(H([[26, 17], [27, 16], [29.300, 28], [26.500, 35], [25.300, 34.500], [27.800, 27.500]]), T.gap)
  o += poly(H([[22, 41], [18, 37], [24, 33], [25.500, 35], [29, 40]]), T.lo)
  o += poly(H([[15.500, 15.500], [21, 13], [26, 17], [25, 22], [20, 24.500], [15, 21]]), T.hi) + poly(H([[17, 16.500], [21, 14.700], [24.600, 17.500], [23.700, 21.300], [20, 23], [16.500, 20.300]]), T.gap)
  o += poly(H([[7, 32.500], [15, 34.500], [20, 34.500], [16, 38], [19, 42.500], [13, 41.500], [8, 36.500]]), T.mid) + poly(H([[8, 36.500], [14, 38], [19, 42.500], [13, 41.500]]), T.lo)
  for (const [a, y] of [[7.500, 29.400], [10, 30.100], [12.500, 30.700], [15, 31]]) o += poly(H([[a, y], [a + 1.500, y + 0.300], [a + 0.700, y + 2.100]]), T.hi)
  return o
}
