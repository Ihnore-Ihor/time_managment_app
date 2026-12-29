/** Стан програми й усі дії людини. Екрани лише показують знімок і кличуть методи звідси. */
import {
  accept, another, apply, backTo, borrow, capacityOf, closeDay, dayBroke, dayRec, dayState, endOf, finish, fixSession, forecastOf, forgotten, freeToday, goalOf, goBack, laterDay, leftOf, letGo,
  look, lowPower, newCard, newDirection, newGoal, openDay, opponent, mayBeUp, noteUp, place, placementId, powerBack, releaseGoal, reopen, aboard, launchGoal, restore, resumeTrips, running, said, sayMore, sleep, sleepGoal, start, staysAwake, stop, stuckBecause,
  calendarDay, clockOf, eventDay, eventEnd, isAhead, isLive, later, morningItems, nextLess, payDayOf, setBell, setEvent, swap, timer, tomorrowBell, undo, waitFor, wayBack, weekOf, weekState, welcome, woken, cut, addDays, placeMany, deadlines, liveCards, scoreOf, setOutside, setToday, setUpTo, startDay,
  answered, around, askAbout, asks, estimated, hazeAsk, isNews, link, notYet, scout, soon, tell, waitOn,
  order, setBefore, setGap, untie,
  askLeft, awayHits, comeBack, did, enough, firstPace, firstTurn, metToday, offPlan, restTo, setPace,
  type Ask, type Card, type Change, type Clock, type Day, type Direction, type DidSay, type Finished, type Goal, type Happening, type Id, type Min, type Ms, type Move, type NewStep, type Now, type OffThen, type Option, type Outcome, type Pace, type Pick, type Repeat, type Rough, type Said, type Span, type StuckWhy, type View, type Way, type World,
} from '@app/rules'
import { newId } from '@app/sync'
import { useSyncExternalStore } from 'react'
import { memoryDb, openDb, type Db } from './db.ts'
import { demoWorld } from './demo.ts'
import { heard, type Heard } from './heard.ts'
import { parseThoughts, type Choice } from './parse.ts'
import { HOME, HOME_NAMES, HOUSE, named } from './home.ts'
import { atFor, rowsOf } from './sheet.ts'
import type { Slot } from './slots.ts'
import type { PartId, Spot } from '../guide/entries.ts'
import { CHAPTERS, stepsOf } from '../lesson/chapters.ts'
import { lessonWorld } from '../lesson/world.ts'
import { chooseLang, openLang } from '../ui/lang.ts'
import { sound } from '../ui/sound.ts'
import { about, anchorWords, beforeWords, cap, count, dueWords, dur, gapWords, eventWhen, hhmm, lower, onDay, paceWords, repeatWords, spanWords, tillDay, titleOf, toDay, untilDay } from '../text.ts'
import { lang, t, type Lang } from '@app/lang'

export type Place = 'day' | 'sea' | 'yard'
export type Mode = 'phone' | 'tablet' | 'desk'

export type Bar =
  | { k: 'card'; id: Id }
  | { k: 'size'; id: Id; then: 'place' | 'pace'; at: number | null; day: Day }
  | { k: 'over'; id: Id; at: number | null; day: Day; why: Extract<Outcome, { ok: false }>['why']; options: Option[]; /** Спершу один рядок, вибір відкриває дотик. */ open: boolean; more: boolean }
  | { k: 'shut'; id: Id; options: Option[] }
  | { k: 'borrow'; /** null: позичаємо під увесь аркуш, далі буде пропозиція. */ id: Id | null; day: Day; at: number | null; payDays: Day[]; start: boolean }
  | { k: 'cut'; id: Id; place: boolean }
  | { k: 'first'; id: Id; place: boolean }
  | { k: 'when'; id: Id; ask: 'day' | 'wait' }
  /** Точна дата: put кладе справу на цей день, tell каже, коли станеться те, на що вона чекає. */
  | { k: 'date'; id: Id; for: 'put' | 'tell' }
  /** «Не знаю точно»: що саме про час справи вже відомо. */
  | { k: 'vague'; id: Id }
  /** Приблизний час. from: від якого дня рахувати, коли відома дата того, на що чекали. */
  | { k: 'span'; id: Id; from: Day | null }
  | { k: 'after'; id: Id }
  | { k: 'scout'; id: Id }
  /** Ланцюжок справи: що спершу, що далі, до чого вона має бути готова. */
  | { k: 'links'; id: Id }
  /** Що саме поставити перед нею чи після неї або від чиєї дати рахувати строк. */
  | { k: 'tie'; id: Id; side: Side }
  /** Одне запитання програми про справу без точного дня. */
  | { k: 'haze'; id: Id; ask: Ask }
  | { k: 'measure'; id: Id; move: Move | null }
  | { k: 'done'; id: Id; result: Finished; before: World; at: number; asked: boolean }
  | { k: 'suggest' }
  | { k: 'why' }
  | { k: 'days' }
  | { k: 'say'; move: Move }
  | { k: 'risk'; cardIds: Id[]; /** Строк припав на дні поїздки. */ away?: boolean }
  | { k: 'ask'; id: Id }
  | { k: 'note'; title: string; text?: string }
  /** «Потроху»: скільки на день і як це розійдеться по днях. */
  | { k: 'pace'; id: Id }
  /** «Не за планом». today: разом із відповіддю вирішуємо, що з рештою. back: прийшли від таймера. */
  | { k: 'left'; id: Id; today: boolean; back?: true }
  /** «Уже зроблено» про справу, якої на аркуші немає. part: одразу про частину. */
  | { k: 'did'; id: Id; part?: true }
  /** Сьогоднішній шматок зроблено, справа триває. */
  | { k: 'part'; id: Id }
  /** Нагадування: подія ось-ось або прийшла година, яку людина назвала сама. */
  | { k: 'notice'; id: Id; kind: 'event' | 'bell' }
  /** Ранковий список, на який натиснули в сповіщенні. eve: лише завтрашні строки, бо решту сьогодні вже бачили. */
  | { k: 'today'; eve?: true }

/** Куди в ланцюжку стає інша справа. day: подія чи строк, від якого рахують назад. */
export type Side = 'first' | 'next' | 'day'

export type Over =
  | { k: 'start'; step?: number }
  | { k: 'low'; pick: Pick | null }
  | { k: 'stuck'; id: Id }
  | { k: 'evening' }
  /** «Записати зроблене»: вибрати справу, якої сьогодні в плані не було, або назвати нову. */
  | { k: 'extra' }
  | { k: 'launch'; id: Id }
  | { k: 'welcome' }
  | { k: 'review' }
  | { k: 'sort' }
  /** at: частина, до якої перегорнути; back: де людина була в довіднику, звідки прийшла. */
  | { k: 'settings'; at?: PartId; back?: Spot }
  /** slot: яке гніздо відкрити першим; row: який рядок у ньому розгорнути. */
  | { k: 'card'; id: Id; slot?: Slot; row?: string }
  | { k: 'goal'; id: Id | null }
  /** Перед тим, як приспати ціль, у якій є справи з власною датою. */
  | { k: 'nap'; id: Id }
  /** Що зміниться, якщо повернути все, як у файлі копії. stale: інші пристрої могли змінити щось, чого тут ще немає. */
  | { k: 'back'; at: Ms | null; file: World; stale: boolean }
  /** Перед спуском: у човні ще є незроблене. */
  | { k: 'aboard'; id: Id }
  | { k: 'forgot'; id: Id }
  | ({ k: 'help' } & Spot)

export interface Slip { n: number; text: string; undo: boolean; act?: { label: string; run: () => void } }

/** Пробне плавання: розділ, крок і світ, яким він був на початку кроку. all: сім розділів поспіль. visit: котра це зупинка, бо на той самий крок можна вернутись. back: є куди вертатись. */
export interface Lesson { ch: number; step: number; all: boolean; was: World; visit: number; back: boolean }
/** Крок, на якому людина вже стояла, разом із навчальною водою й екраном тієї миті. */
interface Stop { ch: number; step: number; world: World; undos: Undo[]; ui: Partial<Ui> }

export interface Ui {
  place: Place
  /** Який день видно. null: сьогодні. */
  day: Day | null
  sel: Id | null
  bar: Bar | null
  over: Over | null
  slip: Slip | null
  /** Є новіша програма. call: рядок про неї ще не бачили; quiet: бачили, далі про неї каже лише знак на налаштуваннях. */
  news: 'call' | 'quiet' | null
  /** Ціль на верфі: id, 'harbour' або null (перша). */
  boat: Id | null
  sec: Id | null
  /** Таймер іде, але людина повернулась до аркуша. */
  small: boolean
  /** Розпочато багато: одна м'яка підказка за день. */
  wip: Id | null
  lesson: Lesson | null
  mode: Mode
  /** Видиме місце без вирізу й смужки «додому»: їх віддає CSS як --sat і --sab. */
  w: number
  h: number
  sab: number
}

export interface Snap { world: World; view: View; ui: Ui; demo: boolean; ready: boolean; trouble: Error | null; volatile: boolean; canUndo: boolean }
/** draft: рядок, з якого взялась думка. «Повернути» кладе його назад у поле, щоб виправити, а не писати наново. */
interface Undo { before: World; changes: Change[]; label: string; ui?: Partial<Ui>; draft?: Draft }
export interface Draft { text: string; choice?: Choice; dir: Id | null }
/** Події для показу. nailed, gone, sawn звучать до зміни даних: сцена ще бачить картку на старому місці. */
type Event = { t: 'caught' } | { t: 'landed'; id: Id } | { t: 'nailed'; id: Id; goal: boolean } | { t: 'gone'; id: Id } | { t: 'sawn'; id: Id; into: Id[] } | { t: 'refused'; id: Id } | { t: 'undo' } | { t: 'focus-input' } | { t: 'draft'; draft: Draft } | { t: 'say'; text: string }

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
/** Стільки видно рядок знизу. */
export const KEEP_MS = 10_000

