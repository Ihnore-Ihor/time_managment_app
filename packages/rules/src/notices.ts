import { capacityOf, countedOn, homeOn, kindOf } from './capacity.ts'
import { clockOf, eventDay, instantAt, isEventOn, nextTurn } from './event.ts'
import { deadlines } from './goals.ts'
import { forecast } from './forecast.ts'
import { asks, isNews, weekStarts, type AskWhy } from './hazy.ts'
import { aimedEnd, eveningOf, lateHours, sleepsTill, tonightAt } from './night.ts'
import { addDays, dayAt, daysBetween, instantOf } from './time.ts'
import { restUntil, stop, timer } from './timer.ts'
import { isPaceDay, metToday, portionOf } from './pace.ts'
import { dayRec, goalAwake, goalOf, isHome, isLive, speaks } from './world.ts'
import { byDate, turnFrom } from './turns.ts'
import { returnsOf, running, type View } from './view.ts'
import { anchorOf, chained, dueBehind } from './when.ts'
import type { Card, Change, Clock, Day, Id, Min, Ms, NoticePrefs, World } from './types.ts'

/**
 * Що й коли сповіщати. Чисте рішення без екрана, мережі й годинника: його однаково рахують програма й сервер,
 * тож зроблене на одному пристрої не дзвонить на іншому. Звідки числа: research/notifications.md.
 *
 * Дзвонить лише те, що має годину або строк, і лише тоді, коли з цим ще можна щось зробити.
 * Справа без дня дзвонить, якщо людина сама сказала, що про неї пам'ятати (Card.when): щойно стала відома дата,
 * на яку вона чекала, а так одна на тиждень. Те саме запитання двічі не звучить. Прості справи без дня й «колись» мовчать.
 * Ціль спить, а її події, строки й власні нагадування дзвонять: заснути вони не можуть. Братися за роботу, давати частку чи
 * питати про дату така ціль не просить.
 * Прострочене, застрягле, порожній аркуш, «давно не заходив» не дзвонять ніколи: це видно в програмі.
 */

export const NOTICES: NoticePrefs = {
  event: true, morning: true, due: true, hazy: true, limit: true, bed: false, timer: false,
  leadMin: 15, morningMin: 540, quietFrom: 1260, quietTo: 480, perDay: 2,
}
export const noticePrefs = (world: World): NoticePrefs => ({ ...NOTICES, ...world.me.notices })
/** Те, що діє насправді: хто лягає за північ, у того тиша й ранок зсуваються самі. Години, вибрані людиною, не рухаємо. */
export const prefsNow = (view: View): NoticePrefs => ({ ...NOTICES, ...lateHours(view), ...view.world.me.notices })

const MIN = 60_000
const DAY_MIN = 1440
/** На одну справу зі строком віддаємо не весь день, а половину: у дня є й інше життя. */
const SHARE = 0.5
/** Далі цього строк ще не дзвонить, навіть великий: на це є огляд тижня. */
const DUE_WITHIN = 60
/** Власне нагадування ще має сенс, якщо пристрій був без мережі. */
const BELL_LASTS = 6 * 60
/** Ранковий список, що спізнився надовше, вже не ранковий. */
const MORNING_LASTS = 4 * 60
/** Щоденну частку нагадуємо лише тоді, коли строк уже видно. Далі це робить план дня в програмі. */
const PART_WITHIN = 14
/** За стільки хвилин до першого нагадування таймер на події означає, що вона, по суті, вже почалась. */
const SOON = 15
/** За скільки до сьогоднішнього кінця озиватись тому, хто хоче лягати раніше, і доки це ще має сенс. */
const BED_BEFORE = 30
const BED_LASTS = 60
/** Подія почалась, але її ще можна наздогнати. */
const EVENT_LASTS = 5

