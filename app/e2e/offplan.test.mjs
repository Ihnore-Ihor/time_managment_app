/** «Не за планом»: вилізли нові кроки, не вистачило часу або те й інше разом. Один екран, дві відповіді, межа дня лишається. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, card, cardOf, data, hit, launch, own, person, press, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const jump = (p, min) => p.evaluate(ms => globalThis.jump(ms), min * 60_000)
const text = async p => (await bar(p).innerText()).replaceAll('\u00a0', ' ')
const step = async (p, line) => { await bar(p).getByLabel('Новий крок').fill(line); await p.keyboard.press('Enter') }
const amount = async p => (await bar(p).locator('.amount output').innerText()).replaceAll('\u00a0', ' ').trim()
const running = p => data(p, a => Object.values(a.view.world.sessions).some(s => s.end === null))
const live = (p, id) => data(p, (a, id) => Object.values(a.view.world.placements).filter(x => x.cardId === id && x.offAt === null).map(x => x.day).sort(), id)
/** Справи на сьогоднішньому аркуші; перша вже йде за таймером. */
async function begin(mode, ...lines) {
  const { page: p, ctx } = await person(b, mode)
  await visit(p, site.url); await own(p)
  await data(p, (a, list) => { for (const x of list) a.capture(x); for (const c of Object.values(a.view.world.cards)) a.putOn(c.id, { sure: true }); a.bar(null); a.dropSlip() }, lines)
  const c = await cardOf(p, lines[0].replace(/ \d.*/, ''))
  await data(p, (a, id) => a.startCard(id), c.id)
  return { p, id: c.id, name: c.title, end: async () => { assert.deepEqual(p.errors, []); await ctx.close() } }
}

test('вилізли нові кроки: дописав, час додався, таймер іде далі', async () => {
  const { p, id, name, end } = await begin('phone', 'Полагодити кран 1 год')
  await jump(p, 20); await press(p, /^Не за планом/, '.focus')
  assert.equal(await running(p), true, 'запитання не спиняє таймера')
  assert.match(await text(p), /Сьогодні зроблено 20 хв/); const was = await amount(p)
  await step(p, 'Купити прокладку 30 хв'); await step(p, 'Знайти ключ')
  // Година з думки важить на аркуші півтори: з цього числа й відштовхуємось.
  assert.equal(was, '1 год 10 хв'); assert.equal(await amount(p), '1 год 55 хв')
  await press(p, /^Роблю далі/, '.tc-bar'); await p.locator('.focus').waitFor()
  const c = await cardOf(p, name)
  assert.deepEqual(c.checks.map(x => [x.title, x.done]), [['Купити прокладку', false], ['Знайти ключ', false]])
  assert.equal(c.left.min, 115); assert.equal(await running(p), true); assert.deepEqual(await live(p, id), ['2026-12-21'])
  // Крок, який не додали, а лише написали, теж не губиться.
  await press(p, /^Не за планом/, '.focus'); await bar(p).getByLabel('Новий крок').fill('Витерти підлогу'); await press(p, /^Роблю далі/, '.tc-bar')
  assert.equal((await cardOf(p, name)).checks.length, 3)
  await end()
})

test('не встиг: решта сама лягає на завтра, а завтра видно, з чого почати', async () => {
  const { p, id, name, end } = await begin('desk', 'Звіт 1 год')
  await jump(p, 60); await press(p, /^Не за планом/, '.focus')
  await press(p, 'Більше', '.tc-bar'); await press(p, /^Решту на завтра/, '.tc-bar')
  assert.match(await text(p), /на сьогодні все/); assert.equal(await running(p), false)
  assert.equal((await cardOf(p, name)).state, 'open'); assert.deepEqual(await live(p, id), ['2026-12-21', '2026-12-22'])
  // Одне «Повернути» вертає і справу, і таймер.
  await press(p, 'Повернути'); assert.deepEqual(await live(p, id), ['2026-12-21']); assert.equal(await running(p), true)
  await end()
})

test('те й інше: кроки записано, решта на завтра, і програма каже, з чого почати', async () => {
  const { p, id, name, end } = await begin('tablet', 'Шафа 1 год')
  await jump(p, 70); await press(p, /^Не за планом/, '.focus')
  await step(p, 'Докупити петлі 40 хв'); await press(p, /^Решту на завтра/, '.tc-bar')
  assert.match(await text(p), /Почнеш із: докупити петлі/); assert.deepEqual(await live(p, id), ['2026-12-21', '2026-12-22'])
  assert.equal((await cardOf(p, name)).state, 'open')
  await end()
})

test('день повний: головною стає «решту на завтра», а «далі» дає рівно стільки, скільки влізе', async () => {
  const { p, id, end } = await begin('phone', 'Стеля 2 год', 'Пошта 1 год')
  await jump(p, 60); await press(p, /^Не за планом/, '.focus')
  await step(p, 'Купити шпаклівку 1 год'); await step(p, 'Другий шар 1 год')
  assert.match(await bar(p).locator('.act.main').innerText(), /^Решту /)
  assert.match(await text(p), /Роблю далі\s+сьогодні влізе ще/)
  await press(p, /^Роблю далі/, '.tc-bar'); await p.locator('.focus').waitFor()
  const put = await data(p, (a, id) => a.view.world.placements[`${id}@${a.view.day}`], id)
  assert.ok(put.portionMin > 60 && put.over === false, `сьогодні ${put.portionMin}`)
  await data(p, a => a.set({ small: true })); assert.doesNotMatch(await p.locator('.sheet .left').getAttribute('class'), /s-over/)
  await end()
})

test('строк сьогодні: іншого дня не вигадуємо', async () => {
  const { p, id, end } = await begin('phone', 'Заява 1 год до 21 грудня')
  await jump(p, 30); await press(p, /^Не за планом/, '.focus')
  assert.match(await text(p), /Решту потім\s+до строку вільного дня немає/)
  await press(p, /^Решту потім/, '.tc-bar'); assert.deepEqual(await live(p, id), ['2026-12-21'])
  await end()
})

test('«Не зараз» нічого не міняє й вертає до таймера; з картки без таймера працює так само', async () => {
  const { p, id, name, end } = await begin('phone', 'Лист 40 хв')
  await jump(p, 10); const was = await cardOf(p, name)
  await press(p, /^Не за планом/, '.focus'); await press(p, 'Не зараз', '.tc-bar'); await p.locator('.focus').waitFor()
  assert.deepEqual(await cardOf(p, name), was); assert.equal(await running(p), true)
  await data(p, a => { a.stopTimer(); a.bar(null) }); await jump(p, 1)
  await data(p, a => a.go('day')); await hit(p, card(p, name).first()); await press(p, 'Не за планом', '.tc-bar')
  await step(p, 'Знайти конверт'); await press(p, /^Решту на завтра/, '.tc-bar'); assert.deepEqual(await live(p, id), ['2026-12-21', '2026-12-22'])
  await end()
})
