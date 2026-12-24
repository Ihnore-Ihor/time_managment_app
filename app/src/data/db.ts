/** Дані на цьому пристрої. Правила повертають зміни, тут вони лягають у сховище; екрани про сховище не знають. */
import { apply, type Change, type World } from '@app/rules'
import { Account, HttpTransport, IndexedDbStorage, MemoryStorage, SyncEngine } from '@app/sync'
import { WorldStore, type WorldSchema } from '@app/sync/world'

export interface Live {
  store: WorldStore
  /** null у файлі, відкритому подвійним натисканням: сервера там немає. */
  sync: { account: Account<WorldSchema>; engine: SyncEngine<WorldSchema> } | null
  /** Браузер не дав постійного сховища (приватне вікно). */
  volatile: boolean
}

export interface Db {
  world(): World
  apply(changes: readonly Change[]): void
  /** local: зміна від цієї людини тут; інакше прийшла з іншого пристрою. */
  subscribe(fn: (local: boolean) => void): () => void
  now(): number
  /** Остання помилка запису; null, коли все лежить на місці. */
  problem(): Error | null
  retry(): void
  /** Дочекатись, поки все записане ляже на пристрій. */
  flush(): Promise<void>
  live: Live | null
}

export async function openDb(name = 'plavnyk'): Promise<Db> {
  let volatile = false
  let store: WorldStore
  try { store = await WorldStore.open({ storage: new IndexedDbStorage(name), channel: name }) } catch {
    store = await WorldStore.open({ storage: new MemoryStorage() })
    volatile = true
  }
  let sync: Live['sync'] = null
  if (!__FILE_BUILD__) {
    const http = new HttpTransport()
    const engine = new SyncEngine(store.store, http, { lock: `${name}-sync` })
    sync = { engine, account: new Account(store.store, http, engine) }
  }
  return {
    world: () => store.world(),
    apply(changes) { store.apply(changes).catch(() => { /* видно в problem() */ }) },
    subscribe: fn => store.subscribe(c => fn(c.local)),
    now: () => store.store.now(),
    problem: () => store.store.storageProblem,
    retry() { void store.store.flush().catch(() => {}) },
    flush: () => store.store.flush().catch(() => {}),
    live: { store, sync, volatile },
  }
}

/** Показ на прикладі живе лише в пам'яті й ніколи не торкається справжніх даних. */
export function memoryDb(start: World, clock: () => number = () => Date.now()): Db {
  let world = start
  const subs = new Set<(local: boolean) => void>()
  return {
    world: () => world,
    apply(changes) { if (changes.length) { world = apply(world, changes); subs.forEach(f => f(true)) } },
    subscribe(fn) { subs.add(fn); return () => void subs.delete(fn) },
    now: clock, problem: () => null, retry() {}, flush: async () => {}, live: null,
  }
}
