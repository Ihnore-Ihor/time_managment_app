/** Те, що людина робить кнопками, без екрана: випадкові дії поспіль, і після кожної кожну живу справу можна знайти, а «Повернути» справді вертає. */
import { expect, test, vi } from 'vitest'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
vi.stubGlobal('location', { hash: '', pathname: '/', search: '' })
vi.stubGlobal('innerWidth', 1300); vi.stubGlobal('innerHeight', 800)
vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '0' }))
vi.stubGlobal('document', { hidden: false, documentElement: {}, addEventListener() {}, querySelector: () => null })
vi.stubGlobal('addEventListener', () => {})
vi.useFakeTimers()

const { App, dirsOf, goalsOf, releasedOf } = await import('../src/data/app.ts')
const { memoryDb } = await import('../src/data/db.ts')
const { drift } = await import('../src/data/cards.ts')
const { rowsOf } = await import('../src/data/sheet.ts')
import { aboard, addDays, canWaitOn, canWake, emptyWorld, goalAwake, goalOf, isLive, placementId, repeatOf, running, type Card, type World } from '@app/rules'

type Program = InstanceType<typeof App>
function open(): Program {
  store.clear()
  vi.setSystemTime(new Date('2026-12-28T08:00:00Z'))
  const app = new App(), inner = app as unknown as { real: unknown; use(db: unknown): void; day: string }
  inner.real = memoryDb(emptyWorld()); inner.use(inner.real); inner.day = app.view.day
  app.capture('Перша думка')
  return app
}
const cards = (app: Program): Card[] => Object.values(app.view.world.cards)
const alive = (c: Card) => c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping'
const named = (app: Program, title: string): Card => cards(app).find(c => c.title === title && alive(c))!
const boat = (app: Program, title: string, parts = ['Ніс', 'Корма', 'Щогла'], asleep: string | null = null) => app.saveGoal(null, { title }, parts.map(p => ({ id: null, title: p })), asleep)

