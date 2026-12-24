/**
 * Думка одним рядком: «Подзвонити мамі 15 хв завтра», "Call mom 15 min tomorrow".
 * Розуміє лише час і день наприкінці, решту лишає як є. Обидві мови працюють завжди:
 * людина може записати думку українською і в англійській програмі.
 */
import { addDays, weekday, type Day, type Min } from '@app/rules'

/**
 * due: «до п'ятниці», тобто строк. on: «у п'ятницю», «завтра», тобто день, коли робити.
 * «На п'ятницю» й "for Friday" лишаються в назві: «квитки на п'ятницю» і «звіт на п'ятницю» означають різне.
 */
export interface Thought { title: string; estimateMin: Min | null; due: Day | null; on: Day | null }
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

export function parseThought(line: string, today: Day): Thought | null {
  let words = line.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return null
  let estimateMin: Min | null = null
  let when: When | null = null
  for (let i = 0; i < 2; i++) {
    const t: ReturnType<typeof timeWord> = estimateMin === null && words.length > 1 ? timeWord(words) : null
    if (t && t.used < words.length) { estimateMin = t.min; words = words.slice(0, -t.used); continue }
    const d: When | null = when === null && words.length > 1 ? dayWord(words, today) : null
    if (d && d.used < words.length) { when = d; words = words.slice(0, -d.used); continue }
    break
  }
  const title = words.join(' ').replace(/[,;\s]+$/, '').slice(0, 300)
  return title ? { title: title[0]!.toUpperCase() + title.slice(1), estimateMin, due: when?.due ? when.day : null, on: when && !when.due ? when.day : null } : null
}

/** Кілька думок одразу: по одній на рядок або через крапку з комою. */
export const parseThoughts = (text: string, today: Day): Thought[] =>
  text.split(/\r?\n|;/).map(s => parseThought(s.replace(/^\s*[-–•*]\s+/, ''), today)).filter((t): t is Thought => t !== null)
