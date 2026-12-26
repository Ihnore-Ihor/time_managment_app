/** Пробне плавання до кінця на кожному розмірі: торкаємось лише того, що підсвічено, а справжні дані лишаються ті самі. */
import assert from 'node:assert/strict'
import test, { after, before, describe } from 'node:test'
import { data, hit, launch, lesson, own, person, press, serve, settled, visit, world } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Зробити крок руками: «Далі», власна думка або дотик в освітлене місце. */
async function byLight(p, s, lang) {
  if (s.told) { await hit(p, '.coach .act.main'); return null }
  if (s.at === '0:0' && !/Кинути|Enter|Toss/.test(s.say)) { await p.locator('.water-head .add').fill(lang === 'uk' ? 'Полити квіти 10 хв' : 'Water the plants 10 min'); return null }
  // Середина світла, а як там проміжок між кнопками, то перша кнопка в ньому. Записка нічого з цього не затуляє.
  const at = await p.evaluate(({ x, y, w, h }) => {
    const m = [x + w / 2, y + h / 2], on = (...q) => document.elementFromPoint(...q)
    if (on(...m)?.closest('.coach')) return null
    if (on(...m)?.closest('button, input, li.tc-card, canvas, svg')) return m
    for (const e of document.querySelectorAll('button')) { const r = e.getBoundingClientRect(), c = [r.x + r.width / 2, r.y + r.height / 2]; if (r.width && r.left >= x && r.top >= y && r.right <= x + w && r.bottom <= y + h && e.contains(on(...c))) return c }
    return m
  }, s.spot)
  assert.ok(at, `записка затуляє місце: ${s.at}`)
  const what = await p.evaluate(a => document.elementFromPoint(...a)?.className, at)
  await (p.mode === 'desk' ? p.mouse.click(...at) : p.touchscreen.tap(...at))
  return `${at} ${what}`
}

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
      const at = await byLight(p, s, lang)
      if (at) trail.push(`${s.at} ${at}`)
    }
    assert.ok(steps > 25 && steps < 45, `кроків: ${steps}`)
    assert.equal(await world(p), before, 'справжні дані ті самі до останньої літери')
    assert.equal(await p.evaluate(() => localStorage.getItem('plavnyk:learned')), 'toss today over do boat low ahead')
    assert.deepEqual(p.errors, [])
    await ctx.close()
  })
})

/** Усе, що людина бачить на початку кроку: навчальна вода й екран навколо неї. */
const scene = p => data(p, a => { const { lesson: l, slip, w, h, sab, ...ui } = a.ui; return JSON.stringify([l.ch, l.step, a.db.world(), ui]) })
/** Наступна зупинка: крок інший, і світло вже на місці. Підказка того самого кроку, що лише змінила слова, теж рахується. */
const onward = async (p, s, lang) => {
  const from = s.at
  for (let i = 0; i < 6; i++) { await byLight(p, s, lang); const next = await settled(p, s.key); if (next === 'end' || next.at !== from) return next; s = next }
  throw new Error(`крок ${from} не закінчується`)
}
describe('назад: кожен крок вертає попередній таким, яким він був, і його можна пройти знову', { concurrency: 4 }, () => {
  for (const [mode, lang] of [['phone', 'uk'], ['tablet', 'en'], ['desk', 'uk']]) test(`${mode}, ${lang}`, async () => {
    const { page: p, ctx } = await person(b, mode, { lang }), back = lang === 'uk' ? 'Назад' : 'Back'
    await visit(p, site.url); await own(p); await data(p, a => { a.capture('Моя справа 20 хв') })
    const mine = await world(p), path = []
    await data(p, a => a.learn(null))
    let s = await settled(p, '')
    assert.equal(await p.locator('.coach .back').count(), 0, 'на першому кроці вертатись нема куди')
    for (;;) {
      const at = s.at, was = await scene(p), next = await onward(p, s, lang)
      if (next === 'end') break
      await press(p, back, '.coach')
      s = await settled(p, next.key)
      assert.equal(s.at, at); assert.equal(await scene(p), was, `після «${back}» на ${at} усе як було`)
      s = await onward(p, s, lang)
      assert.equal(s.at, next.at, `удруге ${at} веде туди ж`)
      path.push(s.at)
      if (s.at === '7:0') break
    }
    assert.ok(path.length > 20, path.join(' '))
    // З кінця до самого початку, через усі розділи, не чекаючи на світло.
    let n = 0
    while (await p.locator('.coach .back').count()) { await press(p, back, '.coach'); assert.ok(++n < 40) }
    assert.equal(await lesson(p), '0:0'); assert.equal(n, path.length)
    await p.waitForTimeout(700)
    assert.equal(await lesson(p), '0:0', 'само вперед не йде')
    s = await settled(p, ''); assert.equal((await onward(p, s, lang)).at.split(':')[0], '0')
    await press(p, lang === 'uk' ? 'Вийти' : 'Exit', '.coach')
    assert.equal(await lesson(p), null); assert.equal(await world(p), mine, 'справжні дані ті самі до останньої літери')
    assert.deepEqual(p.errors, [])
    await ctx.close()
  })
})
