/** Піксельна вода: думки. Малюється в низькій роздільності й розтягується без згладжування. Рух задає лише час t; картки в ній стоять. */
import { SWELL, WAVES, omega } from '@promysel/fish3d/tide'
import { clamp, rng } from '../ui/motion.ts'

interface Tones { tones: string[]; foam: string; foam2: string; ray: string; bark: string[]; cut: string[]; moss: string[]; shell: string; rock: string[]; weed: string[] }
const NIGHT: Tones = { tones: ['#234d52', '#1b4047', '#15343c', '#102a32', '#0c2128', '#09181e'], foam: '#a9c9b8', foam2: '#5f938c', ray: '#2f6061', bark: ['#2c2019', '#46342a', '#5f4a3a', '#7b6149'], cut: ['#b3946a', '#8a6d4b'], moss: ['#8fae5d', '#5f8046', '#3f5a36'], shell: '#c9c1aa', rock: ['#0a1418', '#122126', '#1b2f33'], weed: ['#2f5a45', '#3f7352'] }
const DAY: Tones = { tones: ['#8fb3a8', '#76a19a', '#5f8e8a', '#4b7a79', '#3a6668', '#2c5257'], foam: '#f4f0dc', foam2: '#c6d8c8', ray: '#a5c6b6', bark: ['#3a2a20', '#54402f', '#6b5340', '#8b6f54'], cut: ['#d9bb8b', '#a98a60'], moss: ['#9fbf63', '#6e9150', '#4b6b3e'], shell: '#f1ead4', rock: ['#24444a', '#2f5257', '#3d6063'], weed: ['#3d6f55', '#4f8a66'] }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16)

/** Далека колода на згорнутій смужці води. Справжні картки малює packages/cards. */
export interface Log { x: number; y: number; w: number; h: number; age: 'fresh' | 'faded' | 'stale'; seed: string }

function drawLog(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, { age, seed }: Log, P: Tones): void {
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
  if (age !== 'fresh') for (let i = 0; i < w - 8; i++) {
    if (r() <= (age === 'stale' ? 0.12 : 0.42)) continue
    const k = 1 + Math.floor(r() * (age === 'stale' ? 4 : 2))
    px(P.moss[1]!, i, 0, 1, k)
    if (r() > 0.5) px(P.moss[0]!, i, 0)
    if (k > 2 && r() > 0.6) px(P.moss[2]!, i, k, 1, 2)
  }
}

/** Колір одним числом у порядку байтів ImageData: так рядок клітинок кладеться без розбирання на канали. */
const word = (h: string) => { const v = parseInt(h.slice(1), 16); return (0xff000000 | ((v & 255) << 16) | (v & 0xff00) | (v >> 16)) >>> 0 }
/** t це час моря в секундах: стоїть він, стоїть і картина. rows обмежує малювання видимою смужкою, у пікселях екрана. */
export interface SeaPicture { day: boolean; scroll: number; total: number; items: Log[]; strip: boolean; surface: number; t: number; rows?: number }

/* Те саме море, що й у 3D: packages/fish3d/src/tide.ts. Одна одиниця світу тут займає 14 клітинок. */
const UNIT = 14, TALL = 3.4
/** Берег відбиває частину хвилі назад, тому вода радше гойдається на місці, ніж біжить повз аркуш. */
const BACK = 0.5
/** Висота поверхні й зсув піни в клітинках. На глибокій воді ці двоє рівні: кожна крапля ходить колом. */
export function surface(x: number, t: number): [number, number] {
  let up = 0, side = 0
  for (const w of WAVES) {
    const at = (w.k / UNIT) * x + w.phase, turn = omega(w) * t, a = (w.a * TALL) / (1 + BACK)
    up += a * (Math.sin(at - turn) + BACK * Math.sin(at + turn)); side += a * (Math.cos(at - turn) + BACK * Math.cos(at + turn))
  }
  return [up, side]
}
/** Довга хвиля з моря, від -1 до 1. Вона дістає дна, тож гойдає водорості й промені. */
const swell = (t: number, late = 0) => Math.sin(omega(SWELL) * t - late + SWELL.phase)

export class PixelSea {
  private g: CanvasRenderingContext2D
  private W = 0
  private H = 0
  constructor(private canvas: HTMLCanvasElement, readonly S = 3) { this.g = canvas.getContext('2d')! }

  size(w: number, h: number): void {
    const W = Math.max(1, Math.ceil(w / this.S)), H = Math.max(1, Math.ceil(h / this.S))
    if (W === this.W && H === this.H) return
    this.W = W; this.H = H
    this.canvas.width = W; this.canvas.height = H
    this.canvas.style.width = `${W * this.S}px`; this.canvas.style.height = `${H * this.S}px`
  }

