/** Кожен екран на кожному розмірі: доступність (axe), розмір кнопок, нічого не вилазить убік. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after, before } from 'node:test'
import { launch, person, serve, visit } from './kit.mjs'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const byTitle = t => `Object.values(plavnyk.db.world().cards).find(c => c.title.startsWith('${t}')).id`
const goal = t => `Object.values(plavnyk.db.world().goals).find(g => g.title.startsWith('${t}')).id`
const SCREENS = {
  'день': '', 'справа': `plavnyk.select(${byTitle('Полагодити')})`, 'вода': `plavnyk.go('sea')`, 'верф': `plavnyk.go('yard')`, 'гавань': `plavnyk.go('yard'); plavnyk.set({ boat: 'harbour' })`,
  'відсік': `plavnyk.go('yard'); plavnyk.set({ sec: Object.values(plavnyk.db.world().directions).find(d => d.title === 'Текст').id })`,
  'не влазить': `{ const id = ${byTitle('Анімація')}; plavnyk.edit(id, { estimateMin: 180 }); plavnyk.putOn(id, { sure: true }); plavnyk.bar({ ...plavnyk.ui.bar, open: true }) }`,
  'скільки забере': `plavnyk.putOn(${byTitle('Квитки')})`, 'розпил': `plavnyk.bar({ k: 'cut', id: ${byTitle('Написати вступ')}, place: false })`, 'зроблено': `plavnyk.finishCard(${byTitle('Полагодити')})`,
  'дні': `plavnyk.bar({ k: 'days' })`, 'чому стільки': `plavnyk.bar({ k: 'why' })`, 'таймер': `plavnyk.startCard(${byTitle('Написати вступ')})`, 'мало сил': 'plavnyk.tired()', 'вечір': 'plavnyk.endDay()',
  'кістка в горлі': `plavnyk.over({ k: 'stuck', id: ${byTitle('Полагодити')} })`, 'розбір': `plavnyk.over({ k: 'sort' })`, 'докладно': `plavnyk.over({ k: 'card', id: ${byTitle('Написати вступ')} })`,
  'ціль': `plavnyk.over({ k: 'goal', id: ${goal('Диплом')} })`, 'огляд': `plavnyk.over({ k: 'review' })`, 'налаштування': `plavnyk.over({ k: 'settings' })`, 'допомога': `plavnyk.over({ k: 'help' })`,
}
for (const [mode, theme] of [['phone', 'night'], ['phone', 'day'], ['desk', 'night'], ['desk', 'day'], ['small', 'night'], ['tablet', 'day'], ['land', 'night']]) test(`${mode}, ${theme}`, async () => {
  const { page: p, ctx } = await person(b, mode, { theme }), bad = []
  await visit(p, site.url, '#demo'); await p.evaluate(axe)
  for (const [name, js] of Object.entries(SCREENS)) {
    await p.evaluate(`plavnyk.over(null); plavnyk.demo(false); plavnyk.demo(true); 0`); await p.waitForTimeout(60)
    if (js) await p.evaluate(`{ ${js} } 0`)
    await p.waitForTimeout(name === 'вечір' ? 900 : 260)
    bad.push(...(await p.evaluate(async touch => {
      const out = [], seen = e => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.right < 1 || r.left > innerWidth - 1 || r.bottom < 1 || r.top > innerHeight - 1) return null; const at = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.x + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.y + r.height / 2))); return at && (e.contains(at) || at.contains(e)) ? r : null }
      if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push(`сторінка ширша за екран: ${document.scrollingElement.scrollWidth}`)
      for (const e of document.querySelectorAll('button, input:not([type=checkbox]), select, textarea, a')) {
        const r = seen(e); if (!r || e.closest('[inert]')) continue
        const what = (e.getAttribute('aria-label') || e.textContent || e.placeholder || e.className).trim().slice(0, 40), min = !touch || innerHeight < 480 ? 24 : 40
        // Малі рядкові посилання мають свій простір навколо: рахуємо разом із ним.
        if ((r.height < min || r.width < min) && !e.matches('.left button, .date, .txt')) out.push(`мала ціль ${Math.round(r.width)}×${Math.round(r.height)}: ${what}`)
        if (r.left < -1 || r.right > innerWidth + 1) if (!e.closest('.tabs') && !(e.parentElement.scrollWidth > e.parentElement.clientWidth + 1)) out.push(`вилазить убік: ${what}`)
        if (parseFloat(getComputedStyle(e).fontSize) < 15) out.push(`дрібний текст: ${what}`)
      }
      const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'target-size': { enabled: false } }, resultTypes: ['violations'] })
      for (const v of r.violations) for (const n of v.nodes.slice(0, 4)) out.push(`${v.id}: ${n.target.join(' ')} ${(n.any[0]?.message ?? '').slice(0, 150)}`)
      return out
    }, mode !== 'desk')).map(x => `${name}: ${x}`))
  }
  assert.deepEqual(p.errors, [])
  assert.equal(bad.length, 0, `\n${bad.join('\n')}`)
  await ctx.close()
})
