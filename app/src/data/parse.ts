/**
 * Думка одним рядком: «Подзвонити мамі 15 хв завтра», «Лікар у пʼятницю о 14:00», "Call mom 15 min tomorrow".
 * Розуміє лише час, день і годину наприкінці, решту лишає як є. Обидві мови працюють завжди:
 * людина може записати думку українською і в англійській програмі.
 */
import { addDays, weekday, type Clock, type Day, type Min } from '@app/rules'

/**
 * due: «до п'ятниці», тобто строк. on: «у п'ятницю», «завтра», тобто день, коли робити.
 * «На п'ятницю» й "for Friday" лишаються в назві: «квитки на п'ятницю» і «звіт на п'ятницю» означають різне.
 */
export interface Thought { title: string; estimateMin: Min | null; due: Day | null; on: Day | null; /** «О 14:00»: подія, що станеться сама. День тут за календарем. */ at: Clock | null }
type When = { day: Day; due: boolean; used: number }

const NEAR: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2, today: 0, tonight: 0, tomorrow: 1 }
const WD: [RegExp, number][] = [
  [/^(понеділ(ок|ка)|mon(day)?)$/, 0], [/^(вівтор(ок|ка)|tue(s(day)?)?)$/, 1], [/^(серед[иу]|wed(nesday)?)$/, 2], [/^(четвер(га)?|thu(r(s(day)?)?)?)$/, 3],
  [/^(п['ʼ’]?ятниц[юі]|fri(day)?)$/, 4], [/^(субот[уи]|sat(urday)?)$/, 5], [/^(неділ[юі]|sun(day)?)$/, 6],
]
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
const MONTHS_EN = [/^jan(uary)?$/, /^feb(ruary)?$/, /^mar(ch)?$/, /^apr(il)?$/, /^may$/, /^june?$/, /^july?$/, /^aug(ust)?$/, /^sept?(ember)?$/, /^oct(ober)?$/, /^nov(ember)?$/, /^dec(ember)?$/]
const monthOf = (w: string): number => { const uk = MONTHS.indexOf(w); return uk >= 0 ? uk : MONTHS_EN.findIndex(r => r.test(w.replace(/\.$/, ''))) }

/** Слово перед днем: строк, день, коли робити, або частина назви. */
const TILL = /^(до|by|until|till|due)$/, ON = /^(у|в|on)$/, FOR = /^(на|for)$/

function dayWord(words: string[], today: Day): When | null {
  const at = (i: number) => words.at(-1 - i)?.toLowerCase() ?? '', last = at(0)
  if (Object.hasOwn(NEAR, last)) return { day: addDays(today, NEAR[last]!), due: TILL.test(at(1)), used: TILL.test(at(1)) || FOR.test(at(1)) ? 2 : 1 }
  // День тижня без прийменника може бути частиною назви: «Кіно неділя».
  const wd = WD.find(([r]) => r.test(last))
  if (wd && (TILL.test(at(1)) || ON.test(at(1)))) return { day: addDays(today, ((wd[1] - weekday(today) + 6) % 7) + 1), due: TILL.test(at(1)), used: 2 }

  // «25 грудня», "December 25", "25th of December"
  const num = (w: string) => { const m = w.match(/^(\d{1,2})(st|nd|rd|th)?$/); return m ? Number(m[1]) : 0 }
  let m = monthOf(last), d = num(at(1)), used = 2
  if (m >= 0 && at(1) === 'of') { d = num(at(2)); used = at(3) === 'the' ? 4 : 3 } else if (m < 0) { d = num(last); m = MONTHS_EN.findIndex(r => r.test(at(1).replace(/\.$/, ''))) }
  if (m < 0 || !d) return null
  const y = Number(today.slice(0, 4))
  const make = (year: number): Day | null => {
    const s = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, t = new Date(`${s}T00:00:00Z`)
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null
  }
  const own = make(y), day = own && own >= today ? own : make(y + 1), pre = at(used)
  if (!day || FOR.test(pre)) return null
  return { day, due: TILL.test(pre), used: TILL.test(pre) || pre === 'on' ? used + 1 : used }
}

const H = '(?:год(?:ин[аиу]?)?|h(?:ours?|rs?)?)\\.?', M = '(?:хв(?:илин[аиу]?)?|min(?:ute)?s?)\\.?', FROM = '(?:^|\\s)(?:for\\s+)?'
const TIMES: [RegExp, (m: RegExpMatchArray) => number][] = [
  [new RegExp(`${FROM}(\\d+)\\s*${H}\\s*(?:and\\s+)?(\\d+)\\s*(?:${M}|m)$`), m => +m[1]! * 60 + +m[2]!],
  [new RegExp(`${FROM}(\\d+(?:[.,]\\d)?)\\s*${H}$`), m => Math.round(+m[1]!.replace(',', '.') * 60)],
  [new RegExp(`${FROM}(\\d+)\\s*${M}$`), m => +m[1]!],
  [/(?:^|\s)(?:на\s+)?пів\s*години$/, () => 30],
  [/(?:^|\s)(?:на\s+)?годин[ау]$/, () => 60],
  [/(?:^|\s)(?:for\s+)?half an? hour$/, () => 30],
  [/(?:^|\s)(?:for\s+)?an hour and a half$/, () => 90],
  [/(?:^|\s)(?:for\s+)?(?:an|one) hour$/, () => 60],
]
function timeWord(words: string[]): { min: Min; used: number } | null {
  const s = words.slice(-6).join(' ').toLowerCase()
  for (const [r, f] of TIMES) {
    const m = s.match(r)
    if (!m) continue
    const min = f(m)
    return min < 1 || min > 24 * 60 ? null : { min, used: m[0].trim().split(/\s+/).length }
  }
  return null
}

/** «О 14:00», «о 9 ранку», «14:00–15:30», "at 2 pm". Від першої до шостої без уточнення вважаємо пополудні: уночі подій майже не буває. */
const PART = '(?:\\s*(ранку|ночі|дня|вечора|a\\.?m\\.?|p\\.?m\\.?))'
const CLOCKS: RegExp[] = [
  /(?:^|\s)(?:(?:об?|на|з|at|from|@)\s+)?(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})$/,
  new RegExp(`(?:^|\\s)(?:(?:об?|на|at|@)\\s+)?(\\d{1,2}):(\\d{2})${PART}?$`),
  new RegExp(`(?:^|\\s)(?:об?|at|@)\\s+(\\d{1,2})(?:\\.(\\d{2}))?${PART}?$`),
  /(?:^|\s)(\d{1,2})()\s*(a\.?m\.?|p\.?m\.?)$/,
]
function clockWord(words: string[]): { min: Min; long: Min | null; used: number } | null {
  const s = words.slice(-4).join(' ').toLowerCase()
  for (const [i, r] of CLOCKS.entries()) {
    const m = s.match(r)
    if (!m) continue
    const used = m[0].trim().split(/\s+/).length, clock = (h: string, x: string | undefined) => (+h < 24 && +(x ?? 0) < 60 ? +h * 60 + +(x ?? 0) : -1)
    let min = clock(m[1]!, m[2])
    if (min < 0) return null
    if (i === 0) {
      const end = clock(m[3]!, m[4])
      return end < 0 ? null : { min, long: (end - min + 1440) % 1440 || null, used }
    }
    const part = m[3]?.replace(/\./g, ''), h = +m[1]!
    if (part && (h > 12 || h < 1 && part !== 'ночі')) return part === 'дня' || part === 'вечора' || part === 'pm' ? { min, long: null, used } : null
    if (part === 'pm' || part === 'дня' || part === 'вечора') min += h === 12 ? (part === 'вечора' ? -720 : 0) : 720
    else if (part) min -= h === 12 ? 720 : 0
    else if (i === 2 && !m[2] && h >= 1 && h <= 6) min += 720
    return { min, long: null, used }
  }
  return null
}

/** now: котра година за календарем. Без неї «о 14:00» вважаємо ще попереду. */
export function parseThought(line: string, today: Day, now: Clock = { day: today, min: 0 }): Thought | null {
  let words = line.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return null
  let estimateMin: Min | null = null
  let when: When | null = null
  let clock: ReturnType<typeof clockWord> = null
  let hour: string[] = []
  for (let i = 0; i < 3; i++) {
    const c: ReturnType<typeof clockWord> = clock === null && words.length > 1 ? clockWord(words) : null
    // «До 14:00» є строком, а не подією: година лишається в назві.
    if (c && c.used < words.length && !TILL.test(words.at(-c.used - 1)!.toLowerCase())) { clock = c; hour = words.slice(-c.used); words = words.slice(0, -c.used); continue }
    const t: ReturnType<typeof timeWord> = estimateMin === null && words.length > 1 ? timeWord(words) : null
    if (t && t.used < words.length) { estimateMin = t.min; words = words.slice(0, -t.used); continue }
    const d: When | null = when === null && words.length > 1 ? dayWord(words, today) : null
    if (d && d.used < words.length) { when = d; words = words.slice(0, -d.used); continue }
    break
  }
  if (clock && when?.due) { words.push(...hour); clock = null } // «здати до п'ятниці о 18:00»: годину строку людина бачить у назві
  const title = words.join(' ').replace(/[,;\s]+$/, '').slice(0, 300)
  if (!title) return null
  const on = when && !when.due ? when.day : null
  // Названий день беремо як є. Без нього це найближча така година.
  const at = clock && { day: on && (on !== now.day || clock.min > now.min) && on >= now.day ? on : clock.min > now.min ? now.day : addDays(now.day, 1), min: clock.min }
  return { title: title[0]!.toUpperCase() + title.slice(1), estimateMin: estimateMin ?? clock?.long ?? null, due: when?.due ? when.day : null, on: at ? null : on, at }
}

/** Кілька думок одразу: по одній на рядок або через крапку з комою. */
export const parseThoughts = (text: string, today: Day, now?: Clock): Thought[] =>
  text.split(/\r?\n|;/).map(s => parseThought(s.replace(/^\s*[-–•*]\s+/, ''), today, now)).filter((t): t is Thought => t !== null)
