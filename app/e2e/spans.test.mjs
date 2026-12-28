/** Справи не на один день: частка на сьогодні, пропущений день, «не до кінця», ритми, поїздка, прання, що крутиться саме. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, card, cardOf, data, hit, launch, onDay, own, person, press, ready, saved, serve, titles, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const write = async (p, text) => { await p.getByLabel('Нова думка').fill(text); await p.keyboard.press('Enter') }
/** Минають дні, і програму відкривають знов. */
const days = async (p, n) => { await saved(p); await p.evaluate(ms => globalThis.jump(ms), n * 24 * 3600_000); await p.reload(); await ready(p); await data(p, a => { a.over(null); a.present() }) }
const jump = (p, min) => p.evaluate(ms => globalThis.jump(ms), min * 60_000)
const says = (p, text) => bar(p).getByText(text).first().waitFor()
/** Сьогоднішній шматок справи, а з екрана: чи не вийшов день за метр. */
const today = async (p, id) => {
  await data(p, a => a.go('day'))
  return { min: await data(p, (a, id) => a.view.world.placements[`${id}@${a.view.day}`]?.portionMin ?? null, id), over: /s-over/.test(await p.locator('.sheet .left').getAttribute('class')) }
}
const spent = (p, id) => data(p, (a, id) => Math.round(a.view.spent.get(id) ?? 0), id)
const open = async (p, title) => { await data(p, a => a.bar(null)); await hit(p, card(p, title)); await bar(p).waitFor() }