  /** Незмінна частина: тон глибини для кожної клітинки. Перераховуємо, лише коли змінились розмір, прокрутка чи тема. */
  private base(o: SeaPicture, P: Tones, s0: number, T: number, R: number): Uint32Array {
    const { W } = this, key = [W, R, s0, T, o.day, o.strip, o.surface].join()
    if (this.key === key) return this.back
    this.key = key
    const n = P.tones.length - 1, hex = P.tones.map(word), out = this.back.length === W * R ? this.back : new Uint32Array(W * R)
    for (let y = 0; y < R; y++) {
      const d = clamp((y + s0 - o.surface / this.S) / T), v = o.strip ? d * 1.6 + 0.4 : d ** 0.8 * n
      for (let x = 0; x < W; x++) out[y * W + x] = hex[Math.min(n, Math.floor(v + BAYER[(y & 3) * 4 + (x & 3)]!))]!
    }
    return (this.back = out)
  }
  private key = ''
  private back = new Uint32Array(0)
  private img: ImageData | null = null

  draw(o: SeaPicture): void {
    const { g, W, H, S } = this, P = o.day ? DAY : NIGHT, r = rng('sea'), { strip, t } = o
    g.imageSmoothingEnabled = false
    const s0 = Math.round(o.scroll / S), T = Math.max(H, o.total / S), R = Math.min(H, Math.ceil((o.rows ?? H * S) / S)), sf = Math.round(o.surface / S) - s0
    if (this.img?.width !== W || this.img.height !== R) this.img = g.createImageData(W, R)
    const px = new Uint32Array(this.img.data.buffer), ray = word(P.ray), rock = swell(t)
    px.set(this.base(o, P, s0, T, R))
    px.fill(0, 0, clamp(sf, 0, R) * W)
    // Промені з-під хвиль: нахил поверхні гойдає їх, тож що глибше, то ширше ходить пляма. Яскравість дихає в кожного своя.
    for (let y = Math.max(0, sf + 1); y < R; y++) {
      const deep = y + s0 - o.surface / S, d = clamp(deep / T), lit = 0.42 - d * 0.9
      if (lit + 0.08 <= BAYER[0]!) break
      const lean = (y + s0) * 0.6 + 14 + Math.min(deep, 120) * 0.045 * rock
      for (let x = 0; x < W; x++) {
        const q = x + lean, beam = Math.floor(q / 96)
        if (q - beam * 96 < 22 && BAYER[(y & 3) * 4 + (x & 3)]! < lit + 0.08 * Math.sin(t * 0.5 + beam * 2.3)) px[y * W + x] = ray
      }
    }
    g.clearRect(0, 0, W, R); g.putImageData(this.img, 0, 0)
    if (sf > -12) for (let x = 0; x < W; x++) { // поверхня сходинками; піна ходить разом із водою туди й назад
      const [up, side] = surface(x, t), wv = -Math.round(up), y = sf + wv, f = x - Math.round(side) + 64
      g.fillStyle = P.tones[0]!; g.fillRect(x, y, 1, 8 - wv)
      g.fillStyle = f % 13 < 9 ? P.foam : P.foam2; g.fillRect(x, y, 1, 1)
      if ((f * 7) % 31 < 5 && wv < 2) { g.fillStyle = P.foam2; g.fillRect(x, y + 3, 1, 1) }
    }
    const floor = Math.round(T) - s0
    if (!strip && floor - 40 < H) for (let x = 0; x < W; x++) {
      const y = floor - 10 - Math.round(5 * Math.abs(Math.sin(x * 0.05)) + 4 * Math.abs(Math.sin(x * 0.17 + 1)))
      g.fillStyle = P.rock[1]!; g.fillRect(x, y, 1, H); g.fillStyle = P.rock[2]!; g.fillRect(x, y, 1, 1 + Number(x % 5 === 0))
      if (x % 23 === 4 || x % 31 === 9) {
        const L = 12 + (x % 9) // корінь стоїть, верхівка ходить найширше й запізнюється за ним
        for (let k = 0; k < L; k++) { g.fillStyle = P.weed[k % 3 ? 0 : 1]!; g.fillRect(x + Math.round(Math.sin(k * 0.7 + x) * 1.2 + (k / 14) ** 2 * 3.2 * (swell(t, x * 0.03 + k * 0.07) + 0.25)), y - k, 2, 1) }
        if (x % 31 === 9) { // бульбашка здіймається рівно й ледь петляє
          const up = (t * 2.2 + x * 5) % 130
          if (up > L && up < 96) { g.fillStyle = P.foam2; g.fillRect(x + Math.round(Math.sin(up * 0.35)), Math.round(y - up), 1, 1) }
        }
      }
    }
    for (const it of o.items) {
      const y = Math.round(it.y / S) - s0
      if (y <= H + 4 && y >= -40) drawLog(g, Math.round(it.x / S), y, Math.round(it.w / S), Math.round(it.h / S), it, P)
    }
    if (!strip) { // завислі порошинки несе та сама довга хвиля: колом, що меншає з глибиною
      g.fillStyle = P.foam2
      for (let i = 0; i < 26; i++) {
        const x = Math.floor(r() * W), deep = Math.floor(r() * T), a = 3.2 * Math.exp((-SWELL.k * deep) / UNIT / 2), y = Math.round(deep + a * swell(t, x * 0.02 + 1.6)) - s0
        if (y > sf + 8 && y < H) g.fillRect(Math.round(x + a * swell(t, x * 0.02)), y, 1, 1)
      }
    }
  }
}
