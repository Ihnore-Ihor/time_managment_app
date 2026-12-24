// Малюнки концепції: корпус у розрізі, риба, кістяк цілі
import { rng } from '../../../shared/ui.js'
import { bone } from '../../../shared/bone.js'
const f = (n) => +n.toFixed(1)
// корпус у розрізі: борти, шпангоут, кіль; усередині темно, бо там лежить вантаж
export function hull(w, h, bilge) {
  const T = 13, c = 34, x0 = 0, x1 = w, outer = `M${x0} 0L${x0 + 5} ${h - bilge - 20}L${x0 + c} ${h - 12}L${w / 2 - 14} ${h}H${w / 2 + 14}L${x1 - c} ${h - 12}L${x1 - 5} ${h - bilge - 20}L${x1} 0`
  const inner = `M${T} -2L${T + 5} ${h - bilge - 24}L${c + 9} ${h - 24}L${w / 2} ${h - 14}L${w - c - 9} ${h - 24}L${w - T - 5} ${h - bilge - 24}L${w - T} -2Z`
  const boards = []; for (let y = 30; y < h - bilge - 26; y += 34) { const d = (y / h) * 5; boards.push(`<path class="seam" d="M${f(d)} ${y}h${T}M${f(w - d)} ${y}h${-T}"/>`) }
  return `<svg viewBox="-16 -26 ${w + 32} ${h + 60}" width="${w + 32}" height="${h + 60}" aria-hidden="true"><path class="hold" d="${inner}"/><path class="ribw" d="M${T + 5} 6L${T + 12} ${h - bilge - 26}L${c + 15} ${h - 30}H${w - c - 15}L${w - T - 12} ${h - bilge - 26}L${w - T - 5} 6"/><path class="wall" fill-rule="evenodd" d="${outer}L${w - T} -2L${w - T - 5} ${h - bilge - 24}L${w - c - 9} ${h - 24}L${w / 2} ${h - 14}L${c + 9} ${h - 24}L${T + 5} ${h - bilge - 24}L${T} -2Z"/>${boards.join('')}<path class="wall-hi" d="M0 0h4l5 ${h - bilge - 20}h-4zM${w - T} -2h3l-5 ${h - bilge - 22}h-3z"/><path class="keel" d="M${w / 2 - 14} ${h - 4}h28l-5 34h-18z"/><path class="rail" d="M-12 -10L20 -14V-2L-10 0ZM${w + 12} -10L${w - 20} -14V-2L${w + 10} 0Z"/></svg>`
}
// риба: плаский мазок із боком, спиною й оком. size 0..1
export function fish(w, h, seed, left) {
  const r = rng(seed), e = h * 0.5, b = h * (0.46 + r() * 0.04), hx = w * 0.98, tail = w * 0.12
  const back = `M${hx} ${e}L${w * 0.9} ${e - b * 0.62}L${w * 0.7} ${e - b}L${w * 0.45} ${e - b * 0.96}L${w * 0.24} ${e - b * 0.6}L${tail} ${e - b * 0.18}`
  const belly = `L${tail} ${e + b * 0.18}L${w * 0.24} ${e + b * 0.62}L${w * 0.5} ${e + b}L${w * 0.76} ${e + b * 0.92}L${w * 0.92} ${e + b * 0.5}Z`
  return `<svg class="fish${left ? ' left' : ''}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path class="fin" d="M${tail + 6} ${e}L2 ${e - b * 0.86}L${w * 0.045} ${e}L2 ${e + b * 0.86}ZM${w * 0.62} ${e - b * 0.9}L${w * 0.46} ${e - b * 1.08}L${w * 0.36} ${e - b * 0.8}Z"/><path class="body" d="${back}${belly}"/><path class="belly" d="M${w * 0.92} ${e + b * 0.5}L${w * 0.76} ${e + b * 0.92}L${w * 0.5} ${e + b}L${w * 0.24} ${e + b * 0.62}L${tail} ${e + b * 0.18}L${w * 0.4} ${e + b * 0.6}L${w * 0.7} ${e + b * 0.62}Z"/><path class="top" d="${back}L${w * 0.3} ${e - b * 0.52}L${w * 0.6} ${e - b * 0.74}L${w * 0.86} ${e - b * 0.44}Z"/><path class="gill" d="M${w * 0.865} ${e - b * 0.5}L${w * 0.84} ${e}L${w * 0.86} ${e + b * 0.5}"/><path class="eye" d="M${w * 0.925} ${e - 6}h7v7h-7z"/></svg>`
}
// кістяк сторч: череп угорі, кожен рядок є ребром на всю ширину
export function skeleton(w, rows, rh, head, seed) {
  const cx = w / 2, h = head + rows.length * rh, spineTop = head * 0.93, tail = 84
  let o = `<g transform="translate(${cx} 0)">${bone({ vertical: true, L: h + tail, half: 0, head, ribs: [] })}</g>`
  rows.forEach((p, i) => {
    const y = head + i * rh + 10, L = w * (0.47 - Math.abs(i - (rows.length - 1) * 0.35) * 0.022)
    for (const s of [-1, 1]) {
      const q = (t) => [cx + s * (13 + t * (L - 13)), y + 25 * t ** 2.1 - 5 * Math.sin(t * 3.1)], arc = (a, b, wd, cl) => { const A = [], B = [], n = 9; for (let j = 0; j <= n; j++) { const t = a + (b - a) * (j / n), [x, yy] = q(t), ww = wd * (1 - t * 0.72); A.push(`${f(x)} ${f(yy - ww)}`); B.unshift(`${f(x)} ${f(yy + ww * 0.7)}`) } return `<path class="${cl}" d="M${A.join('L')}L${B.join('L')}Z"/>` }
      o += arc(0, 1, 5.5, 'ghost'); const g = p.all ? 0.16 + 0.84 * (p.done / p.all) : 0; if (p.done) o += arc(0, g, 6, 'grown') + arc(0, g, 2.4, 'grown-hi')
    }
  })
  return `<svg viewBox="0 -8 ${w} ${h + tail + 14}" width="${w}" height="${h + tail + 14}" aria-hidden="true">${o}</svg>`
}
