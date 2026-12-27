/** Стенд для розіграних днів: пише, що людина бачить і робить, рахує дотики й перевіряє обіцянки правил. */
import {
  addDays, apply, dayState, emptyWorld, instantOf, look, minuteOfDay, newCard, newDirection, newGoal, openDay, opponent, place, start, finish, noteDone,
  VOICE, weekday,
  type Card, type Change, type Day, type Me, type Moment, type Option, type View, type World,
} from '../../packages/rules/src/index.ts'
import { FOUR } from './people.ts'

export const hm = (min: number): string => {
  const m = Math.round(min)
  const h = Math.floor(m / 60)
  return h ? (m % 60 ? `${h} год ${m % 60} хв` : `${h} год`) : `${m} хв`
}
const MONTH = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
export const dateName = (d: Day) => `${Number(d.slice(8))} ${MONTH[Number(d.slice(5, 7)) - 1]}`
const WEEK = ['понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота', 'неділя']

export class Story {
  world: World
  zone = 'Europe/Kyiv'
  at = 0
  n = 0
  lines: string[] = []
  touches = 0
  typed = 0
  asked = 0
  failed: string[] = []
  readonly title: string
  readonly who: string
  notebook = ''
  /** Довгі історії рахуємо в середньому на день. */
  perDay = 0
  leaves = ''
  good = ''
  bad = ''
  constructor(title: string, who: string, me: Partial<Me> = {}) {
    this.title = title; this.who = who
    this.world = emptyWorld({ free: FOUR, ...me })
  }
  id = () => `n${++this.n}`
  get v(): View { return look(this.world, { at: this.at, zone: this.zone }) }
  do(c: Change[]): this { this.world = apply(this.world, c); return this }
  clock(): string { const m = minuteOfDay({ at: this.at, zone: this.zone }); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
  to(day: Day, min: number): this { this.at = instantOf(day, min, this.zone, this.world.me.dayStartMin); return this }
  wait(min: number): this { this.at += min * 60_000; return this }
  head(text = ''): this { this.lines.push(`\n**${WEEK[weekday(this.v.day)]![0]!.toUpperCase()}${WEEK[weekday(this.v.day)]!.slice(1)}${text ? `, ${text}` : ''}**\n`); return this }
  see(text: string): this { this.lines.push(`- ${this.clock()} бачить: ${text}`); return this }
  tap(text: string, c: Change[] = [], n = 1): this {
    this.touches += n
    this.lines.push(`- ${this.clock()} **${text}**${n > 1 ? ` (дотиків: ${n})` : ''}`)
    return this.do(c)
  }
  ask(text: string): this { this.asked++; this.lines.push(`- ${this.clock()} програма питає: ${text}`); return this }
  note(text: string): this { this.lines.push(`- _${text}_`); return this }
  must(text: string, ok: boolean): this { if (!ok) this.failed.push(text); this.lines.push(`- ${ok ? '✓' : '✗'} ${text}`); return this }
  /** Записана справа без показу в щоденнику. */
  card(title: string, set: Partial<Card> = {}): string { const id = this.id(); this.do([newCard(this.world, this.v.now, id, title, set)]); return id }
  write(title: string, set: Partial<Card> = {}): string {
    this.typed++; this.touches++
    this.lines.push(`- ${this.clock()} **пише «${title}»**`)
    return this.card(title, set)
  }
  goal(title: string, dirs: string[]): string[] {
    const g = this.id()
    this.do([newGoal(this.v.now, g, title)])
    return dirs.map(t => { const id = this.id(); this.do([newDirection(this.v.now, id, g, t)]); return id })
  }
  /** Програму відкрито: прибрати вчорашнє, показати, що каже опонент. */
  open(): this {
    this.touches++
    const c = openDay(this.v)
    this.lines.push(`- ${this.clock()} **відкриває програму**`)
    return this.do(c)
  }
  says(m: Moment): string | null {
    const move = opponent(this.v, m)
    if (!move) return null
    const f = move.facts
    const text = VOICE[move.kind][0]!
      .replace('{title}', f.title ?? '').replace('{due}', f.due ? dateName(f.due) : '').replace('{need}', hm(f.needMin ?? 0)).replace('{have}', hm(f.haveMin ?? 0))
      .replace('{short}', hm(f.shortMin ?? 0)).replace('{free}', hm(f.freeMin ?? 0)).replace('{n}', String(f.n ?? ''))
      .replace('{past}', f.pastTitle ?? '').replace('{pastMin}', hm(f.pastMin ?? 0)).replace('{min}', hm(f.min ?? 0)).replace('{actual}', hm(f.actualMin ?? 0))
    this.lines.push(`- ${this.clock()} опонент: «${text}»`)
    return move.kind
  }
  table(): this {
    const s = dayState(this.v)
    const list = s.cards.filter(c => !c.done).map(c => `${this.name(c.cardId)} ${hm(c.costMin)}`)
    return this.see(`${hm(s.loadMin)} з ${hm(s.capacity.min)}${list.length ? `: ${list.join(', ')}` : ''}`)
  }
  name = (id: string) => this.world.cards[id]?.title ?? id
  options(o: readonly Option[]): string {
    return o.map(x => {
      switch (x.kind) {
        case 'swap': return `зняти «${x.cardIds.map(this.name).join('» і «')}»`
        case 'bite': return `взяти шматок ${hm(x.portionMin)}`
        case 'pace': return `потроху: сьогодні ${hm(x.portionMin)}, решта ще на ${x.days - 1} дн.`
        case 'cut': return 'розрізати'
        case 'push': return `усе одно взяти (${x.payDay ? WEEK[weekday(x.payDay)] : 'завтра'} менше на ${hm(x.lessMin)})`
        case 'later': return `на ${WEEK[weekday(x.day)]}${x.portionMin ? `, шматок ${hm(x.portionMin)}` : ''}`
        case 'borrow': return `позичити день, віддати (${x.payDays.slice(0, 3).map(d => WEEK[weekday(d)]).join(', ')}…)`
        case 'fire': return '«щось горить»: лише ця справа, завтра половина'
      }
    }).join(' / ')
  }
  put(id: string, ask: Parameters<typeof place>[2] = {}): boolean {
    const r = place(this.v, id, ask)
    if (r.ok) { this.tap(`кладе «${this.name(id)}»${ask.portionMin ? ` (шматок ${hm(ask.portionMin)})` : ''} на день`, r.changes); return true }
    this.touches++
    this.lines.push(`- ${this.clock()} **кладе «${this.name(id)}»**, не влазить`)
    this.asked++
    this.see(`вибір: ${this.options(r.options)}`)
    return false
  }
  /** Робить справу: таймер або без нього, хвилин насправді. */
  work(id: string, min: number, how: 'timer' | 'none' | 'about' | 'more' = 'timer', fire = false): boolean {
    if (how === 'timer') {
      const s = start(this.v, id, this.id, { fire })
      this.touches++
      if (!s.ok) {
        this.lines.push(`- ${this.clock()} **запускає «${this.name(id)}»**, межу дня пройдено`)
        this.see(`вибір: ${this.options(s.options)}`)
        return false
      }
      this.do(s.changes)
    }
    this.wait(min)
    const f = finish(this.v, id, how === 'about' || how === 'more' ? { said: how } : {})!
    this.do(f.changes)
    this.touches += how === 'about' || how === 'more' ? 2 : 1
    this.lines.push(`- ${this.clock()} **робить і закриває «${this.name(id)}»** (${hm(min)}${how === 'timer' ? ', таймер' : how === 'none' ? ', без часу' : ', сказано одним дотиком'})`)
    return true
  }
  interrupt(title: string, min: number): this {
    this.wait(min)
    this.touches += 2; this.typed++
    this.lines.push(`- ${this.clock()} **«зробив щойно»: ${title}** (${hm(min)}; дотиків: 2)`)
    return this.do(noteDone(this.v, title, min, this.id))
  }
  /** Три тижні минулого, щоб програма вже знала людину. */
  past(before: Day, weeks = 3, ratio = 1.4): this {
    const jobs: [string, Card['type'], number][] = [
      ['Відповісти на листи', 'talk', 30], ['Конспект', 'assembly', 60], ['Купити продукти', 'routine', 30], ['Лабораторна', 'craft', 120], ['Прибрати', 'routine', 60],
    ]
    for (let i = weeks * 7; i > 0; i--) {
      const d = addDays(before, -i)
      this.to(d, 600)
      this.do([{ table: 'days', id: d, set: { seen: true } }])
      if (weekday(d) > 4) continue
      const [t, type, est] = jobs[i % jobs.length]!
      this.card(t, { type, estimateMin: est, state: 'done', doneAt: this.at, doneDay: d, actualMin: Math.round(est * ratio * (0.8 + (i % 5) / 10)), actualFrom: 'timer', shownMin: est })
    }
    return this
  }
  text(): string {
    const out = [`## ${this.title}`, '', this.who, ...this.lines, '']
    out.push(this.perDay
      ? `**Рахунок.** У середньому на день: дотиків ${(this.touches / this.perDay).toFixed(1).replace('.', ',')}, з них набрано рядків ${(this.typed / this.perDay).toFixed(1).replace('.', ',')}; запитань від програми за весь час ${this.asked}.`
      : `**Рахунок.** Дотиків ${this.touches}, з них набрано рядків ${this.typed}; запитань від програми ${this.asked}.`, '')
    if (this.notebook) out.push(`**У блокноті.** ${this.notebook}`, '')
    if (this.leaves) out.push(`**Де людина кине програму.** ${this.leaves}`, '')
    if (this.good) out.push(`**Що правила зробили добре.** ${this.good}`, '')
    if (this.bad) out.push(`**Що погано.** ${this.bad}`, '')
    return out.join('\n')
  }
}