export class App {
  db!: Db
  private real: Db | null = null
  private off: (() => void) | null = null
  private subs = new Set<() => void>()
  private ears = new Set<(e: Event) => void>()
  private snap!: Snap
  private seen: { world: World; at: number; view: View } | null = null
  private undos: Undo[] = []
  private asked = new Set<Id>()
  private clock: ReturnType<typeof setTimeout> | null = null
  private slipTimer: ReturnType<typeof setTimeout> | null = null
  private slips = 0
  private day: Day = ''
  /** Чи є хтось біля екрана: вікно, лишене на ніч відкритим, саме нового дня не починає. */
  private here = true
  /** Де людина була, коли почала вчитись: туди ж і повернеться. */
  private aside: { db: Db; undos: Undo[]; day: Day; ui: Partial<Ui> } | null = null
  /** Пройдені кроки навчання, останній є теперішнім. */
  private trail: Stop[] = []
  private visits = 0
  ui: Ui = { place: 'day', day: null, sel: null, bar: null, over: null, slip: null, news: null, boat: null, sec: null, small: false, wip: null, lesson: null, mode: 'phone', w: 390, h: 844, sab: 0 }

  /* ---------- життя програми ---------- */

  async open(): Promise<void> {
    this.real = await openDb()
    openLang(isBare(this.real.world()))
    this.use(this.real)
    if (location.hash === '#demo' || location.hash === '#приклад' || decodeURIComponent(location.hash) === '#приклад') this.demo(true)
    else { await this.askElsewhere(); this.arrive() }
    this.real.live?.sync?.engine.start()
    void navigator.storage?.persist?.().catch(() => {})
    addEventListener('resize', this.measure)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.here = true; this.tellZone(); this.tick(); this.awake() } })
    for (const e of ['focus', 'pageshow']) addEventListener(e, () => { this.here = true; this.tick() })
    for (const e of ['click', 'keyup']) addEventListener(e, this.present)
    this.tellZone()
    this.tick()
    this.awake()
    this.fromNotice()
    addEventListener('hashchange', this.fromNotice)
  }

  /** Сповіщення відкриває програму за адресою #remind=… */
  private fromNotice = (): void => {
    const m = decodeURIComponent(location.hash).match(/^#remind=(.+)$/)
    if (!m) return
    history.replaceState(null, '', location.pathname + location.search)
    this.remind(m[1]!)
  }

  /** У Claude немає годинника людини, тож її пояс лежить серед даних. Діє той пристрій, який відкрили останнім. */
  private tellZone(): void {
    const real = this.real!
    if (real.live?.sync?.account.info() && real.world().me.zone !== zone()) real.apply([{ table: 'me', id: 'me', set: { zone: zone() } }])
  }

  private use(db: Db): void {
    this.off?.()
    this.db = db
    this.seen = null
    this.undos = []
    this.off = db.subscribe(local => { this.seen = null; if (!local) this.resume(); this.emit() })
    this.measure()
  }

  /** Інший пристрій закрив поїздку за старим кінцем, бо ще не знав, що її продовжено. */
  private resume(): void {
    if (this.isDemo || this.ui.lesson) return
    const { world, day, now } = this.view, back = resumeTrips(world, day, now.zone)
    if (back.length) this.db.apply(back, true)
  }

  /** Справжні дані, навіть поки на екрані приклад або навчання. */
  get own(): Db { return this.real! }
  get isDemo(): boolean { return this.db !== this.real }

  /** Показ на прикладі поверх справжніх даних, які лежать недоторкані. */
  demo(on: boolean): void {
    if (this.ui.lesson) this.leaveLesson()
    if (on === this.isDemo) return
    Object.assign(this.ui, { place: 'day', day: null, sel: null, bar: null, over: null, slip: null, boat: null, sec: null, small: false, wip: null })
    if (on) this.use(memoryDb(demoWorld({ at: Date.now(), zone: zone() })))
    else { this.use(this.real!); if (location.hash) history.replaceState(null, '', location.pathname + location.search) }
    this.day = this.view.day
    if (!on) this.arrive()
    this.emit()
  }

  /** Інша мова. Дані лишаються ті самі, лише приклад складається наново: його слова теж частина програми. */
  speakIn(l: Lang): void {
    if (l === lang()) return
    chooseLang(l)
    Object.assign(this.ui, { bar: null, slip: null }) // їхні слова вже сказано старою мовою
    this.seen = null
    const example = () => memoryDb(demoWorld({ at: Date.now(), zone: zone() }))
    if (this.aside) {
      if (this.aside.db !== this.real) Object.assign(this.aside, { db: example(), undos: [] })
      const { ch, all } = this.ui.lesson!, over = this.ui.over
      this.chapter(ch, all)
      if (over?.k === 'settings') this.set({ over }) // мову міняють у налаштуваннях, вони й лишаються
    } else if (this.isDemo) this.use(example())
    else this.emit()
  }

  /* ---------- пробне плавання ---------- */

  /** Навчання на окремому світі в пам'яті. Справжні справи, їхні зміни й «Повернути» чекають недоторкані. null: усі розділи поспіль. */
  learn(ch: number | null): void {
    const u = this.ui
    this.aside ??= { db: this.db, undos: this.undos, day: this.day, ui: { place: u.place, day: u.day, over: u.over, boat: u.boat, sec: u.sec, small: u.small, wip: u.wip } }
    this.chapter(ch ?? 0, ch === null)
  }

  /** on: плавання йде далі, і пройдене лишається позаду. Інакше шлях починається звідси. */
  private chapter(ch: number, all: boolean, on = false): void {
    const c = CHAPTERS[ch]
    if (!on) this.trail = []
    const place = all && c?.id === 'today' ? this.ui.place : 'day' // щойно кинута думка плаває поруч
    Object.assign(this.ui, { place, day: null, sel: null, bar: null, over: null, slip: null, boat: null, sec: null, small: false, wip: null })
    const old = this.ui.lesson ? this.db.world() : null
    this.ui.lesson = { ch, step: -1, all, was: this.db.world(), visit: this.visits, back: false }
    this.use(memoryDb(lessonWorld({ at: Date.now(), zone: zone() }, c ?? CHAPTERS[CHAPTERS.length - 1]!, old)))
    this.day = this.view.day
    this.tick()
    this.nextStep()
  }

  /** Далі: наступний крок, що ще має сенс, або наступний розділ, або кінець. */
  nextStep(): void {
    const l = this.ui.lesson
    if (!l) return
    const steps = stepsOf(l.ch)
    let i = l.step + 1
    while (steps[i]?.skip?.(this.snap)) i++
    const step = steps[i]
    if (step) {
      step.enter?.(this)
      const { place, day, sel, bar, over, boat, sec, small, wip } = this.ui
      this.trail.push({ ch: l.ch, step: i, world: this.db.world(), undos: [...this.undos], ui: { place, day, sel, bar, over, boat, sec, small, wip } })
      this.stand(l.all)
      return
    }
    if (CHAPTERS[l.ch]) learned(CHAPTERS[l.ch]!.id)
    if (l.all && CHAPTERS[l.ch]) this.chapter(l.ch + 1, true, true)
    else this.leaveLesson(!l.all)
  }

  /** Стати на останню зупинку шляху. */
  private stand(all: boolean): void {
    const { ch, step, world } = this.trail.at(-1)!
    this.set({ lesson: { ch, step, all, was: world, visit: ++this.visits, back: this.trail.length > 1 } })
  }

  /** Назад: попередній крок таким, яким він почався, навіть якщо він у попередньому розділі. Зробленого відтоді в навчальній воді вже немає, тож крок можна пройти знову. */
  stepBack(): void {
    const l = this.ui.lesson
    if (!l || this.trail.length < 2) return
    this.ring({ t: 'undo' }) // що ще летить, те сідає на місце
    // Крок, який тут уже не має чого чекати (екран повернули боком), сам пішов би вперед: минаємо і його.
    for (let past = true; past && this.trail.length > 1;) {
      this.trail.pop()
      const { ch, step, world, undos, ui } = this.trail.at(-1)!, to = stepsOf(ch)[step]!
      Object.assign(this.ui, ui, { slip: null })
      this.use(memoryDb(world))
      this.undos = [...undos]
      this.stand(l.all)
      past = !!to.skip?.(this.snap) || !!to.done?.(this.snap, world)
    }
    sound.play('turn')
    this.tick()
  }

  /** Додому, до справжніх справ. guide: знову до підказок, коли людина дивилась один розділ. */
  leaveLesson(guide = false): void {
    const back = this.aside
    if (!back) return
    this.aside = null
    this.trail = []
    Object.assign(this.ui, { sel: null, bar: null, slip: null, lesson: null }, back.ui)
    this.use(back.db)
    this.undos = back.undos
    this.day = back.day
    if (this.ui.over?.k === 'help' && !guide) this.ui.over = null
    if (guide && this.ui.over?.k !== 'help') this.ui.over = { k: 'help', at: 'start' }
    if (!this.ui.over) this.shutOver()
    this.tick()
  }

  measure = (): void => {
    const css = getComputedStyle(document.documentElement), edge = (k: string) => Math.round(parseFloat(css.getPropertyValue(k)) || 0)
    const w = innerWidth - edge('--sal') - edge('--sar'), h = innerHeight - edge('--sat'), sab = edge('--sab')
    // Телефон боком низький і широкий: три місця поруч дають більше, ніж три смуги одна під одною.
    this.set({ w, h, sab, mode: w >= 1060 || (h <= 480 && w >= 640) ? 'desk' : w >= 700 ? 'tablet' : 'phone' })
  }

  now(): Now { return { at: this.db.now(), zone: zone() } }

  /** Світ у цю мить. Рахується заново після зміни або коли минуло кілька секунд. */
  get view(): View {
    const world = this.db.world(), now = this.now()
    if (!this.seen || this.seen.world !== world || Math.abs(now.at - this.seen.at) > 5000) this.seen = { world, at: now.at, view: look(world, now) }
    return this.seen.view
  }

  /** Людина справді тут. Доки її немає, ранковий список на телефоні не вважає день побаченим. */
  private present = (): void => {
    this.here = true
    if (this.isDemo || this.ui.lesson || isBare(this.view.world)) return
    if (!dayRec(this.view.world, this.view.day).seen && !this.asking) this.db.apply(openDay(this.view), true)
    this.awake()
  }
  /** Увечері й уночі лишаємо слід, що людина не спить: із нього програма знає, коли день скінчиться й коли він кінчається зазвичай. */
  private awake(): void {
    if (this.isDemo || this.ui.lesson || isBare(this.view.world)) return
    const up = noteUp(this.view)
    if (up.length) this.db.apply(up, true)
  }

  private asking = false
  /** Перш ніж перегорнути аркуш уночі, дізнатись, чи людина не сидить іще за іншим пристроєм. Довше за дві з половиною секунди не чекаємо. */
  private async askElsewhere(): Promise<void> {
    const sync = this.real!.live?.sync
    if (!sync?.account.info() || !navigator.onLine || !mayBeUp(this.view)) return
    this.asking = true
    await Promise.race([sync.engine.sync(), new Promise(r => setTimeout(r, 2500))])
    this.asking = false
    this.seen = null
  }

  private tick = (): void => {
    if (this.clock) clearTimeout(this.clock)
    const view = this.view
    if (this.day && view.day !== this.day) { if (this.ui.lesson) this.chapter(this.ui.lesson.ch, this.ui.lesson.all); else void this.turn() }
    else this.emit()
    if (!document.hidden) this.clock = setTimeout(() => { this.here = false; this.tick() }, running(view.world) ? 20_000 : 60_000)
  }

  /** Настав новий день, доки програму відкрито. */
  private async turn(): Promise<void> {
    if (this.asking) return
    if (!this.isDemo) await this.askElsewhere()
    if (!this.ui.lesson && this.view.day !== this.day) this.arrive()
    else this.emit()
  }

  /** Людина відкрила програму або настав новий день: один екран, не більше. */
  private arrive(): void {
    this.day = this.view.day
    Object.assign(this.ui, { day: null, sel: null, bar: null, over: null, place: 'day', slip: null, wip: null, news: this.renew && 'call' })
    const w = this.view.world
    if (isBare(w)) { this.set({ over: { k: 'start' } }); return }
    const back = welcome(this.view)
    this.db.apply(openDay(this.view).filter(c => this.here || c.table !== 'days'), true)
    this.seen = null
    const view = this.view
    const lost = forgotten(view)[0]
    const rec = dayRec(view.world, view.day)
    if (lost) this.set({ over: { k: 'forgot', id: lost.id } })
    else if (running(view.world)) this.set({ small: false })
    else if (rec.closedAt !== null) this.set({ over: { k: 'evening' } })
    else if (back && !local.get(`welcome:${view.day}`)) this.set({ over: { k: 'welcome' } })
    else this.greet()
    this.emit()
  }

  /** Одна річ за раз. Строк, що не сходиться, важливіший за запитання без дня, а воно важливіше за решту слів Майстра. */
  private greet(): void {
    const view = this.view, move = opponent(view, { at: 'open' }), ask = hazeAsk(view)
    if (ask && !shown(ask.key, view.day) && (move ? move.kind !== 'deadline' && move.kind !== 'tight' && ask.why !== 'plain' : true)) this.askHaze(ask)
    else this.speak(move)
  }

  /* ---------- підписка ---------- */

  subscribe = (fn: () => void) => { this.subs.add(fn); return () => void this.subs.delete(fn) }
  snapshot = (): Snap => this.snap
  on(fn: (e: Event) => void): () => void { this.ears.add(fn); return () => void this.ears.delete(fn) }
  ring(e: Event): void { this.ears.forEach(f => f(e)) }
  say(text: string): void { this.ring({ t: 'say', text }) }

  private emit(): void {
    const view = this.view
    this.snap = {
      world: view.world, view, ui: { ...this.ui }, demo: this.isDemo, ready: true, trouble: this.db.problem(), volatile: !!this.db.live?.volatile, canUndo: this.undos.length > 0,
    }
    this.subs.forEach(f => f())
  }
  set(patch: Partial<Ui>): void { Object.assign(this.ui, patch); this.emit() }

  /* ---------- зміни й повернення ---------- */

  /** Записати зміни правил. label: як назвати дію у «Повернути». */
  act(changes: readonly Change[], label?: string, ui?: Partial<Ui>): void {
    if (!changes.length) return
    const before = this.db.world()
    this.db.apply(changes)
    this.seen = null
    if (label !== undefined) {
      this.undos.push({ before, changes: [...changes], label, ui })
      if (this.undos.length > 40) this.undos.shift()
      this.slip(label, true)
    }
  }

  slip(text: string, withUndo = false, act?: Slip['act']): void {
    if (this.slipTimer) clearTimeout(this.slipTimer)
    const n = ++this.slips
    this.set({ slip: { n, text, undo: withUndo, act } })
    this.slipTimer = setTimeout(() => { if (this.ui.slip?.n === n) this.set({ slip: null }) }, KEEP_MS)
  }
  dropSlip(): void { this.set({ slip: null }) }

  /** Нова версія лежить на пристрої. Дізнатись про це можна ще до відкриття сховища, тоді рядок з'явиться разом з екраном. */
  private renew: (() => void) | null = null
  tellNews(renew: () => void): void {
    this.renew = renew
    this.ui.news = 'call'
    if (this.snap) this.emit()
  }
  quietNews(): void { this.set({ news: 'quiet' }) }
  takeNews(): void { this.renew?.() }

  undoLast(): void {
    const u = this.undos.pop()
    if (!u) return
    this.ring({ t: 'undo' })
    this.db.apply(undo(u.before, u.changes))
    this.seen = null
    this.set({ slip: null, bar: null, sel: null, ...u.ui })
    if (u.draft) this.ring({ t: 'draft', draft: u.draft })
    this.slip(t('Повернуто', 'Undone'), false)
    sound.play('turn')
  }

  /* ---------- копія ---------- */

  /** Повернути все, як у файлі. Шлях назад лежить на цьому пристрої й тоді, коли рядок «Повернути» вже зник. */
  backTo(file: World): void {
    const view = this.view, changes = backTo(view, file), live = this.db.live
    if (!live || !changes.length) { this.over(null); return }
    void live.store.store.setMeta({ back: { at: view.now.at, way: wayBack(view.world, changes) } })
    this.over(null)
    this.act(changes, t('Усе, як у файлі', 'Everything matches the file'), { over: null })
  }
  /** Коли востаннє повертали з файла і що треба змінити, щоб стало, як до того. null: нема чого. */
  before(): { at: Ms; changes: Change[] } | null {
    const kept = this.db.live?.store.store.getMeta<{ at: Ms; way: Way[] }>('back')
    if (!kept || this.view.now.at - kept.at > 30 * 86_400_000) return null
    const changes = goBack(this.view.world, kept.way)
    return changes.length ? { at: kept.at, changes } : null
  }
  goBack(): void {
    const way = this.before()
    if (!way) return
    this.over(null)
    this.act(way.changes, t('Усе, як було до файла', 'Back to how it was before the file'), { over: null })
  }

  /* ---------- місця, вибір ---------- */

  go(place: Place): void {
    if (this.ui.mode === 'desk' && place === 'sea') { this.ring({ t: 'focus-input' }); place = 'day' }
    this.set({ place, sel: null, bar: null, sec: null })
  }
  bar(bar: Bar | null): void {
    const was = this.ui.bar
    this.set({ bar, sel: bar && 'id' in bar ? bar.id : null })
    if (!bar && was?.k !== 'haze') this.follow()
  }
  over(over: Over | null): void { this.set({ over, bar: null, sel: null }); if (!over) this.follow() }
  /** Закрити накладку. Хто ще не знайомився з програмою, той повертається до знайомства, а не на порожній аркуш. */
  shutOver(): void { this.over(!this.isDemo && isBare(this.view.world) ? { k: 'start' } : null) }
  select(id: Id): void { this.bar(this.ui.sel === id && this.ui.bar?.k === 'card' ? null : { k: 'card', id }) }
  /** Крок назад для Esc. true, якщо було що закрити. */
  back(): boolean {
    const u = this.ui
    if (u.over) return false // діалоги закривають себе самі
    if (u.bar) { this.bar(null); return true }
    if (u.sec) { this.set({ sec: null }); return true }
    if (u.day) { this.set({ day: null }); return true }
    if (u.place !== 'day') { this.go('day'); return true }
    return false
  }

  /** Разом зі строком, який іде за чужою датою: у сховищі лежить лише останнє пораховане. */
  card(id: Id): Card | undefined { return this.view.world.cards[id] }
  /** День, з яким зараз працюють. */
  get target(): Day { return this.ui.day ?? this.view.day }

  /* ---------- думки ---------- */

  /** Що зрозуміло з рядка, доки його ще пишуть. */
  hear(text: string, choice: Choice): Heard[] { const now = this.now(); return heard(text, this.view.day, clockOf(now.at, now.zone), choice) }
  /** choice: що людина зняла чи додала біля рядка. then: що ще зробити з новими справами тим самим рухом, щоб і повернути все одним. */
  capture(text: string, set: Partial<Card> = {}, { choice, then }: { choice?: Choice; then?: (view: View, ids: Id[]) => { changes: Change[]; label: string } } = {}): Id[] {
    const now = this.now(), now0 = this.view.day, list = parseThoughts(text, now0, clockOf(now.at, now.zone), choice).slice(0, 60)
    if (!list.length) return []
    const world = this.db.world(), ids: Id[] = []
    const changes: Change[] = list.map((x, i) => {
      const id = newId()
      ids.push(id)
      const turn = x.repeat && !x.at ? x.due ?? firstTurn(x.repeat, now0) : null
      // До першого разу справа спить, як і після кожного наступного.
      return newCard(world, { ...now, at: now.at - i }, id, x.title, { estimateMin: x.estimateMin, estimateRange: x.rough, due: x.due ?? turn, repeat: x.repeat, ...(turn && turn > now0 && { state: 'sleeping', until: turn }), ...set })
    })
    // Дня ще немає, але щось про нього сказано: «у лютому», «після екзамену», «колись».
    let hazy = ''
    list.forEach(({ vague: v }, i) => {
      if (!v) return
      const id = ids[i]!, view = () => look(apply(world, changes), now)
      if (v.someday) { changes.push(...sleep(view(), id, null)); hazy = t('Колись. Питати про неї не буду', `Someday. I won't ask about it`) }
      if (v.span) { changes.push(...around(view(), id, v.span)); hazy = cap(spanWords(v.span.from, v.span.to, now0)) }
      if (v.after) { changes.push(...waitOn(view(), id, v.after)); hazy = t(`Чекатиме ${v.after.what}`, `It will wait ${v.after.what}`) }
    })
    // «У п'ятницю» означає день, коли робити: справа лягає туди, а як не влазить, спить до того дня.
    let laid = '', event = '', part = '', hit: Id[] = []
    list.forEach((x, i) => {
      if (x.at) {
        const view = look(apply(world, changes), now), at = { ...x.at, day: (x.repeat && firstTurn(x.repeat, x.at.day)) || x.at.day, roadMin: 0 }, hits = awayHits(view, ids[i]!, at)
        changes.push(...setEvent(view, ids[i]!, at)); event = this.eventWords(at) + this.backWords(hits.back.length); hit = hits.due
      }
      if (x.bell) { changes.push(...setBell(look(apply(world, changes), now), ids[i]!, x.bell)); event = t(`Нагадаю ${eventWhen(x.bell, clockOf(now.at, now.zone).day)}`, `Reminder ${eventWhen(x.bell, clockOf(now.at, now.zone).day)}`) }
      if (x.pace) {
        const view = look(apply(world, changes), now), c = setPace(view, ids[i]!, { ...x.pace, min: x.pace.min ?? firstPace(view.world.cards[ids[i]!]!).min })
        changes.push(...c); part = cap(paceWords(apply(view.world, c).cards[ids[i]!]!.pace!))
      }
      if (x.repeat && !part) part = cap(repeatWords(x.repeat))
      if (!x.on) return
      const view = look(apply(world, changes), now), r = place(view, ids[i]!, { day: x.on })
      if (r.ok) { changes.push(...r.changes); laid = x.on } else if (x.on > view.day) changes.push(...sleep(view, ids[i]!, x.on))
    })
    const more = then?.(look(apply(world, changes), now), ids)
    if (more) changes.push(...more.changes)
    this.act(changes, more ? more.label : list.length > 1 ? t(`${count(list.length, ['думка', 'думки', 'думок'], ['thought', 'thoughts'])} у воді`, `${count(list.length, ['думка', 'думки', 'думок'], ['thought', 'thoughts'])} in the water`) : event ? event : part && !laid ? part : laid ? t(`Покладено ${toDay(laid, this.view.day)}`, `Planned ${toDay(laid, this.view.day)}`) : hazy || t('Думка у воді', 'Thought tossed in'))
    if (list.length === 1 && !more) this.undos.at(-1)!.draft = { text, choice, dir: set.directionId ?? null }
    // Розбір на вимогу: спершу людина бачить аркуш, а не ще одне запитання.
    if (list.length > 1 && !more && !set.directionId && rawThoughts(this.view).length) this.slip(this.ui.slip!.text, true, { label: t('Розібрати', 'Sort'), run: () => this.over({ k: 'sort' }) })
    sound.play('splash')
    this.ring({ t: 'caught' })
    if (hit.length) this.bar({ k: 'risk', cardIds: hit, away: true })
    this.follow()
    return ids
  }

  /** Записати думку й одразу відкрити її вікно. Кілька думок разом лише записує: у кожної вікно своє. */
  captureMore(text: string, set: Partial<Card> = {}, choice?: Choice): void {
    const ids = this.capture(text, set, { choice })
    if (ids.length === 1) this.over({ k: 'card', id: ids[0]! })
  }

  edit(id: Id, set: Partial<Card>, label?: string): void {
    // Строк, названий рукою, від чужої дати вже не залежить.
    const free = 'due' in set && !('before' in set) && this.card(id)?.before ? { before: null } : {}
    this.act([{ table: 'cards', id, set: { ...set, ...free, ...woken(this.view, this.view.world.cards[id]!, set), touchedAt: this.now().at, touchedDay: this.view.day } }], label)
    this.emit()
  }

  /* ---------- година й нагадування ---------- */

  private eventWords(at: Clock & Partial<Happening>): string {
    const now = this.now(), when = eventWhen(at, clockOf(now.at, now.zone).day)
    return t(`Подія ${when}`, `Event ${when}`)
  }
  /** Поїздка звільняє свої дні: справи, що там стояли, не губляться. */
  private backWords(n: number): string {
    return n ? t(`. ${count(n, ['справа', 'справи', 'справ'], ['task', 'tasks'])} з цих днів знов у воді`, `. ${count(n, ['справа', 'справи', 'справ'], ['task', 'tasks'])} from those days back in the water`) : ''
  }
  /** Подія з годиною. day тут день, як його бачить людина: о першій ночі ще вчорашній вечір. null: справа без години. */
  setEvent(id: Id, to: Happening | null): void {
    const at = to && Object.fromEntries(Object.entries(to).filter(([, v]) => v !== undefined)) as unknown as Happening | null
    const back = at ? awayHits(this.view, id, at).back.length : 0
    this.act(setEvent(this.view, id, at), at ? this.eventWords(at) + this.backWords(back) : t('Години більше немає', 'No set hour any more'))
    this.emit()
  }
  bellAt(id: Id, bell: Clock | null): void {
    const now = this.now(), when = bell && eventWhen(bell, clockOf(now.at, now.zone).day)
    this.act(setBell(this.view, id, bell), when ? t(`Нагадаю ${when}`, `Reminder ${when}`) : t('Нагадування знято', 'Reminder removed'))
    this.emit()
  }
  /** Відповідь на нагадування. Своє нагадування після відповіді зникає всюди, тож інші пристрої мовчать. */
  answerBell(id: Id, how: 'ok' | 'start' | 'tomorrow' | number): void {
    const card = this.card(id), view = this.view
    if (!card) { this.bar(null); return }
    if (typeof how === 'number' || how === 'tomorrow') {
      const set = how === 'tomorrow' ? tomorrowBell(view, id) : later(view, id, how)
      this.act(set)
      const bell = this.card(id)?.bell
      if (bell) this.slip(t(`Нагадаю ${eventWhen(bell, clockOf(view.now.at, view.now.zone).day)}`, `Reminder ${eventWhen(bell, clockOf(view.now.at, view.now.zone).day)}`), false)
      this.bar(null)
      return
    }
    if (card.bell) this.act(setBell(view, id, null))
    if (how === 'start') this.startCard(id); else this.bar(null)
  }
  /** Людина натиснула на сповіщення: показати саме те, про що воно. */
  remind(notice: string): void {
    if (this.isDemo || this.ui.lesson || this.ui.over?.k === 'start') return
    const m = notice.match(/^(event|bell):(.+):\d{4}-\d\d-\d\dT\d{4}(?::\d+)?$/), card = m && this.card(m[2]!)
    if (m && card && ['open', 'waiting', 'sleeping'].includes(card.state)) { this.set({ over: null, place: 'day', day: null }); this.bar({ k: 'notice', id: card.id, kind: m[1] as 'event' | 'bell' }) }
    else if (notice.startsWith('day:') && morningItems(this.view).length) {
      this.set({ over: null, place: 'day', day: null })
      const [only, more] = morningItems(this.view)
      if (only!.why === 'ask' && !more) this.askCard(only!.cardId!); else this.bar({ k: 'today' })
    }
  }

  /* ---------- дня ще немає ---------- */

  /** Показати запитання. Без відповіді воно вернеться іншого дня, а після третього разу програма сама відступає. */
  private askHaze(ask: Ask): void {
    this.set({ bar: { k: 'haze', id: ask.cardId, ask }, sel: null })
    if (seenAsk(ask.key, this.view.day) >= 3) { this.db.apply(notYet(this.view, ask.cardId)); this.seen = null; this.emit() }
  }
  /** Запитання саме про цю справу: людина натиснула на нього сама. */
  askCard(id: Id): void {
    const card = this.card(id), ask = card && askAbout(this.view, card)
    if (ask) this.bar({ k: 'haze', id, ask }); else this.bar({ k: 'card', id })
  }
  /** Щойно стало відомо те, на що чекала інша справа. Питати про неї варто одразу, доки людина про це думає. */
  private follow(): void {
    if (this.ui.over || this.ui.bar || this.ui.lesson) return
    const view = this.view, ask = asks(view)[0]
    if (ask && isNews(ask) && !shown(ask.key, view.day)) this.askHaze(ask)
  }
  /** Відповідь, що міняє, скільки про справу відомо. */
  private note(changes: Change[], label: string): void { this.act(changes, label); this.set({ bar: null, sel: null }); this.follow() }
  soon(id: Id): void { this.note(soon(this.view, id), t('Не загублю. Питатиму зрідка', `I won't lose it. I'll check in now and then`)) }
  around(id: Id, span: Span): void {
    const c = around(this.view, id, span)
    this.note(c, cap(spanWords(span.from, span.to, this.view.day)))
  }
  someday(id: Id): void { this.note(sleep(this.view, id, null), t('Колись. Питати про неї не буду', `Someday. I won't ask about it`)) }
  /** on.what порожнє: чекає на когось, а коли, невідомо. */
  waitOn(id: Id, on: { id: Id } | { what: string }): void {
    const c = waitOn(this.view, id, on), w = c[0]?.set as Partial<Card> | undefined
    if (w?.when) this.note(c, cap(anchorWords(this.view.world, w.when, this.view.day, { ...this.card(id)!, ...w })))
  }

  /* ---------- ланцюжки ---------- */

  /** Поставити іншу справу перед цією, після неї або взяти її дату за точку відліку. */
  tie(id: Id, other: Id, side: Side): void { const x = this.tied(this.view, id, other, side); this.act(x.changes, x.label); this.tieNext(id, other, side) }
  /** Те саме з новою справою, записаною тут же. Вона лягає в той самий відсік: ланцюжок зазвичай про одне. */
  tieNew(id: Id, text: string, side: Side, choice?: Choice): void {
    const ids = this.capture(text, { directionId: this.card(id)?.directionId ?? null }, { choice, then: (view, ids) => this.tied(view, id, ids[0]!, side) })
    if (ids[0]) this.tieNext(id, ids[0], side)
  }
  private tied(view: View, id: Id, other: Id, side: Side): { changes: Change[]; label: string } {
    const { world } = view, name = (x: Id) => titleOf(world, x), [a, b] = side === 'next' ? [id, other] : [other, id]
    const changes = side === 'day' ? setBefore(view, id, { id: other, days: 1 }) : order(view, a, b)
    return { changes, label: side === 'day' ? cap(dueWords(world, { id: other, days: 1 })) : t(`Спершу «${name(a)}», далі «${name(b)}»`, `“${name(a)}” first, then “${name(b)}”`) }
  }
  /** «Далі» веде до наступної: ланцюжок набирають підряд. Решта вертає до самої справи. */
  private tieNext(id: Id, other: Id, side: Side): void { this.bar(side === 'next' && !this.card(other)?.at ? { k: 'tie', id: other, side } : { k: 'links', id }) }
  /** Розв'язати: first має йти перед second. */
  untie(first: Id, second: Id): void {
    const c = this.card(first)?.before?.id === second ? setBefore(this.view, first, null) : untie(this.view, second, first)
    this.act(c, t('Розвʼязано', 'Untied'))
  }
  gap(id: Id, days: number): void { this.act(setGap(this.view, id, days), t(`Відкриється ${gapWords(days)}`, `Opens ${gapWords(days)}`)) }
  /** За скільки днів до тієї самої події. */
  daysBefore(id: Id, days: number): void { const b = this.card(id)?.before; if (b) this.act(setBefore(this.view, id, { ...b, days }), cap(beforeWords(days))) }
  /** Перший крок замість вигаданої дати: коротка справа, після якої програма спитає, що з'ясувалось. */
  scout(id: Id, title: string): void {
    const r = scout(this.view, id, title, newId)
    if (!r) return
    this.note(r.changes, t('Перший крок у воді', 'First step is in the water'))
    if (!dayRec(this.view.world, this.view.day).closedAt) this.slip(this.ui.slip!.text, true, { label: t('На сьогодні', 'For today'), run: () => this.putOn(r.id, { day: this.view.day, sure: true }) })
  }
  /** Стало відомо, коли станеться те, на що чекає справа. */
  tellDay(id: Id, day: Day): void { this.note(tell(this.view, id, day), t(`Записано: ${onDay(day, this.view.day)}`, `Saved: ${onDay(day, this.view.day)}`)) }
  linkTo(id: Id, other: Id): void { this.note(link(this.view, id, other), t('Тепер ідуть разом', 'They go together now')) }
  notYet(id: Id): void { this.act(notYet(this.view, id)); this.set({ bar: null, sel: null }) }
  /** «Лишити, як є». */
  leaveIt(id: Id): void { this.act(answered(this.view, id)); this.set({ bar: null, sel: null }) }

  /* ---------- на аркуш ---------- */

  putOn(id: Id, o: { at?: number | null; day?: Day; portionMin?: Min | null; push?: boolean; sure?: boolean } = {}): void {
    const day = o.day ?? this.target, at = o.at ?? null
    const card = this.card(id)
    if (!card) return
    // Питаємо один раз. Справа, що вже лежала на якомусь дні без оцінки, відповідь має: «не знаю».
    if (card.estimateMin === null && !card.pace?.min && !o.sure && !o.portionMin && !this.asked.has(id) && !this.view.byCard.get(id)?.length) { this.toDay(); this.bar({ k: 'size', id, then: 'place', at, day }); return }
    const view = this.view
    const was = view.world.placements[placementId(id, day)]
    const r = place(view, id, { day, push: o.push, ...(o.portionMin !== undefined && { portionMin: o.portionMin }) })
    if (!r.ok) {
      this.toDay()
      if (r.why === 'gone') { this.bar(null); return }
      this.ring({ t: 'refused', id })
      this.bar({ k: 'over', id, at, day, why: r.why, options: r.options, open: false, more: false })
      this.say(t('Не влазить. Справа лишається у воді.', `It doesn't fit. The task stays in the water.`))
      return
    }
    const rows = rowsOf(view, dayState(view, day))
    const changes = r.changes.map(c => (c.table === 'placements' && c.id === placementId(id, day)
      ? { ...c, set: { ...c.set, at: at !== null ? atFor(rows, id, at, view.now.at) : was && was.offAt === null ? was.at : view.now.at } } as Change : c))
    this.toDay()
    const pay = payDayOf(view, day), less = o.push && pay ? nextLess(view, day, r.loadMin) : 0
    this.act(changes, t(`Покладено ${toDay(day, view.day)}`, `Planned ${toDay(day, view.day)}`))
    this.landed(id)
    if (pay && less) { this.bar({ k: 'note', title: t(`${cap(onDay(pay, view.day))} метр коротший на ${dur(less)}`, `The ruler is ${dur(less)} shorter ${onDay(pay, view.day)}`), text: t(`Аркуш узяв більше, ніж відміряно. ${cap(onDay(pay, view.day))} він це поверне.`, `The sheet took more than was measured. It pays that back ${onDay(pay, view.day)}.`) }); return }
    this.bar(null)
    if (day === view.day) this.speak(opponent(this.view, { at: 'placed', cardId: id }))
  }

  /** День справи з її вікна: дотик кладе, другий дотик по тому самому дню знімає. Екран за вікном лишається тим самим. */
  layOn(id: Id, day: Day): void {
    const { place, sec, boat } = this.ui, view = this.view
    if (view.world.placements[placementId(id, day)]?.offAt === null) {
      this.act(day === view.day ? another(view, id).changes : [{ table: 'placements', id: placementId(id, day), set: { offAt: view.now.at, offWhy: 'back' } }], t('Справа знов у воді', 'Back in the water'))
      return
    }
    this.putOn(id, { day, sure: true })
    const bar = this.ui.bar
    // Не влазить: вибір лежить на аркуші, тож вікно поступається йому одразу розгорнутим.
    if (bar?.k === 'over') { this.over(null); this.bar({ ...bar, open: true }); return }
    this.set({ place, sec, boat, bar: null, sel: null })
  }

  private toDay(): void { if (this.ui.place !== 'day') Object.assign(this.ui, { place: 'day', sec: null }) }
  private landed(id: Id): void { this.ring({ t: 'landed', id }) }

  /** Відповідь на «скільки забере?»: число, проміжок або null, «не знаю». */
  measureCard(id: Id, size: Min | Rough | null): void {
    const bar = this.ui.bar, was = this.card(id)
    if (bar?.k !== 'size' || !was) return
    this.asked.add(id)
    const say = estimated(size), min = say.estimateMin
    if (min !== null || was.estimateMin !== null) this.act([{ table: 'cards', id, set: { ...say, touchedAt: this.now().at, touchedDay: this.view.day } }])
    if (bar.then === 'pace') { const c = this.card(id)!; if (min !== null && c.due) this.setPace(id, { min: null, days: c.pace?.days ?? null }); this.bar({ k: 'pace', id }); return }
    this.putOn(id, { at: bar.at, day: bar.day, sure: true })
    const card = this.card(id)!
    if (min === null || this.ui.bar?.k === 'over' || this.ui.bar?.k === 'say') return
    if (forecastOf(this.view, card).min > min) this.bar({ k: 'measure', id, move: opponent(this.view, { at: 'estimated', cardId: id }) })
  }

  /** «Рівно стільки й стоп»: число стає межею часу, а не оцінкою. */
  box(id: Id): void {
    this.act([{ table: 'cards', id, set: { timebox: true } }])
    const bar = this.ui.bar
    if (bar?.k === 'over') { this.putOn(id, { at: bar.at, day: bar.day, sure: true }); return }
    this.bar(null)
  }

  choose(o: Option): void {
    const bar = this.ui.bar
    if (!bar || (bar.k !== 'over' && bar.k !== 'shut')) return
    const { id } = bar, day = bar.k === 'over' ? bar.day : this.view.day, at = bar.k === 'over' ? bar.at : null
    const view = this.view
    switch (o.kind) {
      case 'swap': {
        const off = o.cardIds.map(i => { const x = this.card(i)?.title ?? ''; return t(`«${x}»`, `“${x}”`) }).join(t(' і ', ' and '))
        this.act(swap(view, id, o.cardIds, day), t(`${off} знов у воді`, `${off} back in the water`))
        this.bar(null); this.landed(id)
        return
      }
      case 'bite': this.putOn(id, { portionMin: o.portionMin, day, at }); return
      case 'cut': this.bar({ k: 'cut', id, place: true }); return
      case 'pace': {
        const c = setPace(view, id, firstPace(this.card(id)!))
        const next = look(apply(view.world, c), view.now), r = place(next, id, { day })
        this.act([...c, ...(r.ok ? r.changes : [])], t(`${cap(onDay(day, view.day))} ${dur(o.portionMin)}, решта по днях`, `${dur(o.portionMin)} ${onDay(day, view.day)}, the rest over the coming days`))
        this.bar({ k: 'pace', id })
        if (r.ok) this.landed(id)
        return
      }
      case 'more': {
        const c = sayMore(view, o, day)
        this.act(c, o.upTo !== undefined ? this.till(o.upTo) : t(`${cap(onDay(day, view.day))} на справи близько ${dur(o.freeMin)}`, `${cap(onDay(day, view.day))}: about ${dur(o.freeMin)} for tasks`))
        if (bar.k === 'shut') this.startCard(id)
        else this.putOn(id, { day, at, sure: true })
        return
      }
      case 'push': this.putOn(id, { push: true, day, at, sure: true }); return
      case 'later': this.putOn(id, { day: o.day, sure: true, ...(o.portionMin && { portionMin: o.portionMin }) }); return
      case 'borrow': this.bar({ k: 'borrow', id, day, at, payDays: o.payDays, start: bar.k === 'shut' }); return
      case 'fire': this.startCard(id, true)
    }
  }

  borrowDay(pay: Day): void {
    const bar = this.ui.bar
    if (bar?.k !== 'borrow') return
    this.act(borrow(this.view, null, pay, bar.day), t('День позичено у відпочинку', 'Day borrowed from your rest'))
    if (!bar.id) this.bar(null)
    else if (bar.start) this.startCard(bar.id)
    // День уже позичено саме під це, тож другого «усе одно взяти» не питаємо.
    else this.putOn(bar.id, { day: bar.day, at: bar.at, sure: true, push: true })
  }

  /** Зняти з дня. Інша справа на її місце лише пропонується. */
  toWater(id: Id): void {
    const day = this.target, view = this.view
    if (day !== view.day) { this.act([{ table: 'placements', id: placementId(id, day), set: { offAt: view.now.at, offWhy: 'back' } }], t('Справа знов у воді', 'Back in the water')); this.bar(null); return }
    const r = another(view, id)
    this.act(r.changes, t('Справа знов у воді', 'Back in the water'))
    if (r.ask) { this.bar({ k: 'ask', id }); return }
    this.bar(null)
    if (r.next && !dayRec(view.world, view.day).closedAt) {
      const next = r.next, c = this.card(next.cardId)!
      this.slip(t(`У воді. Замість неї ляже «${c.title}»`, `Back in the water. “${c.title}” fits in its place`), true, { label: t('Покласти', 'Add it'), run: () => { this.act(accept(this.view, [next]), t(`Покладено «${c.title}»`, `Added “${c.title}”`)); this.landed(next.cardId) } })
    }
  }

  acceptPicks(picks: Pick[], day: Day = this.view.day): void {
    this.act(accept(this.view, picks, day), picks.length > 1 ? t('Аркуш складено', 'Sheet is set') : t('Покладено', 'Added'))
    this.bar(null)
    picks.forEach((p, i) => setTimeout(() => this.landed(p.cardId), i * 70))
  }

  putMany(ids: Id[]): void {
    const r = placeMany(this.view, ids, this.target)
    this.act(r.changes, r.rest.length ? t(`Лягло ${r.placed.length} з ${ids.length}, решта у воді`, `${r.placed.length} of ${ids.length} fit, the rest are in the water`) : t('Покладено', 'Added'))
    r.placed.forEach((id, i) => setTimeout(() => this.landed(id), i * 70))
  }

  reorder(id: Id, index: number): void {
    const view = this.view, day = this.target, p = view.world.placements[placementId(id, day)]
    if (!p) return
    const at = atFor(rowsOf(view, dayState(view, day)), id, index, view.now.at)
    if (at !== p.at) this.act([{ table: 'placements', id: p.id, set: { at } }])
    this.landed(id)
    this.emit()
  }
  nudge(id: Id, by: -1 | 1): void {
    const rows = rowsOf(this.view, dayState(this.view, this.target)), i = rows.findIndex(r => r.cardId === id)
    if (i >= 0 && rows[i + by]) this.reorder(id, i + by)
  }

  /* ---------- робота ---------- */

  /** first: що записати перед стартом. «Повернути» тоді забирає обидві дії разом. */
  startCard(id: Id, fire = false, first?: { changes: Change[]; label: string }): void {
    const r = start(first ? look(apply(this.view.world, first.changes), this.view.now) : this.view, id, newId, { fire })
    if (!r.ok) { if (first) this.act(first.changes, first.label); this.toDay(); this.ring({ t: 'refused', id }); this.bar(r.why === 'gone' ? null : { k: 'shut', id, options: r.options }); return }
    this.act([...(first?.changes ?? []), ...r.changes], first?.label)
    const key = `wip:${this.view.day}`
    const wip = r.wip && !local.get(key) ? r.wip : null
    if (wip) local.set(key, '1')
    this.set({ over: null, bar: null, sel: null, small: false, place: 'day', day: null, wip })
    sound.play('lamp')
    this.tick()
  }
  stopTimer(): void {
    const id = running(this.view.world)?.cardId
    this.act(stop(this.view)); this.set({ small: false })
    if (id) this.askRest(id)
  }

  /* ---------- не на один день ---------- */

  /** Міра вийшла, а справа ні: спитати, скільки ще. Один раз на день, і не відповісти теж можна. */
  private askRest(id: Id): boolean {
    const view = this.view, card = view.world.cards[id], key = `rest:${view.day}:${id}`
    if (!card || this.ui.lesson || this.ui.over || !askLeft(view, card) || local.get(key)) return false
    local.set(key, '1')
    this.bar({ k: 'left', id, today: view.world.placements[placementId(id, view.day)]?.offAt === null && !this.isPart(id) })
    return true
  }
  /** Сьогоднішній шматок справи лежить на аркуші: тоді закривають його, а не всю справу. */
  isPart(id: Id): boolean {
    const p = this.view.world.placements[placementId(id, this.view.day)]
    return p?.offAt === null && p.portionMin !== null && this.card(id)?.state !== 'done'
  }
  /** Головна відповідь картки на аркуші: шматок закриває шматок, ціла справа закривається вся. */
  closeRow(id: Id): void {
    if (!this.isPart(id)) { this.finishCard(id); return }
    if (!metToday(this.view, this.card(id)!)) this.enough(id); else this.bar({ k: 'part', id })
  }
  /** «Решту потім»: справа триває, а сьогоднішнє зроблено. */
  enough(id: Id, ask = true): void {
    const c = enough(this.view, id, newId)
    if (!c.length) { this.bar(null); return }
    this.act(c, t('Решта почекає', 'The rest can wait'))
    this.set({ over: null, small: false })
    sound.play('nail', { step: 1 })
    if (!ask || !this.askRest(id)) this.bar({ k: 'part', id })
    this.set({ sel: null })
  }
  /** «Не за планом»: що ще лишилось і куди це. Таймер іде далі, доки людина не скаже «решту потім». */
  notWhole(id: Id): void {
    const back = !this.ui.small && running(this.view.world)?.cardId === id
    this.set({ over: null, small: true })
    this.bar({ k: 'left', id, today: true, ...(back && { back }) })
  }
  /** Нічого не міняти: хто прийшов від таймера, до нього й вертається. */
  offBack(): void {
    const bar = this.ui.bar, back = bar?.k === 'left' && bar.back
    this.bar(null)
    if (back) this.set({ small: false })
  }
  offPlan(id: Id, say: { steps: readonly NewStep[]; rest: Min }, then: OffThen): void {
    const r = offPlan(this.view, id, say, then, newId)
    if (!r) { this.bar(null); return }
    const n = say.steps.length, live = running(this.view.world)?.cardId === id, more = n ? `, ${count(n, ['новий крок', 'нові кроки', 'нових кроків'], ['new step', 'new steps'])}` : ''
    const day = r.rest && !this.card(id)!.pace ? onDay(r.rest.day, this.view.day) : null
    const label = day ? r.rest!.whole ? t(`Решта ${day}${more}`, `The rest ${day}${more}`) : t(`${cap(day)} ще шматок${more}`, `Another piece ${day}${more}`) : t(`Записано: ще ${dur(say.rest)}${more}`, `Saved: ${dur(say.rest)} to go${more}`)
    if (then === 'go' && !live) { this.startCard(id, false, { changes: r.changes, label }); return }
    this.act(r.changes, label)
    if (then === 'go') { this.bar(null); this.set({ small: false }); return }
    if (then === 'note') { this.bar({ k: 'card', id }); return }
    this.set({ over: null, small: false })
    sound.play('nail', { step: 1 })
    this.bar({ k: 'part', id }); this.set({ sel: null })
  }
  /** Решту на найближчий день, де для неї є місце. */
  putRest(id: Id): void {
    const r = restTo(this.view, id)
    if (!r) { this.bar(null); return }
    const day = onDay(r.rest.day, this.view.day)
    this.act(r.changes, r.rest.whole ? t(`Решта ${day}`, `The rest ${day}`) : t(`${cap(day)} ще шматок`, `Another piece ${day}`))
    this.bar({ k: 'part', id }); this.set({ sel: null })
  }
  /** Робити потроху. Без pace: з того, що про справу вже відомо. */
  pace(id: Id): void {
    const card = this.card(id)
    if (!card) return
    if (!card.pace) this.setPace(id, firstPace(card))
    this.bar({ k: 'pace', id })
  }
  setPace(id: Id, pace: Pace | null): void {
    const view = this.view, c = setPace(view, id, pace), now = apply(view.world, c).cards[id]?.pace
    this.act(c, now ? cap(paceWords(now)) : t('Знову ціла справа', 'One whole task again'))
  }
  setRepeat(id: Id, repeat: Repeat | null): void {
    const card = this.card(id)!, due = repeat && !card.at ? firstTurn(repeat, this.view.day) : null
    this.edit(id, { repeat, ...(due ? { due } : repeat?.times && card.repeat && !card.repeat.times ? { due: null } : {}) })
  }
  /** Далі справа йде сама. Таймер спиняється, а за min хвилин програма покличе. */
  comeBack(id: Id, min: Min): void {
    const view = this.view, c = comeBack(view, id, min), bell = apply(view.world, c).cards[id]?.bell, when = bell ? eventWhen(bell, clockOf(view.now.at, view.now.zone).day) : ''
    this.act(c, t(`Покличу ${when}`, `I'll call you ${when}`))
    this.set({ over: null, small: false })
    this.bar(null)
  }

  /** «Уже зроблено»: подія триває стільки, скільки триває, про решту питаємо, усе чи частину. */
  already(id: Id, part?: true): void { if (this.card(id)?.at) this.finishCard(id); else this.bar({ k: 'did', id, ...(part && { part }) }) }
  /** Справа, якої ще ніхто не записав: якою вона стане. У сховище вона потрапить разом із відповіддю, скільки зроблено. */
  draft(title: string): { id: Id; changes: Change[]; view: View } {
    const view = this.view, id = newId(), changes = [newCard(view.world, view.now, id, title)]
    return { id, changes, view: look(apply(view.world, changes), view.now) }
  }
  /** Записати зроблене поза планом. first: сама справа, якщо її досі не було. Одне «Повернути» забирає все разом. */
  did(id: Id, say: DidSay, first: Change[] = []): void {
    const view = first.length ? look(apply(this.view.world, first), this.view.now) : this.view, r = did(view, id, say, newId)
    if (!r) { this.shutExtra(); return }
    if (r.finished) this.nailed(id, r.finished, view, first)
    else {
      this.act([...first, ...r.changes], t(`Записано ${dur(say.min)}, лишилось ${dur(say.rest!)}`, `Saved ${dur(say.min)}, ${dur(say.rest!)} left`))
      this.set({ over: null, small: false })
      sound.play('nail', { step: 1 })
      this.bar({ k: 'part', id }); this.set({ sel: null })
    }
    this.dusk()
  }
  shutExtra(): void { this.set({ bar: null, sel: null, over: null }); this.dusk() }
  /** День уже закрито: після слова про зроблене знову вечір, а не порожній аркуш. */
  private dusk(): void { if (dayRec(this.view.world, this.view.day).closedAt !== null) this.set({ over: { k: 'evening' }, bar: null, sel: null }) }

  finishCard(id: Id, how: { said?: Said; min?: Min } = {}): void {
    const view = this.view, r = finish(view, id, how)
    if (r) this.nailed(id, r, view)
  }
  private nailed(id: Id, r: Finished, view: View, first: Change[] = []): void {
    const before = view.world, title = view.world.cards[id]!.title
    const goal = goalOf(view.world, view.world.cards[id]!)
    // Дошка летить у свій човен, тож він має бути на стапелі раніше за неї.
    if (goal?.kind === 'goal' && goal.state === 'active') this.set({ boat: goal.id })
    this.ring({ t: 'nailed', id, goal: goal !== null })
    this.act([...first, ...r.changes], t('Зроблено', 'Done'))
    this.set({ over: null, small: false })
    this.bar({ k: 'done', id, result: r, before, at: view.now.at, asked: r.actualMin !== null })
    this.set({ sel: null })
    this.say(t(`Зроблено: ${title}`, `Done: ${title}`))
  }

  /** Скільки вийшло насправді, відносно міри, яку видно. */
  sayActual(how: { said?: Said; min?: Min }): void {
    const bar = this.ui.bar
    if (bar?.k !== 'done') return
    const view = look(bar.before, { at: bar.at, zone: zone() })
    const r = finish(view, bar.id, how)
    if (!r) return
    this.act(r.changes)
    const last = this.undos[this.undos.length - 1]
    if (last && last.before === bar.before) last.changes = r.changes
    this.bar({ ...bar, result: r, asked: true })
    this.set({ sel: null })
  }

  fixTime(sessionId: Id, min: Min, done: boolean): void {
    const s = this.view.world.sessions[sessionId]
    this.act(fixSession(this.view, sessionId, min))
    this.set({ over: null })
    if (done && s) this.finishCard(s.cardId)
    const next = forgotten(this.view)[0]
    if (next) this.set({ over: { k: 'forgot', id: next.id } })
  }

  openAgain(id: Id): void { this.act(reopen(this.view, id), t('Справа знов відкрита', 'Task reopened')); this.bar(null) }

  /* ---------- розпиляти, відпустити, чекати ---------- */

  cutCard(id: Id, parts: { title: string; min?: Min | null }[], put: boolean): void {
    const view = this.view, day = this.target
    const old = view.world.placements[placementId(id, day)], had = old?.offAt === null
    const r = cut(view, id, parts, newId)
    if (!r) return
    const changes = r.changes.map(c => (c.table === 'placements' && c.id !== old?.id && had && old ? { ...c, set: { ...c.set, at: old.at } } as Change : c))
    if (r.partIds.length) this.ring({ t: 'sawn', id, into: r.partIds })
    this.act(changes, r.as === 'checks' ? t('Кроки записано в картку', 'Steps saved on the card') : r.as === 'direction' ? t('Справа стала новим відсіком', 'The task became a new section') : t('Розпиляно', 'Cut up'))
    this.bar(null)
    const first = r.partIds[0] ?? (r.as === 'checks' ? id : null)
    if (put && !had && first) this.putOn(first, { sure: true })
  }

  letGo(id: Id): void { this.ring({ t: 'gone', id }); this.act(letGo(this.view, id), t('Відпущено', 'Let go')); this.bar(null) }
  restore(id: Id): void { this.act(restore(this.view, id), t('Справа знов у воді', 'Back in the water')); this.bar(null) }
  wait(id: Id, until: Day): void { this.act(waitFor(this.view, id, until), t(`Чекає ${toDay(until, this.view.day)}`, `Waiting ${untilDay(until, this.view.day)}`)); this.bar(null) }
  rest(id: Id, until: Day): void { this.act(sleep(this.view, id, until), t('Справа спить', 'Task is asleep')); this.bar(null) }

  stuck(id: Id, why: StuckWhy): void {
    const r = stuckBecause(this.view, id, why)
    this.act(r.changes, r.next === 'release' ? t('Відпущено', 'Let go') : undefined)
    this.set({ over: null })
    if (r.next === 'cut') this.bar({ k: 'cut', id, place: true })
    else if (r.next === 'firstStep') this.bar({ k: 'first', id, place: true })
    else if (r.next === 'wait') this.bar({ k: 'when', id, ask: 'wait' })
    else if (r.next === 'bite') this.putOn(id, { portionMin: 10, sure: true })
  }
  /** «Не зараз» у розборі: сьогодні більше не питати. */
  notStuck(id: Id): void { this.act([{ table: 'cards', id, set: { stuckDay: this.view.day } }]); this.over(null) }

  /* ---------- день ---------- */

  tired(): void {
    const r = lowPower(this.view)
    this.act(r.changes, t('Решта повернулась у воду', 'The rest went back to the water'))
    this.over({ k: 'low', pick: r.picks[0] ?? r.bite })
  }
  strong(): void { this.act(powerBack(this.view)); this.over(null) }

  /** most: скільки справ лишити. День пішов не так: дві. Просто настав вечір: усе, що влізе. */
  broke(most?: number): void {
    const r = dayBroke(this.view, most)
    this.act(r.changes, r.back.length ? t('Лишилось те, що справді влізе', 'Kept what really fits') : t('Усе лишається на місці', 'Everything stays put'))
    this.bar(null)
    if (r.stillDue.length) this.bar({ k: 'risk', cardIds: r.stillDue })
  }

  /** Час на справи саме цього дня. null: хай знову рахує програма. */
  setFree(min: Min | null, day: Day): void {
    const on = cap(onDay(day, this.view.day))
    this.act(setToday(this.view, min, day), min === null ? t('Час знову рахує програма', 'The app counts the time again') : min ? t(`${on} на справи ${dur(min)}`, `${on}: ${dur(min)} for tasks`) : t(`${on} вихідний`, `${on} is a day off`))
  }
  /** Пари скасували або робота забрала більше: час на справи зсувається сам. */
  setOutside(min: Min, day: Day): void {
    const view = this.view, c = setOutside(view, min, day)
    if (!c.length) return
    this.act(c, t(`${cap(onDay(day, view.day))} на справи близько ${dur(freeToday(this.after(c), day))}`, `${cap(onDay(day, view.day))}: about ${dur(freeToday(this.after(c), day))} for tasks`))
  }
  private after(c: readonly Change[]): View { return look(apply(this.view.world, c), this.view.now) }

  private till(min: Min): string { return t(`Сьогодні рахую до ${hhmm(min)}`, `Counting until ${hhmm(min)} tonight`) }
  /** «Ще не лягаю»: до котрої сьогодні рахувати. null: хай знову рахує програма. */
  stayUp(min: Min | null): void {
    this.act(setUpTo(this.view, min), min === null ? t('Вечір знову рахує програма', 'The app works out the evening again') : this.till(min))
    this.bar(null)
  }
  /** Ніч минула без сну або сон уже був: наступний день починається тепер. */
  startDay(): void {
    this.act(startDay(this.view))
    this.tick()
  }

  endDay(): void {
    const { changes } = closeDay(this.view)
    this.act(changes)
    sound.play('dusk')
    this.set({ over: { k: 'evening' }, bar: null, sel: null, slip: null, small: false, day: null, place: 'day' })
  }
  /** Розгорнути аркуш знову: те, що зняв вечір, повертається. */
  reopenDay(): void {
    const view = this.view, rec = dayRec(view.world, view.day)
    if (rec.closedAt === null) { this.over(null); return }
    const back = (view.byDay.get(view.day) ?? []).filter(p => p.offAt === rec.closedAt && isLive(view.world, view.world.cards[p.cardId]!, view.day)).map((p): Change => ({ table: 'placements', id: p.id, set: { offAt: null, offWhy: null } }))
    this.act([{ table: 'days', id: view.day, set: { closedAt: null } }, ...back])
    this.over(null)
  }
  /** Перша справа наступного робочого дня. Завелика лягає шматком: сказане ввечері має справді чекати зранку. */
  tomorrowFirst(id: Id, step: string, day: Day): void {
    const set: Change[] = step ? [{ table: 'cards', id, set: { firstStep: step } }] : []
    let r = place(this.view, id, { day })
    const bite = r.ok ? null : r.options.find(o => o.kind === 'bite')
    if (bite?.kind === 'bite') r = place(this.view, id, { day, portionMin: bite.portionMin })
    this.act([...set, ...(r.ok ? r.changes : [])])
    this.emit()
  }

  /* ---------- опонент ---------- */

  speak(move: Move | null): void {
    if (!move || this.ui.over || this.ui.bar?.k === 'haze') return
    this.db.apply(said(this.view, move))
    this.seen = null
    this.bar({ k: 'say', move })
    this.set({ sel: null })
  }
  /** Показати справи, що не вміщаються до строку. */
  showRisk(move: Move): void {
    const all = deadlines(this.view, 28), hit = all.find(r => r.due === move.facts.due) ?? all[0]
    this.set({ place: 'day' })
    this.bar(hit ? { k: 'risk', cardIds: hit.cardIds } : null)
  }
  /** Одна дошка в голий відсік, на завтра. */
  oneFrom(directionId: Id): void {
    const c = liveCards(this.view).filter(x => x.directionId === directionId).sort((a, b) => scoreOf(this.view, b).score - scoreOf(this.view, a).score || leftOf(this.view, a) - leftOf(this.view, b))[0]
    if (c) this.putOn(c.id, { day: addDays(this.view.day, 1), sure: true })
  }
  answer(move: Move, yes: boolean): void {
    if (!move.reply) this.db.apply([{ table: 'says', id: `${this.view.day}:${move.kind}:${move.subject ?? ''}`, set: { answer: yes ? 'yes' : 'no' } }])
    this.seen = null
    this.bar(null)
  }

  /* ---------- цілі ---------- */

  /** asleep: яку ціль приспати, щоб звільнити місце новій. Одна дія, тож і «Повернути» вертає обидві. */
  saveGoal(id: Id | null, set: Partial<Goal>, dirs: { id: Id | null; title: string }[], asleep: Id | null = null): Id {
    const now = this.now(), gid = id ?? newId(), changes: Change[] = asleep ? sleepGoal(this.view, asleep) : []
    if (!id) changes.push(newGoal(now, gid, set.title ?? '', { ...set, order: String(now.at) }))
    else changes.push({ table: 'goals', id: gid, set })
    const world = this.db.world(), kept = dirs.filter(d => d.title.trim()).map(d => ({ ...d, id: d.id ?? newId(), fresh: !d.id }))
    kept.forEach((d, i) => {
      const order = `a${String(i).padStart(2, '0')}`, title = d.title.trim()
      changes.push(d.fresh ? newDirection(now, d.id, gid, title, { order }) : { table: 'directions', id: d.id, set: { title, order } })
    })
    // Відсік прибрали, а справи з нього лишаються в човні, і зроблені дошки теж: переходять до сусіднього.
    for (const d of Object.values(world.directions).filter(d => d.goalId === gid && !kept.some(x => x.id === d.id))) {
      const i = dirs.findIndex(x => x.id === d.id), near = kept.findLast(x => dirs.findIndex(y => y.id === x.id) < i && !x.fresh) ?? kept[0]
      if (d.state !== 'done') changes.push({ table: 'directions', id: d.id, set: { state: 'done' } })
      if (near) for (const c of Object.values(world.cards)) if (c.directionId === d.id && c.state !== 'released' && c.state !== 'split') changes.push({ table: 'cards', id: c.id, set: { directionId: near.id } })
    }
    this.act(changes, id ? t('Ціль змінено', 'Goal updated') : t('Кіль закладено', 'Keel laid'))
    this.set({ boat: gid, sec: null })
    return gid
  }
  /** Приспати. Коли в цілі є подія чи строк, спершу показуємо, що не засне. Решта засинає одразу: повернути можна одним дотиком. */
  nap(id: Id): void {
    if (awakeIn(this.view, id).length) this.over({ k: 'nap', id })
    else this.sleepGoal(id)
  }
  sleepGoal(id: Id): void {
    this.act(sleepGoal(this.view, id), t('Спить. Розбудити можна в Гавані', 'Asleep. You can wake it in the Harbor'), { over: null, boat: id })
    // Далі видно сусідній човен, а як не спить уже жоден, то Гавань.
    this.set({ over: null, bar: null, boat: null, sec: null, sel: null })
  }
  /** Розбудити. Активних може бути три, тож замість четвертої засинає та, яку вибрали. */
  wakeGoal(id: Id, instead: Id | null = null): void {
    const slept = this.view.world.goals[id]?.state === 'asleep'
    this.act([...(instead ? sleepGoal(this.view, instead) : []), { table: 'goals', id, set: { state: 'active' } }], slept ? t('Ціль прокинулась', 'Goal is awake') : t('Ціль знов у роботі', 'The goal is open again'), { over: null, boat: 'harbour' })
    this.set({ over: null, bar: null, boat: id, sec: null })
  }
  letGoalGo(id: Id): void {
    this.act(releaseGoal(this.view, id), t('Відпущено. Ціль лишилась у Гавані', 'Let go. The goal stays in the Harbor'), { over: null, boat: id })
    this.set({ over: null, bar: null, boat: null, sec: null })
  }
  /** Спустити на воду. Коли в човні ще є незроблене, спершу питаємо, що з ним. */
  launch(id: Id): void {
    if (aboard(this.view, id).rest.length) this.over({ k: 'aboard', id })
    else this.launchWith(id)
  }
  /** keep: незроблене, що лишається у воді саме. Решту відпускаємо. */
  launchWith(id: Id, keep: ReadonlySet<Id> = new Set()): void {
    this.act(launchGoal(this.view, id, keep), t('Човен на воді', 'The boat is afloat'), { over: null, boat: id })
    this.set({ over: { k: 'launch', id }, bar: null, sel: null, boat: id, sec: null, slip: null })
    sound.play('sail')
  }
  /** «Ще не завершено» просто на спуску: вертається все, разом зі справами, які з човна забрали. */
  unlaunch(id: Id): void {
    if (this.undos.at(-1)?.changes.some(c => c.table === 'goals' && c.id === id && c.set.state === 'done')) this.undoLast()
    else this.wakeGoal(id)
  }
}

