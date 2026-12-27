/** Спуск човна, у якому лишилось незроблене: нічого не застрягає в завершеній цілі. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aboard, cut, goalOf, isLive, joinBack, launchGoal, place, placementId, releaseGoal, running, setEvent, undo, type Card, type Day } from '../src/index.ts'
import { Kit } from './kit.ts'

const MON = '2026-03-02', TUE = '2026-03-03', FRI = '2026-03-06'
function boat() {
  const k = new Kit(MON), { goal, dirs: [d] } = k.goal('Човник'), add = (title: string, set: Partial<Card> = {}) => k.card(title, { directionId: d!, estimateMin: 30, ...set })
  return { k, goal, dir: d!, add }
}
const lies = (k: Kit, id: string, day: Day) => k.world.placements[placementId(id, day)]?.offAt === null
const put = (k: Kit, id: string, day: Day) => { const r = place(k.v, id, { day }); assert.ok(r.ok); k.do(r.changes) }

test('події попереду окремо від незробленого; зроблене, відпущене й минула подія не плутаються', () => {
  const { k, goal, add } = boat(), show = add('Спуск із оркестром'), past = add('Огляд'), due = add('Здати папери', { due: FRI }), some = add('Колись підфарбувати', { state: 'sleeping' })
  add('Зроблене', { state: 'done' }); add('Відпущене', { state: 'released' }); k.card('Чужа справа')
  k.do(setEvent(k.v, past, { day: MON, min: 600, roadMin: 0 })).do(setEvent(k.v, show, { day: FRI, min: 600, roadMin: 0 }))
  k.to(TUE)
  const { ahead, rest } = aboard(k.v, goal)
  assert.deepEqual(ahead.map(c => c.id), [show])
  assert.deepEqual(rest.map(c => c.id), [due, past, some], 'найближчий строк перший')
})

test('потрібне лишається у воді саме й на своїх аркушах, решту відпущено, подія лишилась у цілі', () => {
  const { k, goal, add } = boat(), keep = add('Дошити вітрило'), drop = add('Друга лава'), show = add('Спуск із оркестром')
  k.do(setEvent(k.v, show, { day: FRI, min: 600, roadMin: 0 }))
  put(k, keep, TUE); put(k, drop, TUE)
  const before = k.world, changes = launchGoal(k.v, goal, new Set([keep]))
  k.do(changes)
  assert.equal(k.world.goals[goal]!.state, 'done')
  assert.equal(goalOf(k.world, k.c(keep)), null)
  assert.ok(isLive(k.world, k.c(keep), MON) && lies(k, keep, TUE))
  assert.equal(k.c(drop).state, 'released')
  assert.ok(!lies(k, drop, TUE))
  assert.equal(goalOf(k.world, k.c(show))?.id, goal)
  k.do(undo(before, changes))
  assert.equal(k.world.goals[goal]!.state, 'active')
  for (const id of [keep, drop]) { assert.equal(goalOf(k.world, k.c(id))?.id, goal); assert.equal(k.c(id).state, 'open'); assert.ok(lies(k, id, TUE)) }
})

test('годинник: на відпущеній справі спиняється, на потрібній іде далі', () => {
  for (const kept of [true, false]) {
    const { k, goal, add } = boat(), id = add('Дошити вітрило')
    k.run(id).wait(10).do(launchGoal(k.v, goal, new Set(kept ? [id] : [])))
    assert.equal(running(k.world)?.cardId ?? null, kept ? id : null)
  }
})

test('розпиляну справу після спуску складають докупи: вона у воді, а не в завершеній цілі', () => {
  const { k, goal, add } = boat(), id = add('Щогла', { estimateMin: 120 }), r = cut(k.v, id, [{ title: 'Обтесати', min: 60 }, { title: 'Поставити', min: 60 }], k.id)!
  k.do(r.changes).do(launchGoal(k.v, goal, new Set(r.partIds)))
  k.do(joinBack(k.v, id))
  assert.equal(k.c(id).state, 'open')
  assert.equal(goalOf(k.world, k.c(id)), null)
})

test('відпущену ціль повернули: її справи знов живі', () => {
  const { k, goal, add } = boat(), id = add('Дошити вітрило')
  k.do(releaseGoal(k.v, goal)).do([{ table: 'goals', id: goal, set: { state: 'active' } }])
  assert.equal(k.c(id).state, 'open')
  assert.equal(goalOf(k.world, k.c(id))?.state, 'active')
})
