/** Піксельна вода: думки. Малюється в низькій роздільності й розтягується без згладжування; у спокої не рухається. */
import { clamp, rng } from '../ui/motion.ts'

interface Tones { tones: string[]; foam: string; foam2: string; ray: string; bark: string[]; cut: string[]; moss: string[]; shell: string; rock: string[]; weed: string[] }
const NIGHT: Tones = { tones: ['#234d52', '#1b4047', '#15343c', '#102a32', '#0c2128', '#09181e'], foam: '#a9c9b8', foam2: '#5f938c', ray: '#2f6061', bark: ['#2c2019', '#46342a', '#5f4a3a', '#7b6149'], cut: ['#b3946a', '#8a6d4b'], moss: ['#8fae5d', '#5f8046', '#3f5a36'], shell: '#c9c1aa', rock: ['#0a1418', '#122126', '#1b2f33'], weed: ['#2f5a45', '#3f7352'] }
const DAY: Tones = { tones: ['#8fb3a8', '#76a19a', '#5f8e8a', '#4b7a79', '#3a6668', '#2c5257'], foam: '#f4f0dc', foam2: '#c6d8c8', ray: '#a5c6b6', bark: ['#3a2a20', '#54402f', '#6b5340', '#8b6f54'], cut: ['#d9bb8b', '#a98a60'], moss: ['#9fbf63', '#6e9150', '#4b6b3e'], shell: '#f1ead4', rock: ['#24444a', '#2f5257', '#3d6063'], weed: ['#3d6f55', '#4f8a66'] }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)

export interface Log { x: number; y: number; w: number; h: number; age: number; seed: string; big: boolean }

function drawLog(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, { age, seed, big }: Log, P: Tones): void {
  const r = rng(seed)
  const px = (c: string, a: number, b: number, ww = 1, hh = 1) => { g.fillStyle = c; g.fillRect(x + a, y + b, ww, hh) }
  const [b0, b1, b2, b3] = P.bark as [string, string, string, string], [c0, c1] = P.cut as [string, string]
  px(b1, 1, 1, w - 2, h - 2); px(b1, 0, 3, w, h - 6); px(b2, 2, 1, w - 6, 2); px(b3, 5, 1, w - 14, 1); px(b0, 1, h - 3, w - 2, 1); px(b0, 2, h - 2, w - 4, 1)
  for (let i = 0; i < w / 7; i++) {
    const a = 3 + Math.floor(r() * (w - 14)), b = 4 + Math.floor(r() * (h - 8))
    px(r() > 0.5 ? b0 : b2, a, b, 2 + Math.floor(r() * 6), 1)
  }
  const c = w - 6 // зріз праворуч
  px(c0, c, 2, 5, h - 4); px(c0, c - 1, 4, 7, h - 8); px(c1, c + 1, 4, 3, 1); px(c1, c + 1, h - 5, 3, 1); px(c1, c, 5, 1, h - 10); px(c1, c + 4, 5, 1, h - 10); px(b1, c + 2, Math.floor(h / 2) - 1, 1, 2)
  if (big) { px(b1, 8, -2, 3, 3); px(b2, 8, -2, 2, 1); px(b1, Math.floor(w * 0.6), h - 1, 3, 3) }
  if (age >= 14) for (let i = 0; i < w - 8; i++) {
    if (r() <= (age >= 30 ? 0.12 : 0.42)) continue
    const k = 1 + Math.floor(r() * (age >= 30 ? 4 : 2))
    px(P.moss[1]!, i, 0, 1, k)
    if (r() > 0.5) px(P.moss[0]!, i, 0)
    if (k > 2 && r() > 0.6) px(P.moss[2]!, i, k, 1, 2)
  }
  if (age >= 30) for (let i = 0; i < 4; i++) { const a = 4 + Math.floor(r() * (w - 16)); px(P.shell, a, h - 3, 2, 2); px(b0, a + 1, h - 2) }
}

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
export interface SeaPicture { day: boolean; scroll: number; total: number; items: Log[]; strip: boolean; surface: number }
interface Drop { x: number; y: number; vx: number; vy: number; s: number; t: number }

export class PixelSea {
  private g: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private drops: Drop[] = []
  private raf = 0
  private last: SeaPicture | null = null
  constructor(private canvas: HTMLCanvasElement, readonly S = 3) { this.g = canvas.getContext('2d')! }

