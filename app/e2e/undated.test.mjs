/** Справи без точного дня: як їх записують, що програма питає й що змінюється само, коли дата стає відомою. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, cardOf, data, hit, launch, own, person, press, ready, saved, serve, slot, titles, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const DAY = 24 * 3600_000
const write = async (p, text) => { await p.getByLabel('Нова думка').fill(text); await p.keyboard.press('Enter') }
/** Минають дні, і програму відкривають знов. */
const days = async (p, n) => { await saved(p); await p.evaluate(ms => globalThis.jump(ms), n * DAY); await p.reload(); await ready(p) }
const says = (p, text) => bar(p).getByText(text).first().waitFor()
const quiet = async p => { await p.waitForTimeout(120); assert.equal(await bar(p).count(), 0, await bar(p).allTextContents().then(x => x.join('|'))) }
const zone = (p, title) => p.locator('.water-in').evaluate((el, title) => { let z = ''; for (const x of el.querySelectorAll('h2, h3, .fold-top b, .tc-title')) { if (!x.matches('.tc-title')) z = x.textContent; else if (x.textContent === title) return z } return null }, title)

test('поїздка після екзамену: дата екзамену зʼявилась, і програма сама питає про поїздку; екзамен пересунули, і вона знов озивається', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Поїздка з друзями після останнього екзамену')
  const trip = await cardOf(p, 'Поїздка з друзями')
  assert.deepEqual([trip.state, trip.when.what, trip.due, trip.at], ['waiting', 'після останнього екзамену', null, null])
  await data(p, a => a.go('sea'))
  assert.equal(await zone(p, 'Поїздка з друзями'), 'Чекають свого дня')
  assert.ok(await card(p, 'Поїздка з друзями').getByText('після останнього').count(), 'видно, на що чекає')

  // Дату екзамену дізнались: записали звичайним рядком, як усе інше.
  await write(p, 'Останній екзамен 28 січня')
  await says(p, 'Це воно?'); await press(p, 'Так, це воно', '.tc-bar')
  await says(p, 'уже відомо, 28 січня'); await press(p, 'Приблизно', '.tc-bar'); await press(p, 'У лютому', '.tc-bar')
  const planned = await cardOf(p, 'Поїздка з друзями')
  assert.deepEqual([planned.when.from, planned.when.to, planned.due], ['2027-02-01', '2027-02-28', null], 'приблизний час не стає строком')
  await quiet(p)

  // Для поїздки знайшли точний день, а екзамен після цього пересунули пізніше.
  await hit(p, card(p, 'Поїздка з друзями')); await press(p, 'На інший день', '.tc-bar'); await press(p, 'Інша дата', '.tc-bar')
  await p.getByLabel('День', { exact: true }).fill('2027-02-06'); await press(p, 'Записати', '.tc-bar')
  const exam = (await cardOf(p, 'Останній екзамен')).id
  await data(p, (a, id) => { a.over({ k: 'card', id }); a.setEvent(id, { day: '2027-02-10', min: 600, roadMin: 0 }); a.over(null) }, exam)
  await says(p, 'тепер 10 лютого'); await says(p, 'стоїть раніше')
  await press(p, 'Лишити, як є', '.tc-bar'); await quiet(p)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('записатися до стоматолога: не губиться, питають раз на кілька днів, перший крок замість дати', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Записатися до стоматолога')
  await data(p, a => a.go('sea'))
  await hit(p, card(p, 'Записатися до стоматолога')); await slot(p, 'when'); await press(p, /^Дня ще не знаю/, 'dialog'); await press(p, /^Не дай загубити/, 'dialog'); await press(p, 'Зберегти', 'dialog')
  await quiet(p)
  await days(p, 1); await quiet(p)
  await days(p, 2); await says(p, 'важлива, а дня ще немає')
  await press(p, 'Перший крок', '.tc-bar'); await p.getByLabel('Перший крок', { exact: true }).fill('Знайти три контакти'); await press(p, 'Записати крок', '.tc-bar')
  await press(p, 'На сьогодні', '.slip')
  assert.ok((await titles(p, 'day')).includes('Знайти три контакти'))
  const step = await cardOf(p, 'Знайти три контакти')
  assert.deepEqual([step.estimateMin, step.timebox, (await cardOf(p, 'Записатися до стоматолога')).when.id], [15, true, step.id])
  // Крок зроблено: чекати більше нічого, і про це питають тут же.
  await data(p, (a, id) => { a.finishCard(id, { min: 12 }); a.bar(null) }, step.id)
  await says(p, '«Знайти три контакти»: зроблено'); await press(p, 'Вибрати день', '.tc-bar'); await hit(p, p.locator('.day-chip').nth(0))
  assert.equal(await data(p, a => a.view.byDay.get('2026-12-25')?.length), 1)
  await quiet(p)
  await ctx.close()
})

test('приблизний час спить до свого часу, а «колись» мовчить завжди; не відповісти теж можна', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await own(p)
  await write(p, 'Зʼїздити в Кременець у січні'); await write(p, 'Навчитись грати на укулеле колись'); await write(p, 'Здати книжки 6 січня')
  assert.equal(await zone(p, 'Зʼїздити в Кременець'), 'Чекають свого дня')
  assert.equal(await zone(p, 'Навчитись грати на укулеле'), 'Колись')
  assert.deepEqual((await titles(p, 'day')), [], 'на сьогодні нічого з цього не проситься')
  for (let i = 0; i < 4; i++) { await days(p, 3); if (await data(p, a => a.view.day < '2027-01-01')) await quiet(p) } // 2 січня, субота
  await days(p, 2) // понеділок, 4 січня
  await says(p, '«Зʼїздити в Кременець»: десь тепер саме час')
  assert.equal(await zone(p, 'Зʼїздити в Кременець'), '', 'спливла на поверхню')
  await p.keyboard.press('Escape'); await quiet(p)
  await p.reload(); await ready(p); await quiet(p) // того самого дня вдруге не питає
  await days(p, 1); await says(p, 'Зʼїздити в Кременець'); await press(p, 'Ще ні', '.tc-bar')
  await days(p, 1); await quiet(p)
  assert.equal((await cardOf(p, 'Навчитись грати на укулеле')).state, 'sleeping')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('подія без години: день видно, години немає ніде; годину додають потім', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await own(p)
  await write(p, 'Останній екзамен')
  const id = (await cardOf(p, 'Останній екзамен')).id
  await data(p, (a, id) => a.over({ k: 'card', id, slot: 'when', row: 'event' }), id)
  await p.getByLabel('Подія, день').fill('2026-12-21')
  assert.deepEqual((await cardOf(p, 'Останній екзамен')).at, { day: '2026-12-21', min: 720, roadMin: 0, noHour: true })
  assert.equal(await p.getByLabel('Подія, година').inputValue(), '')
  await data(p, a => a.over(null))
  const text = await card(p, 'Останній екзамен').first().textContent()
  assert.ok(text.includes('Подія') && !text.includes('12:00'), text)
  await data(p, (a, id) => a.over({ k: 'card', id }), id)
  await p.getByLabel('Подія, година').fill('10:30')
  assert.deepEqual((await cardOf(p, 'Останній екзамен')).at, { day: '2026-12-21', min: 630, roadMin: 0 })
  await ctx.close()
})