/** Людина тут уперше: жодної справи, жодної цілі, часу ще не сказано. */
const isBare = (w: World): boolean => !Object.keys(w.cards).length && !Object.keys(w.goals).length && w.me.free === null

/** Дрібне, що належить пристрою, а не людині: тема, звук, що вже показано. */
export const local = {
  get(k: string): string | null { try { return localStorage.getItem(`plavnyk:${k}`) } catch { return null } },
  set(k: string, v: string | null): void { try { if (v === null) localStorage.removeItem(`plavnyk:${k}`); else localStorage.setItem(`plavnyk:${k}`, v) } catch { /* приватне вікно */ } },
}

/** Які запитання вже показано тут і скільки разів: «ключ» → [останній день, скільки днів]. */
const askLog = (): Record<string, [Day, number]> => { try { return JSON.parse(local.get('asks') ?? '{}') as Record<string, [Day, number]> } catch { return {} } }
const shown = (key: string, day: Day): boolean => askLog()[key]?.[0] === day
/** Записати показ. Повертає, скільки різних днів це запитання вже показували. */
function seenAsk(key: string, day: Day): number {
  const log = askLog(), old = log[key], n = old ? old[1] + Number(old[0] !== day) : 1
  delete log[key]
  local.set('asks', JSON.stringify(Object.fromEntries([...Object.entries(log).slice(-30), [key, [day, n]]])))
  return n
}

