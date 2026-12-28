/** Сповіщення: година події, рядок у програмі, дозвіл, вікно позаду, service worker, файл без сервера. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import test, { after, before } from 'node:test'
import { FILE, bar, btn, card, cardOf, data, hit, launch, own, person, press, ready, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch({ full: true }), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const MIN = 60_000, MON = '2026-12-21', TUE = '2026-12-22'
const write = async (p, text) => { await p.getByLabel('Нова думка').fill(text); await p.keyboard.press('Enter') }
/** Минає час: годинник стрибає, програма прокидається так, як після сну пристрою. */
const later = (p, min) => p.evaluate(ms => { globalThis.jump(ms); document.dispatchEvent(new Event('visibilitychange')) }, min * MIN)
/** Програма позаду іншого вікна. */
const hide = (p, on) => p.evaluate(v => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') })
  document.dispatchEvent(new Event('visibilitychange'))
}, on)
const shown = p => p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => ({ title: n.title, body: n.body, tag: n.tag })))
const seesOne = async (p, n = 1) => { for (let i = 0; i < 200; i++) { const l = await shown(p); if (l.length >= n) return l; await new Promise(r => setTimeout(r, 50)) } return shown(p) }
const settings = async p => { await data(p, a => a.over({ k: 'settings' })); await p.getByRole('heading', { name: 'Сповіщення' }).scrollIntoViewIfNeeded() }
const allowed = { permissions: ['notifications'] }

