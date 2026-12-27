import { wakeful } from './asleep.ts'
import { doneInWeek, scoreOf } from './day.ts'
import { isPast } from './event.ts'
import { addDays, daysBetween, weekOf } from './time.ts'
import { perWeek } from './turns.ts'
import { dueMatters, stageOf, type View } from './view.ts'
import { anchorOf, chained, dueBehind, linksOf, openedAt, waits } from './when.ts'
import { goalAwake, goalOf, isLive } from './world.ts'
import type { Card, Day, Id } from './types.ts'

/**
 * Що плаває на поверхні, а що чекає своєї черги всередині. Великий задум може мати хоч сотню справ, а взятися щоразу
 * можна лише за кілька, тож вода показує найближчий крок кожної цілі, те, що справді проситься, і вільні думки, разом
 * не більше за `limits.surface`. Доки справ мало (`limits.calm`), видно всі. Решта нікуди не дівається: вона лежить у своїй цілі й випливає, коли прийде її черга.
 * Нічого не зберігає: рахується щоразу наново. Звідки це взято: research/surface.md.
 */

export interface Stack {
  /** За ці можна взятись уже, просто на поверхні стоїть інша. */
  ready: Id[]
  /** Мають свій день, чекають на щось або сплять. Найближчі перші. */
  later: Id[]
}
export interface Surface {
  /** На поверхні, згори вниз. */
  up: Id[]
  /** Решта кожної активної цілі. */
  goals: Map<Id, Stack>
  /** Решта справ без цілі. */
  loose: Stack
  /** Справи цілей, які сплять. Ті, що мають власну дату, не сплять: вони в `loose.later`. */
  asleep: Id[]
}

/** Стільки годин щойно кинута чи щойно знята з аркуша справа тримається згори: людина має бачити, куди вона поділась. */
const FRESH = 12 * 3600_000
/** Стільки щойно кинутих видно завжди, навіть коли поверхня повна. */
const NEW = 3
/** Строк або кінець приблизного часу, ближчий за тиждень, проситься сам. */
const NEAR = 7

const plannedOn = (view: View, id: Id): Day | null => {
  let day: Day | null = null
  for (const p of view.byCard.get(id) ?? []) if (p.offAt === null && p.day >= view.day && (!day || p.day < day)) day = p.day
  return day
}

/** Черга ритму: today, коли її день уже настав; left, коли на тижні ще є рази. */
function turnOf(view: View, card: Card): 'today' | 'left' | null {
  if (!card.repeat || card.at) return null
  const times = perWeek(card.repeat)
  if (times) return doneInWeek(view, card, weekOf(view.day)) < times ? 'left' : null
  return !card.due || card.due <= view.day ? 'today' : 'left'
}

/** Сама проситься: строк поруч, почата, людина просила не загубити, її день, або її щойно зняли з аркуша. */
function calls(view: View, card: Card): boolean {
  if (dueMatters(view, card) && daysBetween(view.day, card.due!) <= NEAR) return true
  const behind = dueBehind(view.world, card.id)
  if (behind && Math.abs(daysBetween(view.day, behind)) <= NEAR) return true // без неї не зробити тієї, що вже поруч зі строком
  if ((view.spent.get(card.id) ?? 0) > 0 && !card.pace && !card.repeat) return true
  if (turnOf(view, card) === 'today' || back(view, card)) return true
  const w = card.when
  return !!w && !waits(w) && !card.at && (!w.from || daysBetween(view.day, w.to!) <= NEAR)
}
/** Коли справу щойно зняли з аркуша. 0: не знімали або давно. */
const offAt = (view: View, card: Card): number => Math.max(0, ...(view.byCard.get(card.id) ?? []).map(p => (p.offAt !== null && p.day >= addDays(view.day, -1) && view.now.at - p.offAt < FRESH ? p.offAt : 0)))
const back = (view: View, card: Card): boolean => offAt(view, card) > 0
/** Щойно зробили те, що було перед нею: людина має побачити, що відкрилось. */
const opened = (view: View, card: Card): number => { const at = openedAt(view.world, card, view.day); return view.now.at - at < FRESH ? at : 0 }
const fresh = (view: View, card: Card): boolean => back(view, card) || opened(view, card) > 0 || card.directionId === null && view.now.at - card.touchedAt < FRESH

const memo = new WeakMap<View, Surface>()

