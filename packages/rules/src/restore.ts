import { openDay } from './day.ts'
import { weekOf } from './time.ts'
import { apply, emptyDay, repeatRoot, undo } from './world.ts'
import { look, running, spentOn, stop, type View } from './view.ts'
import type { Card, Change, Id, World } from './types.ts'

/**
 * «Повернути, як у файлі»: людина щось наплутала й хоче світ таким, яким він був у копії. Копія не знає того, що
 * було далі, тому прожите лишається: минулі дні, записаний час і справи, яких у файлі ще не було.
 */

type Row = Record<string, unknown>
/** Те саме за змістом. Порядок полів нічого не означає, а поля, якого немає, немає так само, як порожнього. */
function same(a: unknown, b: unknown): boolean {
  if ((a ?? null) === (b ?? null)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every(k => same((a as Row)[k], (b as Row)[k]))
}
const rowOf = (world: World, table: Change['table'], id: Id): Row | undefined => (table === 'me' ? world.me : world[table][id]) as unknown as Row | undefined

const alive = (c: Card): boolean => c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping'

export function backTo(view: View, file: World): Change[] {
  const { world, day } = view, out: Change[] = running(world) ? [...stop(view)] : []
  const put = (table: Change['table'], id: Id, want: object, keep: readonly string[] = []) => {
    const have = rowOf(world, table, id), set: Row = {}
    for (const key of new Set([...Object.keys(want), ...Object.keys(have ?? {})])) {
      if (key !== 'id' && !keep.includes(key) && !(have && same(have[key], (want as Row)[key]))) set[key] = (want as Row)[key] ?? null
    }
    if (Object.keys(set).length) out.push({ table, id, set } as Change)
  }

  for (const table of ['goals', 'directions', 'cards'] as const) for (const id in file[table]) put(table, id, file[table][id]!)
  put('me', 'me', file.me, ['zone']) // пояс каже цей пристрій, а не файл

  // Ритм повертається до свого разу з файла, тож пізніший раз, якого файл ще не знав, зайвий.
  const roots = new Set(Object.values(file.cards).filter(c => c.repeat && alive(c)).map(c => repeatRoot(c.id))), extra = new Set<Id>()
  for (const id in world.cards) {
    const c = world.cards[id]!
    if (file.cards[id] || !c.repeat || !alive(c) || !roots.has(repeatRoot(id))) continue
    extra.add(id)
    out.push({ table: 'cards', id, set: { state: 'released' } })
  }

  // Аркуші від сьогодні. Того, за чим сьогодні вже працювали, не зняти й не переставити.
  const lived = (cardId: Id, on: string) => on < day || spentOn(view, cardId, on) > 0
  for (const id in file.placements) if (!world.placements[id] || !lived(file.placements[id]!.cardId, file.placements[id]!.day)) put('placements', id, file.placements[id]!)
  for (const id in world.placements) {
    const p = world.placements[id]!
    if (!file.placements[id] && p.offAt === null && (file.cards[p.cardId] || extra.has(p.cardId)) && !lived(p.cardId, p.day)) out.push({ table: 'placements', id, set: { offAt: view.now.at, offWhy: 'swap' } })
  }

  for (const id in file.days) if (!world.days[id] || id >= day) put('days', id, file.days[id]!, ['up']) // чи лягала людина, файл не знає
  for (const id in world.days) if (!file.days[id] && id > day) put('days', id, emptyDay(id))
  for (const id in file.weeks) if (!world.weeks[id] || id >= weekOf(day)) put('weeks', id, file.weeks[id]!)
  for (const table of ['sessions', 'says'] as const) for (const id in file[table]) if (!world[table][id]) put(table, id, file[table][id]!)

  // У файлі міг бути інший день: прибираємо після нього так само, як тоді, коли програму відкривають.
  return out.length ? [...out, ...openDay(look(apply(world, out), view.now))] : out
}

/** Чим стало поле й чим воно було. Зберігається на пристрої, тож це звичайні дані. */
export interface Way { table: Change['table']; id: Id; now: Row; was: Row }

/** Шлях назад після великої зміни. */
export function wayBack(before: World, changes: readonly Change[]): Way[] {
  const after = apply(before, changes), back = apply(after, undo(before, changes)), out: Way[] = [], met = new Set<string>()
  for (const { table, id } of changes) {
    if (met.has(`${table}/${id}`)) continue
    met.add(`${table}/${id}`)
    const now = rowOf(after, table, id)!, was = rowOf(back, table, id)!, way: Way = { table, id, now: {}, was: {} }
    for (const key of new Set([...Object.keys(now), ...Object.keys(was)])) if (!same(now[key], was[key])) { way.now[key] = now[key] ?? null; way.was[key] = was[key] ?? null }
    if (Object.keys(way.now).length) out.push(way)
  }
  return out
}

/** Піти назад. Те, що відтоді змінили ще раз, лишається зміненим. */
export function goBack(world: World, way: readonly Way[]): Change[] {
  const out: Change[] = []
  for (const { table, id, now, was } of way) {
    const row = rowOf(world, table, id), keys = row ? Object.keys(now).filter(k => same(row[k], now[k])) : []
    if (keys.length) out.push({ table, id, set: Object.fromEntries(keys.map(k => [k, was[k]])) } as Change)
  }
  return out
}