test('підготовка до тесту: сьогодні лише частка, пропущені дні не подвоюють наступного, межа дня та сама', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Підготовка до тесту 8 год до 28 грудня потроху')
  const { id, pace, estimateMin, due } = await cardOf(p, 'Підготовка до тесту')
  assert.deepEqual([pace, estimateMin, due], [{ min: null, days: null }, 480, '2026-12-28'])
  await press(p, 'Покласти') // аркуш сам пропонує сьогоднішню частку, а не всі вісім годин
  const first = await today(p, id)
  assert.ok(first.min >= 60 && first.min < 200, `частка ${first.min}`); assert.equal(first.over, false)

  // Попрацювали й сказали «досить»: частку закрито, справа триває, і видно, як решта лягає на дні.
  await open(p, 'Підготовка до тесту'); await press(p, 'Почати', '.tc-bar'); await jump(p, first.min)
  await press(p, 'Решту потім', '.focus')
  await says(p, 'на сьогодні все'); assert.ok(await bar(p).locator('.spread').count())
  assert.equal((await cardOf(p, 'Підготовка до тесту')).state, 'open')
  assert.ok(Math.abs(await spent(p, id) - first.min) <= 2)

  // Вівторок і середу пропустили. Частка трохи більша, але день лишається в межі, і докорів немає.
  await days(p, 3)
  await press(p, 'Покласти')
  const later = await today(p, id)
  assert.ok(later.min > 0 && later.min < first.min * 2, `після пропуску ${later.min}, була ${first.min}`); assert.equal(later.over, false)
  assert.doesNotMatch(await p.locator('#app').innerText(), /прострочен|борг|пропустил/i)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('велика справа не влазить: «Потроху» перше, а замало на день видно одразу й виправляється дотиком', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Курсова 8 год до 30 грудня'); await data(p, a => a.go('sea'))
  await hit(p, card(p, 'Курсова')); await press(p, /^На сьогодні/, '.tc-bar'); await hit(p, p.locator('.line-out'))
  assert.match(await bar(p).locator('.act').first().innerText(), /^Потроху/)
  await press(p, /^Потроху/, '.tc-bar')
  await says(p, '«Курсова» потроху')
  const { id } = await cardOf(p, 'Курсова'), put = await today(p, id)
  assert.ok(put.min > 0 && !put.over)
  await data(p, (a, id) => a.pace(id), id); await press(p, '30 хв', '.tc-bar')
  assert.equal((await cardOf(p, 'Курсова')).pace.min, 30)
  assert.match(await bar(p).locator('.warn').innerText(), /не вистачить/) // видно зараз, а не напередодні
  await press(p, 'Порівну', '.tc-bar')
  assert.equal(await bar(p).locator('.warn').count(), 0)
  await press(p, 'Знову цілою', '.tc-bar'); assert.equal((await cardOf(p, 'Курсова')).pace, null)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('не за планом, без таймера: день записано, залишок менший, а завтра справа вже на аркуші без докорів', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p)
  await write(p, 'Звіт 2 год'); const { id } = await cardOf(p, 'Звіт')
  await data(p, (a, id) => { a.putOn(id, { sure: true }); a.bar(null) }, id)
  await open(p, 'Звіт'); await press(p, 'Не за планом', '.tc-bar'); await press(p, /^Решту на завтра/, '.tc-bar')
  await says(p, 'Звіт: на сьогодні все')
  const now = await cardOf(p, 'Звіт'), done = await spent(p, id)
  assert.equal(now.state, 'open'); assert.ok(done >= 45 && done <= 110, `${done} хв із приблизно двох годин`)
  assert.ok(Math.abs(now.left.min - done) <= 10, 'половина означає ще стільки ж')
  assert.equal((await today(p, id)).min, done, 'день важить стільки, скільки зроблено')
  await days(p, 1)
  await open(p, 'Звіт'); assert.match(await bar(p).innerText(), /зроблено .* ще приблизно/i)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('ритми: у свій день справа приходить сама, пропущена не множиться, «тричі на тиждень» рахує', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Винести сміття 15 хв щовівторка й щопʼятниці'); await write(p, 'Басейн 1 год тричі на тиждень')
  const bins = await cardOf(p, 'Винести сміття')
  assert.deepEqual([bins.state, bins.until, bins.repeat.days], ['sleeping', '2026-12-22', [1, 4]])
  assert.equal((await cardOf(p, 'Басейн')).repeat.times, 3)
  await days(p, 8) // повз два рази, знов вівторок
  const now = await data(p, a => Object.values(a.view.world.cards).filter(c => c.title === 'Винести сміття').map(c => [c.due, c.state === 'open' || c.until <= a.view.day]))
  assert.deepEqual(now, [['2026-12-29', true]], 'одна справа, а не три')
  assert.doesNotMatch(await p.locator('#app').innerText(), /прострочен/i)
  const swim = (await cardOf(p, 'Басейн')).id
  await data(p, (a, id) => { a.finishCard(id, { min: 55 }); a.bar(null) }, swim)
  const next = await data(p, a => Object.values(a.view.world.cards).find(c => c.title === 'Басейн' && c.state !== 'done'))
  assert.ok(next.until > '2026-12-29' && next.until <= '2027-01-01', next.until)
  // У картці ритм міняється дотиком.
  await data(p, (a, id) => a.over({ k: 'card', id }), next.id)
  await press(p, /^Повторення/, 'dialog'); await press(p, 'У дні тижня'); assert.ok((await data(p, (a, id) => a.card(id).repeat, next.id)).days?.length)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('поїздка на кілька днів звільняє свої дні й каже про строки, що опинились посередині', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Здати книжки 30 хв до 24 грудня'); await write(p, 'Помити вікна 40 хв у середу')
  await write(p, 'Карпати з 23 до 26 грудня')
  await p.getByText('1 справа з цих днів знов у воді').first().waitFor()
  await says(p, 'Здати книжки')
  assert.equal(await data(p, a => a.view.world.placements[Object.keys(a.view.world.placements).find(k => k.endsWith('@2026-12-23') && a.view.world.cards[k.split('@')[0]].title === 'Помити вікна')].offAt !== null), true)
  await data(p, a => a.bar(null)); await days(p, 3)
  assert.match(await p.locator('.sheet').innerText(), /поза справами/i)
  assert.deepEqual(await titles(p, 'day'), ['Карпати'])
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('прання крутиться саме: таймер стає, програма кличе, коли пора', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Прання 30 хв'); const { id } = await cardOf(p, 'Прання')
  await data(p, (a, id) => a.startCard(id), id); await jump(p, 5)
  await press(p, /^Далі йде саме/, '.focus'); await press(p, '30 хв', '.tc-bar')
  const now = await cardOf(p, 'Прання')
  assert.deepEqual([now.state, now.bell], ['open', { day: '2026-12-21', min: 575 }])
  assert.equal(await data(p, a => Object.values(a.view.world.sessions).filter(s => s.end === null).length), 0)
  assert.ok((await onDay(p)).includes('Прання'), 'справа лишилась на аркуші')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})
