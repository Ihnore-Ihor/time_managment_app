/** Ланцюжки: наступна справа відкривається сама, щойно зроблено попередню, і зачиняється, коли «зроблено» повернули. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, cardOf, data, hit, launch, own, person, press, saved, serve, slot, visit, ready } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const inBar = (p, name) => press(p, name, '.tc-bar')
const write = async (p, text) => { await p.locator('.tc-bar input').fill(text); await p.keyboard.press('Enter') }
const start = async (mode, titles, opts) => {
  const { page: p, ctx } = await person(b, mode, opts)
  await visit(p, site.url); await own(p)
  await data(p, (a, l) => { for (const x of l) a.capture(x); a.bar(null); a.go('sea') }, titles)
  return { p, ctx }
}
const tie = async p => { await slot(p, 'steps'); await press(p, /^Звʼязати/, 'dialog') }
const links = async (p, title) => { await hit(p, card(p, title)); await tie(p) }
/** Лежить серед тих, хто чекає, а не на поверхні. */
const shut = async (p, title) => {
  await data(p, a => { a.bar(null); a.go('sea') }); await card(p, title).first().waitFor()
  return p.locator('.water-in').evaluate((el, title) => { let z = ''; for (const x of el.querySelectorAll('h2, h3, .fold-top b, .tc-title')) { if (!x.matches('.tc-title')) z = x.textContent; else if (x.textContent === title) return z === 'Чекають свого дня' } return null }, title)
}
/** Усе в смузі не менше за палець і не ширше за екран. */
const fits = async (p, where) => {
  const bad = await p.locator('.tc-bar[data-open]').evaluate(el => [...el.querySelectorAll('button, select, input')].map(x => [x.getAttribute('aria-label') ?? x.textContent, x.getBoundingClientRect()]).filter(([, r]) => r.width && (r.height < 43.5 || r.width < 43.5 || r.left < 0 || r.right > innerWidth + .5)).map(([n, r]) => `${n} ${Math.round(r.width)}×${Math.round(r.height)}`))
  assert.deepEqual(bad, [], where)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where}: сторінка не їде вбік`)
}

test('ланцюжок рядок за рядком: зробили першу, і наступна вже на поверхні; «Повернути» зачиняє її знов', async () => {
  const { p, ctx } = await start('phone', ['Пофарбувати паркан'])
  // Хто ланцюжків не робить, той бачить лише один рядок усередині «Кроків».
  await hit(p, card(p, 'Пофарбувати паркан'))
  assert.equal(await p.locator('.ties-line').count() + await btn(p, 'Звʼязати', '.tc-bar').count(), 0)
  await tie(p); await fits(p, 'порожні звʼязки')
  await inBar(p, 'Додати справу після цієї'); await write(p, 'Повісити ліхтарики'); await bar(p).getByText('Що далі після «Повісити ліхтарики»?').waitFor()
  await write(p, 'Запросити сусідів'); await bar(p).getByText('Що далі після «Запросити сусідів»?').waitFor(); await inBar(p, 'Готово')
  assert.deepEqual([await shut(p, 'Пофарбувати паркан'), await shut(p, 'Повісити ліхтарики'), await shut(p, 'Запросити сусідів')], [false, true, true])

  // Ще одна справа перед першою, і вся черга зсувається за нею.
  await hit(p, card(p, 'Пофарбувати паркан')); await hit(p, p.locator('.ties-line')); await inBar(p, 'Додати справу перед цією'); await write(p, 'Купити фарбу')
  await fits(p, 'повні звʼязки')
  await inBar(p, 'Гаразд')
  assert.equal(await shut(p, 'Пофарбувати паркан'), true)

  const id = (await cardOf(p, 'Купити фарбу')).id
  await data(p, (a, id) => { a.putOn(id, { sure: true }); a.bar(null); a.go('day'); a.finishCard(id) }, id)
  await bar(p).getByText('Тепер можна:').waitFor()
  await press(p, 'Повернути')
  assert.deepEqual([(await cardOf(p, 'Купити фарбу')).state, await shut(p, 'Пофарбувати паркан')], ['open', true])

  await data(p, (a, id) => { a.bar(null); a.finishCard(id) }, id); await bar(p).getByText('Тепер можна:').waitFor()
  await hit(p, bar(p).getByRole('button', { name: /^Пофарбувати паркан/ })); await inBar(p, '30 хв')
  await p.waitForFunction(() => { const v = window.plavnyk.view; return (v.byDay.get(v.day) ?? []).some(x => x.offAt === null && v.world.cards[x.cardId].title === 'Пофарбувати паркан') }) // одним дотиком на сьогодні
  await saved(p); await p.reload(); await ready(p)
  assert.equal(await shut(p, 'Повісити ліхтарики'), true, 'ланцюжок пережив перезапуск')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('дві справи перед однією, пауза після них, і розвʼязати можна хрестиком', async () => {
  const { p, ctx } = await start('desk', ['Заґрунтувати стіну', 'Купити валик', 'Клеїти шпалери'])
  await links(p, 'Клеїти шпалери')
  for (const x of ['Заґрунтувати стіну', 'Купити валик']) { await inBar(p, 'Додати справу перед цією'); await hit(p, bar(p).locator('.sug').getByRole('button', { name: x })) }
  await p.getByLabel('Коли відкриється після попередньої').selectOption({ value: '1' })
  const wait = await cardOf(p, 'Клеїти шпалери')
  assert.deepEqual([[wait.when.id, ...wait.when.also].length, wait.when.gap], [2, 1])
  await inBar(p, 'Гаразд')
  const done = title => data(p, (a, t) => { a.bar(null); a.finishCard(Object.values(a.view.world.cards).find(c => c.title === t).id) }, title)
  await done('Купити валик'); await bar(p).getByText('«Клеїти шпалери» ще чекає на «Заґрунтувати стіну».').waitFor()
  await done('Заґрунтувати стіну'); await bar(p).getByText('«Клеїти шпалери» відкриється завтра.').waitFor()
  assert.equal(await shut(p, 'Клеїти шпалери'), true)
  await saved(p); await p.evaluate(() => globalThis.jump(24 * 3600_000)); await p.reload(); await ready(p); await data(p, a => a.present())
  assert.equal(await shut(p, 'Клеїти шпалери'), false, 'пауза минула')

  await links(p, 'Клеїти шпалери')
  await inBar(p, 'Розвʼязати з «Купити валик»'); await inBar(p, 'Розвʼязати з «Заґрунтувати стіну»')
  assert.equal((await cardOf(p, 'Клеїти шпалери')).when, null)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('an event moves, and so does the deadline of what has to be ready for it; keyboard only, 320 px', async () => {
  const { p, ctx } = await start('small', ['Concert in the park', 'Rent the speakers'], { lang: 'en' })
  const party = (await cardOf(p, 'Concert in the park')).id
  await data(p, (a, id) => { a.setEvent(id, { day: '2027-01-14', min: 1140, roadMin: 0 }); a.bar({ k: 'links', id: Object.values(a.view.world.cards).find(c => c.title === 'Rent the speakers').id }) }, party)
  await btn(p, "Count the deadline from an event's date", '.tc-bar').focus(); await p.keyboard.press('Enter')
  await p.keyboard.type('conc'); await fits(p, 'choice of an event'); await p.keyboard.press('Enter')
  await p.getByLabel(/how many days before/).selectOption({ value: '3' }); await fits(p, 'links with a deadline')
  const due = () => data(p, a => Object.values(a.view.world.cards).find(c => c.title === 'Rent the speakers').due)
  assert.equal(await due(), '2027-01-11')
  await data(p, (a, id) => a.setEvent(id, { day: '2027-01-20', min: 1140, roadMin: 0 }), party)
  assert.equal(await due(), '2027-01-17', 'the deadline moved by itself')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})
