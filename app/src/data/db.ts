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
  /** byItself: прибрала програма, а не людина. Те, що людина зробила на іншому пристрої, таке не перекриває. */
  apply(changes: readonly Change[], byItself?: boolean): void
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
  if (!volatile) await keepTail(store, `${name}:tail`)
  let sync: Live['sync'] = null
  if (!__FILE_BUILD__) {
    const http = new HttpTransport()
    const engine = new SyncEngine(store.store, http, { lock: `${name}-sync` })
    sync = { engine, account: new Account(store.store, http, engine) }
  }
  return {
    world: () => store.world(),
    apply(changes, byItself = false) { store.apply(changes, { byItself }).catch(() => { /* видно в problem() */ }) },
    subscribe: fn => store.subscribe(c => fn(c.local)),
    now: () => store.store.now(),
    problem: () => store.store.storageProblem,
    retry() { void store.store.flush().catch(() => {}) },
    flush: () => store.store.flush().catch(() => {}),
    live: { store, sync, volatile },
  }
}

/**
 * Програму закрили в ту саму мить, коли щось змінили: браузер обриває незавершений запис у сховище.
 * Тому на прощання недописане лягає в localStorage (він пише одразу), а під час відкриття зливається назад.
 */
async function keepTail(store: WorldStore, key: string): Promise<void> {
  const take = (): string | null => { try { return localStorage.getItem(key) } catch { return null } }
  const drop = () => { try { localStorage.removeItem(key) } catch { /* сховище закрите */ } }
  const left = take()
  if (left) { try { await store.store.importRecords(JSON.parse(left)) } catch (e) { console.warn('Недописане не прочиталось', e) } drop() }
  const bye = () => {
    const tail = store.store.unsaved()
    if (!tail.length) return
    try { localStorage.setItem(key, JSON.stringify(tail)) } catch { return }
    void store.store.flush().then(drop, () => {})
  }
  addEventListener('pagehide', bye)
  document.addEventListener('visibilitychange', () => { if (document.hidden) bye() })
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