/** Пройдені розділи навчання: належать пристрою, як тема. */
export const passed = (): string[] => (local.get('learned') ?? '').split(' ').filter(Boolean)
const learned = (id: string): void => local.set('learned', [...new Set([...passed(), id])].join(' '))

export const app = new App()
export const useApp = (): Snap => useSyncExternalStore(app.subscribe, app.snapshot)

/* ---------- невеликі відповіді для екранів ---------- */

export const isToday = (s: Snap): boolean => !s.ui.day || s.ui.day === s.view.day
export const shownDay = (s: Snap): Day => s.ui.day ?? s.view.day

/** Де зараз справа: думка у воді, план на аркуші, зроблене на верфі. */
export function placeOf(view: View, card: Card): 'idea' | 'plan' | 'done' {
  if (card.state === 'done') return 'done'
  return view.world.placements[placementId(card.id, view.day)]?.offAt === null ? 'plan' : 'idea'
}

/** Думки, яких людина ще не розбирала: ні цілі, ні оцінки, і до них не торкались. */
export const rawThoughts = (view: View): Card[] => Object.values(view.world.cards)
  .filter(c => c.state === 'open' && c.directionId === null && c.estimateMin === null && c.touchedAt <= c.createdAt && !c.parentId && !c.pace && !c.repeat && !c.at)
  .sort((a, b) => b.createdAt - a.createdAt)

