/** Спільне для наскрізних перевірок: сервер зі збіркою app/dist, браузер, зсунутий годинник, дії людини. */
import { spawn } from 'node:child_process'
import { cpSync, createReadStream, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let pw; try { pw = require('playwright') } catch { pw = require('/opt/node22/lib/node_modules/playwright') }

export const DIST = fileURLToPath(new URL('../dist', import.meta.url))
export const FILE = fileURLToPath(new URL('../dist-file/index.html', import.meta.url))
if (!existsSync(join(DIST, 'index.html'))) throw new Error('Спершу збірка: npm run build')

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
/** Простий сервер. root можна підмінити на ходу: так перевіряється нова версія. */
export async function serve(root = DIST) {
  const site = { root, hits: 0 }
  const server = createServer((q, r) => {
    site.hits++
    const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)), file = join(site.root, path.endsWith('/') ? path + 'index.html' : path)
    if (path.startsWith('/api') || !file.startsWith(site.root) || !existsSync(file) || !statSync(file).isFile()) { r.writeHead(404).end(); return }
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
    createReadStream(file).pipe(r)
  })
  await new Promise(ok => server.listen(0, '127.0.0.1', ok))
  site.url = `http://127.0.0.1:${server.address().port}/`
  site.stop = () => new Promise(ok => { server.closeAllConnections(); server.close(ok) })
  return site
}

const SERVER = fileURLToPath(new URL('../../server', import.meta.url))
export const noServer = !existsSync(join(SERVER, 'node_modules/wrangler')) && 'спершу npm ci у теці server'
/** Справжній сервер програми на цьому компʼютері: з входом, пристроями й запрошеннями. Код власника TEST-0000-TEST. */
export async function backend() {
  const dir = mkdtempSync(join(tmpdir(), 'plavnyk-sync-')), site = join(dir, 'site')
  cpSync(DIST, site, { recursive: true }); cpSync(join(SERVER, 'public/_headers'), join(site, '_headers'))
  // Кілька тестів піднімають свої сервери водночас: порти в кожного вільні, а хто все ж зіткнувся, той пробує ще раз.
  const free = () => new Promise(done => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => done(port)) }) })
  let log = ''
  for (let turn = 0; turn < 3; turn++) {
    const [port, inspector] = [await free(), await free()], url = `http://localhost:${port}/`
    let over = false
    const server = spawn(process.execPath, [join(SERVER, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--local', '--port', String(port), '--inspector-port', String(inspector), '--assets', site, '--persist-to', join(dir, 'state'), '--var', 'OWNER_CODE:TEST-0000-TEST'], { cwd: SERVER, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
    server.stdout.on('data', d => (log += d)); server.stderr.on('data', d => (log += d)); server.on('exit', () => { over = true })
    const kill = async () => { try { process.kill(-server.pid, 'SIGTERM') } catch {} await new Promise(r => setTimeout(r, 300)) }
    for (let i = 0; i < 160 && !over; i++) { if (await fetch(`${url}api/health`).then(r => r.ok, () => false)) return { url, stop: async () => { await kill(); rmSync(dir, { recursive: true, force: true }) } }; await new Promise(r => setTimeout(r, 250)) }
    await kill()
  }
  rmSync(dir, { recursive: true, force: true }); throw new Error(`сервер не піднявся\n${log.slice(-1500)}`)
}

// LANG: без нього Chromium у контейнері не може назвати файл кирилицею.
// full: повний Chromium без вікна; скорочений сповіщень не вміє.
export const launch = ({ full = false } = {}) => pw.chromium.launch({ ...(full && { channel: 'chromium' }), env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
export const SIZES = { phone: [390, 844], tablet: [820, 1180], desk: [1440, 900], small: [320, 640], land: [844, 390] }
/** Понеділок, 9 ранку в Києві: перевірки не залежать від того, коли їх пустили. */
export const MONDAY = Date.parse('2026-12-21T09:00:00+02:00')

export async function person(browser, mode = 'phone', { at = MONDAY, calm = true, theme = 'night', lang = 'uk', ctx: extra = {} } = {}) {
  const [width, height] = SIZES[mode], touch = mode !== 'desk'
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: 'uk-UA', timezoneId: 'Europe/Kyiv', reducedMotion: calm ? 'reduce' : 'no-preference', ...extra })
  await ctx.addInitScript(([start, look, lang]) => {
    const Real = Date, k = 'e2e:shift'
    let shift = Number(localStorage.getItem(k) ?? NaN)
    if (Number.isNaN(shift)) { shift = start - Real.now(); localStorage.setItem(k, shift); localStorage.setItem('plavnyk:theme', look); if (lang) localStorage.setItem('plavnyk:lang', lang) }
    globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift) } static now() { return Real.now() + shift } }
    globalThis.jump = ms => { shift += ms; localStorage.setItem(k, shift) }
  }, [at, theme, lang])
  const page = await ctx.newPage()
  page.setDefaultTimeout(6000)
  page.errors = []
  page.on('pageerror', e => page.errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && !/api\/|Failed to load resource/.test(m.text())) page.errors.push(m.text()) })
  page.mode = mode
  return { ctx, page }
}

