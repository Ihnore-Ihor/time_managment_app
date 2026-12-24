// node test/plavnyk.mjs   проходить макет пальцем і мишею: перетягування, закриття, перевантаження, розпил, кістка, вечір
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let pw; try { pw = require('playwright') } catch { pw = require('/opt/node22/lib/node_modules/playwright') }
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const url = new URL('../concepts/plavnyk/index.html', import.meta.url).href
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? '  так ' : '  НІ  ', m) }
async function page(size, o = {}, q = '') { const p = await b.newPage({ viewport: size, ...o }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && p.errs.push(m.text())); await p.goto(url + '?clean' + q); await p.waitForTimeout(700); return p }
const today = (p) => p.evaluate(() => S.today().map((t) => t.title))
async function drag(p, from, to) { await p.mouse.move(from.x, from.y); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12); await p.waitForTimeout(16) } await p.mouse.up(); await p.waitForTimeout(600) }
const mid = async (l) => { const r = await l.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }

console.log('комп’ютер, миша')
{ const p = await page({ width: 1440, height: 900 })
  await drag(p, await mid(p.locator('.log', { hasText: 'Звірити рахунки' })), await mid(p.locator('.free')))
  ok((await today(p)).includes('Звірити рахунки'), 'колоду з води перетягнуто на аркуш')
  await p.waitForTimeout(200); await drag(p, await mid(p.locator('.card', { hasText: 'Підібрати звук' })), await mid(p.locator('.card', { hasText: 'Написати вступ' })))
  ok((await today(p)).indexOf('Підібрати звук кроків') < 2, 'порядок на аркуші змінюється перетягуванням')
  await drag(p, await mid(p.locator('.card', { hasText: 'Полагодити імпорт' })), { x: 150, y: 500 })
  ok(!(await today(p)).includes('Полагодити імпорт таблиць'), 'картку можна кинути назад у воду')
  const t0 = Date.now(); await p.locator('.card', { hasText: 'Зарядка' }).locator('.nail').click(); await p.locator('.chain').waitFor(); ok(true, `закриття: ланцюжок з’явився за ${Date.now() - t0} мс`)
  ok(await p.evaluate(() => S.state.tasks.find((t) => t.title === 'Зарядка').state === 'done'), 'справа стала зробленою')
  await p.locator('.act', { hasText: 'Довше' }).click(); await p.waitForTimeout(5200); ok(!(await p.locator('.bar').evaluate((e) => e.classList.contains('open'))), 'смужка дій сама ховається')
  const frames = await p.evaluate(async () => { let n = 0; const o = scene.renders ?? null; const r = requestAnimationFrame; window.requestAnimationFrame = (f) => { n++; return r(f) }; await new Promise((s) => setTimeout(s, 2000)); window.requestAnimationFrame = r; return n }); ok(frames === 0, `у спокої кадрів за 2 с: ${frames}`)
  ok(p.errs.length === 0, 'помилок немає ' + p.errs.join('; ')); await p.close() }

console.log('клавіатура')
{ const p = await page({ width: 1440, height: 900 }); await p.keyboard.press('n'); await p.keyboard.type('купити чай'); await p.keyboard.press('Enter'); await p.waitForTimeout(300)
  ok(await p.evaluate(() => S.state.tasks.some((t) => t.title === 'Купити чай')), 'думка додається з клавіатури')
  await p.locator('.card', { hasText: 'Підібрати звук' }).locator('.nail').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(1500); ok(await p.evaluate(() => S.state.tasks.find((t) => t.title.startsWith('Підібрати')).state === 'done'), 'справа закривається клавішею Enter')
  await p.keyboard.press('Escape'); ok(p.errs.length === 0, 'помилок немає ' + p.errs.join('; ')); await p.close() }