test('прибрали відсік: його справи переходять до сусіднього, а «Повернути» вертає обидва', () => {
  const app = open(), id = boat(app, 'Човник'), [a, b] = dirsOf(app.view.world, id)
  app.capture('Зашпаклювати', { directionId: b!.id })
  app.saveGoal(id, { title: 'Човник' }, dirsOf(app.view.world, id).map(d => ({ id: d.id, title: d.id === b!.id ? '' : d.title })))
  expect(named(app, 'Зашпаклювати').directionId).toBe(a!.id)
  expect(dirsOf(app.view.world, id)).toHaveLength(2)
  app.undoLast()
  expect(named(app, 'Зашпаклювати').directionId).toBe(b!.id)
  expect(dirsOf(app.view.world, id)).toHaveLength(3)
})
test('заклали четверту ціль замість однієї з трьох: «Повернути» будить приспану', () => {
  const app = open(), [first] = [boat(app, 'А'), boat(app, 'Б'), boat(app, 'В')]
  boat(app, 'Г', ['Ніс'], first)
  expect(app.view.world.goals[first!]!.state).toBe('asleep')
  app.undoLast()
  expect(goalsOf(app.view.world).map(g => g.title)).toEqual(['А', 'Б', 'В'])
})
test('«колись» із ритмом: у свій день справа є', () => {
  const app = open(), id = named(app, 'Перша думка').id
  app.someday(id)
  app.setRepeat(id, repeatOf({ days: [2] }))
  expect(isLive(app.view.world, app.card(id)!, '2026-12-29')).toBe(false)
  expect(isLive(app.view.world, app.card(id)!, '2026-12-30')).toBe(true)
})
test('прибрали відсік: зроблені дошки лишаються в човні', () => {
  const app = open(), id = boat(app, 'Човник'), [a, b] = dirsOf(app.view.world, id)
  app.capture('Зашпаклювати', { directionId: b!.id })
  const card = named(app, 'Зашпаклювати').id
  app.finishCard(card)
  app.saveGoal(id, { title: 'Човник' }, dirsOf(app.view.world, id).map(d => ({ id: d.id, title: d.id === b!.id ? '' : d.title })))
  expect(app.card(card)!.directionId).toBe(a!.id)
})
test('день закрили, справу відпустили, день відкрили знов: повернута вона у воді, як і сказано', () => {
  const app = open(), id = named(app, 'Перша думка').id
  app.putOn(id, { day: app.view.day, sure: true }); app.capture('Друга думка')
  const two = named(app, 'Друга думка').id
  app.putOn(two, { day: app.view.day, sure: true })
  app.endDay(); app.letGo(id); app.reopenDay(); app.restore(id)
  expect(rowsOf(app.view).map(r => r.cardId)).toEqual([two])
})
test('справу, на якій іде годинник, відклали: годинник спиняється, а «Повернути» пускає його знов', () => {
  const ways: ((app: Program, id: string) => void)[] = [(a, id) => a.letGo(id), (a, id) => a.wait(id, addDays(a.view.day, 3)), (a, id) => a.someday(id), (a, id) => a.toWater(id)]
  for (const put of ways) {
    const app = open(), id = named(app, 'Перша думка').id
    app.startCard(id)
    expect(running(app.view.world)?.cardId).toBe(id)
    put(app, id)
    expect(running(app.view.world)).toBe(null)
    app.undoLast()
    expect(running(app.view.world)?.cardId).toBe(id)
  }
})
test('спуск із незробленим: спершу питання, «Ще не завершено» вертає все, разом зі справами', () => {
  const app = open(), id = boat(app, 'Човник'), dir = dirsOf(app.view.world, id)[0]!.id
  app.capture('Підписати борт', { directionId: dir }); app.capture('Друга лава', { directionId: dir })
  const keep = named(app, 'Підписати борт').id, drop = named(app, 'Друга лава').id
  app.launch(id)
  expect(app.ui.over).toEqual({ k: 'aboard', id })
  expect(app.view.world.goals[id]!.state).toBe('active')
  app.launchWith(id, new Set([keep]))
  expect(app.ui.over).toEqual({ k: 'launch', id })
  expect([app.card(keep)!.directionId, app.card(drop)!.state]).toEqual([null, 'released'])
  expect(drift(app.view, new Set()).folds.some(f => f.id === 'over')).toBe(false)
  app.unlaunch(id)
  expect(app.view.world.goals[id]!.state).toBe('active')
  expect([app.card(keep)!.directionId, app.card(drop)!.state]).toEqual([dir, 'open'])
  expect(app.ui.over).toBe(null)
})
test('усе зроблено: човен спускають без запитань', () => {
  const app = open(), id = boat(app, 'Човник')
  app.capture('Підписати борт', { directionId: dirsOf(app.view.world, id)[0]!.id })
  app.finishCard(named(app, 'Підписати борт').id)
  app.launch(id)
  expect(app.ui.over).toEqual({ k: 'launch', id })
})
test('відпущена ціль лишається в Гавані й повертається; скасоване закладання туди не потрапляє', () => {
  const app = open(), id = boat(app, 'Човник'), dir = dirsOf(app.view.world, id)[0]!.id
  app.capture('Підписати борт', { directionId: dir })
  app.letGoalGo(id)
  expect(releasedOf(app.view.world).map(g => g.title)).toEqual(['Човник'])
  boat(app, 'Помилка'); app.undoLast()
  expect(releasedOf(app.view.world).map(g => g.title)).toEqual(['Човник'])
  app.wakeGoal(id)
  expect(releasedOf(app.view.world)).toEqual([])
  expect(drift(app.view, new Set()).up.concat(...drift(app.view, new Set()).folds.flatMap(f => f.cards.map(c => c.at))).map(a => a.view.title)).toContain('Підписати борт')
})
test('ціль завершили, а справа лишилась: вода не каже, ніби вона спить', () => {
  const app = open(), id = boat(app, 'Човник'), dir = dirsOf(app.view.world, id)[0]!.id
  app.capture('Підписати борт', { directionId: dir })
  app.act([{ table: 'goals', id, set: { state: 'done' } }]) // так буває, коли спустили на іншому пристрої, а справу додали тут
  const fold = drift(app.view, new Set()).folds.find(f => f.cards.some(c => c.at.view.title === 'Підписати борт'))!
  expect(fold.id).toBe('over')
  expect(fold.cards[0]!.at.view.word).toBe('ціль завершено')
})

/* ---------- випадкові дії ---------- */