test('година в рядку стає подією, а за чверть години рядок нагадує; відповіді діють', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Стоматолог о 14:00 40 хв')
  const c = await cardOf(p, 'Стоматолог')
  assert.deepEqual([c.at, c.estimateMin], [{ day: MON, min: 840, roadMin: 0 }, 40])
  assert.ok(await card(p, 'Стоматолог').getByText('14:00').count(), 'годину видно на картці')
  await later(p, 4 * 60) // 13:00
  assert.equal(await bar(p).getByText('Стоматолог, о 14:00').count(), 0, 'рано')
  await later(p, 46)
  await bar(p).getByText('Стоматолог, о 14:00').waitFor()
  await press(p, 'Ще раз за 10 хв', '.tc-bar')
  assert.deepEqual((await cardOf(p, 'Стоматолог')).bell, { day: MON, min: 836 })
  await later(p, 11)
  await bar(p).getByText('Стоматолог').first().waitFor()
  await press(p, 'Зрозуміло', '.tc-bar')
  assert.equal((await cardOf(p, 'Стоматолог')).bell, null, 'відповіли на одному пристрої, на інших теж тихо')
  await later(p, 1)
  assert.equal(await p.locator('.tc-bar[data-open]').getByText('Стоматолог').count(), 0, 'двічі не дзвонить')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('у картці: подія, дорога, коли нагадати, власна година й файл для календаря', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p)
  await write(p, 'Лікар 30 хв')
  const id = (await cardOf(p, 'Лікар')).id
  await data(p, (a, id) => a.over({ k: 'card', id }), id)
  const row = name => hit(p, p.locator('dialog .prop-b').filter({ hasText: name }))
  await row(/^Подія/); await p.getByLabel('Подія, день').fill(TUE); await p.getByLabel('Подія, година').fill('10:30')
  await hit(p, p.getByRole('group', { name: 'Дорога туди' }).getByRole('button', { name: '30 хв' }))
  const lead = p.getByRole('group', { name: 'Коли нагадати про подію' })
  await hit(p, lead.getByRole('button', { name: 'За годину', exact: true }).or(lead.getByRole('button', { name: 'За 1 год', exact: true })))
  await hit(p, lead.getByRole('button', { name: 'За 1 день' }))
  await row(/^Нагадування/); await p.getByLabel('Нагадування, день').fill(MON); await p.getByLabel('Нагадування, година').fill('20:15')
  const c = await cardOf(p, 'Лікар')
  assert.deepEqual([c.at, c.remind, c.bell], [{ day: TUE, min: 630, roadMin: 30 }, [60, 1440], { day: MON, min: 1215 }])
  assert.ok(await data(p, (a, id) => (a.view.byCard.get(id) ?? []).some(x => x.day === '2026-12-22' && x.offAt === null), id), 'подія вже стоїть у своєму дні')
  const [file] = await Promise.all([p.waitForEvent('download'), hit(p, btn(p, /Додати в календар/))])
  const ics = readFileSync(await file.path(), 'utf8')
  assert.match(file.suggestedFilename(), /\.ics$/)
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/); assert.match(ics, /DTSTART:20261222T083000Z\r/); assert.match(ics, /BEGIN:VALARM/)
  await row(/^Подія/); await hit(p, lead.getByRole('button', { name: 'Не нагадувати' }))
  assert.deepEqual((await cardOf(p, 'Лікар')).remind, [])
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('«За 1 день» додається до звичного нагадування, а хвилини його замінюють', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Огляд завтра о 14:00')
  const id = (await cardOf(p, 'Огляд')).id
  await data(p, (a, id) => a.over({ k: 'card', id }), id)
  const lead = p.getByRole('group', { name: 'Коли нагадати про подію' }), chip = name => lead.getByRole('button', { name, exact: true })
  const on = () => lead.getByRole('button', { pressed: true }).allInnerTexts(), remind = async () => (await cardOf(p, 'Огляд')).remind
  assert.deepEqual(await on(), ['Як завжди, за 15 хв'])
  await hit(p, chip('За 1 день'))
  assert.deepEqual([await on(), await remind()], [['Як завжди, за 15 хв', 'За 1 день'], [1440]])
  await hit(p, chip('За 1 год'))
  assert.deepEqual([await on(), await remind()], [['За 1 год', 'За 1 день'], [60, 1440]])
  await hit(p, chip('Як завжди, за 15 хв'))
  assert.deepEqual(await remind(), [1440], 'повернути звичне можна, не втративши «за день»')
  await hit(p, chip('За 1 день'))
  assert.deepEqual([await on(), await remind()], [['Як завжди, за 15 хв'], null])
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('строк завтра: рядок нагадує о дев’ятій, хоч програму вже відкрили; сьогоднішнього не повторює', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Заява до середи'); await write(p, 'Лист до завтра')
  await data(p, a => { a.bar(null); globalThis.jump(23 * 3600_000); a.here = false; a.tick(); a.present(); a.over(null); a.bar(null) }) // вівторок, восьма
  await later(p, 1)
  assert.equal(await bar(p).getByText('Строк завтра: Заява').count(), 0, 'рано')
  await later(p, 60)
  await bar(p).getByText('Строк завтра: Заява').waitFor()
  assert.equal(await bar(p).getByText('Лист').count(), 0)
  await press(p, 'Зрозуміло', '.tc-bar')
  await later(p, 5); await p.waitForTimeout(600)
  assert.equal(await p.locator('.tc-bar[data-open]').getByText('Заява').count(), 0, 'двічі не каже')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('налаштування: дозвіл лише з дотику, приклад без назв, вибір лишається', async () => {
  const { page: p, ctx } = await person(b, 'desk', { ctx: allowed })
  await visit(p, site.url); await own(p)
  await p.evaluate(() => { const real = Notification.requestPermission.bind(Notification); window.asked = 0; Notification.requestPermission = () => { window.asked++; return real() } })
  await settings(p)
  const part = p.locator('section, .part').filter({ has: p.getByRole('heading', { name: 'Сповіщення' }) }).last()
  assert.match(await part.innerText(), /На цьому пристрої вимкнено/)
  assert.equal(await p.evaluate(() => window.asked), 0, 'програма не питає дозволу сама')
  const bubble = p.locator('.bubble'), before = await bubble.innerText()
  await p.getByLabel(/Показувати назви справ/).uncheck()
  assert.notEqual(await bubble.innerText(), before)
  await press(p, 'Увімкнути на цьому пристрої')
  await p.getByText('Увімкнено, поки програма відкрита у вікні позаду').waitFor()
  assert.equal(await p.evaluate(() => window.asked), 1)
  await press(p, 'Надіслати пробне')
  assert.equal((await seesOne(p)).length, 1)
  await p.getByLabel(/^Строки/).uncheck()
  await hit(p, p.getByRole('group', { name: /Скільки разів на день/ }).getByRole('button', { name: '1', exact: true }))
  await p.getByLabel('О котрій зранку').fill('08:30')
  await saved(p); await p.reload(); await ready(p)
  assert.deepEqual(await data(p, a => a.view.world.me.notices), { due: false, perDay: 1, morningMin: 510 })
  await settings(p)
  assert.equal(await p.getByLabel(/Показувати назви справ/).isChecked(), false)
  await press(p, 'Вимкнути тут')
  await p.getByText('На цьому пристрої вимкнено').waitFor()
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('пробне, поки програма ще не встигла вкластись на пристрій: дочекається, а не загубиться', async () => {
  const { page: p, ctx } = await person(b, 'desk', { ctx: allowed })
  // Повільний пристрій: перше відкриття, і service worker ще навіть не записано.
  await p.addInitScript(() => { const real = navigator.serviceWorker.register.bind(navigator.serviceWorker); navigator.serviceWorker.register = async (...a) => { await new Promise(r => setTimeout(r, 3000)); return real(...a) } })
  await visit(p, site.url); await own(p); await settings(p)
  await press(p, 'Увімкнути на цьому пристрої')
  await press(p, 'Надіслати пробне')
  assert.equal(await p.evaluate(async () => (await navigator.serviceWorker.getRegistration()) ?? null), null, 'ще не записано')
  assert.equal((await seesOne(p)).length, 1)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('вікно позаду: система показує подію один раз, без назви, якщо так вибрано; дотик відкриває відповіді', async () => {
  const { page: p, ctx } = await person(b, 'desk', { ctx: allowed })
  await visit(p, site.url); await own(p)
  await write(p, 'Аналізи о 10:00 20 хв'); await write(p, 'Щоденник 20 хв')
  await p.evaluate(() => navigator.serviceWorker.ready)
  await data(p, a => a.over({ k: 'settings' }))
  await press(p, 'Увімкнути на цьому пристрої'); await p.getByText('Увімкнено, поки програма відкрита').waitFor()
  await p.getByLabel(/Показувати назви справ/).uncheck()
  await hide(p, true)
  await later(p, 46)
  const [n, ...more] = await seesOne(p)
  assert.deepEqual(more, [])
  assert.match(n.title, /10:00/); assert.doesNotMatch(n.title + n.body, /Аналізи|Щоденник/)
  await later(p, 1)
  assert.equal((await shown(p)).length, 1, 'двічі не дзвонить')
  await hide(p, false)
  await p.evaluate(id => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { remind: id } })), n.tag)
  await bar(p).getByText('Аналізи, о 10:00').waitFor()
  await p.waitForFunction(async () => (await (await navigator.serviceWorker.ready).getNotifications()).length === 0)
  await ctx.close()
})

test('вікно, лишене на ніч відкритим, не вважається людиною: ранковий список прийде, а після дотику вже ні', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p)
  await write(p, 'Аналізи завтра о 12:00')
  const seen = () => data(p, a => !!a.view.world.days[a.view.day]?.seen)
  assert.ok(await seen(), 'сьогодні людина тут')
  await data(p, a => { globalThis.jump(24 * 3600_000); a.here = false; a.tick() })
  assert.equal(await seen(), false)
  assert.ok(await data(p, a => (a.view.byDay.get(a.view.day) ?? []).length), 'подія дня все одно лежить на аркуші')
  await p.keyboard.press('Tab')
  assert.ok(await seen())
  await ctx.close()
})

test('service worker показує надіслане сервером і мовчить, коли людина вже дивиться на нагадування', async () => {
  const { page: p, ctx } = await person(b, 'desk', { ctx: allowed })
  await visit(p, site.url); await own(p)
  await write(p, 'Потяг о 09:30')
  await p.evaluate(async () => { await navigator.serviceWorker.ready; while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 30)) })
  const cdp = await ctx.newCDPSession(p)
  const reg = new Promise(ok => cdp.on('ServiceWorker.workerRegistrationUpdated', e => e.registrations[0] && ok(e.registrations[0].registrationId)))
  await cdp.send('ServiceWorker.enable')
  const id = `event:${(await cardOf(p, 'Потяг')).id}:${MON}T0930:15`, registrationId = await reg
  const push = tag => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(site.url).origin, registrationId, data: JSON.stringify({ web_push: 8030, id: tag, notification: { title: 'Потяг, о 09:30', body: 'За 15 хв', tag, navigate: `${site.url}#remind=${encodeURIComponent(tag)}` } }) })
  await push(id)
  const [n] = await seesOne(p)
  assert.deepEqual(n, { title: 'Потяг, о 09:30', body: 'За 15 хв', tag: id })
  await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach(x => x.close()))
  await p.bringToFront()
  await later(p, 16)
  await bar(p).getByText('Потяг, о 09:30').waitFor()
  if (await p.evaluate(() => document.hasFocus())) {
    await push(id); await p.waitForTimeout(900)
    assert.deepEqual(await shown(p), [], 'нагадування вже на екрані')
  }
  await ctx.close()
})

