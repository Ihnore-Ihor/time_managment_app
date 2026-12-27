/** Пошук у довіднику: без мережі, з відмінками («справу» знайде «справа»), недописаним словом і однією помилкою. */
import { isEn } from '@app/lang'
import { answer, entries, type Entry } from './entries.ts'
import { WORDS } from './words.ts'

export interface Found { at: string; e: Entry }

const tidy = (s: string) => s.toLowerCase().replace(/[ʼ'’`]/g, '').replace(/ґ/g, 'г')
const split = (s: string) => tidy(s).match(/[a-zа-яіїє0-9]+/g) ?? []
/** Слова, які є майже в кожному запитанні й нічого не вибирають. */
const EMPTY = new Set(split('як що це чи де де я ти мені мене мій моя моє в у на з зі до для по і й та а але не ні є бути можна треба тут там цей ця цю той та коли чому навіщо би б то ще вже все how what is are do does did can could i my me you your a an the to in on of for with at by it its this that and or not no be there here when why where if have has'))

/** Скільки букв у кінці слова може змінити відмінок чи час. */
const tail = (n: number) => (n < 4 ? 0 : n < 5 ? 1 : n < 7 ? 2 : 3)
const near = (a: string, b: string): boolean => {
  // Одна зайва, загублена, інша або переставлена літера.
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const x = a.slice(i), y = b.slice(i)
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
}
/** Наскільки слово запиту схоже на слово тексту, від 0 до 1. */
export function alike(q: string, w: string): number {
  if (q === w) return 1
  let same = 0
  while (same < q.length && q[same] === w[same]) same++
  const short = Math.min(q.length, w.length), rest = Math.max(q.length, w.length) - same
  if (short >= 3 && same >= short - tail(short) && same >= 3 && rest <= tail(Math.max(q.length, w.length)) + 1) return 0.9
  if (same === q.length && q.length > 1) return 0.65 // ще пишуть
  return q.length > 4 && q[0] === w[0] && near(q, w) ? 0.5 : 0
}

interface Page { at: string; e: Entry; fields: [weight: number, words: string[]][] }
const pages = new Map<boolean, Page[]>()
/** Сторінки мовою програми складаються один раз. */
function book(): Page[] {
  const en = isEn()
  if (!pages.has(en)) pages.set(en, entries().map(({ at, sec, e }) => ({ at, e, fields: [[3, split(e.q)], [2.5, split(WORDS[e.id]?.[en ? 1 : 0] ?? '')], [1.2, split(sec.name)], [1, split([...answer(e), ...(e.lines ?? [])].join(' '))]] })))
  return pages.get(en)!
}

/** Найкращі відповіді зверху. Порожньо, коли шукати нічого або нічого не знайшлось. */
export function find(text: string, most = 6): Found[] {
  const all = split(text), said = all.filter(w => !EMPTY.has(w)), words = said.length ? said : all
  if (!words.length) return []
  const book_ = book(), hits = words.map(q => book_.map(p => Math.max(...p.fields.map(([k, list]) => k * Math.max(0, ...list.map(w => alike(q, w)))))))
  // Слово, яке є всюди («справа»), важить менше за рідкісне («поїздка»).
  const rare = hits.map(h => Math.log(1 + book_.length / (1 + h.filter(x => x >= 1).length)))
  const scored = book_.map((p, i) => ({ p, n: hits.filter(h => h[i]! > 0).length, score: hits.reduce((sum, h, k) => sum + h[i]! * rare[k]!, 0) }))
  const full = Math.max(...scored.map(x => x.n)), best = Math.max(...scored.map(x => x.score))
  return scored.filter(x => x.n >= Math.max(1, full - 1) && x.score > best * 0.4 && x.score > 0).sort((a, b) => b.score - a.score).slice(0, most).map(({ p }) => ({ at: p.at, e: p.e }))
}
