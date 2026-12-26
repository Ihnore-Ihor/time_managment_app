// Піксельна вода: думки. Малюється в низькій роздільності, розтягується без згладжування, у спокої не рухається.
import { rng, clamp } from '../../../shared/ui.js'
const NIGHT = { tones: ['#234d52', '#1b4047', '#15343c', '#102a32', '#0c2128', '#09181e'], foam: '#a9c9b8', foam2: '#5f938c', ray: '#2f6061', bark: ['#2c2019', '#46342a', '#5f4a3a', '#7b6149'], cut: ['#b3946a', '#8a6d4b'], moss: ['#8fae5d', '#5f8046', '#3f5a36'], shell: '#c9c1aa', rock: ['#0a1418', '#122126', '#1b2f33'], weed: ['#2f5a45', '#3f7352'], above: '#1b3a41', star: '#cfd9c0' }
const DAY = { tones: ['#8fb3a8', '#76a19a', '#5f8e8a', '#4b7a79', '#3a6668', '#2c5257'], foam: '#f4f0dc', foam2: '#c6d8c8', ray: '#a5c6b6', bark: ['#3a2a20', '#54402f', '#6b5340', '#8b6f54'], cut: ['#d9bb8b', '#a98a60'], moss: ['#9fbf63', '#6e9150', '#4b6b3e'], shell: '#f1ead4', rock: ['#24444a', '#2f5257', '#3d6063'], weed: ['#3d6f55', '#4f8a66'], above: '#bfcabb', star: '#f4f0dc' }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)
export const palette = (day) => (day ? DAY : NIGHT)

export function log(g, x, y, w, h, { age = 0, seed = 1, big = false }, P) {
  const r = rng(seed), px = (c, a, b, ww = 1, hh = 1) => { g.fillStyle = c; g.fillRect(x + a, y + b, ww, hh) }
  px(P.bark[1], 1, 1, w - 2, h - 2); px(P.bark[1], 0, 3, w, h - 6); px(P.bark[2], 2, 1, w - 6, 2); px(P.bark[3], 5, 1, w - 14, 1); px(P.bark[0], 1, h - 3, w - 2, 1); px(P.bark[0], 2, h - 2, w - 4, 1)
  for (let i = 0; i < w / 7; i++) { const a = 3 + Math.floor(r() * (w - 14)), b = 4 + Math.floor(r() * (h - 8)); px(P.bark[r() > 0.5 ? 0 : 2], a, b, 2 + Math.floor(r() * 6), 1) }
  // зріз праворуч
  const c = w - 6; px(P.cut[0], c, 2, 5, h - 4); px(P.cut[0], c - 1, 4, 7, h - 8); px(P.cut[1], c + 1, 4, 3, 1); px(P.cut[1], c + 1, h - 5, 3, 1); px(P.cut[1], c, 5, 1, h - 10); px(P.cut[1], c + 4, 5, 1, h - 10); px(P.bark[1], c + 2, Math.floor(h / 2) - 1, 1, 2)
  if (big) { px(P.bark[1], 8, -2, 3, 3); px(P.bark[2], 8, -2, 2, 1); px(P.bark[1], Math.floor(w * 0.6), h - 1, 3, 3) }
  if (age >= 14) for (let i = 0; i < w - 8; i++) { const d = r(); if (d > (age >= 30 ? 0.12 : 0.42)) { const k = 1 + Math.floor(r() * (age >= 30 ? 4 : 2)); px(P.moss[1], i, 0, 1, k); if (r() > 0.5) px(P.moss[0], i, 0); if (k > 2 && r() > 0.6) px(P.moss[2], i, k, 1, 2) } }
  if (age >= 30) for (let i = 0; i < 4; i++) { const a = 4 + Math.floor(r() * (w - 16)); px(P.shell, a, h - 3, 2, 2); px(P.bark[0], a + 1, h - 2) }
}

