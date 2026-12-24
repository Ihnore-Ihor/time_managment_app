/**
 * Дані на цьому пристрої у формі World із packages/rules.
 * Правила повертають Change[], тут вони лягають у сховище packages/sync. Екрани про сховище не знають.
 */
import { apply, emptyWorld, newMe, type Change, type TableName, type World } from '@app/rules'
import { Account, HttpTransport, IndexedDbStorage, MemoryStorage, Store, SyncEngine, type SyncStatus } from '@app/sync'

export const TABLES: TableName[] = ['goals', 'directions', 'cards', 'placements', 'sessions', 'days', 'weeks', 'says']

/** Поля, яких бракує в записі зі старішої версії або з половини синхронізації, дістають безпечне значення. */
const BLANK: Record<TableName, object> = {
  goals: { title: '', why: '', doneWhen: '', kind: 'goal', state: 'active', due: null, appetiteMin: null, createdAt: 0, order: '' },
  directions: { goalId: '', title: '', state: 'active', fromCardId: null, createdAt: 0, order: '' },
  cards: {
    title: '', directionId: null, parentId: null, type: null, energy: null, pull: 0, estimateMin: null, timebox: false, estimateGuessed: false,
    firstStep: '', doneWhen: '', checks: [], state: 'open', until: null, due: null, repeat: null, createdAt: 0, touchedAt: 0, touchedDay: '2000-01-01',
    doneAt: null, doneDay: null, actualMin: null, actualFrom: null, shownMin: null, excluded: false, stuckWhy: null, stuckDay: null, order: '',
  },
  placements: { cardId: '', day: '2000-01-01', at: 0, forecastMin: 30, portionMin: null, over: false, offAt: null, offWhy: null },
  sessions: { cardId: '', start: 0, end: null, day: '2000-01-01', fixedMin: null },
  days: { seen: false, free: null, kind: null, low: false, outside: null, fireId: null, endsAt: null, borrowed: false, paidOn: null, closedAt: null },
  weeks: { focusIds: [], quiet: false, reviewed: false },
  says: { day: '2000-01-01', at: 0, move: 'enough', subject: null, answer: null },
}

export interface Db {
  world(): World
  apply(changes: readonly Change[]): void
  subscribe(fn: () => void): () => void
  now(): number
  /** Остання помилка запису; null, коли все лежить на місці. */
  problem(): Error | null
  retry(): void
  /** null у показі та у файлі: там немає ні сховища з копією, ні сервера. */
  store: Store<Schema> | null
  account: Account<Schema> | null
  engine: SyncEngine<Schema> | null
}

type Row<T> = Omit<T, 'id'>
export type Schema = { [T in TableName]: Row<World[T][string]> } & { me: Row<World['me']> }

export async function openDb(name = 'plavnyk'): Promise<Db> {
  const collections = Object.fromEntries(TABLES.map(t => [t, { defaults: BLANK[t] }]))
  const make = (storage: IndexedDbStorage | MemoryStorage) => Store.open<Schema>({
    storage, channel: name, collections: { ...collections, me: { defaults: newMe() } } as never,
  })
  let store: Store<Schema>
  let volatile = false
  try { store = await make(new IndexedDbStorage(name)) } catch {
    // Приватне вікно або заборонене сховище: програма працює, але чесно каже, що нічого не збереже.
    store = await make(new MemoryStorage())
    volatile = true
  }
  const http = new HttpTransport()
  const engine = new SyncEngine<Schema>(store, http, { lock: `${name}-sync` })
  const account = new Account<Schema>(store, http, engine)

  let cached: World | null = null
  const lists = new Map<string, { list: readonly unknown[]; rec: Record<string, unknown> }>()
  const read = (): World => {
    const world = emptyWorld() as unknown as Record<string, unknown>
    for (const t of TABLES) {
      const list = store.list(t)
      let hit = lists.get(t)
      if (hit?.list !== list) {
        const rec: Record<string, unknown> = {}
        for (const row of list) rec[row.id] = row
        lists.set(t, (hit = { list, rec }))
      }
      world[t] = hit!.rec
    }
    world.me = { ...newMe(), ...store.get('me', 'me'), id: 'me' }
    return world as unknown as World
  }
  store.subscribe(() => { cached = null })
  return {
    world: () => (cached ??= read()),
    apply(changes) {
      if (!changes.length) return
      void store.mutate(tx => { for (const c of changes) tx.set(c.table, c.id, c.set as never) }).catch(() => {})
    },
    subscribe: fn => store.subscribe(fn),
    now: () => store.now(),
    problem: () => (volatile ? new Error('volatile') : store.storageProblem),
    retry: () => void store.flush().catch(() => {}),
    store, account, engine,
  }
}

/** Показ на прикладі: живе лише в пам'яті й ніколи не торкається справжніх даних. */
export function memoryDb(start: World, clock: () => number = () => Date.now()): Db {
  let world = start
  const subs = new Set<() => void>()
  return {
    world: () => world,
    apply(changes) { if (!changes.length) return; world = apply(world, changes); subs.forEach(f => f()) },
    subscribe(fn) { subs.add(fn); return () => void subs.delete(fn) },
    now: clock, problem: () => null, retry() {}, store: null, account: null, engine: null,
  }
}

export type { SyncStatus }
