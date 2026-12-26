// Мальоване тло: один стовп від неба до дна, покладений мазками. Малюється раз на розмір і тему, далі стоїть.
import { rng, lerp, clamp } from '../../../shared/ui.js'
const NIGHT = { sky: ['#0c121c', '#14202c', '#25404a', '#5d7f78', '#a9b48d'], hill: ['#17262f', '#101b24'], sea: ['#3f7470', '#23565a', '#173e48', '#0f2a35', '#0a1b25', '#071119'], rock: ['#0d1a20', '#15262b', '#20363a'], weed: ['#1d3f36', '#2b5a45'], moon: '#e6ead0', glow: '217,224,106', gk: 0.1 }
const DAY = { sky: ['#a9c0bd', '#c4d0c2', '#dcdcc4', '#efe6c6', '#f6e7bd'], hill: ['#8fa9a3', '#6f8f8b'], sea: ['#a3c4b4', '#6fa098', '#4b8180', '#336468', '#234c54', '#183840'], rock: ['#1b3a40', '#27494c', '#3a5f5d'], weed: ['#2f6350', '#4a8562'], moon: '#fffbe6', glow: '255,244,200', gk: 0.18 }
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const ramp = (list, t) => { t = clamp(t) * (list.length - 1); const i = Math.min(list.length - 2, Math.floor(t)), a = hex(list[i]), b = hex(list[i + 1]); return a.map((v, k) => lerp(v, b[k], t - i)) }
export function paintWorld(cv, W, H, line, total, floor, day) {
  const P = day ? DAY : NIGHT, k = W > 1000 ? 0.75 : 1, r = rng('осадка' + W); cv.width = Math.round(W * k); cv.height = Math.round(total * k); cv.style.width = W + 'px'; cv.style.height = total + 'px'
  const g = cv.getContext('2d'); g.scale(k, k)
  const dab = (x, y, w, h, c, a, tilt = 0) => { const j = () => (r() - 0.5) * 14; g.fillStyle = `rgba(${c.map((v) => Math.round(v + j())).join(',')},${a})`; g.beginPath(); g.moveTo(x - w / 2, y + (r() - 0.5) * h); g.lineTo(x - w * 0.2, y - h / 2 - tilt * w * 0.2); g.lineTo(x + w * 0.35, y - h * 0.4 + tilt * w * 0.3); g.lineTo(x + w / 2, y + (r() - 0.5) * h + tilt * w * 0.4); g.lineTo(x + w * 0.2, y + h / 2); g.lineTo(x - w * 0.3, y + h * 0.4); g.fill() }
  // небо
  for (let y = 0; y < line; y += 6) { const c = ramp(P.sky, y / line); g.fillStyle = `rgb(${c})`; g.fillRect(0, y, W, 7) }
  for (let i = 0; i < W * 1.6; i++) { const y = r() * line; dab(r() * W, y, 60 + r() * 150, 6 + r() * 16, ramp(P.sky, y / line + (r() - 0.5) * 0.12), 0.35, (r() - 0.5) * 0.12) }
  const mx = W * 0.8, my = line * 0.36; for (let i = 14; i > 0; i--) { g.fillStyle = `rgba(${hex(P.moon)},${day ? 0.05 : 0.028})`; g.beginPath(); g.ellipse(mx, my, i * 13, i * 11, 0.2, 0, 7); g.fill() }
  g.fillStyle = P.moon; g.beginPath(); for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283, q = 19 + (i % 3); g.lineTo(mx + Math.cos(a) * q, my + Math.sin(a) * q) } g.fill()
  // береги
  for (const [n, base, amp] of [[0, 0.7, 60], [1, 0.86, 44]]) { const c = hex(P.hill[n]); g.fillStyle = P.hill[n]; g.beginPath(); g.moveTo(0, line); const pts = []; for (let x = 0; x <= W + 40; x += 26 + r() * 30) { const y = line * base - amp * (0.5 + 0.5 * Math.sin(x * 0.008 + n * 2.4)) * (0.6 + r() * 0.5); pts.push([x, y]); g.lineTo(x, y) } g.lineTo(W + 40, line); g.fill(); for (const [x, y] of pts) for (let j = 0; j < 6; j++) dab(x + r() * 40, lerp(y + 12, line, r()), 40 + r() * 40, 8 + r() * 14, c.map((v) => v + 8 + r() * 14), 0.4, -0.3 + r() * 0.6) }
  // вода: тон падає з глибиною
  const depth = (y) => ((y - line) / (total - line)) ** 0.62
  for (let y = line; y < total; y += 8) { g.fillStyle = `rgb(${ramp(P.sea, depth(y))})`; g.fillRect(0, y, W, 9) }
  for (let i = 0; i < (W * (total - line)) / 520; i++) { const y = line + r() ** 1.15 * (total - line); dab(r() * W, y, 70 + r() * 190, 6 + r() * 24, ramp(P.sea, depth(y) + (r() - 0.5) * 0.1), 0.3, (r() - 0.5) * 0.16) }
  // світло вниз від лампи
  for (let i = 0; i < 26; i++) { const a = (i / 25 - 0.5) * 0.9, x = W / 2 + a * 120, len = 380 + r() * 520; g.fillStyle = `rgba(${P.glow},${P.gk * 0.34})`; g.beginPath(); g.moveTo(x - 8, line); g.lineTo(x + 8, line); g.lineTo(x + a * len * 1.1 + 34, line + len); g.lineTo(x + a * len * 1.1 - 34, line + len); g.fill() }
  // поверхня
  for (let i = 0; i < W / 5; i++) dab(r() * W, line + 2 + r() ** 2 * 26, 26 + r() * 70, 2 + r() * 3.5, ramp([P.sky[4], P.sea[0]], r()), 0.7)
  // дно: каміння й водорості
  for (let n = 0; n < 3; n++) { const c = hex(P.rock[n]), top = floor + n * 34; g.fillStyle = P.rock[n]; g.beginPath(); g.moveTo(0, total); for (let x = 0; x <= W + 60; x += 40 + r() * 60) g.lineTo(x, top - r() * 40 * (1 + (Math.abs(x / W - 0.5) * 2) ** 2)); g.lineTo(W, total); g.fill(); for (let i = 0; i < W / 9; i++) dab(r() * W, top + r() * (total - top), 30 + r() * 60, 8 + r() * 16, c.map((v) => v + r() * 22), 0.4, (r() - 0.5) * 0.5) }
  for (let i = 0; i < W / 30; i++) { let x = r() < 0.5 ? r() * W * 0.16 : W - r() * W * 0.16, y = floor + 50 + r() * 40; const hh = 60 + r() * 150, s = r() * 6; for (let q = 0; q < hh; q += 9) dab(x + Math.sin(q * 0.05 + s) * 10, y - q, 7 + (1 - q / hh) * 7, 15, hex(P.weed[r() > 0.5 ? 1 : 0]), 0.8, 0.5) }
}