export const ready = p => p.waitForSelector('#app', { timeout: 15_000 })
export const visit = async (p, url, hash = '') => { await p.goto(`${url}?dev${hash}`); await ready(p) }
/** Дотик пальцем на телефоні й планшеті, мишею на комп'ютері. */
export const hit = (p, l) => { const one = (typeof l === 'string' ? p.locator(l) : l).filter({ visible: true }).first(); return p.mode === 'desk' ? one.click({ timeout: 6000 }) : one.tap({ timeout: 6000 }) }
export const btn = (p, name, inside) => (inside ? p.locator(inside) : p).getByRole('button', { name, exact: typeof name === 'string' })
export const press = (p, name, inside) => hit(p, btn(p, name, inside))
export const bar = p => p.locator('.tc-bar[data-open]')
/** Гніздо справи: у смужці дій воно відкриває вікно справи, у самому вікні перемикає його. */
export const slot = async (p, of) => { const box = await p.locator('dialog .slots').count() ? 'dialog' : '.tc-bar'; await hit(p, `${box} .slot[data-slot=${of}]`); await p.locator(`dialog .slot[data-slot=${of}][aria-pressed=true]`).waitFor() }
export const card = (p, title) => p.locator(`li.tc-card:has(.tc-title:text-is("${title}"))`)
export const rest = p => p.waitForFunction(() => !document.querySelector('.tc-fly, .tc-board'), null, { timeout: 4000 })

/** Стан очима даних, а не екрана: щоб перевіряти, що збереглось, а не що намалювалось. */
export const data = (p, f, arg) => p.evaluate(`(${f})(window.plavnyk, ${JSON.stringify(arg ?? null)})`)
export const titles = (p, zone) => p.locator(zone === 'day' ? '.sheet li.tc-card' : '.water li.tc-card').evaluateAll(l => l.map(x => x.querySelector('.tc-title')?.textContent ?? x.textContent))
export const onDay = p => data(p, a => (a.view.byDay.get(a.view.day) ?? []).filter(x => x.offAt === null).map(x => a.view.world.cards[x.cardId].title))
export const cardOf = (p, title) => data(p, (a, t) => Object.values(a.db.world().cards).find(c => c.title === t) ?? null, title)
export const saved = p => p.evaluate(() => window.plavnyk.db.flush())

/** Знайомство позаду, вода порожня, день уже почато. */
export const own = p => data(p, a => { a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }]); a.over(null); a.present() })
export const world = p => data(p, a => JSON.stringify(a.db.world()))
export const lesson = p => data(p, a => a.ui.lesson && `${a.ui.lesson.ch}:${a.ui.lesson.step}`)


/* ---------- пробне плавання ---------- */

/** Записка стоїть, світло на місці (або кроку світло не треба), попередній крок уже минув. */
export const settled = (p, was) => p.waitForFunction(was => {
  const l = window.plavnyk.ui.lesson, c = document.querySelector('.coach')
  if (!l) return 'end'
  const say = c?.querySelector('p').textContent, key = `${l.ch}:${l.step}|${say}`
  if (!c || key === was || c.matches('.did') || c.style.visibility === 'hidden') return false
  const s = document.querySelector('.spot'), box = e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }, free = `${l.ch}:${l.step}` === '2:4'
  if (!s && !free) return false
  const spot = s && box(s), old = window.lastSpot; window.lastSpot = JSON.stringify(spot)
  if (old !== window.lastSpot) return false
  return { key, at: `${l.ch}:${l.step}`, say, spot, note: box(c), told: !!c.querySelector('.act.main') }
}, was, { polling: 90, timeout: 6000 }).then(h => h.jsonValue())

/** Відкрита програма питає сервер раз на хвилину; тут не чекаємо, а кличемо звірку самі. */
export const ask = p => data(p, a => void a.db.live.sync.engine.sync())
export const until = async (p, title) => p.waitForFunction(t => { const a = window.plavnyk; window.asked = (window.asked ?? 0) + 1; if (window.asked % 5 === 0) void a.db.live.sync.engine.sync(); return Object.values(a.db.world().cards).some(c => c.title === t) }, title, { timeout: 12_000, polling: 200 })
  .catch(async () => { throw new Error(`«${title}» не дійшло: ${await data(p, a => JSON.stringify(a.db.live.sync.engine.status()))}, ${await p.locator('dialog').innerText().catch(() => '')}`.slice(0, 500)) })