/** Власна дата справи словами: подія, строк або нагадування. Порожньо: такої попереду немає. */
function dateWords(view: View, c: Card): string {
  const at = c.at && (c.repeat || eventEnd(view.world, c.at) >= view.day) ? c.at : null, bell = c.bell && c.bell.day >= view.day ? c.bell : null
  if (at) return [eventWhen(at, view.day), c.repeat ? repeatWords(c.repeat) : ''].filter(Boolean).join(', ')
  if (c.due && c.due >= view.day && !c.repeat) return lower(tillDay(c.due, view.day))
  return bell ? t(`нагадати ${eventWhen(bell, view.day)}`, `remind ${eventWhen(bell, view.day)}`) : ''
}
export interface Dated { key: Id; name: string; when: string }
const dated = (view: View, c: Card): Dated => ({ key: c.id, name: c.title, when: dateWords(view, c) })
/** Що не засне разом із ціллю, словами: назва й коли. Строк самої цілі останній. */
export function awakeIn(view: View, id: Id): Dated[] {
  const goal = view.world.goals[id], out = staysAwake(view, id).map(c => dated(view, c))
  if (goal?.due && goal.due >= view.day) out.push({ key: id, name: t('Строк самої цілі', 'The goal\'s own deadline'), when: lower(tillDay(goal.due, view.day)) })
  return out
}
/** Що ще в човні перед спуском: події, які нагадають про себе й далі, і незроблене з назвою відсіку. */
export function aboardIn(view: View, id: Id): { ahead: Dated[]; rest: Dated[] } {
  const { ahead, rest } = aboard(view, id), part = (c: Card) => { const d = view.world.directions[c.directionId!]; return d ? named(d).title : '' }
  return { ahead: ahead.map(c => dated(view, c)), rest: rest.map(c => ({ ...dated(view, c), when: [part(c), dateWords(view, c) || (c.repeat ? repeatWords(c.repeat) : '')].filter(Boolean).join(', ') })) }
}