export type NoticeKind = 'event' | 'bell' | 'day' | 'limit' | 'bed' | 'timer'
/** event: подія; last, eve: строк сьогодні або до наступного робочого дня; start: час братися; part: сьогоднішня частка справи, яку роблять потроху до строку; back: повернулось із чекання; ask: справа без точного дня, одна. */
export type ItemWhy = 'event' | 'last' | 'eve' | 'start' | 'part' | 'back' | 'ask'
export interface NoticeItem {
  /** Щоб одне й те саме не звучало двічі. */
  key: string
  why: ItemWhy
  cardId: Id | null
  /** Строк цілі, а не окремої справи. */
  goalId: Id | null
  day: Day
  /** Лише для part: скільки припадає на сьогодні. */
  min?: Min
  /** Людина сама вибрала, за скільки днів про це сказати. */
  own?: true
  /** Лише для ask: про що саме питаємо й на що чекали. */
  ask?: { why: AskWhy; otherId: Id | null }
}
export interface Notice {
  /** Передбачуване ім'я: два пристрої й сервер назвуть те саме сповіщення однаково. */
  id: string
  kind: NoticeKind
  at: Ms
  /** Після цієї миті вже немає сенсу. */
  till: Ms
  cardId: Id | null
  /** Для ранкового списку; у нагадування, яке людина попросила за стільки-то днів, тут один рядок: про що воно. */
  items: NoticeItem[]
  /** Лише для limit і timer. */
  signal: 'shut' | 'forgot' | 'box' | 'hard' | null
}
export type Heard = (key: string) => boolean

/* ---------- події й власні нагадування ---------- */

const open = (view: View, c: Card) => (c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping') && speaks(view.world, c)
const stamp = (c: Clock) => `${c.day}T${String(Math.floor(c.min / 60)).padStart(2, '0')}${String(c.min % 60).padStart(2, '0')}`

/**
 * За скільки хвилин до виходу нагадати про подію, разом із цілими добами. «За день» звичного «за 15 хв» не замінює, а додається до нього:
 * хто просив сказати напередодні, про вихід теж має почути. Замінюють його лише інші хвилини, вибрані в самій справі.
 */
export function leadsOf(card: Card, prefs: NoticePrefs): Min[] {
  const usual = prefs.event ? [prefs.leadMin] : []
  if (!card.remind) return usual
  return card.remind.length && card.remind.every(m => m >= DAY_MIN) ? [...usual, ...card.remind] : card.remind
}
/** Цілі доби дзвонять не о тій самій годині, а разом із ранковим списком. */
const leads = (card: Card, prefs: NoticePrefs): Min[] => leadsOf(card, prefs).filter(m => m >= 0 && m < DAY_MIN)
const days = (card: Card): number[] => (card.remind ?? []).filter(m => m >= DAY_MIN).map(m => Math.round(m / DAY_MIN))

/** «За день», вибране для завтрашньої події ввечері: та мить минула ще до запису, і без звичайного нагадування не прозвучало б нічого. */
const tooLate = (view: View, c: Card, on: Day, prefs: NoticePrefs): boolean =>
  !!c.remind?.length && c.remind.every(m => m >= DAY_MIN && morningAt(view, addDays(on, -Math.round(m / DAY_MIN)), prefs) < c.createdAt)

function clocks(view: View, prefs: NoticePrefs): Notice[] {
  const out: Notice[] = []
  const live = running(view.world)
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (!c.at && !c.bell || !open(view, c)) continue
    const sits = live?.cardId === id // за цим уже сидять
    // Наступний раз теж тут: щоденна подія о пів на п'яту дзвонить раніше, ніж почнеться її день.
    for (const turn of [c.at, c.at && nextTurn(view.world, c, addDays(eventDay(view.world, c.at), 1))]) {
      if (!turn || turn.noHour) continue // години немає: скаже ранковий список того дня
      const start = instantAt(view.world, turn, view.now.zone)
      const go = start - turn.roadMin * MIN
      const ring = (lead: Min, at: Ms) => out.push({ id: `event:${id}:${stamp(turn)}:${lead}`, kind: 'event', at, till: start + EVENT_LASTS * MIN, cardId: id, items: [], signal: null })
      const all = (tooLate(view, c, eventDay(view.world, turn), prefs) ? [prefs.leadMin] : leads(c, prefs)).sort((a, b) => b - a)
      // Почали перед самою подією: вона вже йде. А хто сів готуватися до неї зранку, про вихід має почути.
      if (sits && live!.start >= go - ((all[0] ?? 0) + SOON) * MIN) continue
      const ahead = all.filter(lead => go - lead * MIN >= c.touchedAt)
      for (const lead of ahead) ring(lead, go - lead * MIN)
      // Записано, коли до події вже менше, ніж за скільки нагадують: одразу дзвонити безглуздо, а забути за десять хвилин легко.
      if (!ahead.length && all.length && go - c.touchedAt > 3 * MIN) ring(all[all.length - 1]!, go)
    }
    if (c.bell && !sits) {
      const at = instantAt(view.world, c.bell, view.now.zone)
      out.push({ id: `bell:${id}:${stamp(c.bell)}`, kind: 'bell', at, till: at + BELL_LASTS * MIN, cardId: id, items: [], signal: null })
    }
  }
  return out
}

