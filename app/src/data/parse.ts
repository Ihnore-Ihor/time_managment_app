/**
 * Думка одним рядком: «Подзвонити мамі 15 хв завтра», «О 7 ранку пробіжка», "Call mom tomorrow at 5".
 * Обидві мови працюють завжди й упереміш: людина може записати думку українською і в англійській програмі.
 *
 * Як читаємо. Рядок ділиться на слова, далі правила шукають знайомі вислови. Певні вислови («завтра о 14:00», «щосереди») читаються
 * будь-де, непевні лише скраю, а в лапках не читається нічого. Хибне гірше за непрочитане, тому:
 * - вислів, перед яким стоїть «на», «про», «від» («квитки на п'ятницю»), лишається в назві;
 * - два різні дні чи дві години («у понеділок або вівторок») лишаються в назві: вибрати нема з чого;
 * - година не стає подією, якщо поруч є день, якого програма не зрозуміла.
 * Усе прочитане й усе, про що варто перепитати, видно в marks; людина вимикає чи вмикає це дотиком (Choice).
 * Набір справжніх записів і фраз, які чіпати не можна: app/test/phrases.ts. Словник: words.ts.
 */
import { addDays, daysBetween, estimated, firstTurn, monthSpan, nextMonth, repeatOf, seasonSpan, weekday, type Clock, type Day, type Happening, type Min, type Pace, type Repeat, type Rough, type Span } from '@app/rules'
import { even, formOf, MON, MON_EN, MON_GEN, MON_IN, monthOf, num, NUMW, ord, ORDS, seasonNo, WD, wdOf, wdWords } from './words.ts'

/**
 * due: «до п'ятниці», тобто строк. on: «у п'ятницю», «завтра», тобто день, коли робити.
 * «На п'ятницю» й "for Friday" лишаються в назві: «квитки на п'ятницю» і «звіт на п'ятницю» означають різне.
 */
export interface Thought { title: string; estimateMin: Min | null; /** «1–3 год»; у estimateMin тоді його середина. */ rough: Rough | null; due: Day | null; on: Day | null; /** «О 14:00»: подія, що станеться сама. День тут за календарем. */ at: Clock & Pick<Happening, 'noHour' | 'to' | 'along'> | null; /** «Нагадай о 17:00»: дзвінок, а не подія. */ bell: Clock | null; /** «Щовівторка», «тричі на тиждень». */ repeat: Repeat | null; /** «По годині на день», «потроху». */ pace: Pace | null; /** «Колись», «у лютому», «після екзамену». */ vague: Vague | null; marks: Mark[] }
/**
 * Дня ще немає, але щось уже відомо. span: «у лютому», «влітку», «наступного тижня». after: «після останнього екзамену», «коли будуть гроші»,
 * разом зі словом-зв'язкою, щоб умова читалась так, як її записано; day: дата цієї умови, якщо її названо. someday: «колись».
 */
export interface Vague { span: Span | null; after: { what: string; day: Day | null } | null; someday: boolean }

/** Одне прочитане місце рядка. on: діє; ні: вимкнене людиною або лише пропозиція. alt: інша година для тих самих слів, «о 7» як 19:00. */
export interface Mark { key: string; kind: Kind; on: boolean; words: string; day?: Day; min?: Min }
export type Kind = 'day' | 'due' | 'clock' | 'alt' | 'repeat' | 'pace' | 'size' | 'trip' | 'span' | 'after' | 'someday'
/** Відповіді людини: no лишити словами, yes прийняти пропозицію. */
export interface Choice { no: ReadonlySet<string>; yes: ReadonlySet<string> }
const NOTHING: Choice = { no: new Set(), yes: new Set() }

/* ---------- слова рядка ---------- */

/** lit: у лапках або вже вирішено, що це назва. took: який вислів забрав слово. */
interface Word { raw: string; w: string; open: boolean; stop: boolean; from: number; to: number; lit: boolean; took: number }

