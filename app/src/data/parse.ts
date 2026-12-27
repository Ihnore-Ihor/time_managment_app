/**
 * Думка одним рядком: «Подзвонити мамі 15 хв завтра», «Лікар у пʼятницю о 14:00», "Call mom 15 min tomorrow".
 * Розуміє лише час, день і годину наприкінці, решту лишає як є. Обидві мови працюють завжди:
 * людина може записати думку українською і в англійській програмі.
 */
import { addDays, daysBetween, estimated, monthSpan, nextMonth, repeatOf, seasonSpan, weekday, type Clock, type Day, type Happening, type Min, type Pace, type Repeat, type Rough, type Span } from '@app/rules'

/**
 * due: «до п'ятниці», тобто строк. on: «у п'ятницю», «завтра», тобто день, коли робити.
 * «На п'ятницю» й "for Friday" лишаються в назві: «квитки на п'ятницю» і «звіт на п'ятницю» означають різне.
 */
export interface Thought { title: string; estimateMin: Min | null; /** «1–3 год»; у estimateMin тоді його середина. */ rough: Rough | null; due: Day | null; on: Day | null; /** «О 14:00»: подія, що станеться сама. День тут за календарем. */ at: Clock & Pick<Happening, 'noHour' | 'to' | 'along'> | null; /** «Щовівторка», «тричі на тиждень». */ repeat: Repeat | null; /** «По годині на день», «потроху». */ pace: Pace | null; /** «Колись», «у лютому», «після екзамену». */ vague: Vague | null }
type When = { day: Day; due: boolean; used: number }
/**
 * Дня ще немає, але щось уже відомо. span: «у лютому», «влітку», «наступного тижня». after: «після останнього екзамену», «коли будуть гроші»,
 * разом зі словом-зв'язкою, щоб умова читалась так, як її записано; day: дата цієї умови, якщо її названо. someday: «колись».
 */
export interface Vague { span: Span | null; after: { what: string; day: Day | null } | null; someday: boolean }