/* ---------- раз на день ---------- */

const inQuiet = (p: NoticePrefs, min: Min) => (p.quietFrom <= p.quietTo ? min >= p.quietFrom && min < p.quietTo : min >= p.quietFrom || min < p.quietTo)

/** О котрій приходить ранковий список: не в тишу, не раніше, ніж мине 11 годин перепочинку, і не тоді, коли людина щойно лягла. */
function morningAt(view: View, day: Day, prefs: NoticePrefs): Ms {
  const min = inQuiet(prefs, prefs.morningMin) ? prefs.quietTo : prefs.morningMin
  const at = instantOf(day, min, view.now.zone, view.world.me.dayStartMin)
  return day === view.day ? Math.max(at, restUntil(view) ?? 0, view.world.me.notices.morningMin === undefined ? sleepsTill(view) : 0) : at
}

/** Останній робочий день перед строком: сказати у вихідний означало б послати працювати. */
function eveOf(view: View, due: Day): Day {
  for (let i = 1; i <= 14; i++) { const d = addDays(due, -i); if (kindOf(view, d) === 'work') return d }
  return addDays(due, -1)
}

/** Справа вже має свій день до строку: людина все вирішила, нагадувати нема про що. */
const planned = (view: View, card: Card, due: Day) => (view.byCard.get(card.id) ?? []).some(p => p.offAt === null && p.day >= view.day && p.day <= due && (p.day > view.day || p.portionMin === null))

/** За це вже взялись: «час братися» було б докором. */
function begun(view: View, cardIds: readonly Id[], goalId: Id | null): boolean {
  if (cardIds.some(id => (view.spent.get(id) ?? 0) > 0)) return true
  if (!goalId) return false
  return Object.values(view.world.sessions).some(s => daysBetween(s.day, view.day) <= 3 && goalOf(view.world, view.world.cards[s.cardId] ?? ({ directionId: null } as Card))?.id === goalId)
}