/** Що видно у воді цієї миті. Те, що вже лежить на сьогоднішньому аркуші, сюди не входить. */
export function surface(view: View): Surface {
  const known = memo.get(view)
  if (known) return known
  const { world, day, limits } = view
  const ready: Card[] = [], later: Card[] = [], dates: Card[] = [], asleep: Card[] = [], opens = new Map<Id, number>()
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (c.state === 'done' || c.state === 'released' || c.state === 'split') continue
    for (const x of linksOf(c.when)) opens.set(x, (opens.get(x) ?? 0) + 1)
    const planned = plannedOn(view, id), goal = goalOf(world, c)
    if (planned === day) continue
    if (goal && goal.state !== 'active') (goal.state === 'asleep' && wakeful(view, c) ? dates : asleep).push(c)
    else if (planned || !isLive(world, c, day) || !goalAwake(world, c)) later.push(c)
    else ready.push(c)
  }

  const score = new Map(ready.map(c => [c.id, scoreOf(view, c).score])), order = (c: Card) => world.directions[c.directionId ?? '']?.order ?? ''
  // Коли просяться однаково, перша та, що відчиняє двері іншим; далі за порядком відсіків і появи: так людина й складала план.
  const best = (a: Card, b: Card) => score.get(b.id)! - score.get(a.id)! || (opens.get(b.id) ?? 0) - (opens.get(a.id) ?? 0)
    || (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0) || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)
  const last = (c: Card) => Math.max(c.touchedAt, offAt(view, c), opened(view, c)), recent = (a: Card, b: Card) => last(b) - last(a) || (a.id < b.id ? -1 : 1)

  // Ритм і «потроху» кроком цілі не є: вони повторюються й закрили б собою справжній наступний крок.
  const steps = new Map<Id, Card>(), wanted = [...ready].sort(best)
  for (const again of [false, true]) for (const c of wanted) {
    const goal = goalOf(world, c)
    if (goal && !steps.has(goal.id) && (again || !c.repeat && !c.pace && !isPast(world, c, day))) steps.set(goal.id, c)
  }
  const loose = ready.filter(c => !goalOf(world, c)).sort((a, b) => Number(stageOf(view, a) !== 'fresh') - Number(stageOf(view, b) !== 'fresh') || recent(a, b))
  const news = ready.filter(c => fresh(view, c)).sort(recent)
  const queue = [...news.slice(0, NEW), ...wanted.filter(c => steps.get(goalOf(world, c)?.id ?? '') === c), ...wanted.filter(c => calls(view, c)), ...wanted.filter(c => turnOf(view, c) !== null || c.pace), ...loose]
  const top = [...new Set(queue)].slice(0, limits.surface), seen = new Set(top), up = [...top, ...wanted.filter(c => !seen.has(c)).slice(0, Math.max(0, limits.calm - top.length))]
  for (const c of up) seen.add(c)
  // Щойно кинуте згори, далі те, що проситься дужче. Давно не займане нижче, як і раніше.
  const place = (c: Card) => (fresh(view, c) ? 0 : stageOf(view, c) === 'fresh' ? 1 : stageOf(view, c) === 'faded' ? 2 : 3)
  up.sort((a, b) => place(a) - place(b) || (place(a) === 0 ? recent(a, b) : best(a, b)))

  const when = nearest(view), out: Surface = { up: up.map(c => c.id), goals: new Map(), loose: { ready: [], later: [] }, asleep: asleep.sort(when).map(c => c.id) }
  const stack = (c: Card): Stack => {
    const goal = goalOf(world, c)
    if (!goal) return out.loose
    let s = out.goals.get(goal.id)
    if (!s) out.goals.set(goal.id, s = { ready: [], later: [] })
    return s
  }
  for (const c of wanted) if (goalOf(world, c) && !seen.has(c)) stack(c).ready.push(c.id)
  for (const c of loose) if (!seen.has(c)) out.loose.ready.push(c.id)
  for (const c of later.sort(when)) if (goalOf(world, c)) stack(c).later.push(c.id)
  for (const c of [...later.filter(c => !goalOf(world, c)), ...dates].sort(when)) out.loose.later.push(c.id)
  memo.set(view, out)
  return out
}

/** Коли прийде черга справи: відомий день або порожньо. */
export function turnDay(view: View, card: Card): Day | null {
  const planned = plannedOn(view, card.id)
  if (planned) return planned
  const w = card.when, a = w && waits(w) ? anchorOf(view.world, w, view.day, card) : null
  // Строк попередньої каже, коли її здати, а не коли відкриється наступна: у ланцюжку день відомий, лише коли решта вже позаду або є подією.
  const sure = a && (!chained(view.world, card) || a.left.every(id => view.world.cards[id]?.at)), day = card.until ?? w?.from ?? (sure ? a.day : null)
  return day && day >= view.day ? day : null
}

/** Найближчі перші. Чия черга без дати, ті стоять за тим, на що чекають: спершу перший у ланцюжку. */
function nearest(view: View): (a: Card, b: Card) => number {
  const known = new Map<Id, { day: Day; deep: number }>()
  const at = (c: Card, seen: Set<Id> = new Set()): { day: Day; deep: number } => {
    const old = known.get(c.id)
    if (old) return old
    const before = seen.has(c.id) ? [] : linksOf(c.when).map(id => view.world.cards[id]).filter(b => b && b.state !== 'done' && b.state !== 'released') as Card[]
    seen.add(c.id)
    const link = before.map(b => at(b, seen)).reduce((a, b) => (b.day > a.day || b.day === a.day && b.deep > a.deep ? b : a), { day: '', deep: 0 })
    const own = turnDay(view, c), out = { day: own ?? link.day, deep: link.deep + 1 }
    known.set(c.id, out)
    return out
  }
  // «Колись» дати не має й нікого не чекає: воно останнє.
  const rank = (c: Card) => (at(c).day ? 0 : c.state === 'sleeping' ? 2 : 1)
  return (a, b) => rank(a) - rank(b) || (at(a).day < at(b).day ? -1 : at(a).day > at(b).day ? 1 : 0) || at(a).deep - at(b).deep || a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1)
}