console.log('телефон, палець')
{ const p = await page({ width: 390, height: 844 }, { hasTouch: true, isMobile: true })
  const cdp = await p.context().newCDPSession(p), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await p.locator('.sea-open').tap(); await p.waitForTimeout(700)
  const f = await mid(p.locator('.log', { hasText: 'Звірити рахунки' })); await T('touchStart', f.x, f.y); await p.waitForTimeout(320); for (let i = 1; i <= 14; i++) { await T('touchMove', f.x - i * 3, f.y + (430 - f.y) * i / 14); await p.waitForTimeout(24) } await p.screenshot({ path: '/home/user/work/s/t-drag.png' }); await T('touchEnd'); await p.waitForTimeout(700)
  ok((await today(p)).includes('Звірити рахунки'), 'утримати й перетягнути з води на аркуш')
  await p.locator('.sea-open').tap(); await p.waitForTimeout(600); const y0 = await p.locator('.sea-body').evaluate((e) => e.scrollTop); await T('touchStart', 200, 600); for (let i = 1; i <= 8; i++) { await T('touchMove', 200, 600 - i * 40); await p.waitForTimeout(16) } await T('touchEnd'); await p.waitForTimeout(300)
  ok((await p.locator('.sea-body').evaluate((e) => e.scrollTop)) > y0 + 60, 'швидкий рух пальцем гортає, а не тягне')
  await p.evaluate(() => mockGo('over')); await p.waitForTimeout(500); await p.locator('.act', { hasText: 'Зняти' }).tap(); await p.waitForTimeout(800)
  ok(await p.evaluate(() => S.left() >= 0 && !ui.pending), 'перевантаження: зняли одну, день знову в межі')
  await p.evaluate(() => mockGo('over')); await p.waitForTimeout(500); await p.locator('.act', { hasText: 'Усе одно' }).tap(); await p.waitForTimeout(400); ok(await p.evaluate(() => S.state.debt2 === 45), 'усе одно взяли: завтра метр коротший на 45 хв'); await p.locator('.act', { hasText: 'Гаразд' }).tap()
  await p.evaluate(() => mockGo('over')); await p.waitForTimeout(500); await p.locator('.act', { hasText: 'Розпиляти' }).tap(); await p.waitForTimeout(400); await p.screenshot({ path: '/home/user/work/s/t-cut.png' }); await p.locator('.acts .act', { hasText: 'Розпиляти' }).tap(); await p.waitForTimeout(700); ok(await p.evaluate(() => S.state.tasks.some((t) => t.stack === 'Перевірити дослід на нових даних')), 'розпил дає три частини')
  await p.evaluate(() => mockGo('stuck')); await p.waitForTimeout(500); await p.locator('button', { hasText: 'Уже не треба' }).tap(); await p.waitForTimeout(1400); ok(!(await p.evaluate(() => S.state.tasks.some((t) => t.title.startsWith('Перевірити дослід')))), 'кістка: причина «уже не треба» відпускає справу')
  const small = await p.evaluate(() => [...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.offsetParent && (r.height < 40 || r.width < 40) }).map((e) => e.textContent.slice(0, 20) + ' ' + Math.round(e.getBoundingClientRect().width) + '×' + Math.round(e.getBoundingClientRect().height)))
  console.log('  кнопки менші за 40:', small.join(', ') || 'немає')
  ok(p.errs.length === 0, 'помилок немає ' + p.errs.join('; ')); await p.close() }

console.log('спокійний рух')
{ const p = await page({ width: 390, height: 844 }, { hasTouch: true, reducedMotion: 'reduce' }); const t0 = Date.now(); await p.locator('.nail').nth(1).tap(); await p.locator('.chain').waitFor(); ok(true, `закрито за ${Date.now() - t0} мс`); await p.evaluate(() => mockGo('launch')); await p.waitForTimeout(1200); ok(await p.locator('.launch').isVisible(), 'завершення цілі показано без руху'); ok(p.errs.length === 0, 'помилок немає ' + p.errs.join('; ')); await p.close() }
await b.close(); console.log(bad ? `не пройшло: ${bad}` : 'усе пройшло'); process.exit(bad ? 1 : 0)
