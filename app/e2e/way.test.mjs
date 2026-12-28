/** З верфі, гавані й води завжди видно дорогу назад, хоч би що телефон казав про свій екран, і кожна кнопка сама каже, що робить. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { data, hit, launch, own, person, press, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const place = p => data(p, a => a.ui.place)
async function boat(mode, before) {
  const { page: p, ctx } = await person(b, mode)
  if (before) await p.addInitScript(before)
  await visit(p, site.url); await own(p)
  await data(p, a => { const id = a.saveGoal(null, { title: 'Дуже довга назва цілі на два рядки' }, [{ id: null, title: 'Каркас' }, { id: null, title: 'Вітрило' }]); a.set({ bar: null, slip: null, boat: id }) })
  return { p, ctx }
}
/** Кнопку видно всю, палець влучає саме в неї, і назви човна вона не затуляє. */
async function reach(p, q, name) {
  const r = await p.locator(q).evaluate(e => {
    const b = e.getBoundingClientRect(), top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2), h = document.querySelector('.boat-head')?.getBoundingClientRect()
    return { in: b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, hit: e === top || e.contains(top), size: Math.min(b.width, b.height), clear: !h || !e.matches('.to-sheet') || h.right <= b.left }
  })
  assert.ok(r.in, `${name}: ${q} за межами екрана`); assert.ok(r.hit, `${name}: ${q} чимось накрито`); assert.ok(r.clear, `${name}: ${q} на назві човна`)
  if (q === '.to-sheet') assert.ok(r.size >= 44, `${name}: мала кнопка`)
}

test('смужка вгорі веде на верф, а «До аркуша» назад: човен, гавань, відсік', async () => {
  await Promise.all(['phone', 'small', 'tablet'].map(async mode => {
    const { p, ctx } = await boat(mode)
    const places = { 'човен': () => {}, 'гавань': a => a.set({ boat: 'harbour' }), 'відсік': a => a.set({ boat: Object.values(a.db.world().goals).find(g => g.title.startsWith('Дуже')).id, sec: Object.values(a.db.world().directions).find(d => d.title === 'Каркас').id }) }
    for (const [name, go] of Object.entries(places)) {
      await hit(p, '.strip'); assert.equal(await place(p), 'yard')
      await data(p, go)
      await p.waitForTimeout(120)
      for (const q of ['.to-sheet', '.unfold']) await reach(p, q, `${mode}, ${name}`)
      await press(p, 'До аркуша'); assert.equal(await place(p), 'day', `${mode}, ${name}`)
      await hit(p, '.strip'); await press(p, /^Аркуш/); assert.equal(await place(p), 'day', `${mode}, ${name}: смужка`)
    }
    assert.deepEqual(p.errors, [])
    await ctx.close()
  }))
})

test('на компʼютері й на телефоні боком розгорнута верф теж має «До аркуша»', async () => {
  await Promise.all(['desk', 'land'].map(async mode => {
    const { p, ctx } = await boat(mode)
    assert.equal(await p.locator('.to-sheet').count(), 0, 'аркуш і так поруч')
    await data(p, a => a.go('yard')); await p.waitForTimeout(120)
    for (const q of ['.to-sheet', '.unfold']) await reach(p, q, mode)
    await press(p, 'До аркуша'); assert.equal(await place(p), 'day')
    await ctx.close()
  }))
})

test('iPhone: вирізи екрана стали відомі після старту або висоту названо хибно, а дорога назад на місці', async () => {
  const late = async () => {
    const { p, ctx } = await boat('phone')
    await p.evaluate(() => { const s = document.documentElement.style; s.setProperty('--sat', '59px'); s.setProperty('--sab', '34px') })
    await data(p, a => a.go('yard')); await p.waitForTimeout(150)
    for (const q of ['.to-sheet', '.unfold', '.tabs .to-harbour']) await reach(p, q, 'пізні вирізи')
    assert.deepEqual(await data(p, a => [a.ui.h, a.ui.sab]), [785, 34], 'програма переміряла екран сама')
    await ctx.close()
  }
  const wrong = async () => {
    const { p, ctx } = await boat('phone', () => { const real = Object.getOwnPropertyDescriptor(window, 'innerHeight').get; Object.defineProperty(window, 'innerHeight', { get: () => real.call(window) + 59 }) })
    await data(p, a => a.go('yard')); await p.waitForTimeout(150)
    const bottom = await p.locator('.unfold').evaluate(e => e.getBoundingClientRect().bottom)
    assert.ok(bottom <= 844, `смужка аркуша на ${bottom}`)
    await press(p, 'До аркуша'); assert.equal(await place(p), 'day')
    await ctx.close()
  }
  await Promise.all([late(), wrong()])
})

test('дата лише вибирає день, смужка «Аркуш» лише вертає на аркуш: однакових на вигляд кнопок із різною дією немає', async () => {
  await Promise.all(['phone', 'small', 'tablet', 'desk', 'land'].map(async mode => {
    const { p, ctx } = await boat(mode), wide = ['desk', 'land'].includes(mode), count = q => p.locator(q).count(), days = () => data(p, a => a.ui.bar?.k ?? null)
    assert.deepEqual([await count('.date'), await count('.unfold')], [1, 0], `${mode}: на аркуші`)
    await press(p, /Вибрати інший день$/); assert.deepEqual([await place(p), await days()], ['day', 'days'], mode)
    await data(p, a => a.bar(null))
    for (const at of wide ? ['yard'] : ['yard', 'sea']) {
      await data(p, (a, at) => a.go(at), at); await p.waitForTimeout(120)
      assert.deepEqual([await count('.date'), await count('.unfold')], [0, 1], `${mode}: ${at}`)
      await reach(p, '.unfold', `${mode}, ${at}`)
      await press(p, /^Аркуш/); assert.deepEqual([await place(p), await days()], ['day', null], `${mode}: ${at}`)
    }
    await ctx.close()
  }))
})