export function morningItems(view: View, prefs: NoticePrefs = prefsNow(view), heard: Heard = () => false): NoticeItem[] {
  const { world, day } = view
  const kind = kindOf(view, day)
  const low = dayRec(world, day).low
  const out: NoticeItem[] = []
  // Минулий раз «першого числа» забули відмітити: наступний однаково настане, і нагадати про нього треба вчасно.
  const cards = Object.values(world.cards).filter(c => open(view, c)).map(c => (c.repeat && !c.at && c.due && c.due < day && byDate(c.repeat) ? { ...c, due: turnFrom(c.repeat, c.due, day) } : c))
  const add = (why: ItemWhy, key: string, when: Day, cardId: Id | null, own = false) => out.push({ key, why, cardId, goalId: null, day: when, ...(own && { own }) })
  const item = (why: ItemWhy, due: Day, cardId: Id | null, goalId: Id | null = null): NoticeItem => ({ key: `${why}:${goalId ?? cardId}:${due}`, why, cardId, goalId, day: due })

  // Події. Завтрашня входить лише тоді, коли завтрашній список до неї не встигне.
  const events = cards.filter(c => c.at).map(c => ({ c, on: eventDay(world, c.at!), start: instantAt(world, c.at!, view.now.zone) }))
    .filter(x => (x.c.at!.noHour ? x.on >= day : x.start > view.now.at) && !(x.c.remind && !x.c.remind.length)).sort((a, b) => a.start - b.start)
  for (const { c, on } of events) {
    const ahead = daysBetween(day, on), early = ahead === 1 && !c.at!.noHour && instantAt(world, c.at!, view.now.zone) - (c.at!.roadMin + Math.max(0, ...leads(c, prefs))) * MIN <= morningAt(view, on, prefs)
    const own = days(c).includes(ahead) || ahead === 0 && !!c.at!.noHour && !!c.remind?.some(m => m < DAY_MIN)
    if (prefs.morning && (ahead === 0 || early) || own) add('event', `event:${c.id}:${stamp(c.at!)}:d${ahead}`, on, c.id, own)
  }
  // Строк, для якого людина сама сказала, за скільки днів нагадати: ні вихідний, ні вимикачі цього не скасовують.
  const last: NoticeItem[] = [], eve: NoticeItem[] = []
  for (const c of cards) {
    if (!c.remind || !c.due || c.due < day || c.at && isEventOn(world, c, c.due)) continue
    if (days(c).includes(daysBetween(day, c.due)) || c.remind.some(m => m < DAY_MIN) && c.due === day) (c.due === day ? last : eve).push({ ...item(c.due === day ? 'last' : 'eve', c.due, c.id), own: true })
  }
  if (kind === 'off' || low || !prefs.due) out.push(...last, ...eve)
  if (kind === 'off' || low) return out // хвороба, відпустка, мало сил: лише те, що станеться саме або про що просили

  if (prefs.due) {
    const start: NoticeItem[] = []
    const mark = (due: Day, cardId: Id | null, goalId: Id | null, settled: boolean) => {
      if (due === day) last.push(item('last', due, cardId, goalId))
      else if (kind === 'work' && eveOf(view, due) === day && !settled) eve.push(item('eve', due, cardId, goalId))
      else return false
      return true
    }
    const said = new Set<Id>()
    for (const c of cards) {
      if (!c.due || c.due < day || c.at && isEventOn(world, c, c.due)) continue
      if (c.remind && !tooLate(view, c, c.due, prefs)) said.add(c.id) // людина сама сказала, за скільки днів
      else if (mark(c.due, c.id, null, planned(view, c, c.due))) said.add(c.id)
    }
    for (const id in world.goals) {
      const g = world.goals[id]!
      if ((g.state === 'active' || g.state === 'asleep') && g.due && g.due >= day && mark(g.due, null, id, false)) said.add(id)
    }
    // Час братися: якщо не почати сьогодні, решта дня за днем уже не вміщає роботи з запасом.
    if (kind === 'work') {
      for (const r of deadlines(view, DUE_WITHIN)) {
        if (r.due <= day) continue
        const rest = r.haveMin - Math.max(0, capacityOf(view, day).min - countedOn(view, day))
        if (rest * SHARE >= r.safeMin) continue
        if (r.goalId && world.goals[r.goalId]!.due === r.due) {
          if (!said.has(r.goalId) && !begun(view, r.cardIds, r.goalId) && !r.cardIds.some(id => planned(view, world.cards[id]!, r.due))) start.push(item('start', r.due, null, r.goalId))
          continue
        }
        for (const id of r.cardIds) {
          const c = world.cards[id]!
          if (c.pace) continue // у неї своє щоденне «сьогодні стільки»
          if (!isLive(world, c, day) && chained(world, c)) continue // за неї ще не взятись: скаже та, що перед нею
          if ((c.due === r.due || dueBehind(world, id) === r.due) && !said.has(id) && !planned(view, c, r.due) && !begun(view, [id], null)) start.push(item('start', r.due, id))
        }
      }
    }
    // Доки справа спить чи чекає («готуватися з восьмого»), її частки ще немає.
    const part = cards.filter(c => c.pace && goalAwake(world, c) && isLive(world, c, day) && !c.at && c.due && c.due > day && daysBetween(day, c.due) <= PART_WITHIN && !said.has(c.id) && isPaceDay(view, c.pace, day) && !metToday(view, c)
      && returnsOf(view, c) < view.limits.returnsToAsk) // тричі промовчали у відповідь: далі не дзвонимо, про строк скажемо напередодні
      .map(c => ({ c, min: portionOf(view, c) })).filter(x => x.min > 0).sort((a, b) => (a.c.due! < b.c.due! ? -1 : a.c.due! > b.c.due! ? 1 : b.min - a.min))
      .map(({ c, min }): NoticeItem => ({ key: `part:${c.id}:${day}`, why: 'part', cardId: c.id, goalId: null, day: c.due!, min }))
    out.push(...last, ...eve, ...part, ...start)
  }
  if (prefs.morning && kind === 'work') {
    // Те, що повернулось у вихідні, коли список мовчав, а програму не відкривали, скажемо першого ж робочого ранку.
    let from = day
    for (let i = 1; i <= 7; i++) { const d = addDays(day, -i); if (kindOf(view, d) === 'work' || dayRec(world, d).seen) break; from = d }
    for (const c of cards) {
      if (c.state !== 'open' && goalAwake(world, c) && c.until && c.until >= from && c.until <= day && !c.repeat && !c.at && !c.when && c.due !== day && !out.some(i => i.cardId === c.id)) add('back', `back:${c.id}:${c.until}`, day, c.id)
      // «Через тиждень після»: тиждень минув, тож до неї дійшла черга, а торкнутись її з того часу ще не було нагоди.
      else if (c.state === 'waiting' && c.when?.gap && goalAwake(world, c) && chained(world, c) && c.due !== day) {
        const a = anchorOf(world, c.when, day, c)
        if (a.over && a.day && a.day >= from) add('back', `back:${c.id}:${a.day}`, day, c.id)
      }
    }
  }
  // Без точного дня: щонайбільше одна. Стала відома дата, на яку чекали: сьогодні ж. Решта лише на початку тижня.
  if (prefs.hazy && kind === 'work') {
    const calm = weekStarts(view)
    const a = asks(view).find(x => (calm || isNews(x)) && !heard(x.key) && !out.some(i => i.cardId === x.cardId))
    if (a) out.push({ key: a.key, why: 'ask', cardId: a.cardId, goalId: null, day: a.day ?? day, ask: { why: a.why, otherId: a.otherId } })
  }
  return out
}

