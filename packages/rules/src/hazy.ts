import { kindOf } from './capacity.ts'
import { lastDay, scoreOf, setEvent } from './day.ts'
import { eventDay, eventEnd } from './event.ts'
import { addDays, daysBetween, weekOf } from './time.ts'
import { anchorOf, chained, dated, dozing, laterThan, newWhen, ripe, waits, whenKind, type Anchor, type Span } from './when.ts'
import { apply, dayRec, goalAwake, goalOf, newCard } from './world.ts'
import { liveCards, returnsOf, stageOf, stopFor, type View } from './view.ts'
import type { Card, Change, Day, Id, Min, NewId, When } from './types.ts'

/**
 * Справи без точного дня: як вони не губляться й як переходять від «не знаю» до «знаю». Чому саме так: research/undated.md.
 *
 * Програма ніколи не вигадує дату й не вимагає її. Вона пам'ятає, чого саме ще не знати, і питає тоді, коли щось
 * змінилось: стала відома дата того, на що чекали, настав приблизний час, або давно не було відповіді, і тоді щоразу рідше.
 * Одне запитання за раз. Мовчання теж є відповіддю: воно нічого не псує.
 */

/** Перше запитання: важливе без дня; чекає на людину; чекає на подію, дати якої ще немає. */
const FIRST = { soon: 3, reply: 3, wait: 7 }
/** Далі щоразу рідше. */
const STEPS = [7, 14, 30]
/** Далекий приблизний час варто згадати наперед: квитки й домовленості не робляться того ж дня. */
const AHEAD = 21
/** Далі цього часу до початку має бути, щоб питати наперед. */
const FAR = 35

const touch = (view: View, id: Id, set: Partial<Card>): Change =>
  ({ table: 'cards', id, set: { touchedAt: view.now.at, touchedDay: view.day, ...set } })
const active = (c: Card) => c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping'
/** Що саме відомо про дату: сама дата і чи вона вже позаду. */
const mark = (a: Anchor) => `${a.day ?? ''}${a.over ? '!' : ''}`
/** Коли вперше спитати про приблизний час: далекий наперед, близький на початку, той, що триває, за третину. */
function firstAsk(day: Day, { from, to }: Span): Day | null {
  const wait = daysBetween(day, from)
  const ask = wait > FAR ? addDays(from, -AHEAD) : wait > 0 ? from : addDays(day, Math.min(14, Math.max(1, Math.floor(daysBetween(day, to) / 3))))
  return to < day ? null : ask > to ? to : ask
}
/** Людина про цю дату вже знає: далі питати є про що лише тоді, коли справа має ще й свій приблизний час. Доки дати немає, домовленість спитати пізніше лишається. */
const heard = (view: View, a: Anchor, w: When): Partial<When> =>
  ({ told: mark(a) || null, ask: !mark(a) ? w.ask : w.from ? firstAsk(view.day, { from: w.from, to: w.to! }) : null })
const planned = (view: View, id: Id): Day | null => (view.byCard.get(id) ?? []).filter(p => p.offAt === null && p.day >= view.day).map(p => p.day).sort().pop() ?? null

/* ---------- що людина може сказати ---------- */

/** Зняти з майбутніх днів і спинити її годинник: справа чекає, а не стоїть у плані. */
const offDays = (view: View, id: Id): Change[] => [...stopFor(view, id), ...(view.byCard.get(id) ?? []).filter(p => p.offAt === null && p.day >= view.day)
  .map((p): Change => ({ table: 'placements', id: p.id, set: { offAt: view.now.at, offWhy: 'back' } }))]

/** «Важливо, не дай загубити»: лишається у воді, не тоне, і про неї раз у раз питають. */
export function soon(view: View, cardId: Id): Change[] {
  return view.world.cards[cardId] ? [touch(view, cardId, { state: 'open', until: null, when: newWhen({ ask: addDays(view.day, FIRST.soon) }), askedDay: view.day })] : []
}

/** «Десь у лютому». До того спить, далі повертається сама. Якщо ще й чекає на щось, чекає на обидва. */
export function around(view: View, cardId: Id, span: Span): Change[] {
  const card = view.world.cards[cardId]
  if (!card || span.to < view.day || span.to < span.from) return []
  const { from, to } = span, wait = daysBetween(view.day, from), old = card.when
  if (old && waits(old) && !ripe(view.world, { ...card, when: { ...old, from: null } }, view.day)) {
    const w: When = { ...old, from, to }
    return [touch(view, cardId, { state: 'waiting', until: null, when: { ...w, ...heard(view, anchorOf(view.world, old, view.day, card), w), times: 0 }, askedDay: view.day }), ...offDays(view, cardId)]
  }
  return [
    touch(view, cardId, { state: wait > 0 ? 'sleeping' : 'open', until: wait > 0 ? from : null, when: newWhen({ from, to, ask: firstAsk(view.day, span) }), askedDay: view.day }),
    ...(wait > 0 ? offDays(view, cardId) : []),
  ]
}

