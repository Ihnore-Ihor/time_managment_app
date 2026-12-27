/** Поверхня води: видно те, за що можна взятись, небагато, і нічого не губиться. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addDays, deadlines, finish, isLive, LIMITS, newWhen, paceDays, place, placementId, proposeDay, surface, takeOff, waitOn, type Surface } from '../src/index.ts'
import { crowd } from './crowd.ts'
import { Kit, rng } from './kit.ts'

const all = (s: Surface) => [...s.up, ...[...s.goals.values(), s.loose].flatMap(x => [...x.ready, ...x.later]), ...s.asleep]
const busy = () => { const k = new Kit('2026-12-21'), { changes, ids } = crowd(); k.do(changes); return { k, ids, name: (id: string) => k.c(id).title } }

test('чотири великі задуми, 53 справи: на поверхні п’ять, решта у своїх цілях, і жодна не зникла', () => {
  const { k, name } = busy(), s = surface(k.v)
  assert.deepEqual(s.up.map(name).sort(), ['Зважити мішок землі', 'Спитати в бібліотеці про кімнату', 'Сфотографувати порожню вітрину', 'Полагодити дзвінок на дверях', 'Покрутити круг пів години'].sort())
  assert.deepEqual(all(s).sort(), Object.keys(k.world.cards).sort())
  assert.equal(new Set(all(s)).size, 53, 'і жодна не стоїть двічі')
  for (const id of s.up) assert.ok(isLive(k.world, k.c(id), k.v.day), 'на поверхні лише те, за що можна взятись')
})

test('крок зроблено, і наступний випливає сам', () => {
  const { k, ids, name } = busy()
  assert.ok(!surface(k.v).up.map(name).includes('Порахувати, скільки витримає дах'))
  k.do(finish(k.v, ids['soil']!, { min: 20 })!.changes)
  const s = surface(k.v)
  assert.ok(s.up.map(name).includes('Порахувати, скільки витримає дах'), s.up.map(name).join(', '))
  assert.equal(s.up.length, 5, 'поверхня від цього не довшає')
})

test('усередині цілі найближче стоїть першим, а ланцюжок іде по порядку', () => {
  const { k, name } = busy(), roof = surface(k.v).goals.get('a')!, fairs = surface(k.v).goals.get('b')!
  const at = (t: string) => roof.later.map(name).indexOf(t)
  assert.ok(at('Порахувати, скільки витримає дах') < at('Збити перші три ящики') && at('Збити перші три ящики') < at('Накреслити лавку') && at('Накреслити лавку') < at('Збити лавку'), roof.later.map(name).join(', '))
  assert.equal(name(fairs.later[0]!), 'Ліпити потроху: горнята')
  assert.equal(name(fairs.later.at(-1)!), 'Пошити фартухи для гуртка', 'без дати після тих, що з датою')
  assert.deepEqual(roof.ready.map(name), ['Замовити плівку для теплиці', 'Розмітити стежку крейдою', 'Випросити в сусіда залишки фарби'], 'перша та, на яку чекає решта')
})

test('щойно кинуте й щойно зняте з аркуша видно завжди, хоч би скільки всього було', () => {
  const { k } = busy()
  for (let i = 0; i < 30; i++) k.wait(1).card(`Думка ${i}`)
  const s = surface(k.v)
  assert.equal(s.up.length, LIMITS.surface)
  assert.deepEqual(s.up.slice(0, 3).map(id => k.c(id).title), ['Думка 29', 'Думка 28', 'Думка 27'])
  const deep = s.goals.get('a')!.ready[2]!, r = place(k.v, deep, { day: k.v.day })
  assert.ok(r.ok); k.do(r.changes); assert.ok(!all(surface(k.v)).includes(deep), 'те, що на аркуші, у воді не стоїть')
  k.wait(5).do(takeOff(k.v, deep, 'back'))
  assert.equal(surface(k.v).up[0], deep, 'повернулось туди, де його видно')
})

test('строк, почате й «не дай загубити» просяться самі; ритм не закриває справжнього кроку', () => {
  const k = new Kit('2026-03-02'), { dirs: [d] } = k.goal('Диплом'), old = { directionId: d!, touchedAt: 0, createdAt: k.now.at - 1 }
  const plain = k.card('Крок', old), other = k.card('Інший крок', old), habit = k.card('Щодня пів сторінки', { ...old, repeat: { everyDays: 7, from: 'done', times: 3 } })
  const due = k.card('Анкета', { ...old, due: '2026-03-06' }), far = k.card('Слайди', { ...old, due: '2026-03-27' }), kept = k.card('Лист керівниці', { ...old, when: newWhen({ ask: '2026-03-05' }) })
  k.world = { ...k.world, me: { ...k.world.me, tune: { calm: 0 } } }
  const s = surface(k.v)
  assert.deepEqual(new Set(s.up), new Set([due, kept, habit]), 'найближчий крок тут має строк, тож решта чекає всередині')
  k.do([due, kept, far].map(id => ({ table: 'cards' as const, id, set: { state: 'released' as const } })))
  assert.deepEqual(new Set(surface(k.v).up), new Set([plain, habit]))
  assert.ok(!surface(k.v).up.includes(other))
})

test('доки справ небагато, видно всі, хоч би й з однієї цілі; шоста вже чекає в цілі', () => {
  const k = new Kit('2026-03-02'), { dirs: [d] } = k.goal('Диплом'), add = (i: number) => k.card(`Крок ${i}`, { directionId: d!, createdAt: i, touchedAt: 0 }), ids = [1, 2, 3, 4, 5].map(add)
  assert.deepEqual(surface(k.v).up, ids)
  assert.equal(surface(k.v).goals.size, 0)
  const six = add(6)
  assert.deepEqual([surface(k.v).up.length, [...surface(k.v).goals.values()][0]!.ready], [LIMITS.calm, [six]])
})

test('приспана ціль забирає свої справи з собою', () => {
  const { k } = busy(), was = surface(k.v).goals.get('a')!
  k.do([{ table: 'goals', id: 'a', set: { state: 'asleep' } }])
  const s = surface(k.v)
  assert.equal(s.goals.has('a'), false)
  assert.ok([...was.ready, ...was.later].every(id => s.asleep.includes(id)))
})

test('хоч як змішай справи, поверхня коротка, а всі справи на місці', () => {
  const r = rng(7), pick = <T>(l: T[]) => l[Math.floor(r() * l.length)]!
  for (let n = 0; n < 60; n++) {
    const k = new Kit('2026-03-02'), dirs = [null, ...k.goal('А', ['1', '2']).dirs, ...k.goal('Б').dirs, ...k.goal('В').dirs], ids: string[] = []
    for (let i = 0; i < 40; i++) {
      const id = k.card(`С${i}`, { directionId: pick(dirs), createdAt: k.now.at - r() * 9e9, touchedAt: k.now.at - r() * 9e9, due: r() < 0.2 ? addDays('2026-03-02', Math.floor(r() * 30)) : null })
      if (r() < 0.3 && ids.length) k.do(waitOn(k.v, id, { id: pick(ids) }))
      else if (r() < 0.2) k.do([{ table: 'cards', id, set: { state: 'sleeping', until: r() < 0.5 ? addDays('2026-03-02', 9) : null } }])
      else if (r() < 0.1) { const p = place(k.v, id, { day: addDays('2026-03-02', Math.floor(r() * 3)) }); if (p.ok) k.do(p.changes) }
      ids.push(id)
    }
    const s = surface(k.v), here = ids.filter(id => k.world.placements[placementId(id, k.v.day)]?.offAt !== null)
    assert.deepEqual(all(s).sort(), here.sort())
    assert.ok(s.up.length <= LIMITS.surface)
    for (const [goal, x] of s.goals) if (x.ready.length) assert.ok(s.up.some(id => k.world.directions[k.c(id).directionId ?? '']?.goalId === goal) || s.up.length === LIMITS.surface, 'ціль, за яку можна взятись, має крок на поверхні')
    for (const g of proposeDay(k.v)) assert.ok(all(s).includes(g.cardId))
  }
})

test('підготовка, що спить до свого дня, не лякає строком: її години рахуються від того дня, а не відсьогодні', () => {
  const { k, ids } = busy(), last = k.c(ids['p4']!)
  assert.deepEqual(paceDays(k.v, last), ['2027-01-29'])
  assert.deepEqual(deadlines(k.v, 45).filter(x => x.state === 'short'), [])
})
