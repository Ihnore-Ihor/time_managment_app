/** Руки: миша, палець, клавіатура. Рух увімкнено, бо саме в русі картка може загубитись. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, cardOf, data, hit, launch, onDay, person, press, ready, rest, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Чотири справи по пів години на аркуші, ще дві у воді, метр дня 4 год 12 хв. */
async function desk(mode, o = {}) {
  const { page: p, ctx } = await person(b, mode, { calm: false, ...o })
  await visit(p, site.url)
  await data(p, a => {
    a.act([{ table: 'me', id: 'me', set: { free: [360, 360, 360, 360, 360, 0, 0], mute: true } }]); a.over(null)
    const ids = a.capture('Один 30 хв\nДва 30 хв\nТри 30 хв\nПлавець 30 хв\nВелетень 4 год')
    ids.slice(0, 3).forEach(id => a.putOn(id)); a.dropSlip(); a.bar(null)
  })
  await p.waitForTimeout(500)
  return { p, ctx, done: async () => { assert.deepEqual(p.errors, []); await ctx.close() } }
}
/** Куди цілити. Міряємо, коли аркуш, вода й картки стали на місце: після першого екрана аркуш виїжджає 700 мс, а без відеокарти довше. */
const mid = async l => {
  await l.page().waitForFunction(() => ![...document.querySelectorAll('.sheet, .water, li.tc-card')].some(x => x.getAnimations().length))
  const r = await l.boundingBox()
  return [r.x + Math.min(r.width / 2, 120), r.y + Math.min(r.height / 2, 20)]
}
async function carry(p, from, to) {
  const [x, y] = await mid(from)
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 6, y + 8, { steps: 2 }); await p.mouse.move(...to, { steps: 14 }); await p.waitForTimeout(160)
}
/** Палець: довге натискання бере картку, далі вона йде за ним. */
async function finger(p, ctx, from, path) {
  const cdp = await ctx.newCDPSession(p), [x, y] = await mid(from), at = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt[0], y: pt[1] }] : [] })
  await at('touchStart', [x, y]); await p.waitForTimeout(420)
  let last = [x, y]
  for (const to of path) { const pt = typeof to === 'function' ? await to() : to; for (let i = 1; i <= 12; i++) { await at('touchMove', [last[0] + (pt[0] - last[0]) * i / 12, last[1] + (pt[1] - last[1]) * i / 12]); await p.waitForTimeout(16) } last = pt; await p.waitForTimeout(260) }
  return { drop: () => at('touchEnd') }
}

test('мишею: з води між картки, порядок, назад у воду', async () => {
  const { p, done } = await desk('desk')
  await carry(p, card(p, 'Плавець'), await mid(card(p, 'Два'))); await p.mouse.up(); await rest(p)
  assert.deepEqual(await onDayOrder(p), ['Один', 'Плавець', 'Два', 'Три'])
  await carry(p, card(p, 'Три'), await mid(card(p, 'Один'))); await p.mouse.up(); await rest(p)
  assert.equal((await onDayOrder(p))[0], 'Три')
  const first = await card(p, 'Три').boundingBox(), bottom = (await onDayOrder(p)).at(-1)
  await carry(p, card(p, bottom), [first.x + 120, first.y - 24]); await p.mouse.up(); await rest(p)
  assert.equal((await onDayOrder(p))[0], bottom, 'кинута трохи вище за першу стає першою')
  await carry(p, card(p, 'Плавець'), [160, 500]); await p.mouse.up(); await rest(p)
  assert.ok(!(await onDay(p)).includes('Плавець'))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300)
  assert.ok((await onDay(p)).includes('Плавець'), 'Ctrl+Z повернув')
  await done()
})

test('мишею: Esc посеред руху лишає все на місці', async () => {
  const { p, done } = await desk('desk'), was = await onDayOrder(p)
  await carry(p, card(p, 'Плавець'), await mid(card(p, 'Два'))); await p.keyboard.press('Escape'); await p.mouse.up(); await rest(p)
  assert.deepEqual(await onDayOrder(p), was)
  await done()
})

test('мишею: велика справа не влазить і вертається у воду з одним рядком', async () => {
  const { p, done } = await desk('desk'), was = await onDayOrder(p)
  await carry(p, card(p, 'Велетень'), await mid(card(p, 'Два')))
  assert.match(await p.locator('.sheet .left').innerText(), /Не влазить|Понад/)
  await p.mouse.up(); await rest(p)
  assert.deepEqual(await onDay(p).then(x => x.length), was.length)
  await bar(p).getByText(/Не влазить/).waitFor()
  assert.equal(await p.locator('.water li.tc-card', { hasText: 'Велетень' }).count(), 1)
  await done()
})

