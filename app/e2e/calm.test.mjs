/** Багато справ із кількох великих задумів: вода коротка, нічого не загублено, решта випливає сама. Людина й справи вигадані. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after, before } from 'node:test'
import { crowd } from '../../packages/rules/test/crowd.ts'
import { bar, card, data, hit, launch, own, person, press, ready, rest, saved, serve, titles, visit } from './kit.mjs'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Людина, якій за один вечір записали чотири великі задуми. */
async function busy(mode, opts) {
  const { page: p, ctx } = await person(b, mode, opts), { changes, ids } = crowd()
  await visit(p, site.url); await own(p)
  await data(p, (a, c) => { a.act(c); a.set({ slip: null }); a.go('sea') }, changes)
  await p.locator('.fold-top').first().waitFor()
  return { p, ctx, ids }
}
const row = (p, title) => p.locator('.fold-top').filter({ hasText: title })
const waterTall = p => p.locator('.water-in').evaluate(e => e.offsetHeight)
const ROOF = 'Сад на даху'

test('53 справи: вода вміщається в півтора екрана, а розгорнуті рядки мають їх усі', async () => {
  for (const mode of ['phone', 'desk', 'tablet', 'small']) {
    const { p, ctx } = await busy(mode), tall = await p.evaluate(() => innerHeight)
    assert.ok((await titles(p, 'sea')).length <= 7, 'на поверхні небагато')
    assert.ok(await waterTall(p) <= Math.max(tall * 1.5, 1300), `${mode}: вода ${await waterTall(p)} на екрані ${tall}`)
    const words = await p.locator('.folds').innerText()
    assert.ok(!/\d+ (справ|думо|дум)/.test(words), `числа, що лякають: ${words}`)
    for (const r of await p.locator('.fold-top').all()) await r.click()
    const seen = await titles(p, 'sea'), all = await data(p, a => Object.values(a.db.world().cards).map(c => c.title))
    assert.deepEqual([...seen].sort(), all.sort(), 'кожна справа на місці й лише раз')
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})

test('пошук бачить і те, що лежить у згорнутих цілях; порожній пошук нічого не розсипає', async () => {
  const { p, ctx } = await busy('phone')
  await press(p, 'Знайти')
  assert.ok((await titles(p, 'sea')).length <= 7)
  await p.getByLabel('Шукати у воді').fill('збити лавку')
  await card(p, 'Збити лавку').waitFor()
  assert.equal((await titles(p, 'sea')).length, 1)
  await p.getByLabel('Шукати у воді').fill(ROOF.toLowerCase())
  assert.ok((await titles(p, 'sea')).length > 8, 'за назвою цілі видно всю ціль')
  await press(p, 'Не шукати')
  assert.ok((await titles(p, 'sea')).length <= 7)
  await ctx.close()
})

test('крок закрито: наступний випливає сам; з розгорнутої цілі справу беруть на аркуш одним дотиком', async () => {
  const { p, ctx, ids } = await busy('phone')
  assert.ok(!(await titles(p, 'sea')).includes('Порахувати, скільки витримає дах'))
  await data(p, (a, id) => { a.finishCard(id, { min: 20 }); a.bar(null); a.go('sea') }, ids.soil)
  await card(p, 'Порахувати, скільки витримає дах').waitFor()
  await hit(p, row(p, ROOF))
  const next = await p.locator('.fold[data-open] li.tc-card:has(.tc-quick) .tc-title').first().textContent()
  await hit(p, card(p, next).locator('.tc-quick'))
  await press(p, '30 хв', '.tc-bar')
  await data(p, a => a.go('day'))
  assert.ok((await titles(p, 'day')).includes(next))
  await ctx.close()
})

test('думка з днем не зникає мовчки: рядок, куди вона лягла, розгортається', async () => {
  const { p, ctx } = await busy('phone')
  await p.getByLabel('Нова думка').fill('Забрати посилку 15 січня'); await p.keyboard.press('Enter')
  const id = await data(p, a => Object.values(a.db.world().cards).find(c => c.title.startsWith('Забрати посилку')).title)
  await card(p, id).waitFor()
  await p.getByLabel('Нова думка').fill('Купити лампочку'); await p.keyboard.press('Enter')
  await card(p, 'Купити лампочку').waitFor()
  assert.equal((await titles(p, 'sea'))[0], 'Купити лампочку', 'щойно кинуте згори')
  await saved(p); await p.reload(); await ready(p)
  assert.equal(await p.locator('.fold[data-open]').count(), 0, 'наступного разу вода знов спокійна')
  await ctx.close()
})

test('з розгорнутої цілі картку можна перетягнути мишею на аркуш', async () => {
  const { p, ctx } = await busy('desk', { calm: false })
  await hit(p, row(p, ROOF)); await p.waitForTimeout(400)
  const it = p.locator('.fold[data-open] li.tc-card:has(.tc-quick)').first(), name = await it.locator('.tc-title').textContent()
  await it.scrollIntoViewIfNeeded()
  const from = await it.locator('.tc-face').boundingBox(), to = await p.locator('.sheet .tc-day, .sheet').first().boundingBox()
  await p.mouse.move(from.x + 40, from.y + from.height / 2); await p.mouse.down()
  await p.mouse.move(from.x + 90, from.y + 20, { steps: 4 }); await p.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 }); await p.mouse.up()
  await rest(p)
  assert.ok((await data(p, a => (a.view.byDay.get(a.view.day) ?? []).filter(x => x.offAt === null).map(x => a.view.world.cards[x.cardId].title))).includes(name) || await bar(p).count(), 'лягла або чесно не влізла')
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('рядок відкривається з клавіатури, а розгорнута вода й відсік доступні для читання вголос', async () => {
  for (const [mode, theme] of [['phone', 'night'], ['phone', 'day'], ['desk', 'day'], ['small', 'night']]) {
    const { p, ctx } = await busy(mode, { theme })
    await row(p, ROOF).focus(); await p.keyboard.press('Enter')
    assert.equal(await row(p, ROOF).getAttribute('aria-expanded'), 'true')
    await p.evaluate(axe)
    const check = async where => {
      const bad = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'target-size': { enabled: false } }, resultTypes: ['violations'] })).violations.flatMap(v => v.nodes.slice(0, 4).map(n => `${v.id}: ${n.target.join(' ')} ${n.any[0]?.message ?? ''}`)))
      assert.deepEqual(bad, [], `${mode}, ${theme}, ${where}`)
      assert.ok(await p.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth + 1), 'нічого не вилазить убік')
    }
    await row(p, ROOF).evaluate(e => e.scrollIntoView({ block: 'start' })); await p.waitForTimeout(250); await check('ціль розгорнуто')
    await row(p, ROOF).focus(); await p.keyboard.press('Enter'); assert.equal(await p.locator('.fold[data-open]').count(), 0)
    await data(p, a => { a.go('yard'); a.set({ boat: 'a', sec: 'a0' }) }); await p.getByText('Чекають своєї черги').waitFor(); await check('відсік')
    await ctx.close()
  }
})
