/** Опора «Дім» і її відсіки. Поки людина не дала їм власних назв, вони звуться мовою програми. */
import { isEn } from '@app/lang'
import type { Id } from '@app/rules'

/** Імена сталі: другий пристрій не створить другої такої опори. */
export const HOME = 'home', HOUSE = 'home:house'
/** id, українською, англійською. Перша опора, решта її відсіки. */
export const HOME_NAMES: readonly [id: Id, uk: string, en: string][] = [
  [HOME, 'Дім', 'Home'], [HOUSE, 'Побут', 'Chores'], ['home:care', 'Здоровʼя', 'Health'], ['home:money', 'Гроші й папери', 'Money and papers'],
]
const BY_ID = new Map(HOME_NAMES.map(([id, uk, en]) => [id, [uk, en] as const]))

/** Та сама ціль чи відсік, але незмінена типова назва стає мовою програми. Самі дані не змінюються. */
export function named<T extends { id: Id; title: string }>(x: T): T {
  const own = BY_ID.get(x.id)
  if (!own || !own.includes(x.title)) return x
  const title = own[isEn() ? 1 : 0]
  return title === x.title ? x : { ...x, title }
}