const rng = (seed: number) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const THOUGHTS = ['Полити квіти', 'Звіт 2 год до пʼятниці', 'Подзвонити майстру завтра', 'Лекція завтра о 14:00', 'Прибирання щосуботи', 'Біг тричі на тиждень', 'Читати по 30 хв на день', 'Купити лампу колись', 'Поїздка у лютому', 'Зустріч після екзамену', 'Екзамен 15 січня', 'Табір з 3 до 7 січня', 'Ремонт 10 год', 'Танці щовівторка о 18:00', 'Підготовка до тесту 15 січня потроху']
/** Те, що людина бачить: живе, активне, покладене. */
const seenOf = (w: World, day: string) => JSON.stringify([
  Object.values(w.cards).filter(c => c.state !== 'released').map(c => [c.id, c]), Object.values(w.goals).filter(g => g.state !== 'released'),
  Object.values(w.directions).filter(d => d.state !== 'done' && w.goals[d.goalId]?.state !== 'released'),
  Object.values(w.placements).filter(p => p.offAt === null && p.day >= day && w.cards[p.cardId]?.state !== 'released'), running(w)?.cardId ?? null,
].map(x => (Array.isArray(x) ? x.map(y => JSON.stringify(y)).sort() : x)))

test('після будь-якої послідовності дій кожна жива справа видна рівно раз, і «Повернути» вертає як було', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const app = open(), r = rng(seed), pick = <T,>(l: readonly T[]): T | undefined => l[Math.floor(r() * l.length)], log: string[] = []
    const some = () => pick(cards(app).filter(alive)), day = (n: number) => addDays(app.view.day, n), dirs = () => goalsOf(app.view.world).flatMap(g => dirsOf(app.view.world, g.id))
    const with1 = (f: (c: Card) => void) => () => { const c = some(); if (c) { log.push(c.title); f(c) } }
    const steps: Record<string, () => void> = {
      capture: () => { const d = r() < 0.5 ? pick(dirs()) : undefined; app.capture(pick(THOUGHTS)!, d ? { directionId: d.id } : {}) },
      put: with1(c => app.putOn(c.id, { day: day(Math.floor(r() * 4)), sure: true, ...(r() < 0.2 && { portionMin: 30 }) })),
      choose: () => { const b = app.ui.bar; if (b?.k === 'over' || b?.k === 'shut') app.choose(pick(b.options)!) },
      toWater: with1(c => { if (app.view.world.placements[placementId(c.id, app.view.day)]?.offAt === null) app.toWater(c.id) }),
      start: with1(c => app.startCard(c.id)), stop: () => { if (running(app.view.world)) app.stopTimer() }, enough: with1(c => app.enough(c.id)), off: with1(c => app.offPlan(c.id, { steps: r() < 0.5 ? [{ title: 'Купити деталь', min: r() < 0.5 ? 40 : null }] : [], rest: pick([5, 30, 90, 600])! }, pick(['go', 'later', 'note'] as const)!)), putRest: with1(c => app.putRest(c.id)),
      did: with1(c => app.did(c.id, { min: pick([5, 40, 300])!, rest: c.at || r() < 0.4 ? null : pick([5, 45, 600])! })), extra: () => { const d = app.draft('Поза планом'); app.did(d.id, { min: 20, rest: r() < 0.5 ? null : 30 }, d.changes) }, shutExtra: () => app.shutExtra(),
      finish: with1(c => { app.finishCard(c.id); if (app.card(c.id)!.state !== 'done') throw new Error(`не закрилась: ${c.title}`) }),
      again: () => { const c = pick(cards(app).filter(c => c.state === 'done')); if (c) app.openAgain(c.id) },
      cut: with1(c => app.cutCard(c.id, [{ title: 'Перша', min: 60 }, { title: 'Друга', min: r() < 0.3 ? 480 : 30 }, ...(r() < 0.5 ? [{ title: 'Третя', min: 60 }] : [])], false)),
      letGo: with1(c => app.letGo(c.id)), wait: with1(c => app.wait(c.id, day(3))), someday: with1(c => { if (!c.repeat) app.someday(c.id) }), soon: with1(c => app.soon(c.id)), scout: with1(c => app.scout(c.id, 'Розвідати')),
      restore: () => { const c = pick(cards(app).filter(c => c.state === 'released' || c.state === 'waiting')); if (c) app.restore(c.id) },
      waitOn: with1(c => { const to = pick([...cards(app).filter(alive).map(x => x.id), ...Object.keys(app.view.world.goals)]); if (to && canWaitOn(app.view, c.id, to)) app.waitOn(c.id, { id: to }) }),
      goal: () => { const w = canWake(app.view); boat(app, `Ціль ${log.length}`, undefined, w.ok ? null : pick(w.active)) },
      dropDir: () => { const g = pick(goalsOf(app.view.world)); if (!g) return; const own = dirsOf(app.view.world, g.id), gone = pick(own); app.saveGoal(g.id, { title: g.title }, own.map(d => ({ id: d.id, title: d === gone ? '' : d.title }))) },
      nap: () => { const g = pick(goalsOf(app.view.world)); if (g) app.sleepGoal(g.id) },
      wake: () => { const g = pick([...goalsOf(app.view.world, 'asleep'), ...goalsOf(app.view.world, 'done'), ...releasedOf(app.view.world)]); if (g) { const w = canWake(app.view, g.id); app.wakeGoal(g.id, w.ok ? null : w.active[0]) } },
      launch: () => { const g = pick(goalsOf(app.view.world)); if (g && r() < 0.4) app.launchWith(g.id, new Set(aboard(app.view, g.id).rest.filter(() => r() < 0.5).map(c => c.id))) }, release: () => { const g = pick(goalsOf(app.view.world)); if (g && r() < 0.4) app.letGoalGo(g.id) },
      move: with1(c => { const d = pick(dirs()); if (d) app.edit(c.id, { directionId: d.id }, 'Перекладено') }),
      endDay: () => { if (r() < 0.4) app.endDay() }, reopenDay: () => app.reopenDay(), tired: () => { if (r() < 0.4) app.tired() }, broke: () => app.broke(2),
      next: () => { vi.setSystemTime(new Date(Date.now() + (r() < 0.6 ? 24 : 3) * 3600_000)); (app as unknown as { tick(): void }).tick() },
      rhythm: with1(c => app.setRepeat(c.id, r() < 0.3 ? null : repeatOf(pick([{ everyDays: 1 }, { days: [1, 3] }, { times: 2 }])!))),
    }
    for (let i = 0; i < 50; i++) {
      const name = pick(Object.keys(steps))!, inner = app as unknown as { undos: unknown[]; use(db: unknown): void }, before = app.view.world, today = app.view.day, n = inner.undos.length
      log.push(name); steps[name]!()
      const where = `прохід ${seed}: ${log.slice(-12).join(', ')}`
      if (inner.undos.length === n + 1 && name !== 'next') {
        const after = app.view.world, undos = [...inner.undos], ui = { ...app.ui }
        app.undoLast()
        expect(seenOf(app.view.world, today), `«Повернути», ${where}`).toBe(seenOf(before, today))
        inner.use(memoryDb(after)); inner.undos = undos; app.ui = ui
      }
      const { view } = app, { world } = view, sheet = new Set(rowsOf(view).map(x => x.cardId)), sea = drift(view, sheet), shown = [...sea.up, ...sea.folds.flatMap(f => f.cards.map(c => c.at))].map(a => a.view.id)
      for (const c of cards(app).filter(alive)) {
        expect(shown.filter(id => id === c.id).length + Number(sheet.has(c.id)), `видно раз: ${c.title}, ${where}`).toBe(1)
        if (isLive(world, c, view.day) && (goalOf(world, c)?.state ?? 'active') === 'active') expect(goalAwake(world, c), `мовчить без причини: ${c.title}, ${where}`).toBe(true)
      }
      // Ритм припиняє лише людина: відпустила справу або зняла повторення.
      if (!['letGo', 'rhythm'].includes(name)) for (const c of Object.values(before.cards)) if (alive(c) && c.repeat && c.id.includes('~')) {
        const root = c.id.split('~')[0]
        expect(cards(app).some(x => alive(x) && x.id.split('~')[0] === root), `ритм зник: ${c.title}, ${where}`).toBe(true)
      }
    }
  }
}, 60_000)
