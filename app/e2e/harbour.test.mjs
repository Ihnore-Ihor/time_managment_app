/** Спуск із незробленим і відпущені цілі в Гавані. Людина й справи вигадані. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after, before } from 'node:test'
import { btn, cardOf, data, hit, launch, own, person, press, serve, titles, visit } from './kit.mjs'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Човен з одним зробленим, трьома незробленими й подією попереду. */
async function yard(mode, opts) {
  const { page: p, ctx } = await person(b, mode, opts)
  await visit(p, site.url); await own(p)
  const id = await data(p, a => {
    const id = a.saveGoal(null, { title: 'Човник', doneWhen: 'спущено на воду' }, [{ id: null, title: 'Каркас' }, { id: null, title: 'Вітрило' }]), [x, y] = Object.values(a.db.world().directions).filter(d => d.goalId === id).map(d => d.id)
    const [done] = a.capture('Обтесати кіль', { directionId: x, estimateMin: 30 })
    a.capture('Друга лава', { directionId: x }); a.capture('Дошити вітрило', { directionId: y, due: '2026-12-29' }); a.capture('Навощити шкоти', { directionId: y })
    const [show] = a.capture('Свято спуску', { directionId: y })
    a.setEvent(show, { day: '2026-12-30', min: 600, roadMin: 0 })
    a.finishCard(done)
    a.set({ bar: null, slip: null }); a.go('yard'); a.set({ boat: id })
    return id
  })
  return { p, ctx, id }
}
const state = (p, id) => data(p, (a, id) => a.db.world().goals[id].state, id)
const clean = async p => {
  await p.evaluate(axe)
  const bad = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }).then(r => r.violations.map(v => `${v.id}: ${v.nodes[0].html.slice(0, 120)}`)))
  assert.deepEqual(bad, [])
}
const shot = (p, name) => process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null
const sheet = async p => { await hit(p, '.boat-head h2 button'); await press(p, 'Спустити на воду', 'dialog') }

test('човен із незробленим: питання, вибір по справі, «Ще не завершено» вертає все', async () => {
  for (const mode of ['phone', 'desk', 'small', 'land']) {
    const { p, ctx, id } = await yard(mode)
    await sheet(p)
    const box = p.locator('dialog')
    assert.match(await box.innerText(), /3 справи ще не зроблені/)
    assert.match(await box.locator('.awake').innerText(), /Свято спуску\s+30 грудня о 10:00|Свято спуску\s+.*10:00/)
    assert.equal(await box.locator('input:checked').count(), 3, 'спершу лишається все')
    await shot(p, `aboard-${mode}`)
    await clean(p)
    await press(p, 'Ще не час', 'dialog')
    assert.equal(await state(p, id), 'active')
    await sheet(p)
    await hit(p, box.locator('label', { hasText: 'Друга лава' }))
    assert.match(await box.locator('.act.main').innerText(), /2 у воду, 1 відпущу/)
    await press(p, /^Спустити на воду/, 'dialog')
    await p.locator('.launch').waitFor()
    assert.match(await p.locator('.launch').innerText(), /Свято спуску/)
    await shot(p, `launch-${mode}`)
    assert.equal(await state(p, id), 'done')
    assert.equal((await cardOf(p, 'Друга лава')).state, 'released')
    assert.equal((await cardOf(p, 'Дошити вітрило')).directionId, null)
    await press(p, 'Ще не завершено')
    assert.equal(await state(p, id), 'active')
    assert.equal((await cardOf(p, 'Друга лава')).state, 'open')
    assert.ok((await cardOf(p, 'Дошити вітрило')).directionId)
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})

test('потрібне після спуску плаває у воді саме', async () => {
  const { p, ctx } = await yard('phone')
  await sheet(p); await press(p, /^Спустити на воду/, 'dialog')
  await press(p, 'У Гавань')
  await data(p, a => a.go('sea'))
  const seen = await titles(p, 'sea')
  for (const x of ['Друга лава', 'Дошити вітрило', 'Навощити шкоти']) assert.ok(seen.includes(x), x)
  await ctx.close()
})

test('відпущена ціль стоїть у Гавані, і звідти її повертають', async () => {
  for (const mode of ['phone', 'desk', 'small', 'land']) {
    const { p, ctx, id } = await yard(mode)
    await hit(p, '.boat-head h2 button'); await press(p, 'Відпустити', 'dialog')
    assert.equal(await state(p, id), 'released')
    await data(p, a => a.set({ slip: null }))
    await press(p, 'Гавань')
    await shot(p, `harbour-${mode}`)
    await clean(p)
    await press(p, 'Човник', '.ended')
    assert.equal(await btn(p, 'Відпустити', 'dialog').count(), 0)
    await shot(p, `bring-${mode}`)
    await press(p, 'Повернути ціль', 'dialog')
    assert.equal(await state(p, id), 'active')
    assert.equal(await p.locator('.boat-head h2').innerText(), 'Човник')
    assert.equal(await p.locator('.ended').count(), 0)
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }
})

test('те саме англійською', async () => {
  const { p, ctx, id } = await yard('phone', { lang: 'en' })
  await hit(p, '.boat-head h2 button'); await press(p, 'Launch', 'dialog')
  assert.match(await p.locator('dialog').innerText(), /3 tasks are not done yet/)
  await shot(p, 'aboard-en')
  await press(p, 'Not yet', 'dialog')
  await data(p, (a, id) => { a.letGoalGo(id); a.set({ slip: null, boat: 'harbour' }) }, id)
  await press(p, 'Човник', '.ended'); await press(p, 'Bring it back', 'dialog')
  assert.equal(await state(p, id), 'active')
  await ctx.close()
})
