/** Створення справи не анкета й не пошук слова: чотири гнізда на сталих місцях, дії окремо, поля лише після дотику. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, cardOf, data, hit, launch, onDay, own, person, press, serve, slot, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const start = async (mode, opts) => { const { page: p, ctx } = await person(b, mode, opts); await visit(p, site.url); await own(p); if (mode !== 'desk') await data(p, a => a.go('sea')); return { p, ctx } }
const toss = async (p, text) => { await p.locator('.water-head input').fill(text); await p.keyboard.press('Enter') }
const shows = (p, of, inside = 'dialog') => p.locator(`${inside} .slot[data-slot=${of}]`).innerText()
const seen = (p, q) => p.locator(q).evaluateAll(l => l.filter(x => x.getBoundingClientRect().height).length)

for (const mode of ['phone', 'desk']) test(`від думки до готової справи, лише дотиками: ${mode}`, async () => {
  const { p, ctx } = await start(mode)
  await toss(p, 'Підготувати доповідь'); await hit(p, card(p, 'Підготувати доповідь'))
  assert.ok(await seen(p, '.tc-bar[data-open] .act') <= 4, 'дій не більше за чотири')
  assert.deepEqual(await p.locator('.tc-bar .slot').allInnerTexts(), ['Коли', 'Скільки', 'Куди', 'Кроки'], 'порожнє гніздо каже свою назву')

  await slot(p, 'when')
  assert.equal(await p.locator('dialog .bench-in :is(input, select, textarea)').count(), 0, 'порожніх полів не видно')
  await hit(p, p.locator('dialog .day-chip').nth(1)); assert.equal(await shows(p, 'when'), 'Завтра')
  await press(p, /^Строк/, 'dialog'); await p.getByLabel('Зробити до (строк)').fill('2026-12-25')
  assert.equal(await seen(p, 'dialog .prop-in'), 1)
  await press(p, /^Подія/, 'dialog'); assert.equal(await seen(p, 'dialog .prop-in'), 1, 'розгорнуто завжди одне')
  await slot(p, 'size'); await press(p, '1 год', 'dialog'); assert.equal(await shows(p, 'size'), '1 год')
  await slot(p, 'steps'); await p.getByLabel('Ще крок').fill('Скласти план'); await p.keyboard.press('Enter'); assert.equal(await shows(p, 'steps'), '0 з 1')
  await press(p, 'Зберегти', 'dialog')

  const c = await cardOf(p, 'Підготувати доповідь')
  assert.deepEqual([c.due, c.estimateMin, c.checks.map(x => x.title)], ['2026-12-25', 60, ['Скласти план']])
  assert.equal(await data(p, (a, id) => a.view.byCard.get(id).find(x => x.offAt === null).day, c.id), '2026-12-22')
  assert.deepEqual(p.errors, []); await ctx.close()
})

test('день перемикається дотиком, другий дотик знімає; «Повернути» щойно кинутої думки закриває її вікно', async () => {
  const { p, ctx } = await start('phone')
  await p.locator('.water-head input').fill('Лист 20 хв'); await press(p, 'Докладніше', '.water-head')
  const days = p.locator('dialog .day-chip'), on = () => days.evaluateAll(l => l.flatMap((x, i) => (x.getAttribute('aria-pressed') === 'true' ? [i] : [])))
  await hit(p, days.nth(0)); assert.deepEqual([await on(), await onDay(p)], [[0], ['Лист']])
  await hit(p, days.nth(2)); assert.deepEqual([await on(), await onDay(p)], [[2], []])
  await hit(p, days.nth(2)); assert.deepEqual(await on(), []); assert.equal(await shows(p, 'when'), 'Коли')
  assert.equal(await data(p, a => a.ui.place), 'sea', 'вікно лишає людину там, де вона була')
  await press(p, 'Зберегти', 'dialog')

  await p.locator('.water-head input').fill('Квитки'); await press(p, 'Докладніше', '.water-head'); await press(p, 'Повернути', 'dialog')
  await p.locator('dialog').waitFor({ state: 'detached' }); assert.equal((await cardOf(p, 'Квитки')).state, 'released')
  assert.equal(await p.locator('.water-head input').inputValue(), 'Квитки', 'текст знов у рядку')
  assert.deepEqual(p.errors, []); await ctx.close()
})

test('день повний: вікно поступається виходам, а справа не губиться', async () => {
  const { p, ctx } = await start('phone')
  await toss(p, 'Велика 5 год'); await hit(p, card(p, 'Велика')); await slot(p, 'when'); await hit(p, p.locator('dialog .day-chip').first())
  await p.locator('dialog').waitFor({ state: 'detached' }); await bar(p).getByText(/^Не влазить/).waitFor(); await btn(p, /^Не брати/, '.tc-bar').waitFor()
  assert.deepEqual([await onDay(p), (await cardOf(p, 'Велика')).state], [[], 'open']); await ctx.close()
})

test('гнізда стоять на місці: ні відповідь, ні інше гніздо їх не зсуває; усе від 44 точок і в межах екрана', async () => {
  await Promise.all(['small', 'phone', 'tablet', 'desk', 'land'].flatMap(mode => ['uk', 'en'].map(async lang => {
    const { p, ctx } = await start(mode, { lang })
    const where = () => p.locator('dialog .slot').evaluateAll(l => { l[0].closest('.paper-body').scrollTop = 0; return l.map(x => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }) })
    await data(p, a => { a.saveGoal(null, { title: 'Навчання', kind: 'goal', doneWhen: '', due: null }, [{ id: null, title: 'Дуже довга назва відсіку' }]); const [id] = a.capture('Реферат щопонеділка й щочетверга о 18:30, 1–3 год'); a.dropSlip(); a.over({ k: 'card', id }) })
    await p.locator('dialog .slots').waitFor(); const was = await where()
    for (const s of ['size', 'where', 'steps', 'when']) {
      await slot(p, s); assert.deepEqual(await where(), was, `${mode} ${lang} ${s}`)
      const bad = await p.locator('dialog').evaluate(el => [...el.querySelectorAll('button:not(.txt), select, input:not([type=checkbox])')].map(x => [x.getAttribute('aria-label') ?? x.textContent, x.getBoundingClientRect()]).filter(([, r]) => r.width && (r.height < 43.5 || r.width < 43.5 || r.left < -.5 || r.right > innerWidth + .5)).map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`))
      assert.deepEqual(bad, [], `${mode} ${lang} ${s}`)
    }
    assert.deepEqual(p.errors, []); await ctx.close()
  })))
})

test('з клавіатури: дія перша, гнізда поруч, стан чути словами', async () => {
  const { p, ctx } = await start('desk')
  await toss(p, 'Есе'); await data(p, a => a.bar(null)); await card(p, 'Есе').locator('.tc-face').focus(); await p.keyboard.press('Enter')
  await p.waitForFunction(() => /На сьогодні/.test(document.activeElement?.textContent ?? ''))
  await p.getByRole('button', { name: 'Скільки', exact: true }).focus(); await p.keyboard.press('Enter')
  await press(p, '30 хв', 'dialog'); await p.getByRole('button', { name: 'Скільки: 30 хв', pressed: true }).waitFor()
  await p.keyboard.press('Escape'); await p.locator('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(p.errors, []); await ctx.close()
})
