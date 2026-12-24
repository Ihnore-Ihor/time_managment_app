// Мова програми. Обидва тексти стоять поруч у місці, де їх видно:
//   t('Вода', 'Water')
// Забути переклад не вийде: без другого тексту код не збереться.
// Функції читають мову в мить виклику, тож такі рядки не можна складати
// в константи на рівні файла, лише у функції чи властивості з get.

export type Lang = 'uk' | 'en'

let now: Lang = 'uk'
const watchers = new Set<() => void>()

export const lang = (): Lang => now
export const isEn = () => now === 'en'

export function setLang(next: Lang) {
  if (next === now) return
  now = next
  for (const fn of [...watchers]) fn()
}

/** Повідомляє про зміну мови. Повертає відписку. */
export function onLang(fn: () => void) {
  watchers.add(fn)
  return () => { watchers.delete(fn) }
}

/** Текст мовою програми. */
export const t = (uk: string, en: string) => (now === 'en' ? en : uk)

export type Uk3 = readonly [one: string, few: string, many: string]
export type En2 = readonly [one: string, many: string]

/** Слово у потрібній формі: 1 справа, 2 справи, 5 справ; 1 task, 2 tasks. */
export function plural(n: number, uk: Uk3, en: En2) {
  if (now === 'en') return n === 1 ? en[0] : en[1]
  const t10 = n % 10
  const t100 = n % 100
  if (t10 === 1 && t100 !== 11) return uk[0]
  if (t10 >= 2 && t10 <= 4 && (t100 < 12 || t100 > 14)) return uk[1]
  return uk[2]
}

export const count = (n: number, uk: Uk3, en: En2) => `${n} ${plural(n, uk, en)}`

/** Перша мова пристрою вирішує лише доти, доки людина не вибрала сама. */
export const guessLang = (wanted: readonly string[]): Lang => (wanted.some((l) => /^uk\b/i.test(l)) ? 'uk' : 'en')