/**
 * Чекає на іншу справу, ціль або на те, що сказано словами. Порожні слова: чекає на когось, а коли, невідомо.
 * Приблизний час, якщо він був, лишається: «влітку, але після екзаменів».
 * Тут чекають на дату, тож щойно вона відома, програма спитає. Коли справи просто йдуть одна за одною, є `tie`.
 */
export function waitOn(view: View, cardId: Id, on: { id: Id } | { what: string; day?: Day | null }): Change[] {
  const card = view.world.cards[cardId], old = card?.when ?? null
  if (!card || 'id' in on && !canWaitOn(view, cardId, on.id)) return []
  const when = newWhen({ from: old?.from ?? null, to: old?.to ?? null, ...('id' in on ? { id: on.id } : { what: on.what.trim(), day: on.day ?? null }) })
  const a = anchorOf(view.world, when, view.day)
  Object.assign(when, heard(view, a, when)) // цю дату людина щойно бачила сама
  if (chained(view.world, { ...card, when })) when.ask = dozing(view.world, when.id!) ? addDays(view.day, FIRST.wait) : null
  else if (!a.day) when.ask = addDays(view.day, when.what === '' ? FIRST.reply : FIRST.wait)
  return [touch(view, cardId, { state: 'waiting', until: null, when, askedDay: view.day }), ...offDays(view, cardId)]
}

/** Коло «перша чекає на другу, а друга на першу» ніколи не розімкнулось би. */
export function canWaitOn(view: View, cardId: Id, id: Id): boolean {
  const { cards, goals } = view.world
  if (id === cardId || laterThan(view.world, cardId).has(id)) return false
  return goals[id] ? goals[id].state === 'active' || goals[id].state === 'asleep' : !!cards[id] && active(cards[id])
}

/**
 * Перший крок: коротка розвідка замість вигаданої дати. «Вибрати час», «написати людям». Справа чекає на неї,
 * а щойно крок зроблено, програма питає, що з'ясувалось.
 */
export function scout(view: View, cardId: Id, title: string, newId: NewId, min: Min = 15): { changes: Change[]; id: Id } | null {
  const card = view.world.cards[cardId], name = title.trim()
  if (!card || !active(card) || !name) return null
  const id = newId()
  const step = newCard(view.world, view.now, id, name, {
    directionId: card.directionId, type: 'scout', energy: 'light', estimateMin: min, timebox: true, order: `${card.order}.0`,
    when: newWhen({ ask: addDays(view.day, FIRST.soon) }),
  })
  const next = { ...view, world: apply(view.world, [step]) }
  return { id, changes: [step, ...waitOn(next, cardId, { id }).map(c => (c.table === 'cards' && c.set.when ? { ...c, set: { ...c.set, when: { ...c.set.when, ask: null } } } : c))] }
}

/** «Уже відомо коли»: дата стає датою самої події, тож про неї дізнаються всі, хто на неї чекає. */
export function tell(view: View, cardId: Id, day: Day): Change[] {
  const w = view.world.cards[cardId]?.when
  if (!w || !waits(w)) return []
  if (!w.id) return [touch(view, cardId, { when: { ...w, day, told: null } })]
  if (view.world.goals[w.id]) return [{ table: 'goals', id: w.id, set: { due: day } }]
  return setEvent(view, w.id, { day, min: 720, roadMin: 0, noHour: true })
}

/** «Так, саме на це»: слова стають посиланням, і дата далі йде за справою. */
export const link = (view: View, cardId: Id, id: Id): Change[] => {
  const w = view.world.cards[cardId]?.when
  return w && canWaitOn(view, cardId, id) ? [touch(view, cardId, { when: { ...w, id, what: null, day: null, told: null, ask: null, times: 0 } })] : []
}

/** Відповідь дано іншою дією (поклали на день, назвали годину): більше сьогодні не питати. */
export function answered(view: View, cardId: Id): Change[] {
  const w = view.world.cards[cardId]?.when
  return [touch(view, cardId, { askedDay: view.day, ...(w && waits(w) && { when: { ...w, ...heard(view, anchorOf(view.world, w, view.day, view.world.cards[cardId]), w) } }) })]
}