/** Строк завтра, а дня справа не має. Щойно записане чи змінене людина й так пам'ятає; про що просила сама, прозвучить окремо. */
const unseen = (view: View, i: NoticeItem, at: Ms): boolean => i.why === 'eve' && !i.own && (i.cardId ? view.world.cards[i.cardId]!.touchedAt : view.world.goals[i.goalId!]!.createdAt) < at

function morning(view: View, heard: Heard, prefs: NoticePrefs): Notice | null {
  const rec = dayRec(view.world, view.day)
  if (rec.closedAt !== null) return null
  const at = morningAt(view, view.day, prefs)
  // Програму сьогодні вже відкривали: усе це людина бачила на аркуші. Крім завтрашнього строку: його там немає.
  const items = morningItems(view, prefs, heard).filter(i => !heard(i.key) && (!rec.seen || unseen(view, i, at)))
  if (!items.length) return null
  return { id: `day:${view.day}`, kind: 'day', at, till: at + MORNING_LASTS * MIN, cardId: items.length === 1 ? items[0]!.cardId : null, items, signal: null }
}

/**
 * «Нагадати за день» людина попросила сама, тож воно не може залежати від того, чи відкрила вона зранку програму: на аркуші
 * завтрашнього екзамену немає. Коли ранкового списку вже не буде, звучить окремо, як власне нагадування.
 */
