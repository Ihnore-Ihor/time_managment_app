import { addDays, daysBetween, instantOf, weekday, weekOf } from './time.ts'
import { dayRec, weekRec } from './world.ts'
import { workedOn, type View } from './view.ts'
import type { Day, Min } from './types.ts'

/**
 * Скільки часу людина має, коли вона сама цього не знає. Число дає програма: з минулих таких днів, годинника й того,
 * що вже зайнято. Звідки правила й чому саме такі: research/free.md.
 *
 * Зроблене не дорівнює вільному часу: мало зробив не означає, що мало мав. Тому день, коли зроблено все відміряне, тягне
 * оцінку вгору, малий тягне вниз удвічі слабше, а день без роботи не каже нічого. Число не виходить за guessMin і guessMax.
 */
export interface Guess {
  /** Вільні хвилини на день. */
  min: Min
  /** Скільки минулих днів про це кажуть. 0: історії ще немає, взято початкове число. */
  days: number
}

/** Скільки «уявних днів» важить початкове число. */
const PRIOR = 2
/** Інший день того самого роду: один будень трохи каже й про інші, вихідний про другий вихідний. */
const KIN = 0.3
const KIN_DAYS = 28
/** Менше за це є дотиком, а не робочим днем. */
const TOUCH = 15
/** Трохи вище за середину: зроблене частіше применшує вільний час, ніж перебільшує. */
const RANK = 0.6

const clamp = (m: Min, from: Min, to: Min): Min => Math.min(to, Math.max(from, m))
const isWeekend = (wd: number) => wd > 4

/** Вільний час цього дня рахує програма. Змінний цикл людина знає сама, тож там оцінки немає. */
export const isAuto = (view: View, day: Day): boolean => !view.world.me.shifts && !!view.world.me.auto?.includes(weekday(day))

/** Число на цей день лише здогад: рахує програма, а людина ще нічого не уточнила. */
export const isGuess = (view: View, day: Day): boolean => isAuto(view, day) && dayRec(view.world, day).free === null

/** Записані людиною години на цей день тижня. Для оцінки вони початок, а не правда. */
export const savedFree = (view: View, wd: number): Min => view.world.me.free?.[wd] ?? (isWeekend(wd) ? 0 : view.limits.freeWork)
const startOf = (view: View, wd: number): Min => Math.min(savedFree(view, wd) || view.limits.guessStart, view.limits.guessMax)

/** Оцінка вільного часу на такий день тижня: з усього, що було до сьогодні. Сьогоднішня робота її не міняє. */
export function guessOf(view: View, wd: number): Guess {
  const old = view.memo.guess.get(wd)
  if (old) return old
  const L = view.limits, start = startOf(view, wd), least = Math.min(start, L.guessMin)
  const seen: { min: Min; w: number }[] = [{ min: start, w: PRIOR }]
  let days = 0
  for (let i = 1; i <= L.guessDays; i++) {
    const day = addDays(view.day, -i), at = weekday(day), same = at === wd
    if (!same && (isWeekend(at) !== isWeekend(wd) || i > KIN_DAYS)) continue
    const rec = dayRec(view.world, day)
    // Утома, хвороба, поїздка й позичений день кажуть про інше, а не про час.
    if (rec.kind || rec.low || rec.borrowed || view.away.has(day) || weekRec(view.world, weekOf(day)).quiet) continue
    const w = same ? 1 : KIN, worked = workedOn(view, day)
    // Скасовані пари кажуть про той день, а не про звичайний такий: лишаємо з нього стільки, скільки було б і з парами.
    const moved = rec.outside === null ? 0 : (view.world.me.outside?.[at] ?? 0) - rec.outside
    if (rec.free) { seen.push({ min: clamp(rec.free - moved, least, L.guessMax), w }); days++; continue }
    if (worked < TOUCH) continue
    const had = rec.guess ?? startOf(view, at), whole = Math.max(L.freeStep, Math.min(had + moved, Math.max(had, L.guessMax)))
    const made = worked / L.share * had / whole
    const full = made >= had * 0.9
    seen.push({ min: clamp(full ? Math.max(had, made) + L.freeStep : made, least, L.guessMax), w: full ? w : w / 2 })
    days++
  }
  seen.sort((a, b) => a.min - b.min)
  let left = seen.reduce((t, x) => t + x.w, 0) * RANK, min = start
  for (const x of seen) { min = x.min; left -= x.w; if (left <= 0) break }
  const out = { min: clamp(Math.round(min / L.freeStep) * L.freeStep, L.freeStep, L.guessMax), days }
  view.memo.guess.set(wd, out)
  return out
}

