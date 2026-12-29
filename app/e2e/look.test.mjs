/** Кожен екран на кожному розмірі: доступність (axe), розмір кнопок, нічого не вилазить убік. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test, { after, before, describe } from 'node:test'
import { launch, person, serve, visit } from './kit.mjs'

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

/** Приклад складено двома мовами: та сама справа, інша назва. */
const byTitle = (...t) => `Object.values(plavnyk.db.world().cards).find(c => ${JSON.stringify(t)}.some(t => c.title.startsWith(t))).id`
const goal = (...t) => `Object.values(plavnyk.db.world().goals).find(g => ${JSON.stringify(t)}.includes(g.title)).id`
/** Людина не знає свого часу, рахує програма; у будні ще й пари. */
const COUNTS = `plavnyk.act([{ table: 'me', id: 'me', set: { auto: [0, 1, 2, 3, 4, 5, 6], outside: [300, 300, 0, 300, 300, 0, 0] } }]);`
/** «Не за планом» посеред роботи, з одним уже дописаним кроком. */
const OFF = `const id = ${byTitle('Написати вступ', 'Write the intro')}; plavnyk.putOn(id, { sure: true }); plavnyk.startCard(id); jump(40 * 60e3); plavnyk.tick(); plavnyk.notWhole(id); const type = x => { const i = document.querySelector('.new-step input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, x); i.dispatchEvent(new Event('input', { bubbles: true })) }; setTimeout(() => type(document.documentElement.lang === 'en' ? 'Buy screws 1 h 30 min' : 'Докупити шурупи 1 год 30 хв'), 40); setTimeout(() => document.querySelector('.new-step button').click(), 90); setTimeout(() => jump(-40 * 60e3), 200);`
const SCREENS = {
  'день': '', 'справа': `plavnyk.select(${byTitle('Полагодити', 'Fix the table')})`, 'вода': `plavnyk.go('sea')`, 'верф': `plavnyk.go('yard')`, 'гавань': `plavnyk.go('yard'); plavnyk.set({ boat: 'harbour' })`,
  'відсік': `plavnyk.go('yard'); plavnyk.set({ sec: Object.values(plavnyk.db.world().directions).find(d => ['Текст', 'Text'].includes(d.title)).id })`,
  'не влазить': `{ const id = ${byTitle('Анімація', 'Running animation')}; plavnyk.edit(id, { estimateMin: 180 }); plavnyk.putOn(id, { sure: true }); plavnyk.bar({ ...plavnyk.ui.bar, open: true }) }`,
  'скільки забере': `plavnyk.putOn(${byTitle('Квитки', 'Tickets home')})`, ...Object.fromEntries(['приблизно', 'свій час'].map((name, i) => [`скільки забере, ${name}`, `plavnyk.putOn(${byTitle('Квитки', 'Tickets home')}); setTimeout(() => document.querySelectorAll('.tc-bar .how button')[${i}].click(), 60)`])), 'розпил': `plavnyk.bar({ k: 'cut', id: ${byTitle('Написати вступ', 'Write the intro')}, place: false })`, 'зроблено': `plavnyk.finishCard(${byTitle('Полагодити', 'Fix the table')})`,
  'дні': `plavnyk.bar({ k: 'days' })`, 'чому стільки': `plavnyk.bar({ k: 'why' })`, 'чому стільки, рахує програма': `${COUNTS} plavnyk.bar({ k: 'why' })`, 'вечір близько': `${COUNTS} plavnyk.act([{ table: 'me', id: 'me', set: { endsAt: null } }]); jump(10 * 3600e3); plavnyk.present(); setTimeout(() => jump(-10 * 3600e3), 200)`, 'уже зроблено': `plavnyk.already(${byTitle('Полагодити', 'Fix the table')}, true)`, 'що ще зроблено': `plavnyk.over({ k: 'extra' })`, 'вечір, зроблене поза планом': `plavnyk.endDay(); { const id = ${byTitle('Написати вступ', 'Write the intro')}; plavnyk.did(id, { min: 85, rest: 80 }) }`, 'не за планом': `${OFF} setTimeout(() => type('8 × 40'), 140)`, 'не за планом, решта': `${OFF} setTimeout(() => document.querySelectorAll('.off .act')[1].click(), 140)`, 'таймер': `plavnyk.startCard(${byTitle('Написати вступ', 'Write the intro')})`, 'мало сил': 'plavnyk.tired()', 'вечір': 'plavnyk.endDay()',
  ...Object.fromEntries([['звʼязки', `plavnyk.bar({ k: 'links', id: b })`], ['звʼязати', `plavnyk.bar({ k: 'tie', id: a, side: 'next' })`], ['звʼязано, докладно', `plavnyk.over({ k: 'card', id: b })`]].map(([name, then]) => [name,
    `{ const a = ${byTitle('Полагодити', 'Fix the table')}, b = ${byTitle('Квитки', 'Tickets home')}, c = ${byTitle('Анімація', 'Running animation')}; plavnyk.tie(b, a, 'first'); plavnyk.tie(b, c, 'next'); plavnyk.gap(b, 3); ${then} }`])),
  'кістка в горлі': `plavnyk.over({ k: 'stuck', id: ${byTitle('Полагодити', 'Fix the table')} })`, 'розбір': `plavnyk.over({ k: 'sort' })`, 'докладно': `plavnyk.over({ k: 'card', id: ${byTitle('Написати вступ', 'Write the intro')} })`,
  'докладно, проміжок': `{ const id = ${byTitle('Написати вступ', 'Write the intro')}; plavnyk.edit(id, { estimateMin: 105, estimateRange: { from: 60, to: 180 } }); plavnyk.over({ k: 'card', id }) }`,
  'ціль': `plavnyk.over({ k: 'goal', id: ${goal('Диплом', 'Thesis')} })`, 'огляд': `plavnyk.over({ k: 'review' })`, 'налаштування': `plavnyk.over({ k: 'settings' })`, 'налаштування, рахує програма': `${COUNTS} plavnyk.over({ k: 'settings' }); setTimeout(() => document.querySelector('.hours').scrollIntoView(), 60)`, 'довідник': `plavnyk.over({ k: 'help' })`,
  'довідник, розділ': `plavnyk.over({ k: 'help', at: 'start' })`, 'довідник, приклади': `plavnyk.over({ k: 'help', at: 'note/say' })`, 'довідник, кроки': `plavnyk.over({ k: 'help', at: 'big/chain' })`, 'довідник, перелік': `plavnyk.over({ k: 'help', at: 'time/remind' })`,
  'довідник, пошук': `plavnyk.over({ k: 'help', find: document.documentElement.lang === 'en' ? 'move to tomorrow' : 'перенести на завтра' })`, 'довідник, не знайдено': `plavnyk.over({ k: 'help', find: 'zzzz' })`, 'налаштування з довідника': `plavnyk.over({ k: 'settings', at: 'hours', back: { at: 'mine/hours' } })`,
  'знайомство': 'plavnyk.demo(false)', 'знайомство, час': `plavnyk.demo(false); setTimeout(() => document.querySelector('.start .act.main').click(), 40)`,
  'знайомство, думки': `plavnyk.demo(false); setTimeout(() => document.querySelector('.start .act.main').click(), 40); setTimeout(() => document.querySelector('.start .act.main').click(), 110)`,
  'плавання, думка': 'plavnyk.learn(0)', 'плавання, не влазить': `plavnyk.learn(2); plavnyk.putOn('l:bag', { sure: true })`, 'плавання, верф': 'plavnyk.learn(4)', 'плавання, кінець': 'plavnyk.learn(6); plavnyk.chapter(7, true)',
  // Наприкінці: нова версія нікуди не дівається, тож рядок стояв би й на решті екранів.
  'нова версія': 'plavnyk.tellNews(() => {})', 'нова версія, вода': `plavnyk.go('sea')`, 'нова версія, верф': `plavnyk.go('yard')`, 'нова версія, налаштування': `plavnyk.over({ k: 'settings' })`,
}
/** Рядки, які обома мовами лишаються українськими навмисне: назва мови й те, що написала людина. */
const OWN = /^(Мова \/ Language|Українська)$/
const LOOKS = [['phone', 'night'], ['phone', 'day'], ['desk', 'night'], ['desk', 'day'], ['small', 'night'], ['tablet', 'day'], ['land', 'night'], ['phone', 'night', 'en'], ['small', 'day', 'en'], ['desk', 'day', 'en'], ['tablet', 'night', 'en'], ['land', 'day', 'en']]
describe('кожен екран', { concurrency: 4 }, () => { for (const [mode, theme, lang = 'uk'] of LOOKS) test(`${mode}, ${theme}, ${lang}`, async () => {
  const { page: p, ctx } = await person(b, mode, { theme, lang }), bad = []
  await visit(p, site.url, '#demo'); await p.evaluate(axe)
  for (const [name, js] of Object.entries(SCREENS)) {
    await p.evaluate(`plavnyk.leaveLesson(); plavnyk.over(null); plavnyk.demo(false); plavnyk.demo(true); 0`); await p.waitForTimeout(60)
    if (js) await p.evaluate(`{ ${js} } 0`)
    await p.waitForTimeout(name === 'вечір' ? 900 : name.startsWith('плавання') ? 700 : 260)
    bad.push(...(await p.evaluate(async ([touch, en, mine]) => {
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
      if (en) for (const e of document.querySelectorAll('body *')) { // жодного забутого українського слова, навіть у підписах для читача екрана
        const words = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.data), names = ['aria-label', 'title', 'placeholder', 'alt'].map(a => e.getAttribute(a))
        for (const w of [...words, ...names]) if (w && /[А-яҐґЄєІіЇї]/.test(w) && !new RegExp(mine).test(w.trim()) && !e.matches('script, style, noscript, noscript *')) out.push(`українською: ${w.trim().slice(0, 60)}`)
      }
      for (const e of document.querySelectorAll('.act, .low, .chip, .enough, .pix-btn, .coach p, .coach header b, .topics .x, .take, .plate, .size button, .amount output, .amount > span')) if (e.scrollWidth > e.clientWidth + 1 && seen(e)) out.push(`текст не вміщається: ${e.textContent.slice(0, 40)}`)
      const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], rules: { 'target-size': { enabled: false } }, resultTypes: ['violations'] })
      for (const v of r.violations) for (const n of v.nodes.slice(0, 4)) out.push(`${v.id}: ${n.target.join(' ')} ${(n.any[0]?.message ?? '').slice(0, 150)}`)
      return out
    }, [mode !== 'desk', lang === 'en', OWN.source])).map(x => `${name}: ${x}`))
  }
  assert.deepEqual(p.errors, [])
  assert.equal(bad.length, 0, `\n${bad.join('\n')}`)
  await ctx.close()
}) })
