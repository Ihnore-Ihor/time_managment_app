/** Живе тло: рухається, доки на нього дивляться, і нічого, крім тла, не зрушує. Годинник сторінки в наших руках. */
import assert from 'node:assert/strict'
import test, { after, before, describe } from 'node:test'
import { btn, data, launch, person, press, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Без WebGL верф пласка й не заважає рахувати воду: об'ємне море має свої перевірки в packages/fish3d. */
const flat = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a) } }
async function open(mode, opt = {}) {
  const { page: p, ctx } = await person(b, mode, { calm: false, ...opt })
  await ctx.addInitScript(flat); await p.clock.install({ time: 0 }); await p.clock.pauseAt(1000); await visit(p, site.url, '#demo'); await p.clock.runFor(1500)
  return { p, ctx }
}
const water = p => p.evaluate(() => document.querySelector('.pix').toDataURL())
const moves = async (p, ms = 1000) => { const a = await water(p); await p.clock.runFor(ms); return a !== (await water(p)) }
const state = p => p.getAttribute('#app', 'data-sea')

describe('живе тло', { concurrency: 4 }, () => {
  test('вода рухається, а картки в ній і весь текст стоять', async () => {
    const { p, ctx } = await open('desk'), boxes = () => p.evaluate(() => JSON.stringify([...document.querySelectorAll('.water li.tc-card, .sheet li.tc-card, .water h2, .enough, .tabs button')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] })))
    const was = await boxes(); assert.equal(await state(p), 'alive'); assert.ok(await moves(p)); assert.equal(await boxes(), was)
    assert.deepEqual(p.errors, []); await ctx.close()
  })
  test('вікно втратило фокус: море стихає й малює нуль, рух миші будить його', async () => {
    const { p, ctx } = await open('desk')
    await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await p.clock.runFor(2600)
    assert.equal(await state(p), 'asleep'); assert.equal(await moves(p, 5000), false)
    await p.mouse.move(400, 400); await p.mouse.move(420, 410); await p.clock.runFor(300); assert.equal(await state(p), 'alive'); assert.ok(await moves(p)); await ctx.close()
  })
  test('дві хвилини ніхто нічого не чіпав: море засинає', async () => {
    const { p, ctx } = await open('desk'); await p.mouse.move(300, 300); await p.clock.runFor(500)
    await p.clock.fastForward(110_000); await p.clock.runFor(300); assert.equal(await state(p), 'alive')
    await p.clock.fastForward(12_000); await p.clock.runFor(2600); assert.equal(await state(p), 'asleep'); assert.equal(await moves(p, 3000), false); await ctx.close()
  })
  test('таймер, діалог і навчання: за ними нічого не ворушиться', async () => {
    const { p, ctx } = await open('desk')
    for (const [name, on, off] of [['діалог', a => a.over({ k: 'settings' }), a => a.over(null)], ['навчання', a => a.learn(0), a => a.leaveLesson()], ['таймер', a => a.startCard((a.view.byDay.get(a.view.day) ?? [])[0].cardId), a => a.set({ small: true })]]) {
      await data(p, on); await p.clock.runFor(2800); assert.equal(await state(p), 'asleep', name); assert.equal(await moves(p, 1500), false, name)
      await data(p, off); await p.clock.runFor(600); assert.equal(await state(p), 'alive', `після: ${name}`)
    }
    await ctx.close()
  })
  test('налаштування спиняє море назовсім і повертає його', async () => {
    const { p, ctx } = await open('phone')
    await data(p, a => a.over({ k: 'settings' })); await press(p, 'Нерухоме'); await data(p, a => a.over(null)); await p.clock.runFor(300)
    assert.equal(await state(p), null); assert.equal(await moves(p, 2000), false)
    await p.reload(); await p.waitForSelector('#app'); await p.clock.runFor(800); assert.equal(await state(p), null, 'після перезапуску')
    await data(p, a => a.over({ k: 'settings' })); await press(p, 'Живе'); await data(p, a => a.over(null)); await p.clock.runFor(500); assert.ok(await moves(p)); await ctx.close()
  })
  test('телефон: вода жива на своєму екрані й смужкою під аркушем, а за верфю спить', async () => {
    const { p, ctx } = await open('phone')
    assert.ok(await moves(p), 'смужка'); await data(p, a => a.go('sea')); await p.clock.runFor(600); assert.ok(await moves(p), 'вода')
    await data(p, a => a.go('yard')); await p.clock.runFor(2800); assert.equal(await moves(p, 1500), false, 'верф'); await ctx.close()
  })
  test('спокійний рух: нічого не рухається, і вимикача моря нема', async () => {
    const { p, ctx } = await open('phone', { calm: true })
    assert.equal(await state(p), null); assert.equal(await moves(p, 3000), false); assert.equal(await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length), 0)
    await data(p, a => a.over({ k: 'settings' })); await p.clock.runFor(300); assert.equal(await btn(p, 'Нерухоме').count(), 0); await ctx.close()
  })
})
