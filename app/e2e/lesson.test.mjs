/** Пробне плавання до кінця на кожному розмірі: торкаємось лише того, що підсвічено, а справжні дані лишаються ті самі. */
import assert from 'node:assert/strict'
import test, { after, before, describe } from 'node:test'
import { data, hit, launch, lesson, own, person, serve, settled, visit, world } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

describe('плавання до кінця: торкаємось лише того, що підсвічено', { concurrency: 4 }, () => {
  for (const [mode, lang, theme] of [['phone', 'uk', 'night'], ['tablet', 'en', 'day'], ['desk', 'uk', 'day'], ['small', 'en', 'night'], ['land', 'uk', 'day'], ['desk', 'en', 'night']]) test(`${mode}, ${lang}`, async () => {
    const { page: p, ctx } = await person(b, mode, { theme, lang })
    await visit(p, site.url); await own(p)
    await data(p, a => { a.capture('Моя справа 20 хв') })
    const before = await world(p), trail = []
    await data(p, a => a.learn(null))
    let was = '', steps = 0
    for (; steps < 45; steps++) {
      const s = await settled(p, was).catch(async e => { throw new Error(`${mode}, ${lang}: застрягло після «${was}», зараз ${await lesson(p)}, ${trail.slice(-2).join(' ')}: ${e.message.slice(0, 60)}`) })
      if (s === 'end') break
      was = s.key
      assert.equal(/[А-яҐґЄєІіЇї]/.test(s.say), lang === 'uk', s.say)
      const [w, h] = [p.viewportSize().width, p.viewportSize().height]
      assert.ok(s.note.x >= 0 && s.note.y >= 0 && s.note.x + s.note.w <= w + 1 && s.note.y + s.note.h <= h + 1, `записка за краєм: ${s.at}`)
      if (s.told) { await hit(p, '.coach .act.main'); continue }
      if (s.at === '0:0' && !/Кинути|Enter|Toss/.test(s.say)) { await p.locator('.water-head .add').fill(lang === 'uk' ? 'Полити квіти 10 хв' : 'Water the plants 10 min'); continue }
      // Середина світла, а як там проміжок між кнопками, то перша кнопка в ньому. Записка нічого з цього не затуляє.
      const at = await p.evaluate(({ x, y, w, h }) => {
        const m = [x + w / 2, y + h / 2], on = (...q) => document.elementFromPoint(...q)
        if (on(...m)?.closest('.coach')) return null
        if (on(...m)?.closest('button, input, li.tc-card, canvas, svg')) return m
        for (const e of document.querySelectorAll('button')) { const r = e.getBoundingClientRect(), c = [r.x + r.width / 2, r.y + r.height / 2]; if (r.width && r.left >= x && r.top >= y && r.right <= x + w && r.bottom <= y + h && e.contains(on(...c))) return c }
        return m
      }, s.spot)
      assert.ok(at, `записка затуляє місце: ${s.at}`)
      trail.push(`${s.at} ${at} ${await p.evaluate(a => document.elementFromPoint(...a)?.className, at)}`)
      await (mode === 'desk' ? p.mouse.click(...at) : p.touchscreen.tap(...at))
    }
    assert.ok(steps > 25 && steps < 45, `кроків: ${steps}`)
    assert.equal(await world(p), before, 'справжні дані ті самі до останньої літери')
    assert.equal(await p.evaluate(() => localStorage.getItem('plavnyk:learned')), 'toss today over do boat low ahead')
    assert.deepEqual(p.errors, [])
    await ctx.close()
  })
})
