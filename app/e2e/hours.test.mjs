/** Скільки часу на справи: таблиця в налаштуваннях і «Чому стільки?» мають казати те саме, а вибране раніше не зникати. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, data, hit, launch, onDay, own, person, press, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const settings = async p => { await data(p, a => { a.bar(null); a.over({ k: 'settings' }) }); await p.locator('.hours').waitFor() }
const row = (p, day, what = 'час на справи') => p.getByLabel(`${day}, ${what}`)
const names = l => l.locator('option').allTextContents()
const shown = l => l.locator('option:checked').textContent()
const free = p => data(p, a => a.db.world().me.free)
const why = async p => { await data(p, a => { a.over(null); a.go('day'); a.bar({ k: 'why' }) }); await bar(p).getByText('метр').first().waitFor() }
const today = p => bar(p).locator('select').first()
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
    assert.deepEqual((await names(row(p, 'Пн', 'пари, робота'))).slice(1), list.slice(1))
  })

  await t.test('пів години вибираються, а список лишається той самий', async () => {
    const list = await names(row(p, 'Пн'))
    await row(p, 'Пн').selectOption({ label: '4 год 30 хв' })
    await row(p, 'Пн', 'пари, робота').selectOption({ label: '8 год 30 хв' })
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

/* ---------- людина не знає свого часу: рахує програма ---------- */

const ALL = [0, 1, 2, 3, 4, 5, 6], SAT = '2026-12-26T11:00:00+02:00', NEXT = '2026-12-22'
const auto = p => data(p, a => a.db.world().me.auto)
const counts = (p, outside = null) => data(p, (a, [auto, outside]) => { a.act([{ table: 'me', id: 'me', set: { auto, outside } }]); a.present() }, [ALL, outside])