test('дотик до сповіщення відкриває закриту програму просто на нагадуванні', async () => {
  let { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Зустріч о 15:00')
  const id = (await cardOf(p, 'Зустріч')).id
  await saved(p); await p.close()
  p = await ctx.newPage(); p.mode = 'phone'; p.errors = []; p.on('pageerror', e => p.errors.push(e.message))
  await visit(p, site.url, `#remind=${encodeURIComponent(`event:${id}:${MON}T1500:15`)}`)
  await bar(p).getByText('Зустріч, о 15:00').waitFor()
  assert.equal(await p.evaluate(() => location.hash), '')
  await press(p, 'Почати', '.tc-bar')
  assert.equal(await data(p, a => a.view.world.cards[Object.values(a.view.world.sessions)[0].cardId].title), 'Зустріч')
  // Застаріла чи чужа адреса нічого не ламає.
  await visit(p, site.url, '#remind=%5Bevent:нема:2026-01-01T1000:15')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('файл без сервера: чесно каже, що сповіщень системи немає, а рядок у програмі нагадує', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await p.goto(`${pathToFileURL(FILE).href}?dev`); await ready(p); await own(p)
  await write(p, 'Дзвінок о 09:20 10 хв')
  await settings(p)
  await p.getByText('У цьому файлі сповіщень системи немає').waitFor()
  assert.equal(await btn(p, 'Увімкнути на цьому пристрої').count(), 0)
  await data(p, a => a.over(null))
  await later(p, 6)
  await bar(p).getByText('Дзвінок, о 09:20').waitFor()
  assert.deepEqual(p.errors, [])
  await ctx.close()
})