/** Скільки вільних справ (без цілі) зроблено цього дня: їхні дошки складаються біля вечірнього дому. */
export const pileOf = (view: View, day: Day): number => Object.values(view.world.cards).filter(c => c.state === 'done' && c.doneDay === day && !goalOf(view.world, c)).length

export const goalsOf = (world: World, state: Goal['state'] = 'active'): Goal[] => Object.values(world.goals).filter(g => g.state === state).map(named)
  .sort((a, b) => Number(a.kind === 'base') - Number(b.kind === 'base') || (a.order < b.order ? -1 : a.order > b.order ? 1 : a.createdAt - b.createdAt))
/** Відпущені цілі, щойно створена перша. «Повернути» після закладання кіля теж лишає запис відпущеним, та відсіків у ньому вже немає: такої цілі не було. */
export const releasedOf = (world: World): Goal[] => goalsOf(world, 'released').filter(g => { const l = Object.values(world.directions).filter(d => d.goalId === g.id); return !l.length || l.some(d => d.state !== 'done') }).reverse()
export const dirsOf = (world: World, goalId: Id): Direction[] => Object.values(world.directions).filter(d => d.goalId === goalId && d.state !== 'done').map(named)
  .sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : a.createdAt - b.createdAt))

export { HOME, HOUSE, named }
/** Опора «Дім» готова з першого дня, щоб побут не з'їдав місця цілей. */
export function homeGoal(view: View): Change[] {
  if (view.world.goals[HOME]) return []
  const now = view.now
  const [home, ...rooms] = HOME_NAMES.map(([id, uk, en]) => [id, t(uk, en)] as const)
  return [newGoal(now, home![0], home![1], { kind: 'base', order: 'z' }), ...rooms.map(([id, title], i) => newDirection(now, id, HOME, title, { order: `a0${i}` }))]
}
const CHORE = /(^|[^а-яґєії])(пра(ти|ння|льн)|випра|попра|посуд|прибра|прибир|смітт|пилосос|пропилосос|підлог|полити|вазон|зварити|приготувати (їсти|вечер|обід|снідан)|їжу|продукт|магазин|закуп|помити (вікн|посуд|плит|ванн|підлог)|білизн|попрасува|прасува|рахунок за|комунал|показник)/i
const CHORE_EN = /\b(laundry|dishes|groceries|grocery|vacuum|hoover|mop|dust|tidy|trash|garbage|rubbish|bins|compost|iron(ing)?|(wash|clean|scrub)(ing)? (up |out )?(the |my )?(\w+ )?(kitchen|bath(room)?|room|house|flat|apartment|windows?|floors?|oven|fridge|toilet|sink|stove|dishes|clothes|sheets|bedding|car)|(cook|make|prep(are)?) (the |some )?(\w+ )?(food|dinner|lunch|breakfast|soup)|(buy|get) (some )?(food|milk|bread)|water (the |my )?plants|utilit(y|ies)|electricity bill|meter reading)/i
/** Схоже на побут: тоді «Дім» пропонується першим, але вирішує людина. */
export const looksHome = (world: World, title: string): boolean => world.goals[HOME]?.state === 'active' && world.directions[HOUSE]?.state === 'active' && (CHORE.test(title) || CHORE_EN.test(title))

/** Чи пора запропонувати огляд: минулий тиждень був живий, а огляду ще не робили. */
export function reviewWeek(view: View): Day | null {
  const last = addDays(weekOf(view.day), -7)
  return !view.world.weeks[last]?.reviewed && weekState(view, last).activeDays >= 2 ? last : null
}

export { about, apply, capacityOf, dayState, endOf, forecastOf, goalOf, laterDay, leftOf, timer }