/** «Ще не знаю». Законна відповідь на будь-яке з запитань; наступне буде пізніше, ніж попереднє. */
export function notYet(view: View, cardId: Id): Change[] {
  const { world, day } = view, card = world.cards[cardId]
  if (!card) return []
  const w = card.when, ask = askAbout(view, card)
  const say = (when: When | null) => [touch(view, cardId, { when, askedDay: day })]
  if (!w) return say(null)
  const later = { times: w.times + 1, ask: addDays(day, STEPS[Math.min(w.times, STEPS.length - 1)]!) }
  if (waits(w) && !(ask && SPAN.includes(ask.why))) {
    const a = anchorOf(world, w, day, card), told = mark(a) || null
    // У ланцюжку попередньої більше не буде, то й чекати нема на що. Подію пам'ятаємо словами: може, вона ще буде.
    if (a.gone && chained(world, card)) return [touch(view, cardId, { state: 'open', until: null, when: null, askedDay: day })]
    if (a.gone) return say({ ...w, ...later, id: null, also: [], what: a.title, told: null })
    if (ask?.why === 'match') return say({ ...w, not: [...w.not, ask.otherId!] })
    if (ask?.why === 'clash' || ask?.why === 'known') return say({ ...w, ...heard(view, a, w) })
    return say({ ...w, ...later, told })
  }
  if (!w.from) return say({ ...w, ...later })
  const left = daysBetween(day, w.to!)
  if (left < 0) return say(null) // приблизний час минув: далі це звичайна справа, а не борг
  return say({ ...w, times: w.times + 1, ask: day < w.from ? w.from : left > 14 ? addDays(w.to!, -7) : left > 0 && ask?.why !== 'ends' ? w.to : null })
}

/* ---------- що програма може спитати ---------- */

/**
 * clash: дату пересунули, і справа тепер стоїть раніше за те, на що чекала. gone: на те, на що чекали, більше не чекають.
 * match: з'явилась справа з датою, схожа на записане словами. known: стало відомо коли. over: воно вже позаду.
 * begins, ends, ahead: приблизний час настав, добігає кінця, ще попереду, але пора домовлятись.
 * still: чи є вже дата або відповідь. soon: важлива без дня. plain: звичайна справа, що давно плаває без дня.
 */
export type AskWhy = 'clash' | 'gone' | 'match' | 'known' | 'over' | 'begins' | 'ends' | 'ahead' | 'still' | 'soon' | 'plain'
export interface Ask {
  cardId: Id
  why: AskWhy
  /** Справа чи ціль, на яку чекають. */
  otherId: Id | null
  /** Дата, про яку йдеться. */
  day: Day | null
  times: number
  /** Щоб те саме не прозвучало двічі. */
  key: string
}

const SPAN: AskWhy[] = ['begins', 'ends', 'ahead']
const ORDER: AskWhy[] = ['clash', 'gone', 'match', 'known', 'over', 'begins', 'ends', 'ahead', 'still', 'soon', 'plain']
/** Наслідок того, що щойно стало відомо: чекати тут нічого, питати треба, поки людина про це думає. */
export const isNews = (a: Ask): boolean => ORDER.indexOf(a.why) <= 4

/** Що варто спитати про цю справу сьогодні, або null. */
export function askAbout(view: View, c: Card): Ask | null {
  const w = c.when, { world, day } = view
  if (!w || !active(c) || !goalAwake(world, c)) return null
  const make = (why: AskWhy, otherId: Id | null = null, when: Day | null = null, key: string = when ?? w.ask ?? ''): Ask =>
    ({ cardId: c.id, why, otherId, day: when, times: w.times, key: `ask:${c.id}:${why}:${key}` })
  const time = w.ask !== null && w.ask <= day, own = dated(c), plan = planned(view, c.id)
  const inSpan = (): Ask | null => {
    const left = daysBetween(day, w.to!)
    return left < -14 ? null : make(day < w.from! ? 'ahead' : left < 0 || left <= 7 && daysBetween(w.from!, w.to!) > 14 ? 'ends' : 'begins', null, w.from)
  }
  if (waits(w)) {
    const a = anchorOf(world, w, day, c)
    if (own || plan) {
      const mine = c.at ? eventDay(world, c.at) : c.due ?? plan!
      return a.day && !a.gone && !a.over && mine >= day && mine < a.day && w.told !== mark(a) ? make('clash', w.id, a.day) : null
    }
    if (a.gone) return make('gone', w.id)
    // Наступна в ланцюжку відкриється сама, питати «коли?» нема чого. Хіба що попередню відклали без дати: про це варто знати.
    if (chained(world, c)) { const x = a.left.find(id => dozing(world, id)); return x && (w.ask === null || time) ? make('still', x) : null }
    if (a.day || a.over) {
      // Відомо і коли те станеться, і приблизно коли ця справа: далі йдеться лише про неї.
      if (w.from && (a.day !== null && w.told?.slice(0, 10) === a.day || a.over && w.from > day)) return time ? inSpan() : null
      if (w.told === mark(a) && !time) return null
      return make(a.over ? 'over' : 'known', w.id, a.day, `${mark(a)}${w.told === mark(a) ? w.ask : ''}`)
    }
    const found = w.id === null && w.what ? matchFor(view, c, w) : null
    return found ? make('match', found.c.id, found.day, `${found.c.id}:${found.day}`) : time ? make('still', w.id) : null
  }
  if (own || plan || !time) return null
  return w.from ? inSpan() : make('soon')
}

