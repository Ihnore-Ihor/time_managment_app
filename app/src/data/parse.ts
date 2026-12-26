/**
 * Думка одним рядком: «Подзвонити мамі 15 хв завтра», «Лікар у пʼятницю о 14:00», "Call mom 15 min tomorrow".
 * Розуміє лише час, день і годину наприкінці, решту лишає як є. Обидві мови працюють завжди:
 * людина може записати думку українською і в англійській програмі.
 */
import { addDays, monthSpan, nextMonth, seasonSpan, weekday, type Clock, type Day, type Min, type Span } from '@app/rules'

/**
 * due: «до п'ятниці», тобто строк. on: «у п'ятницю», «завтра», тобто день, коли робити.
 * «На п'ятницю» й "for Friday" лишаються в назві: «квитки на п'ятницю» і «звіт на п'ятницю» означають різне.
 */
export interface Thought { title: string; estimateMin: Min | null; due: Day | null; on: Day | null; /** «О 14:00»: подія, що станеться сама. День тут за календарем. */ at: Clock | null; /** «Колись», «у лютому», «після екзамену». */ vague: Vague | null }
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

const NONE: Vague = { span: null, after: null, someday: false }

/** now: котра година за календарем. Без неї «о 14:00» вважаємо ще попереду. */
export function parseThought(line: string, today: Day, now: Clock = { day: today, min: 0 }): Thought | null {
  let words = line.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return null
  let estimateMin: Min | null = null
  let when: When | null = null
  let clock: ReturnType<typeof clockWord> = null
  let hour: string[] = []
  let vague: Vague | null = null
  for (let i = 0; i < 4; i++) {
    const c: ReturnType<typeof clockWord> = clock === null && words.length > 1 ? clockWord(words) : null
    // «До 14:00» і «після 14:00» не подія о цій годині: вона лишається в назві.
    if (c && c.used < words.length && !AROUND.test(words.at(-c.used - 1)!.toLowerCase())) { clock = c; hour = words.slice(-c.used); words = words.slice(0, -c.used); continue }
    const t: ReturnType<typeof timeWord> = estimateMin === null && words.length > 1 ? timeWord(words) : null
    if (t && t.used < words.length) { estimateMin = t.min; words = words.slice(0, -t.used); continue }
    // Точний день або година вже є: приблизне тут нічого не додає.
    const cur = vague as Vague | null, free: boolean = clock === null && words.length > 1 && !cur?.someday
    const g: ReturnType<typeof spanWord> = free && !cur?.span && (when === null || when.due) ? spanWord(words, today) : null
    if (g && g.used < words.length) { vague = { ...(cur ?? NONE), span: g.span }; words = words.slice(0, -g.used); continue }
    if (free && !vague && when === null) {
      const n = /^(колись|коли-небудь|коли-нибудь|someday|sometime|eventually)[.,!]?$/i.test(words.at(-1)!) ? 1 : /^some day[.,!]?$/i.test(words.slice(-2).join(' ')) ? 2 : 0
      if (n && n < words.length) { vague = { ...NONE, someday: true }; words = words.slice(0, -n); continue }
    }
    const d: When | null = when === null && vague === null && words.length > 1 ? dayWord(words, today) : null
    if (d && d.used < words.length) { when = d; words = words.slice(0, -d.used); continue }
    // «Після сесії 20 червня»: далека дата належить умові. Близька («після зустрічі завтра») є днем самої справи.
    const far: Day | null = when && !when.due && when.day > addDays(today, 7) ? when.day : null
    const f: ReturnType<typeof afterWord> = free && !cur?.after && (when === null || when.due || far) ? afterWord(words) : null
    if (f && f.used < words.length) { vague = { ...(cur ?? NONE), after: { what: f.what, day: far } }; if (far) when = null; words = words.slice(0, -f.used); continue }
    break
  }
  if (clock && when?.due) { words.push(...hour); clock = null } // «здати до п'ятниці о 18:00»: годину строку людина бачить у назві
  const title = words.join(' ').replace(/[,;\s]+$/, '').slice(0, 300)
  if (!title) return null
  const on = when && !when.due ? when.day : null
  // Названий день беремо як є. Без нього це найближча така година.
  const at = clock && { day: on && (on !== now.day || clock.min > now.min) && on >= now.day ? on : clock.min > now.min ? now.day : addDays(now.day, 1), min: clock.min }
  return { title: title[0]!.toUpperCase() + title.slice(1), estimateMin: estimateMin ?? clock?.long ?? null, due: when?.due ? when.day : null, on: at ? null : on, at, vague }
}

/** Кілька думок одразу: по одній на рядок або через крапку з комою. */
export const parseThoughts = (text: string, today: Day, now?: Clock): Thought[] =>
  text.split(/\r?\n|;/).map(s => parseThought(s.replace(/^\s*[-–•*]\s+/, ''), today, now)).filter((t): t is Thought => t !== null)