  size(w: number, h: number): void {
    const W = Math.max(1, Math.ceil(w / this.S)), H = Math.max(1, Math.ceil(h / this.S))
    if (W === this.W && H === this.H) return
    this.W = W; this.H = H
    this.canvas.width = W; this.canvas.height = H
    this.canvas.style.width = `${W * this.S}px`; this.canvas.style.height = `${H * this.S}px`
  }

  draw(o: SeaPicture): void {
    this.last = o
    const { g, W, H, S } = this, P = o.day ? DAY : NIGHT, r = rng('sea'), { strip } = o
    g.imageSmoothingEnabled = false
    const s0 = Math.round(o.scroll / S), T = Math.max(H, o.total / S), n = P.tones.length - 1
    // Тони глибини з упорядкованим дрижанням.
    const img = g.createImageData(W, H), hex = P.tones.map(rgb), ray = rgb(P.ray), sf = Math.round(o.surface / S) - s0
    for (let y = 0; y < H; y++) {
      const d = clamp((y + s0 - o.surface / S) / T), v = strip ? d * 1.6 + 0.4 : d ** 0.8 * n
      for (let x = 0; x < W; x++) {
        const b = BAYER[(y & 3) * 4 + (x & 3)]!
        let c = hex[Math.min(n, Math.floor(v + b))]!
        if (y > sf && (x + (y + s0) * 0.6 + 14) % 96 < 22 && b < 0.42 - d * 0.9) c = ray
        const k = (y * W + x) * 4
        img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = y < sf ? 0 : 255
      }
    }
    g.clearRect(0, 0, W, H); g.putImageData(img, 0, 0)
    for (let x = 0; x < W; x++) { // поверхня сходинками
      const wv = Math.round(Math.sin(x * 0.11) * 1.6 + Math.sin(x * 0.043 + 2) * 1.4), y = sf + wv
      g.fillStyle = P.tones[0]!; g.fillRect(x, y, 1, 8 - wv)
      g.fillStyle = (x + wv * 3) % 13 < 9 ? P.foam : P.foam2; g.fillRect(x, y, 1, 1)
      if ((x * 7) % 31 < 5) { g.fillStyle = P.foam2; g.fillRect(x, y + 3, 1, 1) }
    }
    const floor = Math.round(T) - s0
    if (!strip && floor - 40 < H) for (let x = 0; x < W; x++) {
      const y = floor - 10 - Math.round(5 * Math.abs(Math.sin(x * 0.05)) + 4 * Math.abs(Math.sin(x * 0.17 + 1)))
      g.fillStyle = P.rock[1]!; g.fillRect(x, y, 1, H); g.fillStyle = P.rock[2]!; g.fillRect(x, y, 1, 1 + Number(x % 5 === 0))
      if (x % 23 === 4 || x % 31 === 9) for (let k = 0; k < 12 + (x % 9); k++) { g.fillStyle = P.weed[k % 3 ? 0 : 1]!; g.fillRect(x + Math.round(Math.sin(k * 0.7 + x) * 1.2), y - k, 2, 1) }
    }
    for (const it of o.items) {
      const y = Math.round(it.y / S) - s0
      if (y <= H + 4 && y >= -40) drawLog(g, Math.round(it.x / S), y, Math.round(it.w / S), Math.round(it.h / S), it, P)
    }
    if (!strip) { g.fillStyle = P.foam2; for (let i = 0; i < 26; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * T) - s0; if (y > sf + 8 && y < H) g.fillRect(x, y, 1, 1) } }
    g.fillStyle = P.foam
    for (const b of this.drops) g.fillRect(Math.round(b.x), Math.round(b.y), b.s, b.s)
  }

  /** Бризки: єдиний рух у воді, і лише у відповідь на дію. */
  splash(x: number, y: number, n = 16, up = true): void {
    for (let i = 0; i < n; i++) this.drops.push({ x: x / this.S + (Math.random() - 0.5) * 14, y: y / this.S, vx: (Math.random() - 0.5) * 1.1, vy: up ? -0.6 - Math.random() * 1.4 : 0.3 + Math.random() * 0.6, s: Math.random() > 0.7 ? 2 : 1, t: 16 + Math.random() * 14 })
    this.raf ||= requestAnimationFrame(this.step)
  }
  private step = (): void => {
    this.raf = 0
    this.drops = this.drops.filter(b => (b.t -= 1) > 0)
    for (const b of this.drops) { b.x += b.vx; b.y += b.vy; b.vy += 0.07 }
    if (this.last) this.draw(this.last)
    if (this.drops.length) this.raf = requestAnimationFrame(this.step)
  }
  stop(): void { cancelAnimationFrame(this.raf); this.raf = 0; this.drops = [] }
}
