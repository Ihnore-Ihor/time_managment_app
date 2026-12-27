/** Приспати човен: кнопка просто біля нього, ярмарок не засинає, розбудити легко. Людина й справи вигадані. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after, before } from 'node:test'
import { crowd } from '../../packages/rules/test/crowd.ts'
import { btn, data, hit, launch, onDay, own, person, press, ready, saved, serve, titles, visit } from './kit.mjs'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Три цілі й опора на стапелях, четверта ціль спить. c не має дат, b має чотири ярмарки з годиною. */
async function yard(mode, boat = 'c') {
  const { page: p, ctx } = await person(b, mode), { changes, ids } = crowd()
  await visit(p, site.url); await own(p)
  await data(p, (a, x) => { a.act(x.changes); a.set({ slip: null }); a.go('yard'); a.set({ boat: x.boat }) }, { changes, boat })
  await p.locator('.nap').waitFor()
  return { p, ctx, ids }
}
const states = p => data(p, a => Object.fromEntries(Object.values(a.db.world().goals).map(g => [g.id, g.state])))
const head = p => p.locator('.boat-head h2').innerText()
const clean = async p => {
  await p.evaluate(axe)
  const bad = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }).then(r => r.violations.map(v => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)))
  assert.deepEqual(bad, [])
}

test('приспати одним дотиком біля човна; «Повернути» вертає і ціль, і сам човен, і справу на аркуш', async () => {
  for (const mode of ['phone', 'desk', 'small', 'land']) {
    const { p, ctx, ids } = await yard(mode), name = await head(p)
    await data(p, (a, id) => { a.putOn(id, { sure: true }); a.set({ bar: null, slip: null, boat: 'c' }); a.go('yard') }, ids.legs)
    assert.ok((await onDay(p)).includes('Їздити потроху'))
    await hit(p, '.nap')
    assert.equal((await states(p)).c, 'asleep', mode)
    assert.ok(!(await onDay(p)).includes('Їздити потроху'), 'справа приспаної цілі не лишається на сьогодні')
    assert.notEqual(await head(p), name, 'видно вже сусідній човен')
    await press(p, 'Повернути')
    assert.equal((await states(p)).c, 'active')
    assert.equal(await head(p), name)
    assert.ok((await onDay(p)).includes('Їздити потроху'))
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})

test('ціль із датами спершу каже, що не засне; ярмарок і приспаної цілі стає на аркуш свого дня', async () => {
  const { p, ctx } = await yard('phone', 'b')
  await hit(p, '.nap')
  const box = p.locator('dialog'), words = await box.innerText()
  assert.match(words, /Ярмарок у Полтаві\s+9 січня о 09:00/)
  assert.match(words, /Ліпити потроху: горнята\s+до 8 січня/)
  await clean(p)
  await press(p, 'Хай не спить')
  assert.equal((await states(p)).b, 'active')
  await hit(p, '.nap'); await press(p, 'Приспати', 'dialog')
  assert.equal((await states(p)).b, 'asleep')
  await data(p, a => { a.set({ slip: null }); a.go('sea') })
  await hit(p, p.locator('.fold-top').filter({ hasText: 'Чекають свого дня' }))
  assert.ok((await titles(p, 'sea')).includes('Ярмарок у Полтаві'), 'у воді видно, що він попереду')
  await saved(p); await p.evaluate(() => jump(19 * 86400_000)); await p.reload(); await ready(p)
  await data(p, a => { a.over(null); a.present() })
  assert.deepEqual((await onDay(p)).filter(x => x.startsWith('Ярмарок')), ['Ярмарок у Полтаві'])
  await ctx.close()
})

test('«Гавань» завжди на видноті; розбудити можна, навіть коли сплять усі', async () => {
  for (const mode of ['phone', 'small', 'desk', 'land']) {
    const { p, ctx } = await yard(mode)
    const seen = () => btn(p, 'Гавань').evaluate(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 5 && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') === e })
    assert.ok(await seen(), mode)
    await data(p, a => { for (const g of ['a', 'b', 'c', 'd']) a.sleepGoal(g); a.set({ slip: null }) })
    assert.equal(await head(p), 'Гавань', 'не «Порожній стапель», ніби цілей немає')
    assert.ok(await seen(), mode)
    await clean(p)
    await press(p, 'Відкрити пекарню на розі'); await press(p, 'Розбудити', 'dialog')
    assert.equal((await states(p)).d, 'active')
    assert.equal(await head(p), 'Відкрити пекарню на розі')
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})

test('три цілі вже не сплять: четверту будять, вибравши, яку приспати замість неї', async () => {
  const { p, ctx } = await yard('phone')
  await press(p, 'Гавань'); await press(p, 'Ходити під вітрилом')
  assert.ok(await btn(p, /Розбудити/, 'dialog').isDisabled())
  await press(p, 'Сезон гончарних ярмарків', 'dialog')
  assert.match(await p.locator('dialog .awake').innerText(), /Ярмарок у Полтаві/, 'і тут видно, що не засне')
  await clean(p)
  await press(p, 'Розбудити', 'dialog')
  assert.deepEqual(await states(p), { a: 'active', b: 'asleep', c: 'active', d: 'active', e: 'active' })
  await press(p, 'Повернути')
  assert.deepEqual(await states(p), { a: 'active', b: 'active', c: 'active', d: 'active', e: 'asleep' })
  await ctx.close()
})

test('опору теж можна приспати просто на верфі', async () => {
  const { p, ctx } = await yard('phone', 'a')
  await hit(p, '.nap')
  assert.equal((await states(p)).a, 'asleep')
  await ctx.close()
})