export function createSea(canvas) {
  const g = canvas.getContext('2d'); let S = 3, W = 0, H = 0, bubbles = [], raf = 0, last = null
  function draw(o) {
    last = o; const { day, scroll, total, items, strip, surface } = o, P = day ? DAY : NIGHT, r = rng('sea')
    g.imageSmoothingEnabled = false
    const s0 = Math.round(scroll / S), T = Math.max(H, total / S), n = P.tones.length - 1
    // тони глибини з упорядкованим дрижанням
    const img = g.createImageData(W, H), hex = P.tones.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))), ray = [1, 3, 5].map((i) => parseInt(P.ray.slice(i, i + 2), 16)), sf = Math.round(surface / S) - s0
    for (let y = 0; y < H; y++) {
      const d = clamp((y + s0 - surface / S) / T), v = strip ? d * 1.6 + 0.4 : d ** 0.8 * n
      for (let x = 0; x < W; x++) {
        const b = BAYER[(y & 3) * 4 + (x & 3)], i = Math.min(n, Math.floor(v + b)); let c = hex[i]
        const beam = ((x + (y + s0) * 0.6 + 14) % 96); if (y > sf && beam < 22 && b < 0.42 - d * 0.9) c = ray
        const k = (y * W + x) * 4; img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = y < sf ? 0 : 255
      }
    }
    g.clearRect(0, 0, W, H); g.putImageData(img, 0, 0)
    // поверхня: сходинки хвиль
    for (let x = 0; x < W; x++) { const wv = Math.round(Math.sin(x * 0.11) * 1.6 + Math.sin(x * 0.043 + 2) * 1.4), y = sf + wv; g.fillStyle = P.tones[0]; g.fillRect(x, y, 1, 5 - wv + 3); g.fillStyle = (x + wv * 3) % 13 < 9 ? P.foam : P.foam2; g.fillRect(x, y, 1, 1); if ((x * 7) % 31 < 5) { g.fillStyle = P.foam2; g.fillRect(x, y + 3, 1, 1) } }
    // дно
    const floor = Math.round(T) - s0
    if (!strip && floor - 40 < H) { for (let x = 0; x < W; x++) { const y = floor - 10 - Math.round(5 * Math.abs(Math.sin(x * 0.05)) + 4 * Math.abs(Math.sin(x * 0.17 + 1))); g.fillStyle = P.rock[1]; g.fillRect(x, y, 1, H); g.fillStyle = P.rock[2]; g.fillRect(x, y, 1, 1 + (x % 5 === 0)); if (x % 23 === 4 || x % 31 === 9) for (let k = 0; k < 12 + (x % 9); k++) { g.fillStyle = P.weed[k % 3 ? 0 : 1]; g.fillRect(x + Math.round(Math.sin(k * 0.7 + x) * 1.2), y - k, 2, 1) } } }
    for (const it of items) { const y = Math.round(it.y / S) - (it.fixed ? 0 : s0); if (y > H + 4 || y < -30) continue; log(g, Math.round(it.x / S), y, Math.round(it.w / S), Math.round(it.h / S), it, P) }
    if (!strip) { g.fillStyle = P.foam2; for (let i = 0; i < 26; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * T) - s0; if (y > sf + 8 && y < H) g.fillRect(x, y, 1, 1) } }
    bubbles.forEach((b) => { g.fillStyle = b.c ?? P.foam; g.fillRect(Math.round(b.x), Math.round(b.y), b.s, b.s) })
  }
  function splash(x, y, n = 16, up = true) { // бризки: єдиний рух у воді, і лише у відповідь на дію
    for (let i = 0; i < n; i++) bubbles.push({ x: x / S + (Math.random() - 0.5) * 14, y: y / S, vx: (Math.random() - 0.5) * 1.1, vy: up ? -0.6 - Math.random() * 1.4 : 0.3 + Math.random() * 0.6, s: Math.random() > 0.7 ? 2 : 1, t: 16 + Math.random() * 14 })
    if (!raf) raf = requestAnimationFrame(step)
  }
  function step() { raf = 0; bubbles = bubbles.filter((b) => (b.t -= 1) > 0); bubbles.forEach((b) => { b.x += b.vx; b.y += b.vy; b.vy += 0.07 }); if (last) draw(last); if (bubbles.length) raf = requestAnimationFrame(step) }
  return { draw, splash, size(w, h, s) { S = s; W = Math.ceil(w / s); H = Math.ceil(h / s); canvas.width = W; canvas.height = H; canvas.style.width = W * s + 'px'; canvas.style.height = H * s + 'px' }, get S() { return S } }
}

// 9 масок упорядкованого розсипу для переходу «пікселі ↔ папір», клітинка 6 px
export const MASKS = (() => { const out = []; for (let k = 0; k <= 8; k++) { const mk = (inv) => { const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d'); for (let i = 0; i < 16; i++) if ((BAYER[i] < k / 8) !== inv) g.fillRect((i % 4) * 6, Math.floor(i / 4) * 6, 6, 6); return `url(${c.toDataURL()})` }; out.push([mk(false), mk(true)]) } return out })()