function wanted(view: View, heard: Heard, prefs: NoticePrefs): Notice[] {
  const { world, day, now } = view, rec = dayRec(world, day), at = morningAt(view, day, prefs), { dayStartMin } = world.me
  if (!rec.seen && rec.closedAt === null && now.at < at + MORNING_LASTS * MIN) return []
  const till = instantOf(addDays(day, 1), dayStartMin, now.zone, dayStartMin)
  // Щойно поставлене чи змінене людина й так бачить: казати про нього тієї ж миті безглуздо.
  return morningItems(view, prefs, heard).filter(i => i.own && !heard(i.key) && world.cards[i.cardId!]!.touchedAt <= at)
    .map(i => ({ id: `bell:${i.cardId}:${day}T0000`, kind: 'bell', at, till, cardId: i.cardId, items: [i], signal: null }))
}

/* ---------- поки йде таймер ---------- */

/** Миті, коли сигнал таймера може змінитись. Сам сигнал перевіряється вже тоді. */
function timerTurns(view: View, prefs: NoticePrefs): Ms[] {
  const s = running(view.world)
  if (!s) return []
  // У тишу сигналів однаково не чути: глянемо, коли вона скінчиться.
  const c = clockOf(view.now.at, view.now.zone)
  if (inQuiet(prefs, c.min)) return [instantAt(view.world, { day: c.min < prefs.quietTo ? c.day : addDays(c.day, 1), min: prefs.quietTo }, view.now.zone)]
  const L = view.limits, run = timer(view)!, card = view.world.cards[s.cardId]
  if (run.signal === 'forgot') return [] // далі сигнал не зміниться, доки людина не скаже, скільки було насправді
  const plan = card ? forecast(card, view.history).min : 30
  const cap = capacityOf(view)
  const room = cap.ceil - countedOn(view, view.day) + (card && isHome(view.world, card) ? Math.max(0, cap.homeMin - homeOn(view, view.day)) : 0)
  return [
    s.start + L.hardBreak * MIN + 5000,
    s.start + Math.min(L.forgotMax, Math.max(L.forgotMin, L.forgotFactor * plan)) * MIN + 5000,
    // Обидва числа вже заокруглені до хвилини: пів хвилини запасу, щоб не прокинутись за мить до.
    ...(run.leftMin >= 0 ? [view.now.at + (run.leftMin + 0.6) * MIN] : []),
    ...(room > 0 ? [view.now.at + (room + 0.1) * MIN] : []),
  ]
}

function whileRunning(view: View, prefs: NoticePrefs): Notice | null {
  const run = timer(view)
  if (!run || inQuiet(prefs, clockOf(view.now.at, view.now.zone).min)) return null
  const make = (kind: 'limit' | 'timer', signal: Notice['signal'], id: string): Notice =>
    ({ id, kind, at: view.now.at, till: view.now.at + 30 * MIN, cardId: run.session.cardId, items: [], signal })
  if (run.signal === 'forgot') return prefs.limit ? make('limit', 'forgot', `forgot:${run.session.id}`) : null
  if (run.signal === 'shut') return prefs.limit && dayRec(view.world, view.day).fireId === null ? make('limit', 'shut', `limit:${view.day}`) : null
  if ((run.signal === 'box' || run.signal === 'hard') && prefs.timer) return make('timer', run.signal, `${run.signal}:${run.session.id}`)
  return null
}

/** «Лягати раніше»: людина сама просила сказати, коли час згортатись. Після «Досить на сьогодні» казати вже нема чого. */
function bedtime(view: View, prefs: NoticePrefs): Notice | null {
  if (!prefs.bed || aimedEnd(view) === null || dayRec(view.world, view.day).closedAt !== null) return null
  const at = tonightAt(view, eveningOf(view) - BED_BEFORE)
  return { id: `bed:${view.day}`, kind: 'bed', at, till: at + BED_LASTS * MIN, cardId: null, items: [], signal: null }
}

/* ---------- разом ---------- */

