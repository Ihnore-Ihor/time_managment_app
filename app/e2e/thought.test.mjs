/** Рядок думки: видно, що програма зрозуміла, і будь-що з того знімається одним дотиком. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { btn, cardOf, data, hit, launch, onDay, own, person, press, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const input = p => p.locator('.water-head input')
/** Що стоїть у ряді: «Завтра», а те, що не діє, з плюсом: «+Або 19:00». */
const row = p => p.locator('.water .heard button:not(.more)').evaluateAll(l => l.map(x => (x.getAttribute('aria-pressed') === 'true' ? '' : '+') + x.textContent))
const write = async (p, text) => { await input(p).fill(text); await p.waitForTimeout(60) }
const toss = p => input(p).press('Enter')

test('телефон: зрозуміле видно, знімається й вертається одним дотиком', { timeout: 90_000 }, async t => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)

  await t.test('звичайна думка не показує нічого зайвого', async () => {
    await write(p, 'Купити хліб'); assert.deepEqual(await row(p), [])
    // Лише двері до решти: записати й одразу відкрити.
    assert.deepEqual(await p.locator('.heard button').allTextContents(), ['Докладніше'])
  })
  await t.test('день, година й тривалість стають словами, решта є назвою', async () => {
    await write(p, 'Завтра о 7 стоматолог, 40 хв')
    assert.deepEqual(await row(p), ['Завтра', '07:00', '+Або 19:00', '40 хв'])
    await input(p).focus(); await press(p, 'Або 19:00', '.heard')
    assert.deepEqual(await row(p), ['Завтра', '19:00', '+Або 07:00', '40 хв'])
    assert.equal(await input(p).evaluate(x => x === document.activeElement), true) // клавіатура лишилась
    await toss(p)
    const c = await cardOf(p, 'Стоматолог')
    assert.deepEqual([c.at.day, c.at.min, c.estimateMin], ['2026-12-22', 19 * 60, 40])
    assert.deepEqual([await input(p).inputValue(), await row(p)], ['', []])
  })
  await t.test('зняте лишається словами в назві, другий дотик вертає', async () => {
    await write(p, 'Переглянути запис лекції завтра 30 хв')
    await press(p, 'Завтра', '.heard'); assert.deepEqual(await row(p), ['+Завтра', '30 хв'])
    await press(p, 'Завтра', '.heard'); assert.deepEqual(await row(p), ['Завтра', '30 хв'])
    await press(p, 'Завтра', '.heard'); await press(p, 'Кинути')
    const c = await cardOf(p, 'Переглянути запис лекції завтра')
    assert.deepEqual([c.estimateMin, c.until, await onDay(p)], [30, null, []])
  })
  await t.test('неясне лише пропонується: без дотику нічого не стається', async () => {
    await write(p, 'Квитки на пʼятницю'); assert.deepEqual(await row(p), ['+Пʼятниця, 25 грудня'])
    await toss(p); assert.equal((await cardOf(p, 'Квитки на пʼятницю')).until, null)
    await write(p, 'Доповідь на пʼятницю'); await press(p, 'Пʼятниця, 25 грудня', '.heard'); await toss(p)
    assert.ok(await cardOf(p, 'Доповідь'))
  })
  await t.test('«Повернути» кладе рядок назад у поле разом із відповідями', async () => {
    await write(p, 'Прибрати завтра 20 хв'); await press(p, '20 хв', '.heard'); await toss(p)
    await press(p, 'Повернути')
    assert.equal(await input(p).inputValue(), 'Прибрати завтра 20 хв')
    assert.deepEqual([await row(p), (await cardOf(p, 'Прибрати 20 хв')).state], [['Завтра', '+20 хв'], 'released'])
    await write(p, '')
  })
  await t.test('нове в полі «Повернути» не затирає', async () => {
    await write(p, 'Випрати ковдру'); await toss(p); await write(p, 'Полити квіти')
    await press(p, 'Повернути'); assert.equal(await input(p).inputValue(), 'Полити квіти')
    await write(p, '')
  })
  await t.test('«нагадай о…» ставить дзвінок, а не подію', async () => {
    await write(p, 'Нагадай о 17:00 полити квіти'); assert.deepEqual(await row(p), ['Нагадаю сьогодні о 17:00'])
    await toss(p); const c = await cardOf(p, 'Полити квіти')
    assert.deepEqual([c.bell, c.at], [{ day: '2026-12-21', min: 17 * 60 }, null])
  })
  await t.test('ряд не лізе на рядок «Повернути», і в обидва можна влучити', async () => {
    await write(p, 'Гітара щовівторка о 18:00, до пʼятниці'); await p.waitForTimeout(100)
    const [a, z] = await Promise.all([p.locator('.heard').boundingBox(), p.locator('.slip').boundingBox()])
    assert.ok(z.y + z.height <= a.y + 1, `рядок ${z.y + z.height}, ряд ${a.y}`)
    await write(p, '')
  })
  await t.test('збережене переживає перезавантаження', async () => {
    await saved(p); await p.reload(); await p.waitForSelector('#app')
    assert.equal((await cardOf(p, 'Стоматолог')).at.min, 19 * 60)
  })
  assert.deepEqual(p.errors, []); await ctx.close()
})