function split(line: string): { words: Word[]; s: string } {
  const raws = line.trim().split(/\s+/).filter(Boolean), text = raws.join(' '), lit = new Array<boolean>(text.length).fill(false)
  // Лапки парами: усередині назва, а не час. Одинока лапка між літерами є апострофом.
  for (const m of text.matchAll(/«[^»]*»|“[^”]*”|„[^“”]*[“”]|(?:^|[\s(])"[^"]*"(?=$|[\s).,;:!?])/g)) lit.fill(true, m.index + (m[0][0] === ' ' || m[0][0] === '(' ? 1 : 0), m.index + m[0].length)
  const words: Word[] = []
  let at = 0, s = ''
  for (const raw of raws) {
    const quoted = lit[at]! || lit[at + raw.length - 1]!, bare = raw.replace(/^[([{]+/, '').replace(/[)\]}.,;:!?…]+$/, '').replace(/^[~≈](?=\d)/, ''), w = quoted ? '\u0001' : /^[-–—~≈]$/.test(raw) ? '-' : even(bare) || raw
    if (s) s += ' '
    words.push({ raw, w, open: /^[([{]/.test(raw), stop: /[)\]}.,;:!?…]$/.test(raw) && !/^\p{L}{1,4}\.$/u.test(raw), from: s.length, to: s.length + w.length, lit: quoted, took: 0 })
    s += w; at += raw.length + 1
  }
  return { words, s }
}

/* ---------- правила ---------- */

interface Hit { kind: Kind; from: number; to: number; m: RegExpExecArray }
const rx = (src: string) => new RegExp(`(?:${src})(?= |$)`, 'yu')
/** Останнє слово перед висловом, з яким той злитий: «звіт за грудень», «жити з 8 березня». Тоді це частина назви. */
const TIED = /^(у|в|о|об|за|через|до|після|перед|з|із|зі|від|на|про|для|по|під|над|без|при|між|крім|окрім|не|ні|ніж|і|й|та|або|чи|що|a|an|the|at|in|on|by|for|to|of|with|within|after|before|until|till|from|since|about|and|or|than|not|every|each|last|some|минул\p{L}+|кож[нде]\p{L}*|перш\p{L}+|останн\p{L}+)$/u
const AND = /^(і|й|та|або|чи|and|or|&|плюс)$/, VERB = /(ти|тися|тись)$/
const PREP = /^(у|в|о|об|з|із|зі|до|від|на|про|для|по|під|над|без|при|біля|разом|щодо|після|перед|через|і|й|та|або|чи|with|in|on|at|for|by|to|from|about|near|and|or|after|before|until|via)$/
const YEAR = `(?:,? (20\\d\\d)(?: (?:року|році|р))?)?`

/* година */
const APX = '(?:(?:рівно|точно|exactly|десь|приблизно|орієнтовно|близько|біля|around|about|approximately|roughly|-) )?'
const PART = `(ранку|вранці|зранку|уранці|ранком|дня|вдень|вечора|ввечері|увечері|увечорі|ввечорі|вечером|вечором|ночі|вночі|уночі|a\\.?m|p\\.?m|in the morning|in the afternoon|in the evening|at night)`
const SUF = `(?:-?(?:й|ій|ої|та|ту|ша|шу|га|гу|тя|тю|ма|му))?`, HW = `(?: ?(?:годині|годину|година|годин|години|год))?`, OC = `(?: o'?clock)?`
const AT = '(?:о|об|o|at|@)', NEAR_NUM = '(?! ?(?:хв|мін|мин|год|h|min|%|грн|\\$|€|кг|км)|:| \\d)'
/** Половина доби: 1 до полудня, 2 після, 3 ніч, 4 «дня». */
const partOf = (s: string | undefined): number => (!s ? 0 : /^(ранк|вранц|зранк|уранц|a|in the m)/.test(s) && !/^at/.test(s) ? 1 : /^(ночі|вночі|уночі)/.test(s) ? 3 : /^(дня|вдень)/.test(s) ? 4 : 2)
interface Hour { min: Min; long: Min | null; /** «О 7» без уточнення: може бути й 19:00. */ soft: boolean; /** Записано цифрами 7:00: тоді це радше саме ранок. */ digits: boolean }
/** h і m як почуто. en: англійською 3:30 без уточнення означає день. */
function hourOf(h: number, m: number, part: number, digits = false, en = false): Hour | null {
  if (!(h >= 0 && h < 24 && m >= 0 && m < 60)) return null
  const out = (x: number, soft = false): Hour => ({ min: x * 60 + m, long: null, soft, digits })
  if (h > 12 || h === 0) return part === 1 || part === 3 && h > 5 && h < 21 ? null : out(h)
  if (part === 1) return h === 12 ? null : out(h)
  if (part === 2) return h === 12 ? out(m || part === 2 && en ? 12 : 0) : h < 4 && !en ? null : out(h + 12)
  if (part === 3) return h === 12 ? out(0) : h < 6 ? out(h) : h > 8 ? out(h + 12) : null
  if (part === 4) return h > 8 ? out(h) : h < 7 ? out(h + 12) : null
  return h === 12 ? out(12) : out(h < 7 && (!digits || en) ? h + 12 : h, true)
}
const enAt = (s: string) => /^(at|for|@|around|about)/.test(s)

const RANGE_SEP = ' ?(?:-|до|по|to|till|until) ?'
interface Rule<T> { r: RegExp; f: (m: RegExpExecArray) => T | null; /** Непевний: лише поруч із днем або ритмом. */ weak?: boolean }
const clockRule = (src: string, f: Rule<Hour>['f'], weak = false): Rule<Hour> => ({ r: rx(src), f, weak })
/** Дві години: якщо половину доби названо лише в другій, вона про обидві. */
function rangeOf(a: Hour | null, b: Hour | null): Hour | null {
  if (!a || !b) return null
  if (b.min <= a.min && b.soft && b.min < 720) b = { ...b, min: b.min + 720 }
  const long = (b.min - a.min + 1440) % 1440
  return long < 10 || long > 16 * 60 ? null : { ...a, long, soft: a.soft && b.soft }
}
function pair(h1: string, m1: string | undefined, p1: string | undefined, h2: string, m2: string | undefined, p2: string | undefined, en: boolean): Hour | null {
  const a = partOf(p1), b = partOf(p2), end = hourOf(num(h2), num(m2 ?? '0'), b, !!m2, en)
  let start = hourOf(num(h1), num(m1 ?? '0'), a, !!m1, en)
  if (!a && b && end && num(h1) < 13) { const same = hourOf(num(h1), num(m1 ?? '0'), b, !!m1, en); start = same && same.min < end.min ? same : hourOf(num(h1), num(m1 ?? '0'), 1) }
  // «З 9 до 6» є робочим днем, а не ніччю; «з 7 до 9» лишається ранком.
  if (!a && !b && start && end && !m1 && !m2 && start.soft && num(h1) >= 7 && num(h2) < num(h1) && end.min < start.min) return rangeOf(start, hourOf(num(h2), 0, 2, false, true))
  return rangeOf(start, end)
}
const isEn = (s: string) => !/[а-яіїєґ]/.test(s)
const back = (h: Hour | null, by: number): Hour | null => h && { ...h, min: (h.min - by + 1440) % 1440 }
const word = (h: number, part: string | undefined, en = false) => hourOf(h, 0, partOf(part), false, en)

const D = `(\\d{1,2})`, MM = `(\\d{2})`
const CLOCKS: Rule<Hour>[] = [
  // «14:00–15:30», «з 14:00 до 15:30», «з 9 ранку до 6 вечора», "2-4pm"
  clockRule(`(?:(?:о|об|в|у|на|з|із|від|at|from|between|@) )?${D}:${MM}(?: ?${PART})?(?:${RANGE_SEP}| (?:and|і|та) )${D}:${MM}${HW}(?: ?${PART})?`, m => pair(m[1]!, m[2], m[3], m[4]!, m[5], m[6], isEn(m[0]))),
  clockRule(`(?:(?:о|об|в|у|на|з|із|від|at|from|between|@) )?${D}(?:[:.]${MM})?(?: ?${PART})?(?:${RANGE_SEP}| and )${D}(?:[:.]${MM})?${HW}(?: ?${PART})`, m => (m[6] === 'дня' || m[6] === 'ночі' ? null : pair(m[1]!, m[2], m[3], m[4]!, m[5], m[6], isEn(m[0])))),
  clockRule(`(?:(?:о|об|з|із|від|at|from|between) )?${D}:${MM}(?:${RANGE_SEP}| and )${D}|(?:(?:о|об|з|із|від|at|from|between) )?${D}(?:${RANGE_SEP}| and )${D}:${MM}`, m => (m[1] ? pair(m[1], m[2], undefined, m[3]!, undefined, undefined, isEn(m[0])) : pair(m[4]!, undefined, undefined, m[5]!, m[6], undefined, isEn(m[0])))),
  clockRule(`(?:о|об|з|із|від|at|from) ${D}[:.]${MM}${RANGE_SEP}${D}[:.]${MM}`, m => pair(m[1]!, m[2], undefined, m[3]!, m[4], undefined, isEn(m[0]))), clockRule(`${D}\\.${MM} ?- ?${D}\\.${MM}`, m => pair(m[1]!, m[2], undefined, m[3]!, m[4], undefined, false), true),
  clockRule(`(?:з|із|від|from) ${D}(?:[:.]${MM})?(?: ?${PART})? (?:до|to|till|until) ${D}(?:[:.]${MM})? ?(?:годин|години|годину|год)`, m => (num(m[4]) > 12 || num(m[1]) >= 7 ? pair(m[1]!, m[2], m[3], m[4]!, m[5], undefined, false) : null)),
  clockRule(`(?:(?:з|із|від|from|between) )${D}(?:[:.]${MM})?${RANGE_SEP}${D}(?:[:.]${MM})?`, m => pair(m[1]!, m[2], undefined, m[3]!, m[4], undefined, isEn(m[0])), true),
  clockRule(`${D}-${D}`, m => pair(m[1]!, undefined, undefined, m[2]!, undefined, undefined, false), true),
  clockRule(`(?:з|із|від) (${ORDS})(?:ьої|ої)(?: ?${PART})? (?:до|по) (${ORDS})(?:ьої|ої|у|ю)${HW}(?: ?${PART})`, m => pair(`${ord(m[1])}`, undefined, m[2], `${ord(m[3])}`, undefined, m[4], false)),
  clockRule(`(?:з|із|від) (${ORDS})(?:ьої|ої) (?:до|по) (${ORDS})(?:ьої|ої|у|ю)${HW}`, m => pair(`${ord(m[1])}`, undefined, undefined, `${ord(m[2])}`, undefined, undefined, false), true),
  // «о пів на восьму», «за чверть восьма», «десять по сьомій»
  clockRule(`(?:(?:о|об|o|в|у) )?(?:пів|половина|половині|половину) (?:на )?(${ORDS})(?:у|ю|ої|ьої|ого|ього)${HW}(?: ?${PART})?`, m => back(word(ord(m[1]), m[2]), 30)),
  clockRule(`(?:(?:о|об|o|в|у) (?:пів|половині) (?:на )?|(?:пів|половина) на )${D}(?: ?${PART})?`, m => back(word(num(m[1]), m[2]), 30)),
  clockRule(`(?:о |об )?за (чверть|${NUMW}|\\d{1,2})(?: хв\\p{L}*)? (${ORDS})(?:а|я|у|ю|ій)(?: година)?(?: ?${PART})?`, m => back(word(ord(m[2]), m[3]), m[1] === 'чверть' ? 15 : num(m[1]))),
  clockRule(`без (чверті|${NUMW}|\\d{1,2})(?: хв\\p{L}*)? (?:(${ORDS})(?:а|я|у|ій)|(${NUMW}))(?: ?${PART})?`, m => back(word(m[2] ? ord(m[2]) : num(m[3]), m[4]), m[1] === 'чверті' ? 15 : num(m[1]))),
  clockRule(`(?:о |об )?(чверть|${NUMW}|\\d{1,2})(?: хв\\p{L}*)? (?:на (${ORDS})(?:у|ю)|по (${ORDS})ій|до (${ORDS})(?:ої|ьої))(?: ?${PART})?`, m => {
    const x = m[1] === 'чверть' ? 15 : num(m[1])
    return x >= 60 || !x ? null : m[2] ? back(word(ord(m[2]), m[5]), 60 - x) : m[3] ? back(word(ord(m[3]), m[5]), -x) : back(word(ord(m[4]), m[5]), x)
  }),
  // "half past seven", "quarter to eight", "at ten past six"
  clockRule(`(?:at )?(?:a )?(half|quarter) (past|after|to|till) (${NUMW}|\\d{1,2})${OC}(?: ?${PART})?`, m => back(word(num(m[3]), m[4], true), (m[1] === 'half' ? 30 : 15) * (/^(past|after)$/.test(m[2]!) ? -1 : 1))),
  clockRule(`at (${NUMW}|\\d{1,2})(?: min\\p{L}*)? (past|after|to|till) (${NUMW}|\\d{1,2})${OC}(?: ?${PART})?`, m => (num(m[1]) < 60 ? back(word(num(m[3]), m[4], true), num(m[1]) * (/^(past|after)$/.test(m[2]!) ? -1 : 1)) : null)),
  clockRule(`at half (${NUMW}|\\d{1,2})(?: ?${PART})?`, m => back(word(num(m[1]), m[2], true), -30)),
  // «о 14:00», «14:00», «о 14.30», «о 14 30»
  clockRule(`${APX}(?:(?:о|об|o|в|у|на|з|at|for|@) ?)?${APX}${D}:${MM}${HW}(?: ?${PART})?`, m => hourOf(num(m[1]), num(m[2]), partOf(m[3]), true, enAt(m[0]) || isEn(m[3] ?? 'я'))),
  clockRule(`${APX}${AT} ?${APX}${D}(?:\\.${MM}|[- ]([0-5][05]))(?: ?${PART})?${NEAR_NUM}(?! ${MON}(?: |$)| числа)`, m => hourOf(num(m[1]), num(m[2] ?? m[3]), partOf(m[4]), true, enAt(m[0]))),
  clockRule(`(?:о|об) ${D} ?год\\p{L}* ${MM} ?хв\\p{L}*(?: ?${PART})?`, m => hourOf(num(m[1]), num(m[2]), partOf(m[3]), true)),
  // «о 7», «о 7 ранку», «о 14 годині», "at 7ish", "7am"
  clockRule(`${APX}${AT} ?${APX}${D}${SUF}(?:-?ish)?${HW}${OC}(?: ?${PART})?`, m => hourOf(num(m[1]), 0, partOf(m[2]), false, enAt(m[0]))),
  clockRule(`${APX}(?:в|у) ${APX}(\\d{1,2}|${NUMW})${SUF}${HW} ?${PART}`, m => word(num(m[1]), m[2])),
  clockRule(`${APX}(?:на |з |for )?${APX}${D}${SUF}${HW}${OC} ?${PART}`, m => (/^(дня|ночі)$/.test(m[2]!) ? null : word(num(m[1]), m[2], isEn(m[2]!)))),
  clockRule(`${APX}(\\d{1,2}|${NUMW})(?:-?ish| o'?clock)`, m => word(num(m[1]), undefined, true)),
  clockRule(`(?:в|у) (\\d{1,2}|${NUMW}) годин[иу]?`, m => word(num(m[1]), undefined)),
  // «о сьомій тридцять», «сьома вечора», «в сім вечора», "at seven thirty"
  clockRule(`${APX}(?:о|об|o) ${APX}(${ORDS})ій${HW}(?: (нуль нуль|нуль \\p{L}+|${NUMW}|[0-5]\\d)${NEAR_NUM}(?! хвил))?(?: ?${PART})?`, m => { const x = m[2]?.replace(/^нуль /, ''); return !m[2] || num(x) < 60 ? hourOf(ord(m[1]), m[2] ? num(x) : 0, partOf(m[3])) : null }),
  clockRule(`${APX}(?:(?:о|об|в|у|на) )?(${ORDS})(?:ій|у|ю|а|я)${HW} ${PART}`, m => word(ord(m[1]), m[2])),
  clockRule(`(?:о|об) (${NUMW})${HW}(?: ?${PART})?`, m => word(num(m[1]), m[2])),
  clockRule(`${APX}at ${APX}(${NUMW})${OC}(?: (${NUMW}|[0-5]\\d)${NEAR_NUM})?(?: ?${PART})?`, m => hourOf(num(m[1]), m[2] ? num(m[2]) : 0, partOf(m[3]), false, true)),
  clockRule(`(${NUMW}) (a\\.?m|p\\.?m|in the morning|in the afternoon|in the evening|at night)`, m => word(num(m[1]), m[2], true)),
  clockRule(`опівдні|о полудні|в полудень|at noon|at midday`, () => hourOf(12, 0, 4)), clockRule('опівночі|at midnight', () => hourOf(0, 0, 0)), clockRule('noon|midday', () => hourOf(12, 0, 4), true),
  // «О 1500», а поруч із днем і «в 15.00», «15 00»
  clockRule(`(?:о|об) (\\d\\d)([0-5][05])`, m => hourOf(num(m[1]), num(m[2]), 0, true)),
  clockRule(`(?:(?:в|у|на) )?${D}\\.${MM}|${D} (00|15|30|45)`, m => hourOf(num(m[1] ?? m[3]), num(m[2] ?? m[4]), 0, true), true),
  // Без «о» й без частини доби: «завтра в 5», «завтра на дев'яту»
  clockRule(`(?:в|у) (\\d{1,2}|${NUMW})`, m => word(num(m[1]), undefined), true), clockRule(`(1[3-9]|2[0-3]) ?год`, m => word(+m[1]!, undefined), true),
  clockRule(`на (?:(${ORDS})(?:у|ю)|${D})`, m => word(m[1] ? ord(m[1]) : num(m[2]), undefined), true),
]
/** Після цього «до», «після» година є межею, а не подією: «зустріч після 18:00». */
const AROUND = /^(до|після|перед|by|until|till|due|after|before)$/
/** Перед «3–5» і «16:10» стоїть те, що нумерують або міряють. */
const NUMBERED = /^(розділ\p{L}*|глав\p{L}*|тем[аиу]|урок\p{L}*|задач\p{L}*|вправ\p{L}*|частин\p{L}*|лаб\p{L}*|квитк\p{L}*|білет\p{L}*|стор\p{L}*|пункт\p{L}*|рахунок|рахунку|матч\p{L}*|екран\p{L}*|співвіднош\p{L}*|формат\p{L}*|масштаб\p{L}*|№|§|chapters?|units?|lessons?|parts?|tasks?|pages?|sections?|exercises?|problems?|score|ratio|aspect|screen)$/u
/** «Аудиторія 12 о 10», "bus 25 at 9:15": номер місця, а не число місяця. */
const PLACE = /^(ауд\p{L}*|каб\p{L}*|кімнат\p{L}*|корпус\p{L}*|поверх|автобус\p{L}*|маршрутк\p{L}*|трамва\p{L}*|тролейбус\p{L}*|поїзд|потяг|рейс|вагон|гейт|вихід|платформ\p{L}*|колі\p{L}*|груп\p{L}*|школ\p{L}*|клас\p{L}*|лекці\p{L}*|пара|серія|серію|room|bus|gate|line|train|tram|flight|platform|class|group|lecture|episode|day|week|level|lab|hall|floor|table|step|round|level)$/u
/** «О 3 парі», «у 5 класі»: число лічить не години. */
const COUNTED = /^(парі|поверсі|класі|корпусі|аудиторії|кабінеті|кімнаті|разі|пунктах?|\p{L}{2,}(ах|ях|ами|ями)|th|st|nd|rd)$/u

/* день */
const NEAR: Record<string, number> = { сьогодні: 0, завтра: 1, післязавтра: 2, 'після завтра': 2, today: 0, tonight: 0, 'this morning': 0, 'this afternoon': 0, 'this evening': 0, 'цього вечора': 0, 'цього ранку': 0, tomorrow: 1, 'the day after tomorrow': 2, 'day after tomorrow': 2 }
const LEAD_DUE = `не пізніше(?: за)?|не пізніш|(?:крайній |останній )?(?:дедлайн|строк|термін)(?: -)?(?: у| в| до)?|deadline(?: is| on| -)?|no later than|due(?: on| by)?|до|by|until|till`
const LEAD_BEFORE = 'перед|before', LEAD_ON = 'у|в|on'
const LEAD_NOT = 'на|for|після|after|з|із|зі|від|from|since|starting(?: on| from)?|починаючи з|про|about|of|за|крім|окрім|except|і|й|та|або|чи|and|or|не|not|ніж|than|вулиц\\p{L}*|вул|площ\\p{L}*|пл|парк\\p{L}*|сквер\\p{L}*|метро|black|good|cyber|last|минул\\p{L}*'
const LEAD = `(?:(${LEAD_DUE})|(${LEAD_BEFORE})|(${LEAD_ON})|(${LEAD_NOT})) `
const THIS = 'цей|цього|цієї|цю|ця|this|coming', NEXT = 'наступний|наступного|наступної|наступну|next'
const DATE = [
  `(?:the )?(\\d{1,2})(?:[ -]?(?:го|е|th|st|nd|rd))?(?: of)?[ -](${MON})${YEAR}`, // «25-го грудня 2026 року», "25th of December"
  `(${ORDS})(?:ого|ього|е|є) (${MON_GEN})${YEAR}`, // «двадцять п'ятого грудня»
  `(${MON_EN}) (?:the )?(\\d{1,2})(?:st|nd|rd|th)?${YEAR}`, // "December 25th, 2026"
  `(20\\d\\d)[-./](\\d\\d)[-./](\\d\\d)`,
  `(\\d{1,2})[-./](\\d{1,2})[-./](20\\d\\d|\\d\\d)`,
].join('|') // 16 груп: 3+3+3+3+3, перша група кожного вигляду каже, котрий це
const DAY = rx(`(?:${LEAD})?(?:(сьогодні|післязавтра|завтра|today|tonight|this (?:morning|afternoon|evening)|цього (?:вечора|ранку)|tomorrow)|(?:(?:(${THIS})|(${NEXT})) )?(${WD})(?: (?:${DATE}))?|(?:${DATE})(?: (?:у |в |on )?(${WD}))?)`)
const AFTER_TOMORROW = rx(`після завтра|(?:the )?day after tomorrow`)
/** «Наступного тижня в середу», "Wednesday next week". */
const WEEK_DAY = rx(`(?:(?:на|у) )?(?:(наступн)(?:ого|ому)|ц(?:ього|ьому)) тижн[ія] (?:(?:у|в) )?(${WD})|(?:(?:у|в) )?(${WD}) (?:(?:на|у) )?(?:(наступн)(?:ого|ому)|ц(?:ього|ьому)) тижн[ія]|(?:(next)|this) week (?:on )?(${WD})|(?:on )?(${WD}) (?:(next)|this) week`)
const DOTTED = rx(`(?:${LEAD})?(\\d{1,2})([./])(\\d{1,2})`)
const NUMBER_ONLY = rx(`(?:${LEAD})?(?:(\\d{1,2})-?го(?: числа)?|(\\d{1,2}) числ[ао]|the (\\d{1,2})(?:st|nd|rd|th))`)
/** «Концерт п'ятого о сьомій», «здати до п'ятнадцятого»: число словом, без місяця. */
const NUMBER_WORD = rx(`(?:(до|не пізніше) )?(${ORDS})(?:ого|ього)( числа)?`)
const AHEAD = rx(`(?:через|in) (?:(пару|пари|a couple of|a|an|${NUMW}|\\d{1,2}) )?(день|дні|днів|дня|days?|тиждень|тижні|тижнів|weeks?|місяць|місяці|місяців|months?|рік|роки|років|years?|пів ?року|півріччя)`)
/** «Днів через п'ять». */
const AFTER_SOME = rx(`(дні|днів|тижні|тижнів|місяці|місяців) через (${NUMW}|\\d{1,2})`)
const FROM_NOW = rx(`(a|${NUMW}|\\d{1,2}) (days?|weeks?|months?) from (?:now|today)`)
const ENDING = rx(`(?:(до|не пізніше|by|until|till|before|due(?: by)?) )?(?:(?:самого )?кінця (?:(цього|наступного) )?(дня|тижня|місяця|року|${MON_GEN})|(?:the )?end of (?:the |(this|next) )?(day|week|month|year|${MON_EN})|(eod|eow|eom|eoy))`)
const HOLIDAY = rx(`(?:до|перед|by|before|until|till) (?:(ново(?:го|му) (?:20\\d\\d )?рок[уі]|новим (?:20\\d\\d )?роком|нг|(?:the )?new year(?:'?s)?(?: eve| day)?)|різдва|різдвом|christmas|xmas)`)
/** «Дедлайн через 3 дні», «20 січня дедлайн». */
const DEADLINE = /^(дедлайн|строк|термін|due|deadline)$/
/** Перед «24.04» стоїть назва або версія програми: тоді це не 24 квітня. */
const VERSION = /верс|реліз|збірк|патч|оновл|онови|встанов|постав|version|release|update|install|upgrade/i, MONEY = /(оплат|сплат|заплат|купи|кошту|pay|buy|price|цін)/i

/* ритм */
const EACH = 'кожен|кожний|кожного|кожної|кожну|кожне|кожні|кожних|every|each', AND_ = '(?: (?:і|й|та|and|&))? ?', GAP = `(?:/|\\+|,|${AND_})`
const WDG = wdWords(['gen', 'nom', 'acc']), WDM = wdWords(['many', 'short']), WDS = wdWords(['ens']), WDA = wdWords(['nom', 'acc', 'gen', 'short', 'en'])
type Often = Partial<Repeat> | 'month' | 'year'
interface Beat { r: Often; /** «Щовечора»: слово лишається в назві, бо каже більше, ніж ритм. */ stay?: boolean; part?: number; /** Рахувати від найближчого такого дня тижня. */ from?: number; day?: { m: number; d: number } }
const daysIn = (s: string): number[] => s.split(/[ /+,]+/).map(w => wdOf(w.replace(/^що/, ''))).filter(d => d >= 0)
const times = (n: number, day: number): Beat | null => (n > 0 && n * day < 400 ? { r: { everyDays: Math.round(n * day) } } : null)
const beat = (src: string, f: Rule<Beat>['f'], weak = false): Rule<Beat> => ({ r: rx(src), f, weak })
const MANY = `(пару|a couple of|couple of|${NUMW}|\\d{1,3})`
const BEATS: Rule<Beat>[] = [
  // Через тиждень: «щосереди через тиждень», "every other Friday"
  beat(`(?:every other|every second|кожної другої|кожного другого|кожну другу|кожен другий|щодругої|щодругого|щодругу) (${WD})`, m => ({ r: { everyDays: 14 }, from: wdOf(m[1]!) })),
  beat(`(?:що ?|(?:${EACH}|по) )(${WD}) (?:через тиждень|через один|раз на два тижні|every other week)`, m => ({ r: { everyDays: 14 }, from: wdOf(m[1]!) })),
  // Дні тижня
  beat(`(?:щотижня|кожного тижня|every week|weekly) (?:(?:у|в|по|on) )?(${WD}(?:${GAP}(?:(?:у|в|по) )?${WD})*)`, m => ({ r: { days: daysIn(m[1]!) } })),
  beat(`(?:(?:у|в|on) )(${WD}(?:${GAP}${WD})*) (?:щотижня|кожного тижня|every week|weekly)`, m => ({ r: { days: daysIn(m[1]!) } })),
  beat(`(що ?${WDG}(?:${GAP}(?:що ?)?${WDG})*)`, m => ({ r: { days: daysIn(m[1]!.replace(/що /g, 'що')) } })),
  beat(`(?:${EACH}) (${WDA}(?:${GAP}(?:(?:${EACH}) )?${WDA})*)`, m => ({ r: { days: daysIn(m[1]!) } })),
  beat(`по (${WDM}(?:${GAP}(?:по )?${WDM})*)`, m => ({ r: { days: daysIn(m[1]!) } })),
  beat(`(?:on )?(${WDS}(?:${GAP}${WDS})*)`, m => ({ r: { days: daysIn(m[1]!) } })),
  beat(`(?:(?:з|із|from) )?(${wdWords(['short', 'nom', 'en'])}) ?(?:-|по|to) ?(${wdWords(['short', 'nom', 'en'])})`, m => { const a = wdOf(m[1]!), b = wdOf(m[2]!); return a < b && b - a > 1 ? { r: { days: Array.from({ length: b - a + 1 }, (_, i) => a + i) } } : null }),
  // Щодня
  beat(`(?:щодня|щоденно|кожен день|кожного дня|every day|each day|daily) (?:крім|окрім|except|but)(?: for)? (вихідних|weekends|(?:on )?${WD}(?:${GAP}${WD})*)`, m => { const not = /^(вихідних|weekends)$/.test(m[1]!) ? [5, 6] : daysIn(m[1]!); return not.length ? { r: { days: [0, 1, 2, 3, 4, 5, 6].filter(d => !not.includes(d)) } } : null }),
  beat(`(?:1 )?раз (?:на|в|у) (?:день|добу)|once a day|once daily`, () => ({ r: { everyDays: 1 } })),
  beat(`щодня|щоденно|кожен день|кожного дня|every day|each day`, () => ({ r: { everyDays: 1 } })),
  beat(`щоранку|щоранок|(?:${EACH}) (?:ранку|ранок|morning)|щовечора|щовечір|(?:${EACH}) (?:вечора|вечір|evening|night)|щоночі`, m => ({ r: { everyDays: 1 }, stay: true, part: /ран|morning/.test(m[0]) ? 1 : 2 })),
  beat(`щобудня|щобудні|(?:по|у|в|на) будн(?:ях|ям|і)(?: дн(?:і|ях|ям))?|(?:${EACH}) (?:будн\\p{L}+|робоч\\p{L}+) (?:день|дня|дні)|(?:у|в|по) робоч(?:і|их|им) дн(?:і|ях|ям)|(?:every|on) (?:weekdays?|workdays?|work days?|business days?)|weekdays`, () => ({ r: { days: [0, 1, 2, 3, 4] } })),
  beat(`щовихідних|по вихідн(?:их|им)|(?:${EACH}) вихідн\\p{L}+|every weekend|on weekends`, () => ({ r: { days: [5, 6] } })),
  // Кожні стільки-то
  beat(`через день|every other day|every (?:second|2nd) day|кожен другий день|кожного другого дня|раз на другий день`, () => ({ r: { everyDays: 2 } })),
  beat(`(?:раз (?:на|в|у)|кожн(?:і|их)|що|every) ${MANY} (?:день|дні|днів|дня|days)`, m => times(num(m[1]), 1)),
  beat(`every other week|biweekly|кожен другий тиждень|кожного другого тижня|через кожен тиждень`, () => ({ r: { everyDays: 14 } })),
  beat(`(?:раз (?:на|в|у)|кожн(?:і|их)|що|every) ${MANY} (?:тижні|тижнів|тиждень|weeks)`, m => times(num(m[1]), 7)),
  beat(`щотижня|щотижнево|кожен тиждень|кожного тижня|every week|each week`, () => ({ r: { everyDays: 7 } })),
  beat(`(?:(двічі|twice)|(тричі|thrice)|(\\d)x|(?:(${NUMW}|\\d) )?(?:раз|рази|разів|time|times|once))(?: ?/ ?| (?:на|в|у|a|per|every|each) )(?:тиждень|week)`, m => { const n = m[1] ? 2 : m[2] ? 3 : m[3] ? +m[3] : m[4] ? num(m[4]) : 1; return n >= 1 && n <= 7 ? { r: { times: n } } : null }),
  // Щомісяця
  beat(`в останній день (?:кожного )?місяця(?: щомісяця)?|щомісяця в останній день|on the last day of (?:every|each) month`, m => (/щомісяця|кожного|every|each/.test(m[0]) ? { r: { date: 31 } } : null)),
  beat(`(?:щомісяця|щомісячно|кожного місяця|кожен місяць|every month|monthly) (?:до |по |on the )?(\\d{1,2})(?:-?го|-?е|st|nd|rd|th)?(?: числа)?`, m => ({ r: { date: +m[1]! } })),
  beat(`(?:до |on the |by the )?(\\d{1,2})(?:-?го|-?е|st|nd|rd|th)?(?: числа)? (?:щомісяця|кожного місяця|of (?:every|each) month|every month|monthly)`, m => ({ r: { date: +m[1]! } })),
  beat(`(?:кожн(?:ого|е) (\\d{1,2})(?:-?го|-?е)?(?: числ\\p{L}+)?(?: місяця)?|every (\\d{1,2})(?:st|nd|rd|th))(?! ${MON}(?: |$))`, m => ({ r: { date: +(m[1] ?? m[2])! } })),
  beat(`(${wdWords(['short'])}(?:${GAP}${wdWords(['short'])}){2,})`, m => ({ r: { days: daysIn(m[1]!) } })), // «басейн пн, ср, пт»
  beat(`(?:раз (?:на|в|у) місяць|once a month)`, () => ({ r: { everyDays: 30 } })),
  beat(`(?:двічі|два рази|2 рази) (?:на|в) місяць|twice a month`, () => ({ r: { everyDays: 15 } })),
  beat(`щокварталу|щоквартально|раз (?:на|в) квартал|quarterly|every quarter`, () => ({ r: { everyDays: 91 } })),
  beat(`раз (?:на|в) пів ?року|кожні пів ?року|двічі на рік|twice a year|every half year`, () => ({ r: { everyDays: 183 } })),
  beat(`(?:раз (?:на|в|у)|кожн(?:і|их)|every) ${MANY} (?:місяці|місяців|months)`, m => times(num(m[1]), 30.4)),
  beat(`щомісяця|щомісячно|кожного місяця|кожен місяць|every month|each month`, () => ({ r: 'month' })),
  // Щороку
  beat(`(?:щороку |кожного року |every year (?:on )?|кожного |every )(\\d{1,2}) (${MON})`, m => ({ r: 'year', day: { m: monthOf(m[2]), d: +m[1]! } })),
  beat(`(?:every year (?:on )?|every )(${MON_EN}) (\\d{1,2})(?:st|nd|rd|th)?`, m => ({ r: 'year', day: { m: monthOf(m[1]), d: +m[2]! } })),
  beat(`щороку|щорічно|кожного року|кожен рік|раз на рік|every year|each year|once a year`, () => ({ r: 'year' })),
]
const PAIR = rx(`(${wdWords(['short', 'nom', 'en'])}${GAP}${wdWords(['short', 'nom', 'en'])})`)
/** Прикметники ("weekly report") є ритмом лише наприкінці. */
const LAST_BEATS: Rule<Beat>[] = [beat('daily', () => ({ r: { everyDays: 1 } })), beat('weekly', () => ({ r: { everyDays: 7 } })), beat('monthly', () => ({ r: 'month' })), beat('yearly|annually', () => ({ r: 'year' }))]
/** Такого ритму програма не вміє, тож і вдавати не варто: «кожні 4 години», «двічі на день», «кожної першої суботи». */
const NOT_BEATS = rx(`(?:кожн\\p{L}+|every|each|раз (?:на|в|у)) (?:(?:${NUMW}|\\d+) )?(?:год\\p{L}*|хв\\p{L}*|hours?|minutes?|min)|(?:двічі|тричі|twice|(?:${NUMW}|\\d+) (?:раз\\p{L}*|times)) (?:на|в|a|per) (?:день|добу|day)|(?:кожн\\p{L}+|every) (?:перш|друг|трет|четверт|останн|first|second|third|fourth|last)\\p{L}* ${WD}(?: місяця| of the month)|(?:кожн\\p{L}+|every) (?:перш|трет|четверт|останн|first|third|fourth|last)\\p{L}* ${WD}|(?:перш|друг|трет|четверт|останн)\\p{L}+ ${WD} місяця|(?:the )?(?:first|second|third|fourth|last) ${WD} of(?: the| every| each)? month`)
/** Те, що стоїть перед ритмом і робить його частиною назви: «меню на щодня», "plan for every day". */
const NAMED = /^(на|для|про|за|не|для|for|about|of|not|від|або|чи|or)$/

/* скільки забере */
const HU = `(?:годинок|годинк[аиу]|годиночк[аиу]|годин[аиу]?|год|hours?|hrs?|h)`, MU = `(?:хвилинок|хвилинк[аиу]|хвилин[аиу]?|хв|мін|мин|minutes|mins?|min)`
const LONGS: [RegExp, (m: RegExpMatchArray) => number][] = ([
  [`(\\d+|${NUMW}) ?${HU}(?: (?:і|й|та|and))? ?(\\d+|${NUMW}) ?(?:${MU}|m)`, m => num(m[1]) * 60 + num(m[2])],
  [`(\\d+) ?г (\\d+) ?хв`, m => +m[1]! * 60 + +m[2]!], [`(\\d+)г(\\d+)хв`, m => +m[1]! * 60 + +m[2]!],
  [`(\\d)h ?(\\d\\d)m?`, m => +m[1]! * 60 + +m[2]!],
  [`(?:годину|an hour)(?: (?:і|й|та|and))? (\\d+|${NUMW}) ?${MU}`, m => 60 + num(m[1])],
  [`(?:годину|(${NUMW}) годин[иу]) (${NUMW})`, m => (num(m[2]) >= 5 ? (m[1] ? num(m[1]) : 1) * 60 + num(m[2]) : 0)],
  [`(\\d+|${NUMW}) (?:з половиною|and a half) ${HU}`, m => num(m[1]) * 60 + 30], [`(?:an|one|1) hour and a half`, () => 90],
  [`(\\d+(?:[.,]\\d+)?|${NUMW}|півтор[аи]|пару|a couple of|a couple) ?${HU}`, m => Math.round(num(m[1]) * 60)],
  [`(\\d+|${NUMW}) ?${MU}`, m => num(m[1])],
  [`пів ?годин\\p{L}*|пів ?год|half an? hour|half[ -]hour|a half hour`, () => 30],
  [`чверть години|(?:a )?quarter of an hour`, () => 15],
  [`годину|годинку|годиночку|годині|an hour|не більше години|не менше години`, () => 60],
  [`хвилин (?:на |за )?(\\d+|${NUMW})`, m => num(m[1])], [`годин[иу]? (?:зо |на |за )?(\\d+|${NUMW})`, m => num(m[1]) * 60],
] as [string, (m: RegExpMatchArray) => number][]).map(([s, f]) => [new RegExp(`^(?:${s})$`, 'u'), f])
const LONG = LONGS.map(([r]) => r.source.slice(4, -2)).map(s => s.replace(/\((?!\?)/g, '(?:')).join('|')
/** Тривалість словами: скільки це хвилин. 0: не вона. */
const longOf = (s: string): Min => { for (const [r, f] of LONGS) { const m = s.match(r); if (m) { const n = f(m); if (n >= 1 && n <= 6000) return n } } return 0 }
const NEARLY = `(?:(?:десь|приблизно|орієнтовно|близько|мабуть|може|максимум|мінімум|не більше|не менше|щонайменше|щонайбільше|хоча б|about|around|roughly|approximately|maybe|up to|at least|at most|max|under|-) )?`
const FEW = `(?:\\d+(?:[.,]\\d+)?|${NUMW}|півтор[аи])`
const TAKES = '(?:(?:тривалістю|протягом|тривалість|загалом|разом) |(?:(?:і|й|та) )?(?:(?:це|воно|мені) )?(?:займе|забере|триватиме|потребує) |(?:and )?(?:(?:it|this|that) )?(?:(?:will|should|would|might) )?(?:takes?|lasts?) )?'
const SIZE = rx(`${TAKES}${NEARLY}(?:(по|за|на|for) )?${NEARLY}(?:(?:(?:від|з|із|from) )?(${LONG}|${FEW})(?: ?- ?| (?:до|або|чи|to|or) )(${LONG}|${FEW})|between (${LONG}|${FEW}) and (${LONG}|${FEW})|(${LONG}))`)
/** «1–3 год», «годину-дві», "an hour or two". Одиниця може стояти лише з одного боку. */
function sizeOf(m: RegExpExecArray): { min: Min; rough: Rough | null; each: boolean } | null {
  const each = m[1] === 'по'
  if (m[6]) { const min = longOf(m[6]); return min && min !== 1440 && (each || m[6] !== 'годині') ? { min, rough: null, each } : null } // «магазин 24 години», «о золотій годині»
  const l = (m[2] ?? m[4])!, r = (m[3] ?? m[5])!, a = longOf(l), b = longOf(r)
  if (!a && !b) return null
  const from = a || num(l) * (new RegExp(`${MU}$`).test(r) ? 1 : 60), to = b || num(r) * 60
  if (!(from >= 1) || !(to > from) || to > 6000 || !a && from >= 13 * 60 && to <= 24 * 60) return null // «лекція 14–16 год» є годинами на годиннику
  const rough = { from: Math.round(from), to: Math.round(to) }
  return { min: estimated(rough).estimateMin!, rough, each }
}
const PACE = rx(`${NEARLY}(?:(?:по|for) )?${NEARLY}(?:(${FEW}|${LONG}) ?- ?)?(${LONG})(?: (?:на день|в день|у день|на добу|a day|per day|each day)| ?/ ?(?:день|day|d))|(потроху|потрошку|потрошки|помалу|помаленьку|частинами|little by little|bit by bit|gradually)`)
/** «20–30 хв на день»: береться середина. */
const middle = (a: string | undefined, b: string): Min => { const to = longOf(b), from = a ? longOf(a) || num(a) * (new RegExp(`${MU}$`).test(b) ? 1 : 60) : to; return from < to ? Math.round((from + to) / 10) * 5 : to }
const FROM_HERE = rx(`(?:через|in) (${LONG})|(хвилин|годин[иу]?) через (\\d+|${NUMW})`)

/* кілька днів поспіль */
/** Те, що займає всі свої дні саме: поїздка, конференція. Решта з проміжком дат є справою «десь тоді». */
const AWAY = /(відпустк|поїзд|поїхат|з['ʼ’]?їзд|подорож|відрядж|конференц|фестивал|табір|табор|канікул|похід|гост[іе]|збори|карпат|виставк|хакатон|форум|сплав|курорт|\bморе\b|\btrips?\b|travel|vacation|holidays?|conference|\bcamp|festival|retreat|hackathon|\bvisit|guests|\bfair\b|\bexpo|cruise|\bhik(e|ing)\b)/i
/** Гості й виставка решті справ не заважають. */
const BESIDE = /(гост[іе]|виставк|guests|visitors|\bfair\b|\bexpo|exhibition)/i
const ROUGH = /^(десь|приблизно|орієнтовно|sometime|around|probably|maybe|мабуть|може)$/
const TO = '(?: ?- ?| (?:до|по|to|till|until|through) )', SINCE = '(?:(?:від|з|із|from|between|між) )?', OF = '(?:-?го|st|nd|rd|th)?'
const TRIPS: RegExp[] = [
  rx(`${SINCE}(\\d{1,2})${OF} (${MON})${TO}(\\d{1,2})${OF} (${MON})${YEAR}`), rx(`${SINCE}(\\d{1,2})${OF}(?:${TO}| (?:і|й|та|and) )(\\d{1,2})${OF} (${MON})${YEAR}`),
  rx(`${SINCE}(${MON_EN}) (\\d{1,2})${OF}${TO}(${MON_EN}) (\\d{1,2})${OF}${YEAR}`), rx(`${SINCE}(${MON_EN}) (\\d{1,2})${OF}(?:${TO}| and )(\\d{1,2})${OF}${YEAR}`),
  rx(`${SINCE}(\\d{1,2})\\.(\\d\\d)${TO}(\\d{1,2})\\.(\\d\\d)`), rx(`(?:від|з|із|from) (${WD}) (?:до|по|to|till|until|through) (${WD})`),
]

/* дня ще немає */
/** «До наступного тижня», "for next week", «план наступного тижня»: це не час справи, а частина назви. */
const PART_OF = /^(до|на|для|за|з|від|після|про|і|й|та|for|by|until|till|before|after|from|since|of|during|about|and|the|план|плани|звіт|бюджет|розклад|меню|графік|підсум\p{L}*|рахун\p{L}*|цілі|ціль|завдання|програма)$/u
const BEGIN = '(?:десь |приблизно |орієнтовно |мабуть |може |sometime |around |probably |maybe |later )?'
const SPANS: RegExp[] = [
  rx(`${BEGIN}(?:(?:у|в|на|протягом|during) )?(?:(цього|цьому|цієї|this)|(?:наступного|наступному|наступної|next)) (тижня|тижні|week|місяця|місяці|month|року|році|year|літа|зими|весни|осені|summer|winter|spring|fall|autumn)`),
  rx(`${BEGIN}(?:(?:на )?вихідних|(?:[ув]|за) (?:ці )?вихідні|(?:на )?(?:цими|цих) вихідн(?:ими|их)|(?:this|on the|over the|at the) weekend)`), rx(`${BEGIN}(?:(?:на )?(?:наступними|наступних) вихідн(?:ими|их)|[ув] наступні вихідні|next weekend)`),
  rx(`${BEGIN}(?:(взимку|навесні|влітку|улітку|восени)|in (?:the )?(winter|spring|summer|fall|autumn))${YEAR}`),
  rx(`${BEGIN}(?:(?:у|в|протягом) (${MON_IN})|in (${MON_EN}))${YEAR}`),
  rx(`${BEGIN}(?:(на початку)|((?:у|в) середині)|(?:наприкінці|вкінці|в кінці|у кінці|під кінець)) (?:(наступного) )?(цього )?(тижня|місяця|року|літа|зими|весни|осені|${MON_GEN})`),
  rx(`${BEGIN}(?:in )?(?:(early)|(mid)|late)[ -](summer|winter|spring|autumn|${MON_EN})`), rx(`${BEGIN}(?:(?:at|in|towards) )?(?:the )?(?:(beginning|start)|(middle)|end) of (?:the |this |(next) )?(week|month|year|summer|winter|spring|autumn|${MON_EN})`),
  rx(`${BEGIN}(?:у|в) (?:(першій)|другій) половині (місяця|${MON_GEN})`), rx(`${BEGIN}in the (?:(first)|second) half of (?:the )?(month|${MON_EN})`),
  rx(`(?:у|в) (20\\d\\d) році`),
]
const SOMEDAY = rx(`(?:колись|коли-?небудь|коли-нибудь)(?: потім)?|someday|some day|sometime|eventually|one day`)

/** Після цього в розпорядку дня справа не «чекає», це просто пора доби або частина назви. */
const DAILY = /^(обід|робот|пар[иу]?$|урок|школ|вечер|снідан|занят|лекці|змін[иу]$|душ|сн[ау]$|тренуван|опівн|опівд|годин|дзвінк|кав[иу]$|work|lunch|dinner|breakfast|supper|school|class|shower|gym|sleep|noon|midnight|hours|all$|that$|this$|tomorrow|coffee|training)/
/** «Спитати, чи буде завтра пара»: завтра буде пара, а спитати треба раніше. Такий день лише пропонуємо. */
const CLAUSE = /(^|[ ,])(чи|що|де|хто|коли|як|куди|скільки|чому|what|whether|if|when|where|who|how|why) /
/** «Спитати, коли здача»: тут «коли» є самою справою, а не умовою. */
const ASKING = /(спита|запита|дізна|з['ʼ’]?ясува|уточн|перевір|подив|глян|згада|скаж|сказа|напис|виріш|домов|знати|знайти|записати|ask|find|check|see\b|look|figure|tell|know|decide|learn|remember|write|note|plan\b)/
const WHEN_UK = /^(буд|стан|з['ʼ’]?яв|закінч|заверш|зда[мсє]|отрима|прийд|приїд|поверн|потепл|матиму|дадуть|скаж|відпов|дозвол|вийд|відкри|розта|випад|назбира|вистач|накопич|переїд|одужа|знайд|куплю|купимо)/
const WHEN_EN = /^(i|we|the|it|they|he|she|my|our|there)$/

/* половина доби з назви: «вечеря о 7» і «сніданок о 7» */
const EVENING = /(^|[^\p{L}])(вечер|вечір|вечор|ввечер|увечер|кіно(?!\p{L})|концерт|театр|вистав|опер[аиу]|балет|паб(?!\p{L})|бар(?!\p{L})|dinner|supper|movie|concert|party|theat|evening|tonight|night|drinks|лягти|лягат|спати(?!\p{L})|to bed(?!\p{L})|bedtime|sleep)/iu
const MORNING = /(^|[^\p{L}])(сніда|підйом|прокин|встат|встава|будильник|ранков|вранці|зранку|уранці|breakfast|wake|get up|alarm|sunrise|morning)/iu
const PARTWORD = /^(вранці|зранку|уранці|ранком|ввечері|увечері|увечорі|вечером|вечором|вдень|вночі|уночі|morning|afternoon|evening|night)$/
const LEAVES: Record<string, string> = { morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening', night: 'at night', вечора: 'ввечері', ранку: 'вранці' }
/** «Нагадай мені…»: просять дзвінка, а не події. */
const REMIND = rx(`(?:нагадай(?:те)?(?: мені)?|remind me)(?: будь ласка| please)?(?: про| to| about| that)?`)

/* ---------- читання ---------- */

interface Found { day: Day; from: number; to: number; /** Лише день тижня, без числа. */ loose: boolean }
const ymd = (y: number, m: number, d: number): Day | null => { const s = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, t = new Date(`${s}T00:00:00Z`); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null }
const fullYear = (y: string | undefined) => (y ? Number(y.length === 2 ? `20${y}` : y) : 0)
/** Найближчий такий день. Рік названо: саме він, а минуле не береться. */
function dateOn(today: Day, d: number, m: number, year = 0): Day | null {
  const y = Number(today.slice(0, 4)), own = ymd(year || y, m, d)
  return year ? (own && own >= today ? own : null) : own && own >= today ? own : ymd(y + 1, m, d)
}
/** Найближче таке число місяця, у межах двох місяців уперед. */
function nextNumber(today: Day, d: number): Day | null {
  for (const n of [0, 1, 2]) { const s = monthSpan(today, n).from, x = ymd(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, d); if (x && x >= today) return x }
  return null
}
function monthsOn(day: Day, n: number): Day {
  const s = monthSpan(day, n), d = Number(day.slice(8))
  return d > Number(s.to.slice(8)) ? s.to : `${s.from.slice(0, 8)}${String(d).padStart(2, '0')}`
}
const wdDay = (today: Day, wd: number): Day => addDays(today, ((wd - weekday(today) + 6) % 7) + 1)

class Reading {
  readonly words: Word[]
  /** Рядок, у якому шукають правила. Забране й заборонене затерте. */
  private s: string
  private readonly starts = new Map<number, number>()
  private n = 0
  marks: (Mark & { id: number; from: number; to: number })[] = []

  constructor(line: string, readonly today: Day, readonly now: Clock, readonly choice: Choice) {
    const { words, s } = split(line)
    this.words = words; this.s = s
    words.forEach((w, i) => this.starts.set(w.to, i + 1))
  }
  get size(): number { return this.words.length }
  at(i: number): Word | undefined { return this.words[i] }
  free(i: number): boolean { const w = this.words[i]; return !!w && !w.took && !w.lit }
  /** Правило, прикладене до слова i. Межі слів мають збігатися, а крапка, двокрапка чи дужка всередині рве вислів. */
  try(r: RegExp, i: number, commas = true): { m: RegExpExecArray; to: number } | null {
    if (!this.free(i)) return null
    r.lastIndex = this.words[i]!.from
    const m = r.exec(this.s), to = m ? this.starts.get(m.index + m[0].length) : undefined
    if (!m || to === undefined) return null
    let depth = 0
    for (let k = i; k < to; k++) {
      const w = this.words[k]!
      if (w.open && k > i) depth++
      if (k < to - 1 && w.stop && !(commas && w.raw.endsWith(','))) return null
      if (/[)\]}]/.test(w.raw.slice(-2)) && depth > 0) depth--
    }
    return depth === 0 ? { m, to } : null
  }
  /** Слово перед висловом тримає його в назві. */
  tied(i: number, r = TIED): boolean { const p = this.words[i - 1]; return !!p && !p.took && !p.stop && r.test(p.w) }
  /** Після вислову рядок скінчився або починається щось своє, а не слово, яке цей вислів лічить: «о 5 з Олегом», а не "at 5 Guys". */
  ends(to: number): boolean {
    const w = this.words[to]
    return !w || w.took > 0 || this.words[to - 1]!.stop || PREP.test(w.w) || PARTWORD.test(w.w) || w.w === '-' || [DAY, NUMBER_ONLY, SIZE, ...BEATS.map(b => b.r)].some(r => this.try(r, to))
  }
  lit(from: number, to: number): void { for (let k = from; k < to; k++) this.words[k]!.lit = true; this.wipe(from, to) }
  private wipe(from: number, to: number): void { for (let k = from; k < to; k++) { const w = this.words[k]!; this.s = this.s.slice(0, w.from) + '\u0001'.repeat(w.to - w.from) + this.s.slice(w.to) } }
  /** Забрати слова з назви. maybe: лише запропонувати. false: слова лишаються словами. */
  take(kind: Kind, from: number, to: number, more: Partial<Mark> = {}, maybe = false): boolean {
    const words = this.words.slice(from, to), key = `${kind}:${words.map(w => w.w).join(' ')}`, on = maybe ? this.choice.yes.has(key) : !this.choice.no.has(key)
    const id = ++this.n
    this.marks.push({ id, key, kind, on, words: words.map(w => w.raw).join(' ').replace(/^[([]+|[)\],.;:!?]+$/g, ''), from, to, ...more })
    if (on) { for (const w of words) w.took = id; this.wipe(from, to) } else this.lit(from, to)
    return on
  }
  /** Повернути слова в назву: вислів сам по собі правильний, але тут йому нема чого значити. */
  drop(kinds: Kind[]): void {
    for (const m of this.marks) if (kinds.includes(m.kind) && m.on) for (let k = m.from; k < m.to; k++) { this.words[k]!.took = 0; this.words[k]!.lit = true }
    this.marks = this.marks.filter(m => !(kinds.includes(m.kind) && m.on))
  }
  kindAt(i: number): Kind | null { const id = this.words[i]?.took; return id ? this.marks.find(m => m.id === id)?.kind ?? null : null }
  tail(to: number): boolean { for (let k = to; k < this.size; k++) if (!this.words[k]!.took) return false; return true }
  head(from: number): boolean { for (let k = 0; k < from; k++) if (!this.words[k]!.took) return false; return true }
  /** Назва без прочитаного. Розділові знаки між шматками, що лишились, не губляться. */
  title(leave: ReadonlyMap<number, string>): string {
    const out: string[] = []
    let gone = false, from = -1
    // Від дужок, у яких щось прочитано, лишається тільки вміст: «зустріч (завтра в офісі)».
    const raws = this.words.map(w => w.raw)
    this.words.forEach((w, i) => {
      if (w.open) from = i
      if (from < 0 || !/[)\]}][.,;:!?]*$/.test(w.raw)) return
      if (this.words.slice(from, i + 1).some(x => x.took)) for (let k = from; k <= i; k++) raws[k] = raws[k]!.replace(/^[([{]+/, k === from ? '' : '$&').replace(/[)\]}]+(?=[.,;:!?]*$)/, k === i ? '' : '$&')
      from = -1
    })
    this.words.forEach((w, i) => {
      const own = leave.get(i)
      if (own) out.push(own)
      if (!w.took) { if (gone && out.length) { const p = this.words[i - 1]!.raw.match(/[.,;:!?]$/)?.[0]; if (p && !/[.,;:!?]$/.test(out.at(-1)!)) out[out.length - 1] += p } out.push(raws[i]!); gone = false } else if (!own) gone = true
    })
    let s = out.join(' ')
    if (this.words[0]?.took) s = s.replace(/^(?:[-–—,;:.]+\s+)+/, '')
    return s.replace(/(?:[,;\s]|\s[-–—])+$/, '').replace(/^(.*[^\s:]):$/, (x, a: string) => (this.words.at(-1)!.took ? a : x))
  }
}

/** Той самий день сказано двічі («29 грудня, вівторок») чи два різні. null: різні, вибрати нема з чого. */
function agree(list: Found[]): Day | null {
  const exact = [...new Set(list.filter(f => !f.loose).map(f => f.day))], loose = list.filter(f => f.loose)
  if (exact.length > 1) return null
  if (exact.length) return loose.every(f => weekday(f.day) === weekday(exact[0]!)) ? exact[0]! : null
  return new Set(loose.map(f => f.day)).size === 1 ? loose[0]!.day : null
}

/** now: котра година за календарем. Без неї «о 14:00» вважаємо ще попереду. choice: що людина вимкнула й увімкнула дотиком. */
export function parseThought(line: string, today: Day, now: Clock = { day: today, min: 0 }, choice: Choice = NOTHING): Thought | null {
  const text = line.trim().split(/\s+/).join(' ')
  if (!text) return null
  const plain = (): Thought => ({ title: (text[0]!.toUpperCase() + text.slice(1)).replace(/(?:[,;\s]|\s[-–—])+$/, '').slice(0, 300), estimateMin: null, rough: null, due: null, on: null, at: null, bell: null, repeat: null, pace: null, vague: null, marks: [] })
  if (text.length > 600) return plain() // стільки пише не людина в рядку, а буфер обміну
  const r = new Reading(line.replace(/(^|\s)(о|об|at) (\d{1,2}) ?: ?(\d\d)(?!\d)/giu, '$1$2 $3:$4'), today, now, choice), N = r.size, isAway = AWAY.test(text)
  const each = <T,>(rules: Rule<T>[], i: number, commas = true): { v: T; to: number; m: RegExpExecArray } | null => { for (const x of rules) { const h = r.try(x.r, i, commas), v = h && x.f(h.m); if (h && v) return { v, to: h.to, m: h.m } } return null }

  const remind = r.try(REMIND, 0)
  if (remind && remind.to < N) for (let k = 0; k < remind.to; k++) r.at(k)!.took = -1

  /* ритм */
  let beatOf: Beat | null = null, twice = false // «двічі на день по 30 хв»: пів години тут не на день
  for (let i = 0; i < N; i++) { const h = r.try(NOT_BEATS, i); if (h) { if (/(день|добу|day)$/.test(h.m[0])) twice = true; r.lit(i, h.to); i = h.to - 1 } }
  const beats: { v: Beat; from: number; to: number }[] = []
  for (let i = 0; i < N; i++) {
    const h = each(BEATS, i)
    if (!h || /^що /.test(h.m[0]) && r.at(i - 1)?.stop || isAway && /^(?:(?:з|із|from) )?\S+ ?(?:-|по|to)/.test(h.m[0]) && h.v.r !== 'year' && typeof h.v.r === 'object' && h.v.r.days && h.v.r.days.length > 2 && !/що|кожн|every|,/.test(h.m[0])) continue
    if (r.tied(i, NAMED) || r.at(i)!.raw.toLowerCase() === 'everyday' && !r.ends(h.to)) { r.lit(i, h.to); beats.push({ v: h.v, from: -1, to: -1 }); i = h.to - 1; continue }
    beats.push({ v: h.v, from: i, to: h.to }); i = h.to - 1
  }
  // «Англійська пн чт 18:30»: найпевніше щотижня, але сказано це не прямо, тож лише пропонуємо.
  let pairOff = false
  if (!beats.length) for (let i = 1; i < N; i++) {
    const h = r.try(PAIR, i), days = h ? daysIn(h.m[1]!) : []
    if (!h || r.tied(i) || days.length !== 2 || days[0] === days[1] || h.to < N && !r.ends(h.to) && !CLOCKS.some(c => r.try(c.r, h.to, false))) continue
    if (r.take('repeat', i, h.to, {}, true)) beatOf = { r: { days } }; else pairOff = true
    break
  }
  if (beats.length === 1 && beats[0]!.from >= 0) { const b = beats[0]!; if (b.v.stay ? !choice.no.has(`repeat:${r.words.slice(b.from, b.to).map(w => w.w).join(' ')}`) : r.take('repeat', b.from, b.to)) beatOf = b.v; if (b.v.stay) { r.take('repeat', b.from, b.to) } } else for (const b of beats) if (b.from >= 0) r.lit(b.from, b.to)

  /* кілька днів поспіль */
  let trip: { from: Day; to: Day } | null = null, span: Span | null = null, strange = false
  for (let i = 0; i < N && !trip && !span; i++) for (const [k, x] of TRIPS.entries()) {
    const h = r.try(x, i)
    if (!h) continue
    const m = h.m, y = fullYear(k < 2 ? m[k === 0 ? 5 : 4] : k === 2 ? m[5] : k === 3 ? m[4] : undefined)
    const [d1, m1, d2, m2] = k === 0 ? [+m[1]!, monthOf(m[2]), +m[3]!, monthOf(m[4])] : k === 1 ? [+m[1]!, monthOf(m[3]), +m[2]!, monthOf(m[3])] : k === 2 ? [+m[2]!, monthOf(m[1]), +m[4]!, monthOf(m[3])] : k === 3 ? [+m[2]!, monthOf(m[1]), +m[3]!, monthOf(m[1])] : k === 4 ? [+m[1]!, +m[2]! - 1, +m[3]!, +m[4]! - 1] : [0, 0, 0, 0]
    let from: Day | null, to: Day | null
    if (k === 4 && [m1, m2].some(x => x < 0 || x > 11)) continue // «з 15.00 до 16.30»
    if (k === 5) {
      const a = wdOf(m[1]!), b = wdOf(m[2]!)
      if (a === b) continue
      if (typeof beatOf?.r === 'object' && beatOf.r.everyDays === 1 && a < b) { if (r.take('repeat', i, h.to)) beatOf = { r: { days: Array.from({ length: b - a + 1 }, (_, n) => a + n) } }; break }
      from = addDays(today, (a - weekday(today) + 7) % 7); to = addDays(from, (b - a + 7) % 7)
    } else {
      to = m1 < 0 || m2 < 0 || m1 > 11 || m2 > 11 ? null : dateOn(today, d2, m2, y)
      from = to && [Number(to.slice(0, 4)), Number(to.slice(0, 4)) - 1].map(yy => ymd(yy, m1, d1)).find(d => d && d < to! && daysBetween(d, to!) < 120) || null
    }
    if (/ (і|й|та|and) /.test(m[0]) && !/^(між|between)/.test(m[0]) || !from || !to || r.tied(i) || r.tied(i, PART_OF)) { r.lit(i, h.to); strange = true; break }
    const name = [...r.words.slice(0, i), ...r.words.slice(h.to)].filter(w => !w.took).map(w => w.raw).join(' '), away = AWAY.test(name), short = daysBetween(from, to) < 14, first = r.words.find(w => !w.took)!.w
    const rough = i > 0 && r.free(i - 1) && ROUGH.test(r.at(i - 1)!.w) ? 1 : 0
    if (!rough && beatOf === null && (away || short && /[а-яіїєґ]/i.test(name) && !VERB.test(first) && !/^(між|between)/.test(m[0]))) { if (r.take('trip', i, h.to)) trip = { from, to } } else if (r.take('span', i - rough, h.to)) span = { from, to }
    break
  }

  /** "Run 5 km in 25 minutes": за скільки, а не коли. */
  const within = (i: number): boolean => /^in$/.test(r.at(i)!.w) && /^\d+(k|km|m)?$/.test(r.at(i - 1)?.w ?? '') || /^in$/.test(r.at(i)!.w) && /^\d+([.,]\d+)?$/.test(r.at(i - 2)?.w ?? '')

  /* година */
  let clock: Hour | null = null, soon: Clock | null = null
  const hours: { v: Hour; from: number; to: number }[] = []
  for (let i = 0; i < N; i++) {
    const ahead = r.try(FROM_HERE, i, false), long = ahead ? (ahead.m[1] ? longOf(ahead.m[1]) : num(ahead.m[3]) * (ahead.m[2] === 'хвилин' ? 1 : 60)) : 0
    if (ahead && long && within(i)) { r.lit(i, ahead.to); i = ahead.to - 1; continue }
    if (ahead && long && !/^(після|до|after|before)$/.test(r.at(ahead.to)?.w ?? '')) {
      const min = now.min + long
      if (r.take('clock', i, ahead.to)) soon = { day: addDays(now.day, Math.floor(min / 1440)), min: min % 1440 }
      i = ahead.to - 1; continue
    }
    const h = each(CLOCKS.filter(c => !c.weak), i, false)
    if (!h) continue
    const near = r.at(h.to), bare = !/[:.]/.test(h.m[0]) && !h.v.long
    if (r.tied(i, AROUND) || r.tied(i) && !r.tied(i, AND) || r.tied(i, NUMBERED) && !/^(о|об|at|в|у) /.test(h.m[0]) || /^\d:\d\d ?год/.test(h.m[0]) || bare && near && !r.at(h.to - 1)!.stop && COUNTED.test(near.w) || bare && i > 0 && r.at(i - 1)!.took !== -1 && /^(at|@|around|about)/.test(h.m[0]) && !/noon|mid/.test(h.m[0]) && !new RegExp(`${PART}$`, 'u').test(h.m[0]) && !r.ends(h.to)) { r.lit(i, h.to); i = h.to - 1; continue }
    hours.push({ v: h.v, from: i, to: h.to }); i = h.to - 1
  }
  // «В 9 ранку і в 6 вечора»: одну з двох годин вибрати нема з чого.
  if (hours.length === 1 && !soon && !r.tied(hours[0]!.from, AND)) { const h = hours[0]!; if (r.take('clock', h.from, h.to, { min: h.v.min }, h.to - h.from === 1 && /^[0-5]:\d[1-46-9]$/.test(r.at(h.from)!.w) && ![DAY, DOTTED, NUMBER_ONLY].some(x => r.words.some((_, k) => r.try(x, k))))) clock = h.v } // «Іван 3:16» else for (const h of hours) r.lit(h.from, h.to)

  /* день */
  const said: Found[] = [], due: Found[] = [], offers: Found[] = []
  let since: Found | null = null, other = pairOff, either = false
  const asked = (i: number): boolean => { const s = r.words.slice(0, i).map(w => w.raw.toLowerCase()).join(' ') + ' '; return /^чи /.test(s) || CLAUSE.test(s) && ASKING.test(s) }
  const beside = (from: number, to: number) => r.kindAt(from - 1) === 'clock' || r.kindAt(to) === 'clock'
  /** «Лекція четвер 10–12», "party friday night", "Tuesday the 5th": голий день, але поруч сказано те, що буває лише з днем. */
  const beyond = (to: number): boolean => { const w = r.at(to); if (!w || w.took || r.at(to - 1)!.stop && !r.at(to - 1)!.raw.endsWith(',')) return false; const h = PARTWORD.test(w.w) ? { to: to + 1 } : /^\d{1,2}\.\d\d$/.test(w.w) ? r.try(DOTTED, to) : clock || soon || hours.length ? r.try(NUMBER_ONLY, to) : r.try(NUMBER_ONLY, to) ?? each(CLOCKS.filter(c => c.weak), to, false); return !!h && (r.tail(h.to) || r.kindAt(h.to) === 'clock') }
  for (let i = 0; i < N; i++) {
    const add = (list: Found[], day: Day | null, to: number, loose = false, from = i): void => { if (!day) { r.lit(i, to); strange = true } else list.push({ day, from, to, loose }); i = to - 1 }
    let h = r.try(AFTER_TOMORROW, i)
    if (h) { if (r.tied(i) || r.words.slice(i, h.to).some(w => w.raw === 'After')) { r.lit(i, h.to); i = h.to - 1; other = true } else add(said, addDays(today, 2), h.to); continue }
    h = r.try(ENDING, i)
    if (h && (h.m[1] || h.m[6]) && !(h.m[1] && r.tied(i))) {
      const m = h.m, next = m[2] === 'наступного' || m[4] === 'next' ? 1 : 0, what = m[3] ?? m[5] ?? m[6]!, mm = monthOf(what)
      const day = mm >= 0 ? nextMonth(today, mm).to : /^(дня|day|eod)$/.test(what) ? today : /^(тижня|week|eow)$/.test(what) ? addDays(today, 6 - weekday(today) + next * 7) : /^(місяця|month|eom)$/.test(what) ? monthSpan(today, next).to : `${Number(today.slice(0, 4)) + next}-12-31`
      add(due, day, h.to); continue
    }
    h = r.try(WEEK_DAY, i)
    if (h && !r.tied(i)) {
      const m = h.m, day = addDays(today, wdOf((m[2] ?? m[3] ?? m[6] ?? m[7])!) - weekday(today) + (m[1] || m[4] || m[5] || m[8] ? 7 : 0))
      add(said, day < today ? null : day, h.to); continue
    }
    h = r.try(HOLIDAY, i)
    if (h && !r.tied(i)) { add(due, h.m[1] ? `${today.slice(0, 4)}-12-31` : dateOn(today, 24, 11), h.to); continue }
    h = r.try(AFTER_SOME, i)
    if (h && !r.tied(i)) { const k = num(h.m[2]); add(said, /^д/.test(h.m[1]!) ? addDays(today, k) : /^т/.test(h.m[1]!) ? addDays(today, 7 * k) : monthsOn(today, k), h.to); continue }
    h = r.try(AHEAD, i) ?? r.try(FROM_NOW, i)
    if (h && !(h.m[2] === 'день' && !h.m[1]) && !/^(після|до|after|before|від|тому)$/.test(r.at(h.to)?.w ?? '')) {
      const k = num(h.m[1] ?? 'a'), u = h.m[2]!
      if (r.tied(i) || within(i) || !(k > 0) || k > 400) { r.lit(i, h.to); i = h.to - 1; continue }
      const by = r.free(i - 1) && DEADLINE.test(r.at(i - 1)!.w)
      add(by ? due : said, /^(д[ен]|day)/.test(u) ? addDays(today, k) : /^(ти|week)/.test(u) ? addDays(today, 7 * k) : /^(мі|month)/.test(u) ? monthsOn(today, k) : /^пів/.test(u) ? monthsOn(today, 6) : monthsOn(today, 12 * k), h.to, false, by ? i - 1 : i); continue
    }
    h = r.try(DAY, i)
    if (h) {
      const m = h.m, wd = m[8] ?? m[39], both = m[8] && m.slice(9, 24).some(Boolean), g = m.slice(both ? 9 : 24, both ? 24 : 39), dated = g.some(Boolean), next = !!m[7]
      let day: Day | null = null, loose = false
      if (m[5]) day = addDays(today, NEAR[m[5]]!)
      else if (dated) {
        const [d, mm, y] = g[0] ? [+g[0], monthOf(g[1]), fullYear(g[2])] : g[3] ? [ord(g[3]), monthOf(g[4]), fullYear(g[5])] : g[6] ? [+g[7]!, monthOf(g[6]), fullYear(g[8])] : g[9] ? [+g[11]!, +g[10]! - 1, +g[9]] : [+g[12]!, +g[13]! - 1, fullYear(g[14])]
        day = mm > 11 ? null : dateOn(today, d, mm, y)
        if (g[12] && /\//.test(m[0]) && !/[а-яіїєґ]/i.test(text)) day = +g[12]! > 12 || +g[13]! > 12 ? day ?? (+g[13]! > 12 ? dateOn(today, +g[13]!, +g[12]! - 1, fullYear(g[14])) : null) : null // 3/4/2027 англійською читають по-різному
        if (day && wd && wdOf(wd) !== weekday(day)) day = null
      } else { loose = true; day = next ? addDays(today, 7 - weekday(today) + wdOf(wd!)) : wdDay(today, wdOf(wd!)) }
      const f = (...x: Parameters<typeof formOf>[1][]) => x.some(y => formOf(wd!, y)), named = !!(m[6] || m[7])
      const nameAt = r.at(i)!, title = m[5] && i > 0 && /^\p{Lu}/u.test(nameAt.raw) && !r.at(i - 1)!.stop && h.to < N && r.free(h.to) && /^\p{Lu}/u.test(r.at(h.to)!.raw) // "Watch Tomorrow Never Dies"
      if (title) { r.lit(i, h.to); i = h.to - 1; continue }
      if (m[4]) {
        if (/^(з|із|зі|from|since|starting|починаючи)/.test(m[4]) && day && !since) { since = { day, from: i, to: h.to, loose }; i = h.to - 1; continue }
        if (/^(на|for)$/.test(m[4]) && day && !r.tied(i)) { offers.push({ day, from: i, to: h.to, loose }); other = true; i = h.to - 1; continue }
        r.lit(i, h.to); i = h.to - 1; other = true
        if (AND.test(m[4])) either = true
        continue
      }
      if (r.tied(i)) { either ||= r.tied(i, AND); r.lit(i, h.to); i = h.to - 1; other = true; if (either) strange = true; continue }
      if (m[1]) { if (loose && !named && !f('gen', 'short', 'en') && !/дедлайн|строк|термін|deadline/.test(m[1])) { r.lit(i, h.to); i = h.to - 1; continue } add(due, day, h.to, loose); continue }
      if (m[2]) { add(due, day && (addDays(day, -1) < today ? today : addDays(day, -1)), h.to, loose); continue }
      if (!loose || named || m[3] && f('acc', 'short', 'en')) { const by = r.free(h.to) && /^(дедлайн|deadline)$/.test(r.at(h.to)!.w) && !r.at(h.to - 1)!.stop; add(by ? due : said, day, h.to + (by ? 1 : 0), loose); continue }
      // Голий день тижня: поруч із годиною є днем, а «Кіно субота» лише пропонуємо.
      if (!f('gen') && (beside(i, h.to) || beyond(h.to) || i === 0 && h.to < N && (r.at(h.to - 1)!.raw.endsWith(':') || r.at(h.to)!.w === '-'))) add(said, day, h.to, true)
      else { if (f('nom', 'en', 'short') && (h.to === N && i > 0 && !/^чорн/.test(r.at(i - 1)!.w) || i === 0 && h.to < N && r.free(h.to) && !/^(sun|sat|mon|wed|fri)$/.test(wd!) && !PREP.test(r.at(h.to)!.w))) offers.push({ day: day!, from: i, to: h.to, loose }); else r.lit(i, h.to); other = true; i = h.to - 1 }
      continue
    }
    h = r.try(DOTTED, i)
    if (h) {
      const m = h.m, a = +m[5]!, b = +m[7]!, dot = m[6] === '.', by = beside(i, h.to), lead = m[1] || m[2] || m[3], before = r.at(i - 1)
      const cyr = /[а-яіїєґ]/i.test(text), dmy = dot || cyr || a > 12, d = dmy ? a : b, mm = (dmy ? b : a) - 1
      const sure = dot ? m[7]!.length === 2 && (by || m[5]!.length === 2 && !(before && (/[a-z]$/i.test(before.raw) || VERSION.test(before.w) || VERSION.test(text) || MONEY.test(text)))) : (by || lead) && (cyr || a > 12 !== b > 12) && !(a === 24 && b === 7)
      if (new RegExp(`^(?:${HU}|${MU})$`, 'u').test(r.at(h.to)?.w ?? '')) continue // «1.5 год»
      if (dot && !m[1] && !m[2] && !m[4] && m[7]!.length === 2 && (mm < 0 || mm > 11) && b < 60 && a < 24) { i = h.to - 1; continue } // «завтра в 15.00»
      if (dot && !m[4] && !lead && !sure && m[7]!.length === 2 && mm < 12 && h.to === N && i > 0 && !r.tied(i) && !(VERSION.test(text) || MONEY.test(text) || r.tied(i, NUMBERED))) { const day = dateOn(today, d, mm); if (day) { offers.push({ day, from: i, to: h.to, loose: false }); other = true; i = h.to - 1; continue } }
      if (m[4] || r.tied(i) || !sure || mm > 11 || mm < 0) { r.lit(i, h.to); i = h.to - 1; strange ||= by; continue }
      const day = dateOn(today, d, mm)
      add(m[1] ? due : said, m[2] && day ? addDays(day, -1) : day, h.to); continue
    }
    h = r.try(NUMBER_WORD, i)
    if (h) {
      if (r.tied(i) || !(h.m[3] || r.kindAt(h.to) === 'clock' || r.kindAt(i - 1) === 'clock' && h.to === N || h.m[1] && h.to === N)) continue
      add(h.m[1] ? due : said, nextNumber(today, ord(h.m[2])), h.to); continue
    }
    h = r.try(NUMBER_ONLY, i)
    if (h) {
      const m = h.m, d = +(m[5] ?? m[6] ?? m[7])!, own = nextNumber(today, d)
      if (/^(на|for)$/.test(m[4] ?? '') && own && !r.tied(i) && r.ends(h.to)) { offers.push({ day: own, from: i, to: h.to, loose: false }); i = h.to - 1; other = true; continue }
      if (m[4] || r.tied(i) || !r.ends(h.to) || m[7] && !m[1] && !m[3] && h.to < N && r.kindAt(h.to) !== 'clock') { r.lit(i, h.to); i = h.to - 1; other = true; continue }
      add(m[1] ? due : said, own, h.to); continue
    }
    // «Манікюр 28 о 12»: 28 тут найпевніше число місяця. Вигадувати інший день не можна, тож година чекає на відповідь.
    if (i > 0 && r.kindAt(i + 1) === 'clock' && r.free(i) && r.free(i - 1) && /^\d{1,2}$/.test(r.at(i)!.raw) && !said.length && !beatOf && !r.tied(i) && !r.tied(i, NUMBERED) && !r.tied(i, PLACE)) {
      const day = nextNumber(today, +r.at(i)!.w)
      if (day) { offers.push({ day, from: i, to: i + 1, loose: false }); other = true }
    }
  }
  let on: Day | null = null, till: Day | null = null
  if (said.length && asked(said[0]!.from)) { offers.push(...said.splice(0)); other = true }
  if (said.length) {
    const day = either ? null : agree(said)
    if (!day) { for (const f of said) r.lit(f.from, f.to); strange = true } else for (const f of said) if (r.take('day', f.from, f.to, { day })) on = day; else other = true
  }
  for (const f of due) if (r.free(f.to) && /^(включно|inclusive)$/.test(r.at(f.to)!.w)) f.to++
  if (due.length) { const day = agree(due); if (!day) { for (const f of due) r.lit(f.from, f.to); strange = true } else for (const f of due) if (r.take('due', f.from, f.to, { day })) till = day; else other = true }
  if (since) { const f: Found = since; if (beatOf && !on && r.take('day', f.from, f.to, { day: f.day })) on = f.day; else { r.lit(f.from, f.to); other = true } }
  for (const f of offers) if (on || trip || till || offers.length > 1) r.lit(f.from, f.to); else if (r.take('day', f.from, f.to, { day: f.day }, true)) on = f.day

  /* непевна година: «завтра в 5», «у п'ятницю з 9 до 18» */
  if (!clock && !soon && !hours.length) for (let i = 0; i < N; i++) {
    const h = each(CLOCKS.filter(c => c.weak), i, false)
    if (!h || r.tied(i) || r.tied(i, NUMBERED) || !r.ends(h.to) && !(h.v.long && /^(з|із|від|from) /.test(h.m[0]) && r.kindAt(i - 1) === 'day') || r.words.some((w, k) => k >= i && k < h.to && /^\d+-$/.test(w.w))) continue
    const close = [r.kindAt(i - 1), r.kindAt(h.to)].some(k => k === 'day' || k === 'repeat')
    if (!close && (h.v.long || !r.tail(h.to) || /^на |[nyд]$| (00|15|30|45)$/.test(h.m[0]) || /\./.test(h.m[0]) && on === null)) continue
    if (r.take('clock', i, h.to, { min: h.v.min }, !close)) clock = h.v
    break
  }

  // «Перукар у суботу 11», "pizza tonight 7": голе число після дня лише пропонуємо.
  if (!clock && !soon && !hours.length && r.kindAt(N - 2) === 'day' && r.free(N - 1) && /^\d{1,2}$/.test(r.at(N - 1)!.raw)) { const v = word(+r.at(N - 1)!.w, undefined); if (v && r.take('clock', N - 1, N, { min: v.min }, true)) clock = v }

  /* потроху, скільки забере, приблизний час, умова */
  for (let i = 1; i < N - 1; i++) if (/^\d+$/.test(r.at(i)!.raw) && /^(Minutes|Hours|Seconds|Days|Weeks)$/.test(r.at(i + 1)!.raw)) r.lit(i, i + 2) // "Watch 60 Minutes"
  let pace: { min: Min | null } | null = null, size: ReturnType<typeof sizeOf> = null, someday = false, after: Vague['after'] = null
  for (let i = 0; i < N && !pace; i++) { const h = r.try(PACE, i, false); if (h && !r.tied(i) && r.take('pace', i, h.to)) pace = { min: h.m[2] ? middle(h.m[1], h.m[2]) || null : null } }
  for (let i = 0; i < N && !size; i++) { const h = r.at(i)!.open ? r.try(SIZE, i, false) : null, v = h && sizeOf(h.m); if (h && v && r.take('size', i, h.to)) size = v }
  const spans = () => {
    if (span || on || trip || clock || soon || someday || beatOf) return
    for (let i = 0; i < N; i++) for (const [k, x] of SPANS.entries()) {
      const h = r.try(x, i), v = h && spanOf(k, h.m, today)
      if (!h || !v) continue
      if (r.tied(i, PART_OF) || r.tied(i) || v.to < today) { r.lit(i, h.to); break }
      if (r.take('span', i, h.to)) span = v
      return
    }
  }
  spans()
  for (let turn = 0; turn < 6; turn++) {
    let moved = false
    const got = (ok: boolean) => { if (ok) moved = true; return ok }
    for (let i = 1; i < N; i++) {
      const last = !beatOf && !beats.length ? each(LAST_BEATS, i) : null
      if (last && r.tail(last.to) && !r.tied(i, NAMED)) { if (got(r.take('repeat', i, last.to))) beatOf = last.v; continue }
      const h = size ? null : r.try(SIZE, i, false), v = h && sizeOf(h.m)
      if (h && v && r.tail(h.to) && !r.tied(i) && !(v.rough && r.tied(i, NUMBERED))) { if (got(r.take('size', i, h.to))) size = v; continue }
      const s = someday || span || on || trip || clock || soon || after || till || beatOf ? null : r.try(SOMEDAY, i)
      if (s && r.tail(s.to) && !r.tied(i) && got(r.take('someday', i, s.to))) someday = true
    }
    if (!after && !clock && !soon && !trip && !someday) {
      let end = N
      while (end > 0 && r.at(end - 1)!.took) end--
      const far: Day | null = on && !till && on > addDays(today, 7) ? on : null, a = on === null || far ? afterWord(r, end) : null
      if (a && got(r.take('after', a.from, end))) { after = { what: a.what, day: far ?? a.day }; if (far) on = null }
    }
    if (!moved) break
  }
  // Скраю на початку: «15 хв подзвонити мамі», «колись навчитись…», «після сесії, поїхати…»
  let lead = 0
  while (lead < N && r.at(lead)!.took) lead++
  if (lead < N) {
    const h = size ? null : r.try(SIZE, lead, false), v = h && sizeOf(h.m), next = h && r.at(h.to)
    if (h && v && next && !next.took && !(PREP.test(next.w) || /^(тому|of|ago|left|per|до|після)$/.test(next.w)) && !/ hour$/.test(h.m[0].replace(/^(an?|one|1|half an?|half) /, ''))) {
      const verb = VERB.test(next.w) || r.at(h.to - 1)!.stop || next.w === '-' || /^[a-z]/.test(next.w) && isEn(h.m[0])
      if (r.take('size', lead, h.to, {}, !verb)) size = v
    }
    const s = someday || span || on || trip || clock || soon || after || till || beatOf ? null : r.try(SOMEDAY, lead)
    if (s && !/ day$/.test(s.m[0]) && s.to < N && (VERB.test(r.at(s.to)!.w) || /^[a-z]/.test(r.at(s.to)!.w)) && r.take('someday', lead, s.to)) someday = true
    if (!after && !on && !clock && !soon && !trip && !someday) {
      const stop = r.words.findIndex((w, k) => k > lead && k < lead + 8 && w.raw.endsWith(','))
      if (stop > 0 && stop + 1 < N && VERB.test(r.at(stop + 1)!.w)) { const a = afterWord(r, stop + 1, lead); if (a && r.take('after', lead, stop + 1)) after = { what: a.what.toLowerCase(), day: a.day } }
    }
  }

  // «Розтяжка 10 хв перед сном», "draft 90m", «прибирання 2г»: схоже на тривалість, але певності немає.
  if (!size) for (let i = 1; i < N; i++) {
    const h = r.try(SIZE, i, false), v = h && sizeOf(h.m), short = r.free(i) && r.tail(i + 1) ? r.at(i)!.w.match(/^(?:([1-9]?[05]|120)m|([1-9])г)$/) : null
    if (h && v && !v.each && !r.tied(i) && !r.tied(i, NUMBERED) && (r.ends(h.to) || VERB.test(r.at(h.to)!.w)) && !/^(до|після|before|after)$/.test(r.at(h.to)?.w ?? '')) { if (r.take('size', i, h.to, {}, true)) size = v; break }
    if (short) { if (r.take('size', i, i + 1, {}, true)) size = { min: short[1] ? +short[1] : +short[2]! * 60, rough: null, each: false }; break }
  }

  /* що з цього виходить разом */
  const leave = new Map<number, string>()
  // Пора доби поруч із годиною вже сказана нею самою; без години лишається в назві.
  let half = 0
  for (let i = 0; i < N; i++) if (PARTWORD.test(r.at(i)!.w) && !r.at(i)!.lit && !r.at(i)!.took) {
    const by = [r.kindAt(i - 1), r.kindAt(i + 1)], eng = LEAVES[r.at(i)!.w]
    if (clock && (eng ? by.slice(0, 1) : by).some(k => k === 'day' || k === 'clock')) { half = /^(ран|вран|зран|уран|morn)/.test(r.at(i)!.w) ? 1 : /ночі$/.test(r.at(i)!.w) ? 3 : 2; r.at(i)!.took = r.at(by[0] ? i - 1 : i + 1)!.took } else if (eng && by[0] === 'day') { r.at(i)!.took = -1; leave.set(i, eng) } else if (eng && by[0] === 'due') r.at(i)!.took = -1 // "by Thursday night"
  }
  if (!clock) for (const m of r.marks) { const part = m.kind === 'day' && m.on && m.words.toLowerCase().match(/^(?:this|цього) (\S+)/)?.[1]; if (part && LEAVES[part]) leave.set(m.from, LEAVES[part]) }
  // Поруч із годиною є день, якого ми не прочитали: краще година в назві, ніж чужий день.
  const unread = strange || other || r.words.some((w, i) => !w.took && w.w !== '\u0001' && (/^\d{1,2}[./]\d{1,2}([./]\d{2,4})?$|^\d{1,4}[-./]\d{1,2}[-./]\d{1,4}$|^\d{1,2}-?го$|^числа$/.test(w.w) || Object.hasOwn(NEAR, w.w) || formOf(w.w, 'nom') || formOf(w.w, 'acc') || formOf(w.w, 'gen') || formOf(w.w, 'en') || monthOf(w.w) >= 0 && w.w.length > 3 && /^\d{1,2}/.test(r.words[i - 1]?.w ?? '')))
  const mark = () => r.marks.find(m => m.kind === 'clock' && m.on)
  if (clock && (!on && !trip && beatOf === null && (till !== null || unread) || on && other && r.at(mark()!.from - 1)?.lit && r.kindAt(mark()!.to) !== 'day')) { r.drop(['clock']); clock = null }
  if (clock && beatOf?.stay) half ||= beatOf.part ?? 0
  let alt: Min | null = null
  if (clock?.soft) {
    const h = Math.floor(clock.min / 60), rest = r.words.filter(w => !w.took).map(w => w.raw).join(' '), hint = half || (EVENING.test(rest) ? 2 : MORNING.test(rest) ? 1 : /\b(tonight|this evening)\b|цього вечора/i.test(text) ? 2 : /\bthis morning\b|цього ранку/i.test(text) ? 1 : 0), wide = clock.long === null || clock.long < 300
    if (wide && (hint === 3 && h > 11 && h < 18 || hint === 2 && !half && h > 11 && h < 16 && /tonight/i.test(text))) clock.min -= 720 // «сьогодні вночі о 2», "tonight at 1"
    else if (wide && hint === 3 && h > 7) clock.min += 720
    else if (wide && hint === 2 && h >= 4 && h < 12) clock.min += 720
    else if (wide && hint === 1 && h >= 15 && h < 19) clock.min -= 720
    else if (wide && on === now.day && clock.min <= now.min && clock.min + 720 > now.min && !clock.digits && clock.min + 720 <= 22 * 60) clock.min += 720
    else if (!hint && !clock.long && (clock.digits ? h > 3 && h < 7 : h >= 7 && h <= 9 || h === 17 || h === 18)) alt = (clock.min + 720) % 1440
    const m = mark()!, key = `alt:${m.key.slice(6)}`
    if (alt !== null) { if (choice.yes.has(key)) { const was = clock.min; clock.min = alt; alt = was } r.marks.push({ id: 0, key, kind: 'alt', on: false, words: m.words, from: m.to, to: m.to, min: alt }) }
  }
  if (clock && clock.min === 720 && !half && /(^| )(лягти|лягат\p{L}*|спати|to bed|bedtime|sleep)( |$)|tonight( |$)/iu.test(text)) { clock.min = 0; if (on) on = addDays(on, 1) } // «лягти о 12» є північчю
  else if (clock?.min === 0 && on && /опівночі|midnight/.test(mark()!.words.toLowerCase())) on = addDays(on, 1) // «31 грудня опівночі»
  if (clock && on === now.day && clock.min <= now.min) { if (clock.min < 5 * 60) on = addDays(on, 1); else { r.drop(['clock', 'alt']); r.marks = r.marks.filter(m => m.kind !== 'alt'); clock = null } }
  // «Щодня до 15 січня» є справою потроху, а іншим ритмам кінця програма не знає: тоді строк лишається в назві.
  let often: Often | null = beatOf?.r ?? null
  const daily = (x: Often | null) => typeof x === 'object' && !!x && (!!x.days || x.everyDays === 1)
  if (often && till && (clock || soon || !daily(often))) { r.drop(['due']); till = null }

  if (beatOf?.stay && !clock) { const m = r.marks.find(x => x.kind === 'repeat' && x.on); if (m) for (let k = m.from; k < m.to; k++) r.at(k)!.took = 0 }
  const title = r.title(leave).replace(remind ? /^(?:to|про|about|що|that)\s+/i : /^$/, '').slice(0, 300)
  if (!title || !/[\p{L}\d]/u.test(title)) return plain()

  // «Підготовка до тесту 15 січня потроху»: названий день тут є строком, а не днем, коли все зробити.
  if (on && !till && !clock && !soon && (pace || size?.each && !twice)) { till = on; on = null }
  if (beatOf?.from !== undefined && !on) on = beatOf.from === weekday(today) && !clock ? today : wdDay(today, beatOf.from)
  if (beatOf?.day) { const d = dateOn(today, beatOf.day.d, beatOf.day.m); if (d) on ??= d }
  // Названий день беремо як є. Без нього це найближча така година.
  const hourAt: Clock | null = soon ?? (clock && { day: on && on >= now.day ? on : clock.min > now.min ? now.day : addDays(now.day, 1), min: clock.min })
  const bell = remind && hourAt && !trip && !often ? hourAt : null
  let at: Thought['at'] = trip ? { day: trip.from, ...(clock ? { min: clock.min } : { min: 720, noHour: true }), to: trip.to, ...(BESIDE.test(title) && { along: true }) } : bell ? null : hourAt
  const named = on ?? till ?? at?.day ?? today
  let repeat = often === null ? null : often === 'month' ? repeatOf({ date: Number(named.slice(8)) }) : often === 'year' ? repeatOf({ date: Number(named.slice(8)), month: Number(named.slice(5, 7)) - 1 }) : repeatOf({ ...often, ...(on && !often.days && !often.times && { from: 'calendar' as const }) })
  if (at && repeat && !trip) at = { ...at, day: firstTurn(repeat, at.day) ?? at.day }
  const by = !!size?.each && !twice
  let slow: Pace | null = pace && { min: pace.min, days: null }, min = size?.min ?? clock?.long ?? null
  // «По годині щовівторка» є часткою на день, а не справою на годину, що повторюється.
  if (repeat && !at && (pace || by || till) && (repeat.days || repeat.everyDays === 1 && !repeat.times)) { slow = { min: pace?.min ?? (by || till ? min : null), days: repeat.days ?? null }; repeat = null; if (by || till && slow.min === min) min = null }
  else if (repeat && slow) { min ??= slow.min; slow = null } else if (by && !repeat && !slow && !at) { slow = { min, days: null }; min = null }
  // День, названий для повторюваної справи, є її першим разом.
  const vague: Vague | null = span || after || someday ? { span, after, someday } : null
  return {
    title: title[0]!.toUpperCase() + title.slice(1), estimateMin: min, rough: min !== null && min === size?.min ? size.rough : null, due: till ?? (repeat && on && !at ? on : null), on: at || repeat ? null : on, at, bell, repeat, pace: slow, vague,
    marks: r.marks.sort((a, b) => a.from - b.from || b.to - a.to).map(({ id: _, from: _f, to: _t, ...m }) => (m.kind === 'clock' && clock ? { ...m, min: clock.min } : m)),
  }
}

/** Приблизний час словами. k: котре з правил SPANS. */
function spanOf(k: number, m: RegExpExecArray, today: Day): Span | null {
  const y = Number(today.slice(0, 4)), week = (n: number, a = 0, b = 6): Span => { const mon = addDays(today, n * 7 - weekday(today)); return { from: addDays(mon, a), to: addDays(mon, b) } }, year = (n: number): Span => ({ from: `${y + n}-01-01`, to: `${y + n}-12-31` })
  const third = (s: Span, part: number): Span => (part === 0 ? { from: s.from, to: addDays(s.from, 9) } : part === 1 ? { from: addDays(s.from, 10), to: addDays(s.from, 19) } : { from: addDays(s.from, 20), to: s.to })
  // Частина місяця чи тижня; те, що вже минуло цього року, означає наступний.
  const cut = (what: string, next: boolean, f: (s: Span) => Span): Span | null => {
    const mm = monthOf(what)
    if (mm < 0) return /^(місяця|month)$/.test(what) ? f(monthSpan(today, next ? 1 : 0)) : null
    const s = f(nextMonth(today, mm))
    return s.to >= today ? s : f(monthSpan(today, 12))
  }
  const part = (what: string, next: boolean, p: number): Span | null => (/^(тижня|week)$/.test(what) ? week(next ? 1 : 0, ...([[0, 2], [2, 3], [4, 6]] as const)[p]!) : /^(року|year)$/.test(what) ? ([[0, 3], [4, 7], [8, 11]] as const).map(([a, b]): Span => ({ from: ymd(y + (next ? 1 : 0), a, 1)!, to: monthSpan(ymd(y + (next ? 1 : 0), b, 1)!, 0).to }))[p]! : seasonNo(what) >= 0 ? monthSpan(seasonSpan(today, seasonNo(what), next).from, p) : cut(what, next, s => third(s, p)))
  const inYear = (s: Span, no: string | undefined): Span | null => (no && !s.from.startsWith(no) ? null : s)
  switch (k) {
    case 0: { const n = m[1] ? 0 : 1, w = m[2]!; return /^(тиж|week)/.test(w) ? week(n) : /^(міс|month)/.test(w) ? monthSpan(today, n) : /^(рок|році|year)/.test(w) ? year(n) : seasonSpan(today, seasonNo(w), n === 1) }
    case 1: return week(0, 5)
    case 2: return week(1, 5)
    case 3: return inYear(seasonSpan(today, seasonNo((m[1] ?? m[2])!)), m[3])
    case 4: return inYear(nextMonth(today, monthOf(m[1] ?? m[2])), m[3])
    case 5: return part(m[5]!, !!m[3], m[1] ? 0 : m[2] ? 1 : 2)
    case 6: return part(m[3]!, false, m[1] ? 0 : m[2] ? 1 : 2)
    case 7: return part(m[4]!, !!m[3], m[1] ? 0 : m[2] ? 1 : 2)
    case 8: case 9: return cut(m[2]!, false, s => (m[1] ? { from: s.from, to: addDays(s.from, 14) } : { from: addDays(s.from, 15), to: s.to }))
    default: return +m[1]! >= y ? year(+m[1]! - y) : null
  }
}

/** «після останнього екзамену», «коли будуть гроші», "once we agree". end: де закінчується назва; only: умова мусить початися саме тут. */
function afterWord(r: Reading, end: number, only?: number): { what: string; from: number; day: Day | null } | null {
  const bare = (s: string) => s.replace(/[.,;]+$/, '')
  for (let used = 2; used <= Math.min(8, only === undefined ? end - 1 : end); used++) {
    const from = end - used
    if (from < 0 || !r.free(from)) return null
    if (only !== undefined && from !== only) continue
    const w = r.words.slice(from, end).map(x => x.w), before = r.words.slice(0, from).map(x => x.raw.toLowerCase()).join(' '), link = w[0]!, next = w[1]!, key = /^(the|my|our|моєї|мого|моїх|нашої|нашого|своєї|свого)$/.test(next) ? w[2] ?? '' : next
    const phrase = (day: Day | null = null) => ({ what: bare(r.words.slice(from, end).map(x => x.raw).join(' ')), from, day })
    if (link === 'після' || link === 'after') {
      // «Після 18:00», "look after the kids", "one after another"
      if (DAILY.test(key) || /^\d/.test(key) || key.length < 3 || /^another$/.test(key) || /\b(look|looks|looking|take|takes|named?|day|one|time|well)$/.test(before)) return null
      return wdOf(key) >= 0 || /^(свят|вихідних|weekend)/.test(key) ? null : phrase(/^(нового року|(the )?new year('?s)?)$/.test(w.slice(1).join(' ')) ? `${Number(r.today.slice(0, 4)) + 1}-01-01` : null)
    }
    if (link === 'щойно' || link === 'once' && WHEN_EN.test(next) || link === 'як' && next === 'тільки' || link === 'коли' && WHEN_UK.test(next) || link === 'when' && WHEN_EN.test(next) || link === 'як' && next === 'буде' && /^(час|змога|нагода|можливість|настрій|натхнення)$/.test(w[2] ?? '')) return ASKING.test(before) || link === 'щойно' && used < 3 ? null : phrase()
  }
  return null
}

/** Кілька думок одразу: по одній на рядок або через крапку з комою. */
export const parseThoughts = (text: string, today: Day, now?: Clock, choice?: Choice): Thought[] =>
  text.split(/\r?\n|;/).map(s => parseThought(s.replace(/^\s*[-–•*]\s+/, ''), today, now, choice)).filter((t): t is Thought => t !== null)