for (const mode of ['phone', 'tablet']) test(`пальцем, ${mode}: узяв із води, вода опустилась, поклав на день`, async () => {
  const { p, ctx, done } = await desk(mode)
  await data(p, a => a.go('sea')); await p.waitForTimeout(500)
  const f = await finger(p, ctx, card(p, 'Плавець'), [[200, 300], () => mid(card(p, 'Два'))])
  assert.equal(await p.locator('#app').getAttribute('data-place'), 'day')
  await f.drop(); await rest(p)
  assert.deepEqual(await onDayOrder(p), ['Один', 'Плавець', 'Два', 'Три'])
  // Знов у воду: на смужку внизу.
  const [w, h] = [p.viewportSize().width, p.viewportSize().height], g = await finger(p, ctx, card(p, 'Плавець'), [[w / 2, h - 30]])
  await g.drop(); await rest(p)
  assert.ok(!(await onDay(p)).includes('Плавець'))
  await done()
})

test('пальцем: передумав, картка й екран вертаються', async () => {
  const { p, ctx, done } = await desk('phone')
  await data(p, a => a.go('sea')); await p.waitForTimeout(500)
  const f = await finger(p, ctx, card(p, 'Плавець'), [[200, 300], [200, 820]])
  await f.drop(); await rest(p); await p.waitForTimeout(400)
  assert.equal(await p.locator('#app').getAttribute('data-place'), 'sea')
  assert.equal((await onDay(p)).length, 3)
  await done()
})

test('пальцем: гортання списку нічого не хапає', async () => {
  const { p, ctx, done } = await desk('phone')
  const cdp = await ctx.newCDPSession(p), [x, y] = await mid(card(p, 'Два'))
  await cdp.send('Input.synthesizeScrollGesture', { x, y, yDistance: -200, speed: 1600 })
  assert.equal(await p.locator('.tc-fly').count(), 0); assert.equal(await bar(p).count(), 0)
  assert.equal((await onDay(p)).length, 3)
  await done()
})

test('клавіатурою: записати, взяти, пересунути, закрити, повернути', async () => {
  const { p, done } = await desk('desk')
  await p.keyboard.press('n'); await p.keyboard.type('Четвертий 15 хв'); await p.keyboard.press('Enter')
  assert.ok(await cardOf(p, 'Четвертий'))
  await p.keyboard.press('Escape')
  await card(p, 'Четвертий').locator('.tc-face').focus(); await p.keyboard.press('Enter')
  await bar(p).waitFor(); await p.waitForTimeout(250)
  assert.equal(await p.evaluate(() => !!document.activeElement.closest('.tc-bar')), true, 'фокус у смужці дій')
  await bar(p).getByRole('button', { name: 'На сьогодні', exact: true }).focus(); await p.keyboard.press('Enter'); await rest(p)
  assert.ok((await onDay(p)).includes('Четвертий'))
  assert.match(await p.evaluate(() => document.activeElement.textContent), /Четвертий/, 'після дії фокус на картці')
  await card(p, 'Четвертий').locator('.tc-face').focus(); await p.keyboard.press('Alt+ArrowUp'); await rest(p)
  assert.equal((await onDayOrder(p)).indexOf('Четвертий'), 2)
  assert.match(await p.evaluate(() => document.activeElement.textContent), /Четвертий/, 'фокус лишився на картці')
  await p.keyboard.press('Enter'); await bar(p).waitFor(); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(250)
  assert.match(await p.evaluate(() => document.activeElement.textContent), /Четвертий/, 'Esc вертає фокус на картку')
  await p.keyboard.press('Control+Enter'); await rest(p)
  assert.equal((await cardOf(p, 'Четвертий')).state, 'done')
  await p.keyboard.press('Control+z'); await p.waitForTimeout(300)
  assert.equal((await cardOf(p, 'Четвертий')).state, 'open')
  await done()
})

test('дотиків на щоденну дію не більше, ніж у макеті', async () => {
  const count = async (steps, check) => {
    const { p, ctx } = await desk('phone'); let n = 0
    for (const s of steps) { if (typeof s === 'function') await s(p); else { await hit(p, s); n++; await p.waitForTimeout(500) } }
    assert.ok(await check(p), `після ${n} дотиків стан не той`); await ctx.close(); return n
  }
  const T = {
    'записати думку': [await count(['.water-head input', async p => { await p.keyboard.type('Проба'); await p.keyboard.press('Enter') }], p => cardOf(p, 'Проба')), 1],
    'закрити справу': [await count(['.sheet .tc-quick'], async p => (await cardOf(p, 'Один')).state === 'done'), 1],
    'закінчити день': [await count(['.enough'], p => data(p, a => a.view.world.days[a.view.day].closedAt !== null)), 1],
    'узяти справу': [await count(['.tc-free', '.tc-bar .sug button'], async p => (await onDay(p)).length === 4), 2],
    'мало сил і на сьогодні все': [await count(['.head .low', '.low-box .none'], p => data(p, a => a.view.world.days[a.view.day].closedAt !== null)), 2],
  }
  for (const [k, [got, max]] of Object.entries(T)) assert.ok(got <= max, `${k}: ${got} дотиків замість ${max}`)
})

/** Порядок карток на аркуші очима людини. */
const onDayOrder = p => p.locator('.sheet li.tc-card .tc-title').allTextContents()