test('кнопки ряду від 44 точок і в межах екрана на всіх розмірах, обома мовами', { timeout: 120_000 }, async () => {
  for (const mode of ['small', 'phone', 'tablet', 'desk', 'land']) for (const lang of ['uk', 'en']) {
    const { page: p, ctx } = await person(b, mode, { lang })
    await visit(p, site.url); await own(p)
    await write(p, lang === 'uk' ? 'Нарада з командою у вівторок 29 грудня о 7, 1–3 год' : 'Team meeting on Tuesday December 29 at 7, 1-3 hours')
    const { width, height } = p.viewportSize(), boxes = await p.locator('.heard button').evaluateAll(l => l.map(x => { const r = x.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { x: r.x, r: r.right, y: r.y, b: r.bottom, h: r.height, top: x.contains(at) } }))
    assert.equal(boxes.length, 5, `${mode} ${lang}`)
    for (const r of boxes) assert.ok(r.h >= 44 && r.x >= 0 && r.r <= width && r.y >= 0 && r.b <= height && r.top, `${mode} ${lang}: ${JSON.stringify(r)}`)
    assert.deepEqual(p.errors, []); await ctx.close()
  }
})

test('клавіатура й читач екрана: Tab, пробіл, оголошення', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p)
  await input(p).focus(); await p.keyboard.type('Есе завтра 2 год')
  await p.getByRole('group', { name: 'Що зрозуміло з рядка' }).waitFor()
  await p.getByText('Зрозуміло: Завтра, 2 год').waitFor({ state: 'attached' })
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Space')
  assert.deepEqual(await row(p), ['+Завтра', '2 год'])
  await ctx.close()
})

test('відсік човна має той самий ряд', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await data(p, a => { a.act([{ table: 'goals', id: 'g1', set: { title: 'Курсова', kind: 'goal', state: 'active', createdAt: Date.now(), order: 0 } }, { table: 'directions', id: 'd1', set: { goalId: 'g1', title: 'Текст', order: 0 } }]); a.go('yard'); a.set({ boat: 'g1', sec: 'd1' }) })
  const field = p.locator('.add-here input'), said = () => p.locator('.add-here .heard button:not(.more)').allTextContents()
  await field.fill('Вступ до пʼятниці, 2-3 год')
  assert.deepEqual(await said(), ['2–3 год', 'До пʼятниці, 25 грудня'])
  await hit(p, btn(p, '2–3 год', '.add-here')); await field.press('Enter')
  const c = await cardOf(p, 'Вступ, 2-3 год')
  assert.deepEqual([c.due, c.estimateMin, c.directionId], ['2026-12-25', null, 'd1'])
  await press(p, 'Повернути'); assert.equal(await field.inputValue(), 'Вступ до пʼятниці, 2-3 год')
  await ctx.close()
})

test('новий крок ланцюжка записують тим самим рядком, і зрозуміле так само видно', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await data(p, a => { const [id] = a.capture('Пофарбувати паркан'); a.bar({ k: 'tie', id, side: 'next' }) })
  const field = p.locator('.tc-bar input'), said = () => p.locator('.tc-bar .heard button').allTextContents()
  await field.fill('Повісити ліхтарики до пʼятниці, 40 хв')
  assert.deepEqual(await said(), ['40 хв', 'До пʼятниці, 25 грудня'])
  for (const r of await p.locator('.tc-bar .heard button').evaluateAll(l => l.map(x => x.getBoundingClientRect().height))) assert.ok(r >= 44)
  await hit(p, btn(p, '40 хв', '.tc-bar')); await field.press('Enter')
  const c = await cardOf(p, 'Повісити ліхтарики, 40 хв')
  assert.deepEqual([c.due, c.estimateMin, !!c.when?.id], ['2026-12-25', null, true])
  assert.deepEqual(p.errors, []); await ctx.close()
})
