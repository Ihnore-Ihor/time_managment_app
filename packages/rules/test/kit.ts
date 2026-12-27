import {
  apply, dayAt, emptyWorld, instantOf, look, newCard, newDirection, newGoal, start,
  type Card, type Change, type Day, type Me, type Now, type View, type World,
} from '../src/index.ts'

/** Метр стенда рівно 4 години (70 % від 345 хв): приклади рахуються в голові й не залежать від початкового числа програми. */
export const FOUR = [345, 345, 345, 345, 345, 0, 0]

/** Маленький стенд: світ, годинник у руках тесту й послідовні імена. */
export class Kit {
  world: World
  now: Now
  n = 0
  constructor(day: Day = '2026-03-02', min = 9 * 60, me: Partial<Me> = {}, zone = 'Europe/Kyiv') {
    this.world = emptyWorld({ free: FOUR, ...me })
    this.now = { at: instantOf(day, min, zone, me.dayStartMin ?? 240), zone }
    this.world = apply(this.world, [{ table: 'days', id: day, set: { seen: true } }])
  }
  id = () => `n${++this.n}`
  get v(): View { return look(this.world, this.now) }
  do(changes: Change[]): this { this.world = apply(this.world, changes); return this }
  /** Перевести годинник на місцевий час дня. */
  to(day: Day, min = 9 * 60): this {
    this.now = { ...this.now, at: instantOf(day, min, this.now.zone, this.world.me.dayStartMin) }
    return this
  }
  wait(min: number): this { this.now = { ...this.now, at: this.now.at + min * 60_000 }; return this }
  open(day: Day, min?: number): this { this.to(day, min); return this.do([{ table: 'days', id: dayAt(this.now.at, this.now.zone, this.world.me.dayStartMin), set: { seen: true } }]) }
  card(title: string, set: Partial<Card> = {}): string {
    const id = this.id()
    this.do([newCard(this.world, this.now, id, title, set)])
    return id
  }
  goal(title: string, dirs: string[] = ['Перший']): { goal: string; dirs: string[] } {
    const goal = this.id()
    this.do([newGoal(this.now, goal, title)])
    const out = dirs.map(t => { const id = this.id(); this.do([newDirection(this.now, id, goal, t)]); return id })
    return { goal, dirs: out }
  }
  /** Пустити таймер; падає, якщо правило не дозволило. */
  run(id: string): this {
    const r = start(this.v, id, this.id)
    if (!r.ok) throw new Error(`таймер не пустив: ${r.why}`)
    return this.do(r.changes)
  }
  c(id: string): Card { return this.world.cards[id]! }
}
/** Відтворювана випадковість (mulberry32). */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