/** Що має прозвучати зараз. sent: скільки сьогодні програма вже сказала від себе. */
export function ringing(view: View, heard: Heard = () => false, sent = 0): Notice[] {
  const prefs = prefsNow(view), now = view.now.at
  const due = clocks(view, prefs).filter(n => n.at <= now && now < n.till).sort((a, b) => a.at - b.at)
  // Кілька нагадувань про ту саму подію могли збігтися, поки пристрій спав: звучить останнє, а раніші після нього вже ні до чого.
  const last = new Map<string, Notice>()
  for (const n of due) last.set(`${n.kind}:${n.cardId}`, n)
  const bed = bedtime(view, prefs)
  const out = [...last.values(), ...wanted(view, heard, prefs).filter(n => n.at <= now), ...(bed && bed.at <= now && now < bed.till ? [bed] : [])].filter(n => !heard(n.id))
  const own = [morning(view, heard, prefs), whileRunning(view, prefs)]
  for (const n of own) {
    if (!n || n.at > now || now >= n.till || heard(n.id)) continue
    // Одне місце з денного запасу завжди лишається для межі дня: заради неї все й робиться.
    if (n.signal !== 'forgot' && sent >= prefs.perDay - Number(n.kind === 'timer' && prefs.limit)) continue
    out.push(n); sent++
  }
  return out
}

/** Чи рахується це сповіщення в денний запас. */
export const fromApp = (n: Notice): boolean => n.kind !== 'event' && n.kind !== 'bell' && n.kind !== 'bed'
/** Скільки разів програма вже озвалась сама цього дня. log: що й коли звучало. */
export function saidToday(view: View, log: Iterable<[string, Ms]>): number {
  let n = 0
  for (const [key, at] of log) if (/^(day|limit|forgot|box|hard):/.test(key) && dayAt(at, view.now.zone, view.world.me.dayStartMin) >= view.day) n++
  return n
}
/** Усе, що після цього сповіщення вже сказано. */
export const keysOf = (n: Notice): string[] => [n.id, ...n.items.map(i => i.key)]

/** Коли подивитись наступного разу. Завжди в майбутньому й не далі, ніж до завтрашнього ранкового списку. */
export function nextRing(view: View, heard: Heard = () => false): Ms {
  const prefs = prefsNow(view), now = view.now.at
  const times = [
    ...clocks(view, prefs).filter(n => !heard(n.id)).map(n => n.at),
    morningAt(view, view.day, prefs), bedtime(view, prefs)?.at ?? 0,
    ...(prefs.limit || prefs.timer ? timerTurns(view, prefs) : []),
  ].filter(t => t > now)
  // Хто ще не лягав, у того новий день настане не о звичній годині, а тоді, коли програма вирішить, що він заснув.
  return Math.min(...times, Math.max(morningAt(view, addDays(view.day, 1), prefs), dayRec(view.world, view.day).up?.by ?? 0, now + MIN))
}

/* ---------- відповіді людини ---------- */

const touch = (view: View, id: Id, set: Partial<Card>): Change => ({ table: 'cards', id, set: { ...set, touchedAt: view.now.at, touchedDay: view.day } })

/** Нагадати про цю справу о такій годині. null: не треба. */
export const setBell = (view: View, cardId: Id, bell: Clock | null): Change[] => (view.world.cards[cardId] ? [touch(view, cardId, { bell })] : [])

/** «За 10 хв». Відкладене лежить у самій справі, тож діє на всіх пристроях і зникає разом із нею. */
export const later = (view: View, cardId: Id, min: Min): Change[] => setBell(view, cardId, clockOf(Math.round((view.now.at + min * MIN) / MIN) * MIN, view.now.zone))

/**
 * «Далі саме»: пральна машина, тісто, фарба. Робота на цьому стає, таймер теж, а справа озветься, коли знову знадобляться руки.
 * Поки вона чекає, день займає лише те, що зроблено й лишилось, а не години прання.
 */
export const comeBack = (view: View, cardId: Id, min: Min): Change[] => [...(running(view.world)?.cardId === cardId ? stop(view) : []), ...later(view, cardId, min)]

/** «Завтра»: разом із початком наступного робочого дня, а не ввечері. */
export function tomorrowBell(view: View, cardId: Id): Change[] {
  const prefs = prefsNow(view)
  for (let i = 1; i <= 7; i++) {
    const day = addDays(view.day, i)
    if (kindOf(view, day) === 'work' || i === 7) return setBell(view, cardId, { day, min: prefs.morningMin })
  }
  return []
}
