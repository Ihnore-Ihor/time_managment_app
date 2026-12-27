/**
 * Слова про час обома мовами: числа, дні тижня, місяці, описки. Тут лише словник, правила читання лежать у parse.ts.
 * Усе звіряється з «рівним» словом: мала літера, один вигляд апострофа, кирилиця замість схожих латинських літер.
 */

/* ---------- рівне слово ---------- */

const LOOKALIKE: Record<string, string> = { a: 'а', c: 'с', e: 'е', i: 'і', o: 'о', p: 'р', x: 'х', y: 'у', k: 'к', m: 'м', t: 'т', h: 'н', b: 'в', ï: 'ї' }
/** Знаки, якими люди замінюють апостроф, коли його немає на клавіатурі. */
const APO = /(\p{L})[ʼ’‘`´′ʹ"*](?=\p{L})/gu
/** Описки, яких не вгадати за однією літерою. Решту ловить near(). */
const SLIP: Record<string, string> = {
  завтро: 'завтра', завра: 'завтра', звтра: 'завтра', завтрв: 'завтра', сьодні: 'сьогодні', сьгодні: 'сьогодні', сегодня: 'сьогодні', сегодні: 'сьогодні', сьогодня: 'сьогодні', седня: 'сьогодні', позавтра: 'післязавтра',
  щотиждень: 'щотижня', щотиждня: 'щотижня', щодень: 'щодня', каждий: 'кожен', кожний: 'кожен', каждого: 'кожного', каждую: 'кожну', утра: 'ранку',
  tmrw: 'tomorrow', tmr: 'tomorrow', tmw: 'tomorrow', '2moro': 'tomorrow', '2mrw': 'tomorrow', '2morrow': 'tomorrow', tmro: 'tomorrow', tomoz: 'tomorrow', '2day': 'today', tdy: 'today', tonite: 'tonight', '2nite': 'tonight', tomorow: 'tomorrow', tommorrow: 'tomorrow', tommorow: 'tomorrow', wensday: 'wednesday', wendsday: 'wednesday', wendesday: 'wednesday', wednsday: 'wednesday', thrusday: 'thursday', everyday: 'every day', fortnightly: 'biweekly',
}

export const WD_UK: string[][] = [
  ['понеділок', 'понеділок', 'понеділка', 'понеділках', 'понеділкам', 'пн', 'пон'], ['вівторок', 'вівторок', 'вівторка', 'вівторках', 'вівторкам', 'вт', 'вів'], ['середа', 'середу', 'середи', 'середах', 'середам', 'ср', 'сер'],
  ['четвер', 'четвер', 'четверга', 'четвергах', 'четвергам', 'чт', 'чет'], ["п'ятниця", "п'ятницю", "п'ятниці", "п'ятницях", "п'ятницям", 'пт', "п'ят"], ['субота', 'суботу', 'суботи', 'суботах', 'суботам', 'сб', 'суб'], ['неділя', 'неділю', 'неділі', 'неділях', 'неділям', 'нд', 'нед'],
]
export const WD_EN: string[][] = [['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed', 'weds'], ['thursday', 'thu', 'thur', 'thurs'], ['friday', 'fri'], ['saturday', 'sat'], ['sunday', 'sun']]
/** Яка форма дня тижня: від неї залежить, що перед нею може стояти. */
export type Form = 'nom' | 'acc' | 'gen' | 'many' | 'short' | 'en' | 'ens'
const wd = new Map<string, { d: number; forms: Form[] }>()
WD_UK.forEach((l, d) => l.forEach((w, i) => { const f: Form = (['nom', 'acc', 'gen', 'many', 'many', 'short', 'short'] as const)[i]!, had = wd.get(w); if (had) had.forms.push(f); else wd.set(w, { d, forms: [f] }) }))
WD_EN.forEach((l, d) => l.forEach((w, i) => { wd.set(w, { d, forms: [i ? 'short' : 'en'] }); if (!i || w.length > 2 && w !== 'tues' && w !== 'thurs' && w !== 'weds') wd.set(`${w}s`, { d, forms: ['ens'] }) }))
wd.set('tues', { d: 1, forms: ['short'] }); wd.set('thurs', { d: 3, forms: ['short'] })
export const wdOf = (w: string): number => wd.get(w)?.d ?? -1
export const formOf = (w: string, f: Form): boolean => wd.get(w)?.forms.includes(f) ?? false

/** Слова, у яких варто шукати описку, і сусідні правильні форми, щоб їх не «виправити». */
const KNOWN = ['завтра', 'сьогодні', 'післязавтра', 'щодня', 'щотижня', 'щомісяця', 'щороку', 'щовечора', 'tomorrow', ...WD_UK.flatMap(l => l.slice(0, 3)), ...WD_UK.map(l => `що${l[2]}`), ...WD_EN.map(l => l[0]!)]
const REAL = new Set([...KNOWN, ...wd.keys(), 'четверта', 'четверту', 'четверте', 'tomorrows', 'toady', 'sundae', 'щотижні', "п'ятницею", 'понеділком', 'вівторком', 'понеділку', 'вівторку', 'четвергу', 'четвергом', 'суботою', 'неділею', 'щовечері'])
/** Одна літера зайва, пропущена чи чужа в довгому слові або дві сусідні навпаки: описка, а не інше слово. */
function near(w: string): string {
  if (w.length < 5 || w.length > 13 || REAL.has(w) || !/^[\p{L}']+$/u.test(w)) return w
  for (const k of KNOWN) {
    if (Math.abs(k.length - w.length) > 1 || k.length < 5) continue
    let a = 0, b = 0
    while (a < k.length && a < w.length && k[a] === w[a]) a++
    while (b < k.length - a && b < w.length - a && k.at(-1 - b) === w.at(-1 - b)) b++
    const x = k.slice(a, k.length - b), y = w.slice(a, w.length - b)
    if (x.length === 2 && y === x[1]! + x[0]!) return k
    if (Math.max(k.length, w.length) >= 8 && x.length <= 1 && y.length <= 1) return k
  }
  return w
}

export function even(raw: string): string {
  let w = raw.normalize('NFC').toLowerCase().replace(APO, "$1'").replace(/[–—−‐‑]/g, '-')
  if (/[а-яіїєґ]/.test(w)) w = w.replace(/[aceiopxykmthbï]/g, c => LOOKALIKE[c]!).replace(/(^|що)пят(?=[ьиоаіу]|ниц|над|дес)/, "$1п'ят").replace(/девят/, "дев'ят").replace(/^(\d+(?::\d\d)?)(?=(ранку|вечора|дня|ночі)$)/, '$1 ')
  return Object.hasOwn(SLIP, w) ? SLIP[w]! : near(w)
}

/* ---------- числа ---------- */

const UNITS: [string, number][] = [
  ['нуль', 0], ['один', 1], ['одна', 1], ['одну', 1], ['одного', 1], ['однієї', 1], ['одної', 1], ['два', 2], ['дві', 2], ['двох', 2], ['три', 3], ['трьох', 3], ['чотири', 4], ['чотирьох', 4], ["п'ять", 5], ["п'яти", 5], ['шість', 6], ['шести', 6], ['сім', 7], ['семи', 7], ['вісім', 8], ['восьми', 8], ["дев'ять", 9], ["дев'яти", 9],
  ['zero', 0], ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5], ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9],
]
const TEENS: [string, number][] = [
  ['десят', 10], ['одинадцят', 11], ['дванадцят', 12], ['тринадцят', 13], ['чотирнадцят', 14], ["п'ятнадцят", 15], ['шістнадцят', 16], ['сімнадцят', 17], ['вісімнадцят', 18], ["дев'ятнадцят", 19], ['двадцят', 20], ['тридцят', 30],
]
const WHOLE = new Map<string, number>([
  ...UNITS, ...TEENS.flatMap(([w, n]): [string, number][] => [[`${w}ь`, n], [`${w}и`, n]]), ['сорок', 40], ['сорока', 40], ["п'ятдесят", 50], ["п'ятдесяти", 50], ['шістдесят', 60], ["дев'яносто", 90],
  ['ten', 10], ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15], ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19], ['twenty', 20], ['thirty', 30], ['forty', 40], ['fifty', 50], ['sixty', 60], ['ninety', 90],
])
const TENS = [...WHOLE.keys()].filter(w => WHOLE.get(w)! >= 20)
const any = (l: Iterable<string>) => [...l].sort((a, b) => b.length - a.length).join('|')
/** Число словами: «двадцять п'ять», "twenty-five". */
export const NUMW = `(?:(?:${any(TENS)})[ -](?:${any(UNITS.filter(u => u[1]).map(u => u[0]))})|${any(WHOLE.keys())})`
export function num(s: string | undefined): number {
  if (!s) return NaN
  if (/^\d+(?:[.,]\d+)?$/.test(s)) return Number(s.replace(',', '.'))
  if (/^(півтори|півтора)$/.test(s)) return 1.5
  if (/^(пару|пара|пари|couple|a couple|couple of|a couple of)$/.test(s)) return 2
  if (/^(a|an)$/.test(s)) return 1
  const parts = s.split(/[ -]/), n = parts.map(p => WHOLE.get(p) ?? NaN)
  return parts.length === 1 ? n[0]! : parts.length === 2 && n[0]! >= 20 && n[1]! < 10 ? n[0]! + n[1]! : NaN
}

/** Порядкові: «сьома», «двадцять перша», «третього». Основа без закінчення. */
const ORD: [string, number][] = [['перш', 1], ['друг', 2], ['трет', 3], ['четверт', 4], ["п'ят", 5], ['шост', 6], ['сьом', 7], ['восьм', 8], ["дев'ят", 9], ...TEENS]
export const ORDS = `(?:(?:двадцять|тридцять) )?(?:${any(ORD.map(o => o[0]))})`
export function ord(s: string | undefined): number {
  if (!s) return NaN
  if (/^\d+$/.test(s)) return Number(s)
  const m = s.match(/^(?:(двадцять|тридцять) )?(\S+)$/), w = m?.[2] ?? '', best = ORD.filter(o => w.startsWith(o[0])).sort((a, b) => b[0].length - a[0].length)[0]
  return best ? best[1] + (m![1] === 'двадцять' ? 20 : m![1] ? 30 : 0) : NaN
}

/* ---------- місяці, пори року ---------- */

const MONTH: string[][] = [
  ['січня', 'січні', 'січень', 'січ', 'january', 'jan'], ['лютого', 'лютому', 'лютий', 'лют', 'february', 'feb'], ['березня', 'березні', 'березень', 'бер', 'берез', 'march', 'mar'], ['квітня', 'квітні', 'квітень', 'квіт', 'кві', 'april', 'apr'],
  ['травня', 'травні', 'травень', 'трав', 'may'], ['червня', 'червні', 'червень', 'черв', 'чер', 'june', 'jun'], ['липня', 'липні', 'липень', 'лип', 'july', 'jul'], ['серпня', 'серпні', 'серпень', 'серп', 'august', 'aug'],
  ['вересня', 'вересні', 'вересень', 'вер', 'верес', 'september', 'sep', 'sept'], ['жовтня', 'жовтні', 'жовтень', 'жовт', 'жов', 'october', 'oct'], ['листопада', 'листопаді', 'листопад', 'лист', 'лис', 'november', 'nov'], ['грудня', 'грудні', 'грудень', 'груд', 'гру', 'december', 'dec'],
]
const mon = new Map(MONTH.flatMap((l, m) => l.map(w => [w, m] as const)))
export const monthOf = (w: string | undefined): number => mon.get(w ?? '') ?? -1
export const MON = `(?:${any(mon.keys())})`, MON_EN = `(?:${any([...mon.keys()].filter(w => /^[a-z]/.test(w)))})`
export const MON_GEN = `(?:${any(MONTH.map(l => l[0]!))})`, MON_IN = `(?:${any(MONTH.map(l => l[1]!))})`
const SEASON: [RegExp, number][] = [[/^(взимку|зими|winter)$/, 0], [/^(навесні|весни|spring)$/, 1], [/^(влітку|улітку|літа|summer)$/, 2], [/^(восени|осені|fall|autumn)$/, 3]]
export const seasonNo = (w: string): number => SEASON.find(([r]) => r.test(w))?.[1] ?? -1

export const WD = `(?:${any(wd.keys())})`
export const wdWords = (f: Form[]): string => `(?:${any([...wd].filter(([, v]) => v.forms.some(x => f.includes(x))).map(([w]) => w))})`
