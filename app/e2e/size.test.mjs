/** «Скільки забере?»: швидка відповідь лишилась одним дотиком, поруч проміжок, свій час і «не знаю». */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, cardOf, data, hit, launch, onDay, own, person, press, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Думка без оцінки, яку щойно попросили на сьогодні. */
const ask = async (p, title) => {
  await data(p, (a, t) => { a.bar(null); const [id] = a.capture(t); a.putOn(id) }, title)
  await bar(p).getByText(`Скільки забере «${title}»?`).waitFor()
}
const said = async (p, title) => { const c = await cardOf(p, title); return [c.estimateMin, c.estimateRange && [c.estimateRange.from, c.estimateRange.to]] }
const inBar = (p, name) => press(p, name, '.tc-bar')

test('телефон: одна справа на кожен спосіб відповісти', { timeout: 90_000 }, async t => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)

  await t.test('швидка кнопка: один дотик, і справа в дні', async () => {
    await ask(p, 'Лист'); await inBar(p, '15 хв')
    assert.deepEqual([await said(p, 'Лист'), await onDay(p)], [[15, null], ['Лист']])
  })
  await t.test('«Приблизно»: два дотики, у день лягає середина із запасом', async () => {
    await ask(p, 'Есе'); await inBar(p, 'Приблизно'); await inBar(p, '30–60 хв')
    assert.deepEqual([await said(p, 'Есе'), await onDay(p)], [[40, [30, 60]], ['Лист', 'Есе']])
    await bar(p).getByText('Думалось 30–60 хв').waitFor()
    assert.match(await bar(p).textContent(), /кладу із запасом: 55 хв/)
  })
  await t.test('власні межі: «до» завжди більше за «від»', async () => {
    await ask(p, 'Шафа'); await inBar(p, 'Приблизно')
    const from = p.getByLabel('Щонайменше'), to = p.getByLabel('Щонайбільше')
    assert.equal(await btn(p, 'Записати', '.tc-bar').count(), 0)
    await from.selectOption({ label: '20 хв' }); await to.selectOption({ label: '25 хв' }); await from.selectOption({ label: '35 хв' })
    assert.equal(await to.inputValue(), '')
    assert.equal((await to.locator('option:not([disabled])').first().textContent()), '40 хв')
    await to.selectOption({ label: '50 хв' }); await inBar(p, 'Записати')
    assert.deepEqual(await said(p, 'Шафа'), [40, [35, 50]])
  })
  await t.test('«Свій час»: вибір ще не відповідь, відповіддю є «Записати»', async () => {
    await data(p, a => { for (const c of Object.values(a.db.world().cards)) a.toWater(c.id) })
    await ask(p, 'Полиця'); await inBar(p, 'Свій час')
    await p.getByLabel('Свій час', { exact: true }).selectOption({ label: '1 год 45 хв' })
    assert.deepEqual(await said(p, 'Полиця'), [null, null])
    await inBar(p, 'Записати')
    assert.deepEqual([await said(p, 'Полиця'), await onDay(p)], [[105, null], ['Полиця']])
  })
  await t.test('«Не знаю» каже, скільки візьме, і вдруге про це не питають', async () => {
    await data(p, a => { for (const c of Object.values(a.db.world().cards)) a.toWater(c.id) })
    await ask(p, 'Горище')
    await hit(p, bar(p).getByRole('button', { name: 'Не знаю візьму 45 хв' }))
    assert.deepEqual([await said(p, 'Горище'), await onDay(p)], [[null, null], ['Горище']])
    await saved(p); await p.reload(); await p.waitForFunction(() => window.plavnyk?.view)
    await data(p, a => { const c = Object.values(a.db.world().cards).find(c => c.title === 'Горище'); a.toWater(c.id); a.putOn(c.id) })
    assert.deepEqual(await onDay(p), ['Горище'])
  })
  await t.test('оцінити можна й потім, просто з дій справи', async () => {
    await data(p, a => a.bar({ k: 'card', id: Object.values(a.db.world().cards).find(c => c.title === 'Горище').id }))
    await inBar(p, 'Ще'); await inBar(p, 'Скільки забере'); await inBar(p, 'Приблизно'); await inBar(p, '1–2 год')
    assert.deepEqual(await said(p, 'Горище'), [90, [60, 120]])
    await inBar(p, 'Ще'); await inBar(p, 'Скільки забере')
    assert.equal(await btn(p, '1–2 год', '.tc-bar').getAttribute('aria-pressed'), 'true')
    await hit(p, bar(p).getByRole('button', { name: /^Не знаю/ }))
    assert.deepEqual(await said(p, 'Горище'), [null, null])
  })
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('картка справи: вибране діє одразу, рядок думки розуміє «1–3 год»', { timeout: 60_000 }, async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p)
  await data(p, a => { const [id] = a.capture('Реферат 1–3 год'); a.over({ k: 'card', id }) })
  assert.deepEqual(await said(p, 'Реферат'), [105, [60, 180]])
  const box = p.locator('dialog.paper-box')
  await box.getByText('Скільки забере: 1–3 год').waitFor()
  assert.equal(await box.getByRole('button', { name: '1–3 год' }).getAttribute('aria-pressed'), 'true')
  await box.getByLabel('Щонайбільше').selectOption({ label: '5 год' })
  await box.getByText('Скільки забере: 1–5 год').waitFor()
  await box.getByLabel('Рівно стільки й стоп').check() // рівно відміряне проміжку не має
  await box.getByText('Скільки забере: 2 год 15 хв').waitFor()
  await box.getByLabel('Рівно стільки й стоп').uncheck()
  await box.getByText('Скільки забере: 1–5 год').waitFor()
  await press(p, 'Свій час', 'dialog.paper-box')
  await box.getByLabel('Свій час', { exact: true }).selectOption({ label: '40 хв' })
  assert.deepEqual(await said(p, 'Реферат'), [40, null])
  await press(p, 'Не знаю', 'dialog.paper-box')
  assert.deepEqual(await said(p, 'Реферат'), [null, null])
  assert.deepEqual(p.errors, [])
  await ctx.close()
})
