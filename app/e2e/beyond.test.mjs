/** Зроблене, якого не було в плані: справа з води, з іншого дня, з повного аркуша, ще не записана, після півночі й на вже закритому дні. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, card, cardOf, data, hit, launch, own, person, press, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const TODAY = '2026-12-21', TOMORROW = '2026-12-22'
const words = async l => (await l.innerText()).replaceAll('\u00a0', ' ')
const row = (at, name) => at.getByRole('group', { name })
const number = async (at, name) => (await words(row(at, name).locator('output'))).trim()
const worked = (p, id, day = TODAY) => data(p, (a, [id, day]) => Math.round(a.view.spentDay.get(day)?.get(id) ?? 0), [id, day])
const live = (p, id) => data(p, (a, id) => Object.values(a.view.world.placements).filter(x => x.cardId === id && x.offAt === null).map(x => x.day).sort(), id)
const left = (p, name) => cardOf(p, name).then(c => c.left?.min ?? null)

async function open(mode, ...lines) {
  const { page: p, ctx } = await person(b, mode)
  await visit(p, site.url); await own(p)
  await data(p, (a, list) => { for (const x of list) a.capture(x); a.bar(null); a.dropSlip() }, lines)
  return { p, id: async t => (await cardOf(p, t)).id, sea: () => data(p, a => { a.bar(null); a.go('sea') }), day: () => data(p, a => { a.bar(null); a.go('day') }), end: async () => { assert.deepEqual(p.errors, []); await ctx.close() } }
}

test('справа з води зроблена частково: два числа йдуть разом, доки їх не чіпають, і все вертається одним дотиком', async () => {
  const { p, id, sea, day, end } = await open('phone', 'Звіт 40 хв'), x = await id('Звіт')
  await sea(); await hit(p, card(p, 'Звіт')); await press(p, /^Уже зроблено/, '.tc-bar')
  assert.equal(await row(bar(p), 'Скільки лишилось').count(), 0, 'усе зроблено: решти немає')
  const all = await number(bar(p), 'Скільки часу пішло')
  await press(p, 'Частину', '.tc-bar'); const took = await number(bar(p), 'Скільки часу пішло'), rest = await number(bar(p), 'Скільки лишилось')
  assert.deepEqual([all, took, rest], ['55 хв', '30 хв', '25 хв'], 'звична міра для сорока хвилин, поділена навпіл')
  await hit(p, row(bar(p), 'Скільки лишилось').getByRole('button', { name: 'Менше' })); await hit(p, row(bar(p), 'Скільки лишилось').getByRole('button', { name: 'Менше' }))
  assert.deepEqual([await number(bar(p), 'Скільки часу пішло'), await number(bar(p), 'Скільки лишилось')], ['40 хв', '15 хв'], 'лишилось менше, отже зроблено більше')
  assert.match(await words(bar(p)), /решта почекає у воді/)
  await press(p, /^Записати/, '.tc-bar')
  assert.match(await words(bar(p)), /Звіт: на сьогодні все/)
  assert.deepEqual([(await cardOf(p, 'Звіт')).state, await worked(p, x), await left(p, 'Звіт'), await live(p, x)], ['open', 40, 15, [TODAY]])
  await day(); await p.locator('.sheet .tc-card, .sheet').getByText('На сьогодні все').first().waitFor()
  await press(p, 'Повернути'); assert.deepEqual([await worked(p, x), await left(p, 'Звіт'), await live(p, x)], [0, null, []])
  await end()
})

test('справа стоїть на завтра, а більша її частина вже зроблена: решта лишається на завтра', async () => {
  const { p, id, end } = await open('desk', 'Есе 40 хв'), x = await id('Есе')
  await data(p, (a, [x, d]) => { a.putOn(x, { day: d, sure: true }); a.bar(null); a.dropSlip(); a.set({ day: d }) }, [x, TOMORROW])
  await hit(p, card(p, 'Есе').first()); await press(p, /^Уже зроблено/, '.tc-bar'); await press(p, 'Частину', '.tc-bar')
  assert.match(await words(bar(p)), /решта стоїть завтра/)
  await press(p, /^Записати/, '.tc-bar'); assert.deepEqual([await live(p, x), await worked(p, x)], [[TODAY, TOMORROW], 30])
  await end()
})

test('на повний аркуш справа не влазить, бо її вже зроблено: відмова сама веде до запису', async () => {
  const { p, id, end } = await open('phone', 'Стеля 2 год', 'Пошта 40 хв'), x = await id('Пошта')
  await data(p, (a, [s, x]) => { a.putOn(s, { sure: true }); a.bar(null); a.putOn(x) }, [await id('Стеля'), x])
  await hit(p, '.line-out'); await press(p, 'Це вже зроблено', '.tc-bar')
  assert.match(await words(bar(p)), /Повний аркуш зробленому не завада/)
  await press(p, 'Записати', '.tc-bar'); const c = await cardOf(p, 'Пошта')
  assert.deepEqual([c.state, c.doneDay, c.actualFrom, await worked(p, x)], ['done', TODAY, 'said', 55])
  // Подія триває стільки, скільки триває: питати про частину нема чого.
  await data(p, a => { a.bar(null); a.already(a.capture('Лікар о 18:00')[0]) }); assert.equal((await cardOf(p, 'Лікар')).state, 'done')
  await end()
})

test('опівночі, день уже закрито, а справу ніхто не записував: вона лягає в той день, і вечір лишається вечором', async () => {
  const { p, day, end } = await open('phone', 'Лист 40 хв')
  await data(p, a => { a.putOn(Object.keys(a.view.world.cards)[0], { sure: true }); a.bar(null); a.dropSlip() }); await day()
  await p.evaluate(() => { const d = new Date(Date.now()); globalThis.jump((24 * 60 + 48 - d.getHours() * 60 - d.getMinutes()) * 60_000) }); await data(p, a => a.tick())
  await press(p, 'Досить на сьогодні'); await press(p, 'Записати зроблене', '.eve')
  const box = p.locator('dialog'); await box.getByLabel('Назва справи').fill('Полагодити кран 40 хв'); await p.keyboard.press('Enter')
  assert.match(await words(box), /Сьогодні ще понеділок, туди й запишу/); assert.equal(await number(box, 'Скільки часу пішло'), '40 хв', 'час із назви')
  await press(p, 'Частину', 'dialog'); await press(p, /^Записати/, 'dialog')
  const c = await cardOf(p, 'Полагодити кран'); assert.deepEqual([c.state, await worked(p, c.id), await worked(p, c.id, TOMORROW)], ['open', 40, 0])
  await p.locator('.eve li', { hasText: 'Полагодити кран' }).waitFor()
  const at = () => data(p, a => [a.view.day, a.ui.over?.k, a.view.world.days[a.view.day].closedAt !== null, [...a.view.byDay.get(a.view.day)].filter(x => x.offAt === null).length])
  assert.deepEqual(await at(), [TODAY, 'evening', true, 1], 'незроблений лист на аркуш не вернувся')
  // «Повернути» забирає і запис, і саму справу.
  await press(p, 'Повернути', '.eve'); assert.equal(await cardOf(p, 'Полагодити кран').then(c => c?.state ?? null, () => null) === 'open', false)
  // Закрити вікно, нічого не записавши: знову вечір.
  await press(p, 'Записати зроблене', '.eve'); await press(p, 'Закрити', 'dialog'); assert.equal((await at())[1], 'evening')
  await end()
})

test('сьогоднішній шматок закрито, а зроблено ще: додається до того самого дня', async () => {
  const { p, id, sea, day, end } = await open('tablet', 'Ремонт 3 год'), x = await id('Ремонт')
  await sea(); await data(p, (a, x) => a.did(x, { min: 60, rest: 120 }), x)
  await day(); await hit(p, card(p, 'Ремонт').first()); await press(p, 'Зроблено більше', '.tc-bar')
  assert.match(await words(bar(p)), /Уже записано 1 год/); assert.equal(await row(bar(p), 'Скільки лишилось').count(), 1, 'питає одразу про частину')
  await press(p, /^Записати/, '.tc-bar'); assert.deepEqual([await worked(p, x), await left(p, 'Ремонт'), await live(p, x)], [120, 60, [TODAY]])
  await end()
})