test('налаштування: рахує програма, збережених годин не чіпає, а своє число головніше', { timeout: 60_000 }, async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p); await settings(p)
  await press(p, 'Рахує програма')
  assert.deepEqual([await shown(row(p, 'Пн')), await shown(row(p, 'Сб'))], ['≈ 4 год', '≈ 3 год'])
  assert.deepEqual([await auto(p), await free(p)], [ALL, [240, 240, 240, 240, 240, 0, 0]])
  // Неділя вільна від справ: решту днів далі рахує програма, а до «≈» можна вернутись.
  await row(p, 'Нд').selectOption({ label: 'вихідний' })
  assert.deepEqual(await auto(p), [0, 1, 2, 3, 4, 5])
  await row(p, 'Ср').selectOption({ label: '2 год' }); await row(p, 'Ср').selectOption('auto')
  assert.deepEqual(await auto(p), [0, 1, 2, 3, 4, 5])
  // Пари не є відповіддю про час на справи.
  await row(p, 'Вт', 'пари, робота').selectOption({ label: '5 год' })
  assert.deepEqual(await auto(p), [0, 1, 2, 3, 4, 5])
  await press(p, 'Кажу я')
  assert.deepEqual([await auto(p), await shown(row(p, 'Пн')), await shown(row(p, 'Сб'))], [null, '4 год', 'вихідний'])
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('день, про який нічого не відомо: одним дотиком часу більше, а ввечері зайве вертається у воду', { timeout: 60_000 }, async t => {
  const { page: p, ctx } = await person(b, 'phone', { at: Date.parse(SAT) })
  await visit(p, site.url); await own(p); await counts(p)

  await t.test('число названо приблизним, і видно, звідки воно', async () => {
    await why(p)
    assert.equal(await shown(today(p)), '≈ 3 год')
    await bar(p).getByText('На справи є близько 3 год').waitFor()
    await bar(p).getByText('Поки що це початкове число').waitFor()
    assert.equal(await bar(p).locator('select').count(), 1, 'про пари без пар не питаємо')
  })

  await t.test('не влазить: «Сьогодні часу більше» кладе справу', async () => {
    await data(p, a => { a.bar(null); const [id] = a.capture('Реферат 2 год'); a.putOn(id, { sure: true }) })
    await hit(p, bar(p).locator('.line-out')); await press(p, /^Сьогодні часу більше/)
    await card(p, 'Реферат').first().waitFor()
    assert.deepEqual(await onDay(p), ['Реферат'])
    assert.equal(await data(p, a => a.db.world().days[a.view.day].free), 240)
  })

  await t.test('сказане можна забрати, і після початку роботи теж сказати більше', async () => {
    await data(p, a => { const c = Object.values(a.db.world().cards)[0]; a.startCard(c.id) })
    await p.evaluate(() => jump(30 * 60_000)); await data(p, a => a.set({ small: true }))
    await why(p)
    await today(p).selectOption({ label: '6 год' })
    assert.equal(await limit(p), '4 год 10 хв')
    await today(p).selectOption('auto')
    assert.equal(await data(p, a => a.db.world().days[a.view.day].free), null)
    await data(p, a => { a.stopTimer(); a.bar(null) })
  })

  await t.test('пів дня пішло на інше: лишити те, що влізе', async () => {
    await p.evaluate(() => jump(9 * 3600_000)); await data(p, a => { a.dropSlip(); a.set({ bar: null, small: false }) })
    await p.reload(); await p.waitForSelector('.nudge')
    await p.getByText(/^До 22:00 лишилось близько/).waitFor()
    await press(p, 'Лишити, що влізе')
    assert.deepEqual(await onDay(p), [])
    assert.equal(await btn(p, 'Лишити, що влізе').count(), 0)
  })
  await saved(p)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('пари скасовано: їхні години самі переходять у час на справи', { timeout: 40_000 }, async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p); await counts(p, [360, 300, 0, 360, 240, 0, 0])
  await data(p, (a, d) => a.set({ day: d }), NEXT); await data(p, a => a.bar({ k: 'why' }))
  const busy = p.getByLabel('Скільки завтра забирають пари чи робота?')
  assert.deepEqual([await shown(today(p)), await shown(busy)], ['≈ 4 год', '5 год'])
  await busy.selectOption({ label: '2 год' })
  assert.equal(await shown(today(p)), '≈ 7 год')
  await bar(p).getByText('Пар чи роботи цього дня менше').waitFor()
  assert.deepEqual(await data(p, a => a.db.world().me.outside), [360, 300, 0, 360, 240, 0, 0], 'звичного тижня це не міняє')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('перше знайомство: «Не знаю» і «Щотижня інакше» є відповідями', { timeout: 40_000 }, async () => {
  for (const [rest, days] of [['Лише неділя', [0, 1, 2, 3, 4, 5]], ['Щотижня інакше', ALL]]) {
    const { page: p, ctx } = await person(b, 'small')
    await visit(p, site.url); await press(p, 'Почати')
    await press(p, 'Не знаю'); await p.getByText('Тоді порахує програма').waitFor(); await press(p, rest); await press(p, 'Далі'); await press(p, 'До аркуша')
    assert.deepEqual(await auto(p), days)
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})

test("п'ятничне понад метр повертає понеділок, і всі екрани кажуть саме про нього", { timeout: 40_000 }, async () => {
  for (const [lang, w] of [['uk', { take: 'Усе одно взяти', mon: 'у понеділок метр коротший на 40 хв', bar: 'У понеділок метр коротший на 40 хв', eve: /тож у понеділок він коротший/, why: 'У пʼятницю взято понад метр: мінус 40 хв' }], ['en', { take: 'Take it anyway', mon: 'the ruler is 40 min shorter on Monday', bar: 'The ruler is 40 min shorter on Monday', eve: /so it's shorter on Monday/, why: 'Friday went past the ruler: minus 40 min' }]]) {
    const { page: p, ctx } = await person(b, 'phone', { at: Date.parse('2026-12-25T09:00:00+02:00'), lang })
    await visit(p, site.url); await own(p); await data(p, a => a.act([{ table: 'me', id: 'me', set: { free: [345, 345, 345, 345, 345, 0, 0] } }]))
    await data(p, a => {
      const [x, y] = [a.capture('Креслення')[0], a.capture('Листи')[0]]
      for (const [id, m] of [[x, 200], [y, 80]]) a.edit(id, { estimateMin: m, timebox: true })
      a.putOn(x, { sure: true }); a.putOn(y, { sure: true }); a.bar({ ...a.ui.bar, open: true, more: true })
    })
    await bar(p).getByText(w.mon).waitFor();
    await press(p, new RegExp(w.take), '.tc-bar[data-open]')
    await bar(p).getByText(w.bar).waitFor();
    await data(p, a => { a.bar(null); { const d = a.draft('x'); a.did(d.id, { min: 280, rest: null }, d.changes) } a.bar(null); a.endDay() }); await p.getByText(w.eve).waitFor();
    await saved(p); await p.evaluate(() => jump(72 * 3600_000)); await p.reload(); await p.waitForSelector('#app'); await data(p, a => { a.over(null); a.go('day'); a.bar({ k: 'why' }) })
    await bar(p).getByText(w.why).waitFor();
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})