/** Усе, про що є що спитати, найважливіше перше. */
export function asks(view: View): Ask[] {
  const out: (Ask & { n: number })[] = []
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!, a = c.when && askAbout(view, c)
    if (a) out.push({ ...a, n: ORDER.indexOf(a.why) * 1000 - scoreOf(view, c).score })
  }
  return out.sort((a, b) => a.n - b.n || (a.cardId < b.cardId ? -1 : 1)).map(({ n: _, ...a }) => a)
}

/**
 * Одне запитання, яке програма покаже зараз, або null. Новина звучить одразу, решта не частіше за раз на день
 * і лише тоді, коли є сили думати: не у вихідний, не в утомі, не після перерви й не того дня, коли вже питали, чому не йде.
 */
export function hazeAsk(view: View): Ask | null {
  const list = asks(view), { world, day } = view
  if (list[0] && isNews(list[0])) return list[0]
  const rec = dayRec(world, day), last = lastDay(view)
  if (kindOf(view, day) !== 'work' || rec.low || rec.closedAt !== null) return null
  if (last && daysBetween(last, day) > view.limits.awayDays) return null
  let asked = Infinity
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.stuckDay === day) return null
    if (c.askedDay) asked = Math.min(asked, daysBetween(c.askedDay, day))
  }
  if (asked < 1) return null
  if (list[0]) return list[0]
  if (asked < view.limits.plainAskDays) return null
  const c = plain(view)[0]
  return c ? { cardId: c.id, why: 'plain', otherId: null, day: null, times: 0, key: `ask:${c.id}:plain:${day}` } : null
}

/** Вільні справи, про час яких людина нічого не казала, а вони вже давно плавають. Дошки цілі сюди не входять: їхній порядок задає ціль. */
function plain(view: View): Card[] {
  return liveCards(view).filter(c => c.state === 'open' && !c.when && !c.due && !c.at && !c.repeat && !c.pace && !c.bell && goalOf(view.world, c)?.kind !== 'goal'
    && !planned(view, c.id) && !(view.spent.get(c.id) ?? 0) && returnsOf(view, c) < view.limits.returnsToAsk && stageOf(view, c) !== 'fresh')
    .sort((a, b) => Number(stageOf(view, a) === 'stale') - Number(stageOf(view, b) === 'stale') || scoreOf(view, b).score - scoreOf(view, a).score || b.touchedAt - a.touchedAt)
}

/** Перший робочий день тижня: початок нового відрізка, коли люди й самі думають, що далі. */
export function weekStarts(view: View): boolean {
  if (kindOf(view, view.day) !== 'work') return false
  for (let d = weekOf(view.day); d < view.day; d = addDays(d, 1)) if (kindOf(view, d) === 'work') return false
  return true
}

/* ---------- чи це воно ---------- */

/** Слова, які є в будь-якій умові й нічого не кажуть про те, що це за подія. */
const EMPTY = /^(остан|перш|наступ|коли|після|буде|будут|стане|свій|свої|своє|мій|моя|моє|мої|все|всі|усе|усі|дат[аиу]|день|дня|відом|кінец|last|first|final|next|when|after|once|until|will|the|its|his|her|our|all|day|date|know|done|over|end|and|get)/
const words = (s: string): string[] => (s.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? []).filter(w => !EMPTY.test(w))

/** «екзамен» і «екзамену», «сесія» й «сесії» є тим самим словом. */
function same(a: string, b: string): boolean {
  const short = Math.min(a.length, b.length)
  if (short === 3) return a === b
  let n = 0
  while (n < short && a[n] === b[n]) n++
  return n >= Math.min(5, short - 1)
}

/** Справа з датою, схожа на те, чого чекають. З кількох однаково схожих береться пізніша: чекають зазвичай на останню. */
function matchFor(view: View, card: Card, w: When): { c: Card; day: Day } | null {
  const want = words(w.what!)
  let best: { c: Card; day: Day; n: number } | null = null
  if (!want.length) return null
  for (const id in view.world.cards) {
    const c = view.world.cards[id]!
    if (id === card.id || !active(c) || c.repeat || w.not.includes(id)) continue
    const day = c.at ? eventEnd(view.world, c.at) : c.due ?? planned(view, id)
    if (!day || day < view.day || c.when?.id === card.id) continue
    const has = words(c.title), n = want.filter(x => has.some(y => same(x, y))).length
    if (n > 0 && (!best || n > best.n || n === best.n && day > best.day)) best = { c, day, n }
  }
  return best
}

export { whenKind }
