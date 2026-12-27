// Поведінка в справжньому браузері. Перевірки незалежні й ідуть паралельно, разом близько хвилини.
import { build } from 'esbuild'
import { createServer } from 'node:http'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { GL, pw } from '../scripts/shots.mjs'

const root = fileURLToPath(new URL('..', import.meta.url)), OUT = root + '.out/', DEMO = `file://${OUT}demo.html`, only = process.argv[2]
await build({ entryPoints: [root + 'test/leak.ts'], bundle: true, format: 'iife', outfile: OUT + 'leak.js', jsx: 'automatic', logLevel: 'error' })
writeFileSync(OUT + 'leak.html', '<!doctype html><meta charset="utf-8"><script src="leak.js"></script>')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' }
let slow = 0
const server = createServer((q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html'; const f = OUT + 'split' + p; if (!existsSync(f)) return r.writeHead(404).end(); const go = () => { r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'text/plain', 'cache-control': 'no-store' }); r.end(readFileSync(f)) }; p.startsWith('/c-') && slow ? setTimeout(go, slow) : go() })
await new Promise((ok) => server.listen(0, ok))
const HTTP = `http://localhost:${server.address().port}/`

const browser = await pw().chromium.launch({ args: GL })
const COUNT = () => { // рахує кожне малювання й кожен створений контекст
  window.draws = 0; window.contexts = 0; window.frames3d = 0
  const v = WebGL2RenderingContext.prototype.blitFramebuffer; WebGL2RenderingContext.prototype.blitFramebuffer = function (...a) { window.frames3d++; return v.apply(this, a) } // раз на кадр: полотно зі згладжуванням
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { window.draws++; return f.apply(this, a) } }
  const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { const c = g.call(this, t, ...a); if (c && /webgl/.test(t)) window.contexts++; return c }
}
const fail = (m) => { throw new Error(m) }, eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${m}: очікував ${JSON.stringify(b)}, маю ${JSON.stringify(a)}`) }
const tests = []
const test = (name, opt, f) => { if (!only || name.includes(only)) tests.push({ name, opt, f }) }
const ready = (p) => p.waitForSelector('.sea[data-ready]', { timeout: 40000 })
const look = (p) => p.getAttribute('.sea', 'data-look')
/** Чекає, доки світ сам завмре. */
const rest = async (p, ms = 700) => { for (let i = 0; i < 80; i++) { const a = await p.evaluate(() => window.draws); await p.waitForTimeout(ms); if (a === (await p.evaluate(() => window.draws))) return } fail('світ не завмирає') }

test('у спокої нуль кадрів', { w: 390, h: 844 }, async (p) => {
  await p.goto(DEMO); await ready(p); await rest(p)
  const a = await p.evaluate(() => window.draws); await p.waitForTimeout(3000); const b = await p.evaluate(() => window.draws)
  eq(b - a, 0, 'малювань за 3 с'); if (!a) fail('узагалі не малювало')
  eq(await p.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').length), 0, 'анімацій CSS')
  await p.click('.sea-labels button >> nth=2'); await p.waitForTimeout(400)
  if ((await p.evaluate(() => window.draws)) === b) fail('дотик не розбудив світ')
  return `намальовано ${a} викликів до спокою, далі 0`
})
/** Годинник сторінки в наших руках: лічба кадрів не залежить від того, як швидко малює процесор. */
const alive = async (p, q = '') => { await p.clock.install({ time: 0 }); await p.clock.pauseAt(1000); await p.goto(`${DEMO}?live${q}`); for (let i = 0; i < 400 && !(await p.$('.sea[data-ready]')); i++) { await p.clock.runFor(50); await p.waitForTimeout(25) } await p.clock.runFor(3000) }
const frames = async (p, ms) => { const n = () => p.evaluate(() => window.frames3d), a = await n(); await p.clock.runFor(ms); return (await n()) - a }
test('живе море: до 30 кадрів на секунду, а вимкнене стихає до нуля', { w: 240, h: 320 }, async (p) => {
  await alive(p, '&s=pier'); const n = await frames(p, 1000); if (n < 20 || n > 34) fail(`кадрів за секунду: ${n}`)
  await p.click('text=Вигляд'); await p.click('.menu >> text=Живе море'); await p.clock.runFor(6000); eq(await frames(p, 3000), 0, 'кадрів після вимкнення')
  await p.click('.menu >> text=Живе море'); await p.clock.runFor(500); if (!(await frames(p, 500))) fail('не ожило знову')
  return `${n} кадрів на секунду`
})
test('живе море на слабкому пристрої саме стає', { w: 240, h: 320 }, async (p) => {
  await alive(p, '&s=pier'); for (let i = 0; i < 64; i++) await p.clock.fastForward(110)
  await p.clock.runFor(6000); eq(await frames(p, 3000), 0, 'кадрів за 3 с'); await p.click('nav >> text=Гавань'); await p.clock.runFor(300); if (!(await frames(p, 300))) fail('дотик більше не оживляє світ')
})
test('зменшений рух сильніший за живе море', { w: 300, h: 420, ctx: { reducedMotion: 'reduce' } }, async (p) => { await p.goto(DEMO + '?live'); await ready(p); eq(await look(p), 'flat', 'вигляд'); eq(await p.locator('canvas').count(), 0, 'полотен') })
test('зменшений рух: плаский вигляд, усі дії працюють', { w: 390, h: 844, ctx: { reducedMotion: 'reduce' } }, async (p) => {
  await p.goto(DEMO + '?ready'); await ready(p); eq(await look(p), 'flat', 'вигляд'); await p.click('text=Спустити на воду'); await p.waitForSelector('.sea-sail')
  await p.goto(DEMO); await p.click('.sea-labels button:has-text("Гроші")'); await p.click('text=Прибити дошку'); eq(await p.textContent('.sea-labels button:has-text("Гроші") span'), '2 з 3', 'стан')
  eq(await p.evaluate(() => window.draws), 0, 'малювань WebGL'); eq(await p.locator('canvas').count(), 0, 'полотен')
})
test('без WebGL: плаский вигляд і пояснення', { w: 820, h: 1180, init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a) } } }, async (p) => {
  await p.goto(DEMO); await ready(p); eq(await look(p), 'flat', 'вигляд'); await p.waitForSelector('text=Браузер не дає 3D')
  await p.click('nav >> text=Кістка в горлі'); await p.click('.sea-labels button:has-text("Страшно")'); await p.click('text=Витягти'); await p.waitForSelector('text=Причина знайдена: страшно')
})
test('втрачений контекст: плаский вигляд без збою', { w: 390, h: 844 }, async (p) => {
  await p.goto(DEMO); await ready(p)
  await p.evaluate(() => document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
  await p.waitForSelector('.sea[data-look="flat"]'); await p.waitForSelector('text=3D зупинилося'); await p.click('.sea-labels button >> nth=0'); await p.waitForSelector('.sea-labels button[aria-pressed="true"]')
})
test('шість разів туди й назад: одне полотно, без витоку контекстів', { w: 300, h: 500 }, async (p) => {
  await p.goto(DEMO); await ready(p); await p.click('text=Вигляд')
  for (let i = 0; i < 6; i++) { await p.click('.menu >> text=Плаский'); await p.waitForSelector('canvas', { state: 'detached' }); await p.click(".menu >> text=Об'єм"); await p.waitForSelector('canvas') }
  await p.waitForFunction(() => document.querySelector('.sea').dataset.look === 'volume' && document.querySelector('.sea').dataset.ready); eq(await p.locator('canvas').count(), 1, 'полотен')
  await p.evaluate(() => window.unmount()); eq(await p.locator('canvas').count(), 0, 'полотен після закриття')
})
test("відеопам'ять повертається", { w: 300, h: 300 }, async (p) => {
  await p.goto(`file://${OUT}leak.html`); await p.waitForFunction(() => window.leak, null, { timeout: 50000 })
  const r = await p.evaluate(() => window.leak); for (const x of r) eq(x.slice(3), [0, 0, 0], 'лишилось геометрій, текстур, програм')
  return `під час роботи ${r[0][0]} геометрій, після закриття 0`
})
for (const [w, h] of [[390, 844], [320, 568]]) test(`вісім напрямків на ${w}×${h}: кнопки під палець`, { w, h, ctx: { hasTouch: true, isMobile: true } }, async (p) => {
  const min = h < 600 ? 38 : 48, note = [] // на найменшому екрані вісім рядків нижчі, але рівні й без накладань
  for (const s of ['yard', 'bone', 'harbour']) {
    await p.goto(`${DEMO}?many&s=${s}`); await ready(p); await p.waitForFunction((n) => document.querySelectorAll('.sea-labels button').length === n && document.querySelector('.sea-lines'), s === 'harbour' ? 9 : 8); await p.waitForTimeout(400)
    const r = await p.evaluate(() => [...document.querySelectorAll('.sea-labels button')].map((b) => { const q = b.getBoundingClientRect(); return { t: b.textContent, x: q.x, y: q.y, r: q.right, b: q.bottom, h: q.height, w: q.width } }))
    const bar = await p.evaluate(() => document.querySelector('.bar').getBoundingClientRect().top)
    eq(r.length, s === 'harbour' ? 9 : 8, 'кнопок ' + s)
    for (const a of r) { if (a.h < min - 0.5 || a.w < 44) note.push(`${s} «${a.t}» ${a.w | 0}×${a.h | 0}`); if (a.x < -1 || a.r > w + 1 || a.y < 50 || a.b > bar + 3) note.push(`${s} «${a.t}» за межею`); for (const b of r) if (a !== b && Math.min(a.r, b.r) - Math.max(a.x, b.x) > 3 && Math.min(a.b, b.b) - Math.max(a.y, b.y) > 1) note.push(`${s} «${a.t}» на «${b.t}»`) }
  }
  if (note.length) fail(note.join('; '))
})
test('дотик по човну й по ребру вибирає', { w: 390, h: 844, ctx: { hasTouch: true, isMobile: true } }, async (p) => {
  for (const [s, dx] of [['yard', -40], ['bone', -30]]) {
    await p.goto(`${DEMO}?s=${s}`); await ready(p); await p.waitForSelector('.sea-lines rect'); await p.waitForTimeout(300)
    const at = await p.evaluate(() => { const r = document.querySelectorAll('.sea-lines rect')[2]; return [+r.getAttribute('x') + 3, +r.getAttribute('y') + 3] })
    await p.touchscreen.tap(at[0] + dx * 0.3, at[1]); await p.waitForSelector('.sea-labels button[aria-pressed="true"]')
    eq(await p.evaluate(() => [...document.querySelectorAll('.sea-labels button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')), 2, 'вибрано на ' + s)
  }
})
test('клавіатура: Tab і Enter', { w: 1180, h: 820 }, async (p) => {
  await p.goto(DEMO); await ready(p); await p.focus('.sea-labels button >> nth=1'); await p.keyboard.press('Enter'); await p.waitForSelector('.sea-labels button[aria-pressed="true"]')
  if (!(await p.getAttribute('.sea-view', 'aria-label')).includes('на стапелі')) fail('немає опису для читача екрана')
})
test('спуск: стук, вода, вітрило; дотик проминає', { w: 390, h: 844 }, async (p) => {
  await p.goto(DEMO + '?ready'); await ready(p); await p.click('text=Спустити на воду'); await p.waitForFunction(() => window.beats.includes('sail'), null, { timeout: 40000 })
  eq((await p.evaluate(() => window.beats)).filter((b) => ['knock', 'splash', 'sail'].includes(b)), ['knock', 'splash', 'sail'], 'порядок')
  await p.goto(DEMO + '?ready'); await ready(p); await p.click('text=Спустити на воду'); await p.waitForFunction(() => window.beats.includes('knock')); await p.mouse.click(150, 300); await p.waitForTimeout(1500)
  eq((await p.evaluate(() => window.beats)).includes('splash'), false, 'після пропуску сплеску')
})
test('у воду світ пливе вже пікселями', { w: 390, h: 844 }, async (p) => {
  await p.goto(DEMO); await ready(p); const wide = await p.evaluate(() => document.querySelector('canvas').width)
  await p.click('nav >> text=Вода'); await p.waitForFunction((w) => document.querySelector('canvas').width < w / 2, wide, { timeout: 20000 }); eq(await look(p), 'pixel', 'вигляд')
  await p.click('nav >> text=Верф'); await p.waitForFunction((w) => document.querySelector('canvas').width === w, wide, { timeout: 20000 }); eq(await p.evaluate(() => window.contexts <= 2), true, 'нових контекстів немає')
})
test('без мережі: 3D є після першого відкриття', { w: 390, h: 844 }, async (p) => {
  slow = 1200; await p.goto(HTTP); await p.waitForSelector('svg.sea-flat'); eq(await p.locator('.sea[data-ready]').count(), 0, 'поки 3D їде, видно плаский'); await ready(p); slow = 0
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(async () => (await (await caches.open('sea-1')).keys()).length >= 4)
  await p.context().setOffline(true); await p.reload(); await ready(p); eq(await look(p), 'volume', 'вигляд без мережі')
})

let bad = 0; const queue = [...tests], t0 = Date.now()
const run = async () => { let t; while ((t = queue.shift())) {
  const c = await browser.newContext({ viewport: { width: t.opt.w, height: t.opt.h }, ...t.opt.ctx }), p = await c.newPage(), errs = [], s = Date.now()
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || /Too many active WebGL/.test(m.text())) errs.push(m.text()) })
  await p.addInitScript(COUNT); if (t.opt.init) await p.addInitScript(t.opt.init); p.setDefaultTimeout(20000)
  try { const note = await t.f(p); const real = errs.filter((e) => !/Context Lost|favicon/i.test(e)); if (real.length) fail('помилки сторінки: ' + real.slice(0, 2).join(' | ')); console.log(`✓ ${t.name}${note ? ` (${note})` : ''} ${((Date.now() - s) / 1000).toFixed(1)} с`) } catch (e) { bad++; console.log(`✗ ${t.name}: ${e.message.split('\n')[0]}`); await p.screenshot({ path: OUT + `fail-${bad}.png` }).catch(() => {}) }
  await c.close()
} }
await Promise.all(Array.from({ length: 4 }, run))
await browser.close(); server.close(); console.log(`${tests.length - bad} з ${tests.length}, ${((Date.now() - t0) / 1000).toFixed(0)} с`); process.exit(bad ? 1 : 0)
