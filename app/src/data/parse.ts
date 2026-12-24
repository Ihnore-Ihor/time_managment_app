/** Думка одним рядком: «Подзвонити мамі 15 хв завтра». Розуміє лише час і день наприкінці, решту лишає як є. */
import { addDays, weekday, type Day, type Min } from '@app/rules'

/**
 * due: «до п'ятниці», тобто строк. on: «у п'ятницю», «завтра», тобто день, коли робити.
 * «На п'ятницю» лишається в назві: «квитки на п'ятницю» і «звіт на п'ятницю» означають різне.
 */
export interface Thought { title: string; estimateMin: Min | null; due: Day | null; on: Day | null }
type When = { day: Day; due: boolean; used: number }

const WD: [RegExp, number][] = [
  [/^понеділ(ок|ка)$/, 0], [/^вівтор(ок|ка)$/, 1], [/^серед[иу]$/, 2], [/^четвер(га)?$/, 3], [/^п['ʼ’]?ятниц[юі]$/, 4], [/^субот[уи]$/, 5], [/^неділ[юі]$/, 6],
]
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']

function dayWord(words: string[], today: Day): When | null {
  const last = words.at(-1)!.toLowerCase(), prev = words.at(-2)?.toLowerCase()
  const pre = (i: number) => words.at(-1 - i)?.toLowerCase() ?? ''
  const near = { сьогодні: 0, завтра: 1, післязавтра: 2 }[last]
  if (near !== undefined) return { day: addDays(today, near), due: pre(1) === 'до', used: /^(до|на)$/.test(pre(1)) ? 2 : 1 }
  // День тижня без прийменника може бути частиною назви: «Кіно неділя».
  const wd = WD.find(([r]) => r.test(last))
  if (wd && /^(до|у|в)$/.test(pre(1))) return { day: addDays(today, ((wd[1] - weekday(today) + 6) % 7) + 1), due: pre(1) === 'до', used: 2 }
  const m = MONTHS.indexOf(last)
  if (m >= 0 && prev && /^\d{1,2}$/.test(prev)) {
    const d = Number(prev), y = Number(today.slice(0, 4))
    const make = (year: number): Day | null => {
      const s = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const t = new Date(`${s}T00:00:00Z`)
      return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null
    }
    const own = make(y)
    const day = own && own >= today ? own : make(y + 1)
    return day && pre(2) !== 'на' ? { day, due: pre(2) === 'до', used: pre(2) === 'до' ? 3 : 2 } : null
  }
  return null
}

function timeWord(words: string[]): { min: Min; used: number } | null {
  const s = words.slice(-4).join(' ').toLowerCase()
  const tries: [RegExp, (m: RegExpMatchArray) => number][] = [
    [/(?:^|\s)(\d+)\s*год(?:ин[аиу]?)?\.?\s+(\d+)\s*хв(?:илин[аиу]?)?\.?$/, m => +m[1]! * 60 + +m[2]!],
    [/(?:^|\s)(\d+(?:[.,]\d)?)\s*год(?:ин[аиу]?)?\.?$/, m => Math.round(+m[1]!.replace(',', '.') * 60)],
    [/(?:^|\s)(\d+)\s*хв(?:илин[аиу]?)?\.?$/, m => +m[1]!],
    [/(?:^|\s)(?:на\s+)?пів\s*години$/, () => 30],
    [/(?:^|\s)(?:на\s+)?годин[ау]$/, () => 60],
  ]
  for (const [r, f] of tries) {
    const m = s.match(r)
    if (!m) continue
    const min = f(m)
    if (min < 1 || min > 24 * 60) return null
    return { min, used: m[0].trim().split(/\s+/).length }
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