const NEAR: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2, today: 0, tonight: 0, tomorrow: 1 }
const WD: [RegExp, number][] = [
  [/^(понеділ(ок|ка)|mon(day)?)$/, 0], [/^(вівтор(ок|ка)|tue(s(day)?)?)$/, 1], [/^(серед[иу]|wed(nesday)?)$/, 2], [/^(четвер(га)?|thu(r(s(day)?)?)?)$/, 3],
  [/^(п['ʼ’]?ятниц[юі]|fri(day)?)$/, 4], [/^(субот[уи]|sat(urday)?)$/, 5], [/^(неділ[юі]|sun(day)?)$/, 6],
]
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня']
const MONTHS_EN = [/^jan(uary)?$/, /^feb(ruary)?$/, /^mar(ch)?$/, /^apr(il)?$/, /^may$/, /^june?$/, /^july?$/, /^aug(ust)?$/, /^sept?(ember)?$/, /^oct(ober)?$/, /^nov(ember)?$/, /^dec(ember)?$/]
const monthOf = (w: string): number => { const uk = MONTHS.indexOf(w); return uk >= 0 ? uk : MONTHS_EN.findIndex(r => r.test(w.replace(/\.$/, ''))) }

/** Слово перед днем: строк, день, коли робити, або частина назви. */
const TILL = /^(до|by|until|till|due)$/, AROUND = /^(до|після|перед|by|until|till|due|after|before)$/, ON = /^(у|в|on)$/, FOR = /^(на|for)$/

/** «Наступного» вівторка є днем наступного тижня, так само як «наступного тижня» є тим тижнем; «цього» є найближчим. */
const NEXT_ONE = /^(наступн(ий|ого|ої|у|а)|next)$/, THIS_ONE = /^(ц(ей|ього|ієї|ю|я)|this|coming)$/
/** «Через два дні», "in 3 weeks": стільки днів. «Через день» і «через два тижні» з повторенням тут не плутаємо: ритм читається раніше. */
const AHEAD_IN: [RegExp, number][] = [[/^(день|дні|днів|days?)$/, 1], [/^(тиждень|тижні|тижнів|weeks?)$/, 7]]
const COUNT: Record<string, number> = { один: 1, два: 2, три: 3, чотири: 4, пʼять: 5, "п'ять": 5, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }

/** hour: у рядку вже названо годину, тож «05.01» і «Monday» поруч із нею є днем, а не частиною назви. */
function dayWord(words: string[], today: Day, hour = false): When | null {
  const at = (i: number) => words.at(-1 - i)?.toLowerCase().replace(/,$/, '') ?? '', last = at(0)
  if (Object.hasOwn(NEAR, last)) return { day: addDays(today, NEAR[last]!), due: TILL.test(at(1)), used: TILL.test(at(1)) || FOR.test(at(1)) ? 2 : 1 }
  // День тижня без прийменника може бути частиною назви: «Кіно неділя».
  const wd = WD.find(([r]) => r.test(last))
  if (wd && (NEXT_ONE.test(at(1)) || THIS_ONE.test(at(1)))) {
    const near = addDays(today, ((wd[1] - weekday(today) + 6) % 7) + 1), day = NEXT_ONE.test(at(1)) ? addDays(today, 7 - weekday(today) + wd[1]) : near, pre = at(2)
    return FOR.test(pre) || /^(після|перед|after|before)$/.test(pre) ? null : { day, due: TILL.test(pre), used: TILL.test(pre) || ON.test(pre) ? 3 : 2 }
  }
  const unit = AHEAD_IN.find(([r]) => r.test(last)), many = COUNT[at(1)] ?? (/^\d{1,2}$/.test(at(1)) ? Number(at(1)) : 0)
  if (unit && many && /^(через|in)$/.test(at(2))) return { day: addDays(today, many * unit[1]), due: false, used: 3 }
  if (last === 'тиждень' && at(1) === 'через') return { day: addDays(today, 7), due: false, used: 2 }
  // «05.01», «5.01.2027». Без року й години «2.10» може бути й номером версії, тож там потрібні обидва нулі.
  const dot = last.match(/^(\d{1,2})\.(0[1-9]|1[0-2])(?:\.(\d{4}|\d{2}))?$/)
  if (dot && (dot[3] || hour || dot[1]!.length === 2)) {
    const pre = at(1), of = (y: number) => { const s = `${y}-${dot[2]}-${dot[1]!.padStart(2, '0')}`, t = new Date(`${s}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null }
    const y = Number(today.slice(0, 4)), own = of(dot[3] ? Number(dot[3].length === 2 ? `20${dot[3]}` : dot[3]) : y), day = dot[3] ? own : own && own >= today ? own : of(y + 1)
    return !day || day < today || FOR.test(pre) ? null : { day, due: TILL.test(pre), used: TILL.test(pre) || pre === 'on' ? 2 : 1 }
  }
  if (wd && hour && /^[a-z]/.test(last) && !AROUND.test(at(1)) && !FOR.test(at(1)) && !ON.test(at(1))) return { day: addDays(today, ((wd[1] - weekday(today) + 6) % 7) + 1), due: false, used: 1 }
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
/** Числа словами перед годинами: «чотири години», "three hours". */
const WORDS: Record<string, number> = { одну: 1, дві: 2, двох: 2, три: 3, трьох: 3, чотири: 4, чотирьох: 4, "п'ять": 5, 'пʼять': 5, шість: 6, півтори: 1.5, півтора: 1.5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
const TIMES: [RegExp, (m: RegExpMatchArray) => number][] = [
  [new RegExp(`${FROM}(\\d+)\\s*${H}\\s*(?:and\\s+)?(\\d+)\\s*(?:${M}|m)$`), m => +m[1]! * 60 + +m[2]!],
  [new RegExp(`${FROM}(\\d+(?:[.,]\\d)?)\\s*${H}$`), m => Math.round(+m[1]!.replace(',', '.') * 60)],
  [new RegExp(`${FROM}(\\d+)\\s*${M}$`), m => +m[1]!],
  [/(?:^|\s)(?:на\s+)?пів\s*години$/, () => 30],
  [/(?:^|\s)(?:на\s+)?годин[ауі]$/, () => 60],
  [/(?:^|\s)(?:на\s+)?(?:півтори\s*години|півтора\s*години|півтори\s*год)$/, () => 90],
  [new RegExp(`(?:^|\\s)(?:на\\s+|for\\s+)?(${Object.keys(WORDS).join('|')})\\s*${H}$`), m => WORDS[m[1]!]! * 60],
  [/(?:^|\s)(?:for\s+)?half an? hour$/, () => 30],
  [/(?:^|\s)(?:for\s+)?an hour and a half$/, () => 90],
  [/(?:^|\s)(?:for\s+)?(?:an|one) hour$/, () => 60],
]
/** Тривалість наприкінці рядка: скільки хвилин і де вона починається. */
function timeAt(s: string): { min: Min; from: number } | null {
  for (const [r, f] of TIMES) {
    const m = s.match(r)
    if (!m) continue
    const min = f(m)
    return min < 1 || min > 100 * 60 ? null : { min, from: m.index! + m[0].length - m[0].trimStart().length }
  }
  return null
}
const words1 = (s: string) => s.trim().split(/\s+/).length
/** Стоїть перед оцінкою й лише каже, що вона на око: іде з назви разом із нею. */
const NEARLY = /^(десь|приблизно|орієнтовно|близько|мабуть|може|~|about|around|roughly|approximately|maybe)$/
/** Після цього «3–5» є номерами, а не годинами. */
const NUMBERED = /^(розділ\p{L}*|глав\p{L}*|тем[аиу]|урок\p{L}*|задач\p{L}*|вправ\p{L}*|частин\p{L}*|лаб\p{L}*|квитк\p{L}*|білет\p{L}*|стор\p{L}*|пункт\p{L}*|№|§|chapters?|units?|lessons?|parts?|tasks?|pages?|sections?|exercises?)$/u

/**
 * «1–3 год», «30 хв – 1 год», «від 1 до 3 годин», «годину-дві», "an hour or two". Одиниця може стояти лише з одного боку.
 * Кінці читаються тими самими правилами, що й звичайна тривалість.
 */
function roughWord(words: string[]): { rough: Rough; used: number } | null {
  const s = words.slice(-9).join(' ').toLowerCase()
  for (const link of [...s.matchAll(/\s*[-–—]\s*|\s(?:до|або|чи|to|or|and)\s/g)].reverse()) {
    const left = s.slice(0, link.index), right = s.slice(link.index + link[0].length), num = (x: string | undefined) => (x === undefined ? 0 : WORDS[x] ?? (/^\d+([.,]\d)?$/.test(x) ? Number(x.replace(',', '.')) : 0))
    const b = timeAt(right), a = timeAt(left), last = left.split(' ').at(-1), bare = num(last), more = num(right)
    let from = 0, to = 0, start = 0
    if (b?.from === 0) {
      to = b.min
      if (a) { from = a.min; start = a.from } else { from = bare * (new RegExp(`${M}$`).test(right) ? 1 : 60); start = left.length - last!.length }
    } else if (a && more && /\p{L}/u.test(right)) { from = a.min; to = more * 60; start = a.from } // «годину-дві»
    if (from < 1 || to <= from || to > 100 * 60) continue
    if (!a && from >= 13 * 60 && to <= 24 * 60) return null // «лекція 14–16 год» є годинами на годиннику
    let used = words1(s.slice(start)), pre = clean(words.at(-used - 1))
    if (link[0].trim() === 'and' && pre !== 'between') continue
    if (NUMBERED.test(pre)) return null
    if (/^(від|з|із|from|between|for)$/.test(pre)) { used++; pre = clean(words.at(-used - 1)) }
    return { rough: { from: Math.round(from), to: Math.round(to) }, used }
  }
  return null
}
function timeWord(words: string[]): { min: Min; rough: Rough | null; used: number } | null {
  const s = words.slice(-6).join(' ').toLowerCase(), r = roughWord(words), t = r ? null : timeAt(s)
  if (!r && !t) return null
  const used = r ? r.used : words1(s.slice(t!.from)), near = NEARLY.test(clean(words.at(-used - 1))) ? 1 : 0
  return { min: r ? estimated(r.rough).estimateMin! : t!.min, rough: r?.rough ?? null, used: used + near }
}

/** «О 14:00», «о 9 ранку», «14:00–15:30», "at 2 pm". Від першої до шостої без уточнення вважаємо пополудні: уночі подій майже не буває. */
const PART = '(?:\\s*(ранку|ночі|дня|вечора|a\\.?m\\.?|p\\.?m\\.?))'
const CLOCKS: RegExp[] = [
  /(?:^|\s)(?:(?:об?|[ув]|на|з|at|from|@)\s+)?(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})$/,
  new RegExp(`(?:^|\\s)(?:(?:об?|[ув]|на|at|@)\\s+)?(\\d{1,2}):(\\d{2})${PART}?$`),
  new RegExp(`(?:^|\\s)(?:об?|at|@)\\s+(\\d{1,2})(?:\\.(\\d{2}))?${PART}?$`),
  /(?:^|\s)(\d{1,2})()\s*(a\.?m\.?|p\.?m\.?)$/,
  /(?:^|\s)[ув]\s+(\d{1,2})()\s*(ранку|ночі|дня|вечора)$/,
]
/** «Tonight at 7», "at 8 tonight": вечір уже названо, тож це 19:00 і сьогодні. */
function clockWord(words: string[]): { min: Min; long: Min | null; used: number; late?: boolean } | null {
  const late = clean(words.at(-1)) === 'tonight', hour = hourWord(late ? words.slice(0, -1) : words)
  if (!hour) return null
  const eve = late || clean(words.at(-1 - hour.used)) === 'tonight'
  // «Tonight» лишається в рядку: день із нього прочитає dayWord.
  if (eve && hour.min >= 5 * 60 && hour.min < 12 * 60) hour.min += 720
  return { ...hour, late }
}
function hourWord(words: string[]): { min: Min; long: Min | null; used: number; late?: boolean } | null {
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

/* ---------- не один раз і не за один день ---------- */

const clean = (w: string | undefined) => w?.toLowerCase().replace(/[.,;]+$/, '') ?? ''
/** Те, що стоїть перед ритмом і робить його частиною назви: «меню на щодня», "plan for every day". */
const NAMED = /^(на|для|про|за|не|for|about|of|not)$/
const NUM: Record<string, number> = { один: 1, одного: 1, два: 2, дві: 2, три: 3, чотири: 4, пʼять: 5, "п'ять": 5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
const numOf = (w: string): number => NUM[w] ?? (/^\d{1,3}$/.test(w) ? Number(w) : 0)
const wdOf = (w: string): number => WD.find(([r]) => r.test(w))?.[1] ?? -1
const PLURAL_UK = [/^понеділках$/, /^вівторках$/, /^середах$/, /^четвергах$/, /^п['ʼ’]?ятницях$/, /^суботах$/, /^неділях$/]

/** month: число місяця візьмемо з названого дня, а як його немає, то сьогоднішнє. */
type Often = { r: Partial<Repeat> | 'month' | 'year'; used: number }

/** «щовівторка й щочетверга», «по середах», «кожної суботи», "every Tue and Thu", "on Sundays". */
function weekdays(words: string[]): Often | null {
  const days: number[] = []
  let kind = '', used = 0
  for (let i = words.length - 1; i >= 0; i--) {
    const w = clean(words[i])
    if (days.length && /^(і|й|та|and|&|плюс)$/.test(w)) continue
    const each = w.startsWith('що') ? wdOf(w.slice(2)) : -1, many = PLURAL_UK.findIndex(r => r.test(w)), en = /^[a-z]+s$/.test(w) && w !== 'tues' && w !== 'thurs' ? wdOf(w.slice(0, -1)) : -1, one = wdOf(w)
    const d = each >= 0 ? each : many >= 0 ? many : en >= 0 ? en : one
    if (d < 0) break
    days.push(d); used = words.length - i
    kind = each >= 0 ? 'each' : many >= 0 ? 'many' : en >= 0 ? 'en' : 'one'
    if (each >= 0 && i > 0 && !/^(і|й|та|плюс)$/.test(clean(words[i - 1])) && !/,$/.test(words[i - 1]!) && !clean(words[i - 1]).startsWith('що')) break
  }
  if (!days.length) return null
  const pre = clean(words.at(-used - 1))
  if (kind === 'each') return { r: { days }, used }
  if (kind === 'many') return pre === 'по' ? { r: { days }, used: used + 1 } : null
  if (/^(кожен|кожного|кожної|кожну|every|each)$/.test(pre)) return { r: { days }, used: used + 1 }
  return kind === 'en' ? { r: { days }, used: used + (pre === 'on' ? 1 : 0) } : null
}

const OFTEN: [RegExp, (m: RegExpMatchArray) => Often['r'] | null][] = [
  [/(?:^|\s)(?:щодня|кожного дня|кожен день|щоденно|every day|daily|each day)$/, () => ({ everyDays: 1 })],
  [/(?:^|\s)(?:щобудня|по буднях|у будні|в будні|every weekday|on weekdays)$/, () => ({ days: [0, 1, 2, 3, 4] })],
  [/(?:^|\s)(?:щовихідних|по вихідних|every weekend|on weekends)$/, () => ({ days: [5, 6] })],
  [/(?:^|\s)(?:через день|every other day)$/, () => ({ everyDays: 2 })],
  [/(?:^|\s)(?:щотижня|кожного тижня|кожен тиждень|every week|weekly)$/, () => ({ everyDays: 7 })],
  // «Через тиждень» найчастіше означає день, а не ритм: «зустріч через тиждень». Ритм кажуть «раз на два тижні».
  [/(?:^|\s)(?:every other week|biweekly)$/, () => ({ everyDays: 14 })],
  [/(?:^|\s)(?:щомісяця,?|кожного місяця,?) (?:до )?(\d{1,2})(?:-го)?(?: числа)?$/, m => ({ date: +m[1]! })],
  [/(?:^|\s)(?:кожного )?(\d{1,2})(?:-го)? числа(?: щомісяця| кожного місяця)?$/, m => (/кожного|щомісяця/.test(m[0]) ? { date: +m[1]! } : null)],
  [/(?:^|\s)(?:every month|monthly) on the (\d{1,2})(?:st|nd|rd|th)?$/, m => ({ date: +m[1]! })],
  [/(?:^|\s)on the (\d{1,2})(?:st|nd|rd|th)? (?:of every month|every month|of each month|monthly)$/, m => ({ date: +m[1]! })],
  [/(?:^|\s)(?:щомісяця|кожного місяця|every month|monthly)$/, () => 'month'],
  [/(?:^|\s)(?:щороку|кожного року|раз на рік|every year|yearly|annually|once a year)$/, () => 'year'],
  [/(?:^|\s)(?:раз на місяць|once a month)$/, () => ({ everyDays: 30 })],
  [/(?:^|\s)(?:раз|once) (?:на|a|per) (?:тиждень|week)$/, () => ({ times: 1 })],
  [/(?:^|\s)(?:двічі|twice) (?:на|a|per) (?:тиждень|week)$/, () => ({ times: 2 })],
  [/(?:^|\s)тричі на тиждень$/, () => ({ times: 3 })],
  [/(?:^|\s)(\S+) (?:раз(?:и|ів)?|times) (?:на|a|per) (?:тиждень|week)$/, m => { const n = numOf(m[1]!); return n > 0 && n <= 7 ? { times: n } : null }],
  [/(?:^|\s)(\d)x (?:a |per )?week$/, m => ({ times: +m[1]! })],
  [/(?:^|\s)(?:раз на|кожні|every) (\S+) (?:день|дні|днів|days)$/, m => { const n = numOf(m[1]!); return n > 0 ? { everyDays: n } : null }],
  [/(?:^|\s)(?:раз на|кожні|every) (\S+) (?:тижні|тижнів|weeks)$/, m => { const n = numOf(m[1]!); return n > 0 && n < 30 ? { everyDays: n * 7 } : null }],
]
function oftenWord(words: string[]): Often | null {
  const s = words.slice(-6).map(clean).join(' ')
  let out = weekdays(words)
  for (const [r, f] of OFTEN) {
    if (out) break
    const m = s.match(r), what = m && f(m)
    if (what) out = { r: what, used: m[0].trim().split(/\s+/).length }
  }
  return out && !NAMED.test(clean(words.at(-out.used - 1))) ? out : null
}

/** «По годині на день», "30 min a day", «потроху», "little by little". */
function paceWord(words: string[]): { min: Min | null; used: number } | null {
  const s = words.slice(-3).map(clean).join(' '), soft = s.match(/(?:^|\s)(потроху|потрошку|помалу|частинами|little by little|bit by bit|gradually)$/), day = s.match(/(?:^|\s)(на день|в день|a day|per day|each day)$/)
  if (soft) return { min: null, used: soft[1]!.split(' ').length }
  const time = day && timeWord(words.slice(0, -2))
  return time ? { min: time.min, used: time.used + 2 + (clean(words.at(-time.used - 3)) === 'по' ? 1 : 0) } : null
}

/* ---------- кілька днів поспіль ---------- */

/** Те, що займає всі свої дні саме: поїздка, конференція. Решта з проміжком дат є справою «десь тоді». */
const AWAY = /(відпустк|поїзд|поїхат|з['ʼ’]?їзд|подорож|відрядж|конференц|фестивал|табір|табор|канікул|похід|гост[іе]|збори|карпат|виставк|хакатон|форум|сплав|курорт|\bморе\b|\btrips?\b|travel|vacation|holidays?|conference|\bcamp|festival|retreat|hackathon|\bvisit|guests|\bfair\b|\bexpo|cruise|\bhik(e|ing)\b)/i
/** Гості й виставка решті справ не заважають. */
const BESIDE = /(гост[іе]|виставк|guests|visitors|\bfair\b|\bexpo|exhibition)/i
const DO = /(ти|тися|тись)$/

/** «з 3 до 7 січня», «28 грудня – 3 січня», «з понеділка до пʼятниці», "January 3-7", "from Dec 28 to Jan 3". */
function tripWord(words: string[], today: Day): { from: Day; to: Day; used: number } | null {
  const s = words.slice(-8).map(clean).join(' ')
  const of = (m: number, d: number, after: Day): Day | null => {
    for (const y of [Number(after.slice(0, 4)), Number(after.slice(0, 4)) + 1]) {
      const day = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      if (day >= after && new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day) return day
    }
    return null
  }
  const valid = (d: number) => d >= 1 && d <= 31, len = (m: RegExpMatchArray) => m[0].trim().split(/\s+/).length
  const make = (m: RegExpMatchArray, a: [string, number], b: [string, number]) => {
    const ma = monthOf(a[0]), mb = monthOf(b[0])
    if (ma < 0 || mb < 0 || !valid(a[1]) || !valid(b[1])) return null
    try {
      const to = of(mb, b[1], today), from = to && (of(ma, a[1], addDays(to, -120)) ?? null)
      return from && to && from < to ? { from, to, used: len(m) } : null
    } catch { return null }
  }
  let m = s.match(/(?:^|\s)(?:(?:від|з|із)\s+)?(\d{1,2})\s*(?:[-–—]|до|по)\s*(\d{1,2})\s+([а-яіїєґ]+)$/)
  if (m) return make(m, [m[3]!, +m[1]!], [m[3]!, +m[2]!])
  m = s.match(/(?:^|\s)(?:(?:від|з|із)\s+)?(\d{1,2})\s+([а-яіїєґ]+)\s*(?:[-–—]|до|по)\s*(\d{1,2})\s+([а-яіїєґ]+)$/)
  if (m) return make(m, [m[2]!, +m[1]!], [m[4]!, +m[3]!])
  m = s.match(/(?:^|\s)(?:from\s+)?([a-z]+)\.?\s+(\d{1,2})\s*(?:[-–—]|to)\s*(\d{1,2})$/)
  if (m) return make(m, [m[1]!, +m[2]!], [m[1]!, +m[3]!])
  m = s.match(/(?:^|\s)(?:from\s+)?([a-z]+)\.?\s+(\d{1,2})\s*(?:[-–—]|to)\s*([a-z]+)\.?\s+(\d{1,2})$/)
  if (m) return make(m, [m[1]!, +m[2]!], [m[3]!, +m[4]!])
  m = s.match(/(?:^|\s)(?:від|з|із|from)\s+(\S+)\s+(?:до|по|to|till|until)\s+(\S+)$/)
  const a = m ? wdOf(m[1]!) : -1, b = m ? wdOf(m[2]!) : -1
  if (!m || a < 0 || b < 0 || a === b) return null
  const from = addDays(today, (a - weekday(today) + 7) % 7)
  return { from, to: addDays(from, (b - a + 7) % 7), used: len(m) }
}

/* ---------- дня ще немає ---------- */

const IN_UK = ['січні', 'лютому', 'березні', 'квітні', 'травні', 'червні', 'липні', 'серпні', 'вересні', 'жовтні', 'листопаді', 'грудні']
const SEASON: [RegExp, number][] = [[/^(взимку|зими|winter)$/, 0], [/^(навесні|весни|spring)$/, 1], [/^(влітку|літа|summer)$/, 2], [/^(восени|осені|fall|autumn)$/, 3]]
const THIS = /^(цього|цієї|this)$/, NEXT = /^(наступного|наступної|next)$/
/** Перед приблизним часом стоїть «десь», «приблизно», "sometime": разом із ним і йде з назви. */
const ROUGH = /^(десь|приблизно|орієнтовно|sometime|around|probably|maybe|мабуть|може)$/

/** «До наступного тижня», "for next week", «план наступного тижня»: це не час справи, а частина назви. */
const PART_OF = /^(до|на|для|за|з|від|після|про|і|й|та|for|by|until|till|before|after|from|since|of|during|about|and|план|плани|звіт|бюджет|розклад|меню|графік|підсум\p{L}*|рахун\p{L}*|цілі|ціль|завдання|програма)$/u

/** Частина місяця: «на початку», «в середині», «наприкінці», "early", "mid", "late". */
function partOf(span: Span, part: number): Span {
  return part === 0 ? { from: span.from, to: addDays(span.from, 9) } : part === 1 ? { from: addDays(span.from, 10), to: addDays(span.from, 19) } : { from: addDays(span.from, 20), to: span.to }
}
/** Те, що вже минуло цього року, означає наступний. */
const ahead = (s: Span, today: Day): Span | null => (s.to >= today ? s : null)

function spanWord(words: string[], today: Day): { span: Span; used: number } | null {
  const at = (i: number) => words.at(-1 - i)?.toLowerCase().replace(/[.,]$/, '') ?? '', last = at(0)
  const out = (span: Span | null, used: number) => { if (!span || span.to < today || PART_OF.test(at(used))) return null; return { span, used: ROUGH.test(at(used)) ? used + 1 : used } }
  const week = (n: number): Span => { const mon = addDays(today, n * 7 - weekday(today)); return { from: mon, to: addDays(mon, 6) } }
  const year = (n: number): Span => ({ from: `${Number(today.slice(0, 4)) + n}-01-01`, to: `${Number(today.slice(0, 4)) + n}-12-31` })

  // «цього тижня», "next month", «наступного літа», "this summer"
  if (THIS.test(at(1)) || NEXT.test(at(1))) {
    const n = NEXT.test(at(1)) ? 1 : 0, used = /^(later|десь)$/.test(at(2)) ? 3 : 2
    if (/^(тижня|week)$/.test(last)) return out(week(n), used)
    if (/^(місяця|month)$/.test(last)) return out(monthSpan(today, n), used)
    if (/^(року|year)$/.test(last)) return out(year(n), used)
    const s = SEASON.find(([r]) => r.test(last))
    if (s) return out(seasonSpan(today, s[1], n === 1), used)
  }
  // «влітку», "in the summer", "in summer"
  const s = SEASON.find(([r]) => r.test(last))
  if (s && /^(взимку|навесні|влітку|восени)$/.test(last)) return out(seasonSpan(today, s[1]), 1)
  if (s && at(1) === 'in') return out(seasonSpan(today, s[1]), 2)
  if (s && at(1) === 'the' && at(2) === 'in') return out(seasonSpan(today, s[1]), 3)

  // «у лютому», "in February"
  const uk = IN_UK.indexOf(last)
  if (uk >= 0 && /^(у|в)$/.test(at(1))) return out(nextMonth(today, uk), 2)
  const en = MONTHS_EN.findIndex(r => r.test(last))
  if (en >= 0) {
    if (at(1) === 'in') return out(nextMonth(today, en), 2)
    const part = ['early', 'mid', 'late'].indexOf(at(1))
    if (part >= 0) return out(near(today, en, part), at(2) === 'in' ? 3 : 2)
    if (at(1) === 'of' && /^(beginning|start|middle|end)$/.test(at(2))) return out(near(today, en, /^(b|s)/.test(at(2)) ? 0 : at(2) === 'middle' ? 1 : 2), at(3) === 'the' ? 5 : 4)
  }
  // «на початку березня», «у середині», «наприкінці», «в кінці»
  const gen = MONTHS.indexOf(last)
  if (gen >= 0) {
    if (/^(наприкінці|вкінці)$/.test(at(1))) return out(near(today, gen, 2), 2)
    const part = /^початку$/.test(at(1)) ? 0 : /^середині$/.test(at(1)) ? 1 : /^кінці$/.test(at(1)) ? 2 : -1
    if (part >= 0 && /^(на|у|в)$/.test(at(2))) return out(near(today, gen, part), 3)
    // «від 3 до 20 лютого», «3–20 лютого», «між 3 і 20 лютого»
    const r = words.slice(-6, -1).join(' ').toLowerCase().match(/(?:^|\s)(?:(?:від|з|між)\s+)?(\d{1,2})\s*(?:[-–—]|до|і|й|та)\s*(\d{1,2})$/)
    if (r) return out(between(today, gen, +r[1]!, +r[2]!), r[0].trim().split(/\s+/).length + 1)
  }
  // "February 3-20", "between February 3 and 20"
  const e = words.slice(-6).join(' ').toLowerCase().match(/(?:^|\s)(?:(?:from|between)\s+)?([a-z]+)\.?\s+(\d{1,2})\s*(?:[-–—]|to|and)\s*(\d{1,2})$/)
  const m = e ? MONTHS_EN.findIndex(r => r.test(e[1]!)) : -1
  return m >= 0 ? out(between(today, m, +e![2]!, +e![3]!), e![0].trim().split(/\s+/).length) : null
}
function near(today: Day, m: number, part: number): Span | null {
  const s = partOf(nextMonth(today, m), part)
  return ahead(s, today) ?? partOf(monthSpan(today, 12), part)
}
function between(today: Day, m: number, a: number, b: number): Span | null {
  const s = nextMonth(today, m), max = Number(s.to.slice(8))
  if (a < 1 || b <= a || b > max) return null
  const span = { from: addDays(s.from, a - 1), to: addDays(s.from, b - 1) }
  return ahead(span, today)
}

/** Після цього в розпорядку дня справа не «чекає», це просто пора доби або частина назви. */
const DAILY = /^(обід|робот|пар[иу]?$|урок|школ|вечер|снідан|занят|лекці|змін[иу]$|душ|сн[ау]$|тренуван|опівн|опівд|годин|дзвінк|кав[иу]$|work|lunch|dinner|breakfast|supper|school|class|shower|gym|sleep|noon|midnight|hours|all$|that$|this$|tomorrow|coffee|training)/
/** «Спитати, коли здача»: тут «коли» є самою справою, а не умовою. */
const ASKING = /(спита|запита|дізна|з['ʼ’]?ясува|уточн|перевір|подив|глян|згада|скаж|сказа|напис|виріш|домов|знати|знайти|записати|ask|find|check|see\b|look|figure|tell|know|decide|learn|remember|write|note|plan\b)/
const WHEN_UK = /^(буд|стан|з['ʼ’]?яв|закінч|заверш|зда[мсє]|отрима|прийд|приїд|поверн|потепл|матиму|дадуть|скаж|відпов|дозвол|вийд|відкри|розта|випад|назбира|вистач|накопич|переїд|одужа|знайд|куплю|купимо)/
const WHEN_EN = /^(i|we|the|it|they|he|she|my|our|there)$/

/** «після останнього екзамену», «коли будуть гроші», "after the last exam", "once we agree". */
function afterWord(words: string[]): { what: string; used: number } | null {
  for (let used = 2; used <= Math.min(8, words.length - 1); used++) {
    const w = words.slice(-used).map(x => x.toLowerCase().replace(/[.,]$/, '')), before = words.slice(0, -used).join(' ').toLowerCase(), prev = before.split(' ').at(-1) ?? ''
    const link = w[0]!, next = w[1]!, key = /^(the|my|our|моєї|мого|моїх|нашої|нашого|своєї|свого)$/.test(next) ? w[2] ?? '' : next
    const phrase = () => ({ what: words.slice(-used).join(' ').replace(/[.,;]+$/, ''), used })
    if (link === 'після' || link === 'after') {
      // «Після 18:00», "look after the kids", "one after another", "the day after tomorrow"
      if (DAILY.test(key) || /^\d/.test(key) || key.length < 3 || /^another$/.test(key) || /\b(look|looks|looking|take|takes|named?|day|one|time|well)$/.test(before)) return null
      return WD.some(([r]) => r.test(key)) || /^(понеділка|вівторка|середи|четверга|п['ʼ’]?ятниці|суботи|неділі|свят|вихідних|weekend)/.test(key) ? null : phrase()
    }
    if (link === 'щойно' || link === 'once' && WHEN_EN.test(next) || link === 'як' && next === 'тільки' || link === 'коли' && WHEN_UK.test(next) || link === 'when' && WHEN_EN.test(next))
      return ASKING.test(before) || /,$/.test(prev) && ASKING.test(before) ? null : link === 'щойно' && used < 3 ? null : phrase()
  }
  return null
}

const DAYLIKE = /^(\d{1,2}[./]\d{1,2}([./]\d{2,4})?|понеділ(ок|ка)|вівтор(ок|ка)|серед[иу]|четвер(га)?|п['ʼ’]?ятниц[юі]|субот[уи]|неділ[юі]|(mon|tues|wednes|thurs|fri|satur|sun)day)$/
const NONE: Vague = { span: null, after: null, someday: false }

/** now: котра година за календарем. Без неї «о 14:00» вважаємо ще попереду. */
export function parseThought(line: string, today: Day, now: Clock = { day: today, min: 0 }): Thought | null {
  let words = line.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return null
  let estimateMin: Min | null = null, rough: Rough | null = null
  let when: When | null = null
  let clock: ReturnType<typeof clockWord> = null
  let hour: string[] = []
  let vague: Vague | null = null
  let often: Often['r'] | null = null
  let pace: { min: Min | null } | null = null
  let trip: { from: Day; to: Day } | null = null
  let each = false // «по 30 хв»: стільки щоразу, а не разом
  for (let i = 0; i < 6; i++) {
    const p: ReturnType<typeof paceWord> = pace === null && words.length > 1 ? paceWord(words) : null
    if (p && p.used < words.length) { pace = { min: p.min }; words = words.slice(0, -p.used); continue }
    const o: Often | null = often === null && vague === null && words.length > 1 ? oftenWord(words) : null
    if (o && o.used < words.length) { often = o.r; words = words.slice(0, -o.used); continue }
    const z: ReturnType<typeof tripWord> = trip === null && when === null && vague === null && often === null && words.length > 1 ? tripWord(words, today) : null
    if (z && z.used < words.length) {
      const name = words.slice(0, -z.used).join(' '), away = AWAY.test(name), short = daysBetween(z.from, z.to) < 14
      if (!ROUGH.test(clean(words.at(-z.used - 1))) && z.to >= today && (away || short && /[а-яіїєґ]/i.test(name) && !DO.test(clean(words[0])))) { trip = { from: z.from, to: z.to }; words = words.slice(0, -z.used); continue }
    }
    const c: ReturnType<typeof clockWord> = clock === null && words.length > 1 ? clockWord(words) : null
    // «До 14:00» і «після 14:00» не подія о цій годині: вона лишається в назві.
    // «В 9 ранку і в 6 вечора» є двома годинами: одну з них вибрати нема з чого.
    if (c && c.used < words.length && !AROUND.test(words.at(-c.used - 1)!.toLowerCase()) && !/^(і|й|та|або|чи|and|or)$/.test(clean(words.at(-c.used - 1)))) {
      const cut = c.late ? words.slice(0, -1) : words
      clock = c; hour = cut.slice(-c.used); words = [...cut.slice(0, -c.used), ...(c.late ? ['tonight'] : [])]
      continue
    }
    const t: ReturnType<typeof timeWord> = estimateMin === null && words.length > 1 ? timeWord(words) : null
    if (t && t.used < words.length) { estimateMin = t.min; rough = t.rough; words = words.slice(0, -t.used); if (words.length > 1 && clean(words.at(-1)) === 'по') { each = true; words = words.slice(0, -1) } else if (words.length > 1 && /^(за|на)$/.test(clean(words.at(-1)))) words = words.slice(0, -1); continue }
    // Точний день або година вже є: приблизне тут нічого не додає.
    const cur = vague as Vague | null, free: boolean = clock === null && trip === null && words.length > 1 && !cur?.someday
    const g: ReturnType<typeof spanWord> = free && !cur?.span && (when === null || when.due) ? spanWord(words, today) : null
    if (g && g.used < words.length) { vague = { ...(cur ?? NONE), span: g.span }; words = words.slice(0, -g.used); continue }
    if (free && !vague && when === null) {
      const n = /^(колись|коли-небудь|коли-нибудь|someday|sometime|eventually)[.,!]?$/i.test(words.at(-1)!) ? 1 : /^some day[.,!]?$/i.test(words.slice(-2).join(' ')) ? 2 : 0
      if (n && n < words.length) { vague = { ...NONE, someday: true }; words = words.slice(0, -n); continue }
    }
    const d: When | null = when === null && trip === null && vague === null && words.length > 1 ? dayWord(words, today, clock !== null) : null
    if (d && d.used < words.length) { when = d; words = words.slice(0, -d.used); continue }
    // «Після сесії 20 червня»: далека дата належить умові. Близька («після зустрічі завтра») є днем самої справи.
    const far: Day | null = when && !when.due && when.day > addDays(today, 7) ? when.day : null
    const f: ReturnType<typeof afterWord> = free && !cur?.after && (when === null || when.due || far) ? afterWord(words) : null
    if (f && f.used < words.length) { vague = { ...(cur ?? NONE), after: { what: f.what, day: far } }; if (far) when = null; words = words.slice(0, -f.used); continue }
    break
  }
  // Поруч із годиною лишилось щось схоже на день, якого ми не прочитали («1/5 at 10»): краще година в назві, ніж чужий день.
  if (clock && (when?.due || !when && !trip && often === null && DAYLIKE.test(clean(words.at(-1))))) { words.push(...hour); clock = null } // «здати до п'ятниці о 18:00»: годину строку людина бачить у назві
  const title = words.join(' ').replace(/(?:[,;\s]|\s[-–—])+$/, '').slice(0, 300)
  if (!title) return null
  // «Підготовка до тесту 15 січня потроху»: названий день тут є строком, а не днем, коли все зробити.
  if (when && !when.due && !clock && (pace || each)) when = { ...when, due: true }
  const on = when && !when.due ? when.day : null
  // Названий день беремо як є. Без нього це найближча така година.
  const hourAt = clock && { day: on && (on !== now.day || clock.min > now.min) && on >= now.day ? on : clock.min > now.min ? now.day : addDays(now.day, 1), min: clock.min }
  const at: Thought['at'] = trip ? { day: trip.from, ...(clock ? { min: clock.min } : { min: 720, noHour: true }), to: trip.to, ...(BESIDE.test(title) && { along: true }) } : hourAt
  const named = on ?? when?.day ?? at?.day ?? today
  let repeat = often === null ? null : often === 'month' ? repeatOf({ date: Number(named.slice(8)) }) : often === 'year' ? repeatOf({ date: Number(named.slice(8)), month: Number(named.slice(5, 7)) - 1 }) : repeatOf({ ...often, ...(on && !often.days && !often.times && { from: 'calendar' as const }) })
  let slow: Pace | null = pace && { min: pace.min, days: null }, min = estimateMin ?? clock?.long ?? null
  // «По годині щовівторка» є часткою на день, а не справою на годину, що повторюється.
  if (repeat && !at && (pace || each) && (repeat.days || repeat.everyDays === 1 && !repeat.times)) { slow = { min: pace?.min ?? (each ? min : null), days: repeat.days ?? null }; repeat = null; if (each) min = null }
  else if (repeat && slow) { min ??= slow.min; slow = null } else if (each && !repeat && !slow && !at) { slow = { min, days: null }; min = null }
  // День, названий для повторюваної справи, є її першим разом.
  const due = when?.due ? when.day : repeat && on ? on : null
  return { title: title[0]!.toUpperCase() + title.slice(1), estimateMin: min, rough: min !== null && min === estimateMin ? rough : null, due, on: at || repeat ? null : on, at, repeat, pace: slow, vague }
}

/** Кілька думок одразу: по одній на рядок або через крапку з комою. */
export const parseThoughts = (text: string, today: Day, now?: Clock): Thought[] =>
  text.split(/\r?\n|;/).map(s => parseThought(s.replace(/^\s*[-–•*]\s+/, ''), today, now)).filter((t): t is Thought => t !== null)
