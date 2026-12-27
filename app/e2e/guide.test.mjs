/** Кнопка «?», окремі розділи, новачок, клавіатура й вибір мови. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { DIST, cardOf, data, hit, launch, lesson, own, person, press, ready, saved, serve, settled, visit, world } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

test('«Покажи» робить кожен крок саме, «Вийти» повертає на місце, оновлення сторінки нічого не лишає', async () => {
  const { page: p, ctx } = await person(b, 'phone')
  await visit(p, site.url); await own(p)
  await data(p, a => { a.capture('Перша 20 хв'); a.capture('Друга 30 хв'); a.putOn(Object.keys(a.db.world().cards)[0], { sure: true }); a.go('sea') })
  await saved(p); await p.reload(); await ready(p) // звичайне відкриття позначає день, тож хай це станеться до навчання
  await data(p, a => a.act([{ table: 'me', id: 'me', set: { free: [300, 300, 300, 300, 300, 0, 0] } }], 'Година більше')); await data(p, a => a.go('sea')); await saved(p)
  const before = await world(p)
  await p.keyboard.press('?')
  await press(p, 'Пробне плавання, три хвилини', 'dialog')
  let was = ''
  for (let i = 0; i < 45; i++) { const s = await settled(p, was); if (s === 'end') break; was = s.key; await hit(p, '.coach .act') }
  assert.equal(await lesson(p), null)
  assert.equal(await world(p), before)
  assert.equal(await data(p, a => a.ui.place), 'sea', 'там само, де було')
  // «Повернути» досі знає, що було до навчання.
  await data(p, a => a.undoLast())
  assert.equal(await data(p, a => a.db.world().me.free[0]), 240)
  await saved(p)
  const now = await world(p)
  // Один розділ, вихід посеред нього.
  await press(p, 'Як користуватись'); await hit(p, '[data-sec=start]'); await press(p, 'Спробувати: Коли не влазить', 'dialog')
  was = (await settled(p, '')).key; await hit(p, '.coach .act'); await settled(p, was)
  await press(p, 'Вийти', '.coach')
  await p.locator('dialog.guide').waitFor()
  assert.equal(await p.locator('.topics li[data-been]').count(), 7)
  assert.equal(await world(p), now)
  await press(p, 'Закрити', 'dialog'); await p.locator('dialog').waitFor({ state: 'detached' })
  // Вкладку закрили посеред уроку.
  await data(p, a => a.learn(3)); await settled(p, ''); await hit(p, '.coach .act'); await p.waitForTimeout(100)
  await p.reload(); await ready(p)
  assert.equal(await lesson(p), null)
  assert.equal(await world(p), now)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('новачок: плавання зі знайомства веде назад у знайомство, підказка кличе один раз', async () => {
  const { page: p, ctx } = await person(b, 'phone')
  await visit(p, site.url)
  await press(p, 'Пробне плавання', '.start')
  await settled(p, ''); await press(p, 'Вийти', '.coach')
  await p.locator('.start').waitFor()
  await press(p, 'Почати'); await press(p, 'Далі'); await press(p, 'До аркуша')
  await press(p, 'Спробувати', '.slip')
  await settled(p, ''); await press(p, 'Вийти', '.coach')
  await p.locator('.coach').waitFor({ state: 'detached' })
  assert.equal(Object.keys(JSON.parse(await world(p)).cards).length, 0)
  assert.equal(await p.locator('.start').count(), 0)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('клавіатура: увесь розділ без миші', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p); await data(p, a => a.capture('Моя справа 20 хв'))
  await p.locator('body').press('?'); await p.locator('dialog.guide').waitFor(); await hit(p, '[data-sec=start]')
  await p.getByRole('button', { name: 'Спробувати: Робити й закривати' }).focus(); await p.keyboard.press('Enter')
  let was = ''
  for (let i = 0; i < 9; i++) {
    const s = await settled(p, was); if (s === 'end') break
    was = s.key; await p.waitForTimeout(60); await p.keyboard.press('Enter'); await p.waitForTimeout(60)
    if (i > 7) assert.fail(`не дійшли, крок ${s.at}, фокус ${await p.evaluate(() => document.activeElement.outerHTML.slice(0, 120))}`)
  }
  await p.locator('dialog.guide').waitFor()
  assert.equal(await p.locator('.topics li[data-been]').count(), 1)
  await ctx.close()
})

test('«Назад» з клавіатури: фокус лишається на ньому, а не стрибає на дію, яка знов повела б уперед', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p); await data(p, a => a.learn(1))
  const focused = () => p.evaluate(() => document.activeElement.textContent)
  let was = (await settled(p, '')).key
  for (let i = 0; i < 3; i++) { await hit(p, '.coach .act'); was = (await settled(p, was)).key }
  assert.equal(await lesson(p), '1:3')
  await p.locator('.coach .back').focus()
  await p.keyboard.press('Enter'); was = (await settled(p, was)).key
  assert.equal(await lesson(p), '1:2'); assert.equal(await focused(), 'Назад')
  await p.keyboard.press('Enter'); was = (await settled(p, was)).key
  assert.equal(await lesson(p), '1:1'); assert.equal(await focused(), 'Назад')
  // На першому кроці кнопки вже немає, тож клавіатуру знов підхоплює підсвічене місце.
  await p.keyboard.press('Enter'); await settled(p, was); await p.waitForTimeout(100)
  assert.equal(await lesson(p), '1:0'); assert.equal(await p.evaluate(() => document.activeElement.closest('li.tc-card')?.dataset.id), 'l:tent')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('мова: перемикається в налаштуваннях, тримається після перезапуску й без мережі, даних не міняє', async () => {
  const { page: p, ctx } = await person(b, 'phone', { lang: null })
  await visit(p, site.url); await own(p)
  await p.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 50)) })
  await data(p, a => { a.capture('Подзвонити мамі 15 хв завтра') }); await saved(p)
  const before = await world(p)
  await press(p, 'Налаштування'); await press(p, 'English', 'dialog')
  await p.getByRole('heading', { name: 'Settings' }).waitFor()
  assert.equal(await p.title(), 'Driftwood'); assert.equal(await p.evaluate(() => document.documentElement.lang), 'en')
  assert.equal(await p.getAttribute('link[rel=manifest]', 'href'), './manifest.en.webmanifest')
  assert.equal(await world(p), before)
  await ctx.setOffline(true); await p.reload(); await ready(p)
  await press(p, 'To the water'); await p.getByText('Подзвонити мамі').first().waitFor() // своє лишається своїм
  await p.getByLabel('New thought').fill('Call the bank 20 min by Friday'); await p.keyboard.press('Enter')
  const c = await cardOf(p, 'Call the bank'); assert.equal(c.estimateMin, 20); assert.equal(c.due, '2026-12-25')
  await press(p, 'To the sheet'); await press(p, 'Settings'); await press(p, 'Українська', 'dialog')
  await p.getByRole('heading', { name: 'Налаштування' }).waitFor()
  assert.equal(await p.title(), 'Плавник')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('перша мова: з налаштувань браузера, а хто вже має справи, тому лишається українська', async () => {
  const en = await person(b, 'phone', { lang: null, ctx: { locale: 'en-US' } })
  await visit(en.page, site.url)
  await press(en.page, 'Start', '.start').catch(() => assert.fail('англійський браузер має вітати англійською'))
  await en.page.evaluate(() => { plavnyk.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }]); plavnyk.over(null); plavnyk.capture('Стара справа') }); await saved(en.page)
  await en.page.evaluate(() => localStorage.removeItem('plavnyk:lang')); await en.page.reload(); await ready(en.page)
  assert.equal(await en.page.evaluate(() => document.documentElement.lang), 'uk')
  await en.ctx.close()
  const m = JSON.parse(readFileSync(join(DIST, 'manifest.en.webmanifest'), 'utf8')), uk = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'))
  assert.equal(m.lang, 'en'); assert.equal(m.id ?? m.start_url, uk.id ?? uk.start_url, 'та сама встановлена програма'); assert.doesNotMatch(JSON.stringify(m), /[А-я]/)
})
