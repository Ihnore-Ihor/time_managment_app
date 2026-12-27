/** Скільки часу вільно: таблиця в налаштуваннях і «Чому стільки?» мають казати те саме, а вибране раніше не зникати. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, data, launch, own, person, press, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const settings = async p => { await data(p, a => { a.bar(null); a.over({ k: 'settings' }) }); await p.locator('.hours').waitFor() }
const row = (p, day, what = 'вільний час') => p.getByLabel(`${day}, ${what}`)
const names = l => l.locator('option').allTextContents()
const shown = l => l.locator('option:checked').textContent()
const free = p => data(p, a => a.db.world().me.free)
const why = async p => { await data(p, a => { a.over(null); a.go('day'); a.bar({ k: 'why' }) }); await bar(p).getByText('метр').first().waitFor() }
const today = p => bar(p).locator('select')
const limit = async p => (await bar(p).locator('.bar-t').textContent()).split(': ')[1]

test('налаштування: рівне початкове число, крок у пів години, жоден варіант не зникає', { timeout: 60_000 }, async t => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url)
  await settings(p)

  await t.test('шість годин у будні, і нічого ще не збережено', async () => {
    assert.equal(await shown(row(p, 'Пн')), '6 год')
    assert.equal(await shown(row(p, 'Сб')), 'вихідний')
    assert.equal(await free(p), null)
    const list = await names(row(p, 'Пн'))
    assert.deepEqual([list.length, ...list.slice(0, 5), list.at(-1)], [25, 'вихідний', '30 хв', '1 год', '1 год 30 хв', '2 год', '12 год'])
    assert.deepEqual((await names(row(p, 'Пн', 'інша робота'))).slice(1), list.slice(1))
  })

  await t.test('пів години вибираються, а список лишається той самий', async () => {
    const list = await names(row(p, 'Пн'))
    await row(p, 'Пн').selectOption({ label: '4 год 30 хв' })
    await row(p, 'Пн', 'інша робота').selectOption({ label: '8 год 30 хв' })
    assert.deepEqual(await free(p), [270, 360, 360, 360, 360, 0, 0])
    assert.equal((await data(p, a => a.db.world().me.outside))[0], 510)
    assert.deepEqual(await names(row(p, 'Пн')), list)
  })

  await t.test('давніше збережене 5 год 45 хв не змінено, і до нього можна вернутись', async () => {
    await data(p, a => { a.over(null); a.act([{ table: 'me', id: 'me', set: { free: [345, 345, 345, 345, 345, 0, 0], outside: null } }]) })
    await settings(p)
    assert.equal(await shown(row(p, 'Ср')), '5 год 45 хв')
    for (const d of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт']) await row(p, d).selectOption({ label: '3 год' })
    assert.deepEqual(await free(p), [180, 180, 180, 180, 180, 0, 0])
    assert.ok((await names(row(p, 'Пн'))).includes('5 год 45 хв'))
    await row(p, 'Пн').selectOption({ label: '5 год 45 хв' })
    assert.equal((await free(p))[0], 345)
  })
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('«Чому стільки?»: той самий список, видно нинішнє, після початку роботи лише менше', { timeout: 60_000 }, async t => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await why(p)

  await t.test('стоїть звичне число, і його можна уточнити до пів години', async () => {
    assert.equal(await shown(today(p)), '4 год')
    const list = await names(today(p))
    await today(p).selectOption({ label: '5 год 30 хв' })
    assert.equal(await limit(p), '3 год 50 хв')
    assert.equal(await shown(today(p)), '5 год 30 хв')
    assert.deepEqual(await names(today(p)), list)
    assert.deepEqual(await free(p), [240, 240, 240, 240, 240, 0, 0], 'звичні години сьогоднішнє не міняє')
    await settings(p)
    assert.deepEqual(await names(row(p, 'Пн')), list)
  })

  await t.test('зміни: видно години саме сьогоднішньої зміни', async () => {
    await data(p, a => a.act([{ table: 'days', id: a.view.day, set: { free: null } }, { table: 'me', id: 'me', set: { shifts: { from: a.view.day, days: [{ free: 90, outside: 480 }, { free: 300, outside: 0 }] } } }]))
    await why(p)
    assert.equal(await shown(today(p)), '1 год 30 хв')
    await data(p, a => a.act([{ table: 'me', id: 'me', set: { shifts: null } }]))
  })

  await t.test('роботу почато: більше й «вихідний» закрито, менше можна', async () => {
    await data(p, a => { const [id] = a.capture('Лист 30 хв'); a.putOn(id, { sure: true }); a.startCard(id) })
    await p.evaluate(() => jump(20 * 60_000)); await data(p, a => a.set({ small: true }))
    await why(p)
    const open = await today(p).locator('option:not([disabled])').allTextContents()
    assert.deepEqual([open[0], open.at(-1)], ['30 хв', '4 год'])
    await today(p).selectOption({ label: '2 год 30 хв' })
    assert.equal(await limit(p), '1 год 45 хв')
  })
  await saved(p)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('вихідний: у списку «вихідний», а вибрана година робить день робочим', { timeout: 40_000 }, async () => {
  const { page: p, ctx } = await person(b, 'phone', { at: Date.parse('2026-12-26T10:00:00+02:00') })
  await visit(p, site.url); await own(p); await why(p)
  assert.equal(await shown(today(p)), 'вихідний')
  await today(p).selectOption({ label: '2 год' })
  assert.equal(await limit(p), '1 год 25 хв')
  assert.ok((await names(today(p))).includes('вихідний'))
  // Хвороба чи поїздка: годинами її не скасувати, тож і не питаємо.
  await data(p, a => a.act([{ table: 'days', id: a.view.day, set: { kind: 'off' } }]))
  assert.equal(await today(p).count(), 0)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('перше знайомство й налаштування починають з одного числа', { timeout: 40_000 }, async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url)
  await press(p, 'Почати')
  const chosen = p.locator('.start .chips').first().locator('[aria-pressed=true]')
  assert.equal(await chosen.textContent(), '6 год')
  await settings(p)
  assert.equal(await shown(row(p, 'Пн')), '6 год')
  await ctx.close()
})
