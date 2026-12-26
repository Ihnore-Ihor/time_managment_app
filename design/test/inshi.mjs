// node test/inshi.mjs   короткий прохід макетів «Осадка» й «Каюта»: перетягування, закриття, перевантаження, причини, спокій
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let pw; try { pw = require('playwright') } catch { pw = require('/opt/node22/lib/node_modules/playwright') }
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
let bad = 0; const out = {}
async function run(name, C, size, o) {
  const log = (out[`${name} ${size.width}`] = []), ok = (c, m) => { if (!c) bad++; log.push((c ? '  так  ' : '  НІ   ') + m) }
  const p = await b.newPage({ viewport: size, ...o }), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()))
  const go = async (id) => { await p.evaluate((i) => mockGo(i), id); await p.waitForTimeout(600) }, today = () => p.evaluate(() => S.today().map((t) => t.title)), mid = async (l) => { const r = await l.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
  await p.goto(new URL(`../concepts/${name}/index.html?clean`, import.meta.url).href); await p.waitForTimeout(700)
  const cdp = o.hasTouch && (await p.context().newCDPSession(p)), T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const drag = async (f, t) => { if (cdp) { await T('touchStart', f.x, f.y); await p.waitForTimeout(320); for (let i = 1; i <= 12; i++) { await T('touchMove', f.x + ((t.x - f.x) * i) / 12, f.y + ((t.y - f.y) * i) / 12); await p.waitForTimeout(45) } await p.waitForTimeout(200); await T('touchEnd') } else { await p.mouse.move(f.x, f.y); await p.mouse.down(); for (let i = 1; i <= 12; i++) { await p.mouse.move(f.x + ((t.x - f.x) * i) / 12, f.y + ((t.y - f.y) * i) / 12); await p.waitForTimeout(45) } await p.mouse.up() } await p.waitForTimeout(1100) }
  await go(C.sea?.(size) ?? 'sea'); await drag(await mid(p.locator(C.item, { hasText: 'Звірити рахунки' }).first()), { x: size.width * C.drop[0], y: size.height * C.drop[1] }); ok((await today()).includes('Звірити рахунки'), 'перетягнути справу на сьогодні')
  await go('day'); await p.locator(C.card, { hasText: 'Зарядка' }).locator(C.done).click(); await p.waitForTimeout(1500); ok(await p.evaluate(() => by('Зарядка').state === 'done'), 'закрити справу'); ok((await p.evaluate(() => S.load())) === 195, 'зроблене не звільняє місця')
  await go('over'); await p.waitForTimeout(400); await p.locator('.act', { hasText: C.off }).click(); await p.waitForTimeout(900); ok(await p.evaluate(() => S.left() >= 0 && !ui.pending), 'перевантаження: зняти одну')
  await go('over'); await p.waitForTimeout(400); await p.locator('.act', { hasText: 'Не брати' }).click(); await p.waitForTimeout(500); ok((await today()).length === 4, 'перевантаження: не брати')
  await go('launch'); await p.waitForTimeout(2600); ok(await p.locator('.veil h2').isVisible(), 'ціль завершено'); await p.locator('.veil .act').click(); await p.waitForTimeout(1600); ok(await p.evaluate(() => S.state.goals.length === 2), 'завершена ціль іде зі списку')
  await go('evening'); await p.waitForTimeout(size.width > 1000 ? 6500 : 3000); const n = await p.evaluate(async () => { let k = 0; const r = requestAnimationFrame; window.requestAnimationFrame = (f) => { k++; return r(f) }; await new Promise((s) => setTimeout(s, 1500)); window.requestAnimationFrame = r; return k }); ok(n === 0, `кадрів у спокої: ${n}`)
  await go('day'); const small = await p.evaluate(() => [...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility === 'visible' && !e.closest('[inert]') && (r.height < 40 || r.width < 40) }).map((e) => (e.textContent || e.ariaLabel || '').slice(0, 24) + ' ' + Math.round(e.getBoundingClientRect().width) + '×' + Math.round(e.getBoundingClientRect().height))); log.push('  кнопки менші за 40: ' + (small.join(', ') || 'немає'))
  ok(!errs.length, 'помилок немає ' + errs.join('; ')); await p.close()
}
const O = { sea: (z) => (z.width > 1000 ? 'day' : 'sea'), item: '.swim', card: '.crate', done: '.knot', off: 'За борт', drop: [0.42, 0.5] }, K = { item: '.echo', card: '.card', done: '.punch', off: 'Прибрати', drop: [0.5, 0.62] }
await Promise.all([run('osadka', O, { width: 390, height: 844 }, { hasTouch: true, isMobile: true }), run('osadka', O, { width: 1440, height: 900 }, {}), run('kaiuta', K, { width: 390, height: 844 }, { hasTouch: true, isMobile: true })]); await run('kaiuta', K, { width: 1440, height: 900 }, {})
for (const [k, l] of Object.entries(out)) console.log(k + '\n' + l.join('\n')); await b.close(); console.log(bad ? `не пройшло: ${bad}` : 'усе пройшло'); process.exit(bad ? 1 : 0)