/** Оцінка на цей день. Минулий день тримає ту, яку показав: заднім числом його не переписуємо. */
export function guessOn(view: View, day: Day): Min {
  return dayRec(view.world, day).guess ?? (day < view.day ? startOf(view, weekday(day)) : guessOf(view, weekday(day)).min)
}

/**
 * У скількох із таких днів до справ узагалі доходило. Потрібно строкам: незнаний день може пропасти цілком,
 * тож покладатись на нього повністю не можна.
 */
export function hereShare(view: View, day: Day): number {
  const first = view.seen[0], kin = isWeekend(weekday(day)), old = view.memo.here.get(kin)
  if (old !== undefined) return old
  let here = 0, all = 0
  for (let i = 1; i <= view.limits.guessDays; i++) {
    const d = addDays(view.day, -i)
    if (!first || d < first) break
    if (isWeekend(weekday(d)) !== kin || dayRec(view.world, d).kind || view.away.has(d)) continue
    all++
    if (workedOn(view, d) >= TOUCH) here++
  }
  const share = (here + PRIOR) / (all + PRIOR)
  view.memo.here.set(kin, share)
  return share
}

const saidEnd = (view: View): Min | null => dayRec(view.world, view.day).endsAt ?? view.world.me.endsAt

/**
 * Котрої години день для справ скінчиться: сказана людиною, інакше десята вечора. Хто часто працює пізніше, тому рахуємо
 * до його звичної години, але не далі за північ.
 */
export function eveningOf(view: View): Min {
  const { me } = view.world, L = view.limits, said = saidEnd(view)
  if (said !== null) return said
  if (view.memo.evening !== null) return view.memo.evening
  const last = new Map<Day, number>()
  for (const id in view.world.sessions) {
    const s = view.world.sessions[id]!
    if (s.end !== null && s.day < view.day && daysBetween(s.day, view.day) <= KIN_DAYS) last.set(s.day, Math.max(last.get(s.day) ?? 0, s.end))
  }
  const ends = [...last].map(([day, at]) => (at - instantOf(day, L.nightAt, view.now.zone, me.dayStartMin)) / 60_000).sort((a, b) => a - b)
  const usual = ends.length >= 5 ? ends[Math.floor(ends.length * 0.75)]! : 0
  return view.memo.evening = clamp(L.nightAt + Math.round(usual / L.freeStep) * L.freeStep, L.nightAt, L.nightMax)
}

// Північ пишеться як 1440, а це вже наступна доба календаря.
const till = (view: View, min: Min): Min => Math.max(0, (instantOf(view.day, min % 1440, view.now.zone, view.world.me.dayStartMin) - view.now.at) / 60_000)
/** Скільки хвилин лишилось до вечора. Хто сказав, що часу сьогодні більше, той може сидіти й до півночі: слово людини головніше за здогад. */
export const tillEvening = (view: View): Min =>
  till(view, dayRec(view.world, view.day).free !== null ? saidEnd(view) ?? view.limits.nightMax : eveningOf(view))

/** Найбільше вільного часу, який такий день може мати: сьогодні ще й не більше, ніж лишилось до півночі чи до названого кінця дня. */
export function mostFree(view: View, day: Day): Min {
  const L = view.limits
  const most = day > view.day ? L.guessMax : Math.min(L.guessMax, workedOn(view, day) / L.share + till(view, saidEnd(view) ?? L.nightMax))
  return Math.floor(most / L.freeStep) * L.freeStep
}
