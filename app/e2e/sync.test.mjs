/** Сервер із тими самими правилами безпеки, що й після публікації: власник, другий пристрій, друг, загублений телефон. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { fileURLToPath } from 'node:url'
import { DIST, cardOf, data, launch, person, press, ready, visit } from './kit.mjs'

const SERVER = fileURLToPath(new URL('../../server', import.meta.url)), port = 8900 + Math.floor(Math.random() * 90), url = `http://localhost:${port}/`
const skip = !existsSync(join(SERVER, 'node_modules/wrangler')) && 'спершу npm ci у теці server'
let b, dir, server, log = ''
before(async () => {
  if (skip) return
  dir = mkdtempSync(join(tmpdir(), 'plavnyk-sync-')); const site = join(dir, 'site')
  cpSync(DIST, site, { recursive: true }); cpSync(join(SERVER, 'public/_headers'), join(site, '_headers'))
  server = spawn(process.execPath, [join(SERVER, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--local', '--port', String(port), '--assets', site, '--persist-to', join(dir, 'state'), '--var', 'OWNER_CODE:TEST-0000-TEST'], { cwd: SERVER, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } })
  server.stdout.on('data', d => (log += d)); server.stderr.on('data', d => (log += d))
  b = await launch({ full: true })
  for (let i = 0; i < 120; i++) { if (await fetch(`${url}api/health`).then(r => r.ok, () => false)) return; await new Promise(r => setTimeout(r, 250)) }
  throw new Error(`сервер не піднявся\n${log.slice(-1500)}`)
})
after(async () => { await b?.close(); try { process.kill(-server.pid, 'SIGTERM') } catch {} await new Promise(r => setTimeout(r, 300)); if (dir) rmSync(dir, { recursive: true, force: true }) })

const now = Date.now() // сервер живе за справжнім годинником
const device = (mode, name) => person(b, mode, { at: now }).then(x => ({ ...x, name }))
const open = async d => { await visit(d.page, url); return d.page }
/** Відкрита програма питає сервер раз на хвилину; тут не чекаємо, а кличемо звірку самі. */
const ask = p => data(p, a => void a.db.live.sync.engine.sync())
const until = async (p, title) => p.waitForFunction(t => { const a = window.plavnyk; window.asked = (window.asked ?? 0) + 1; if (window.asked % 5 === 0) void a.db.live.sync.engine.sync(); return Object.values(a.db.world().cards).some(c => c.title === t) }, title, { timeout: 12_000, polling: 200 })
  .catch(async () => { throw new Error(`«${title}» не дійшло: ${await data(p, a => JSON.stringify(a.db.live.sync.engine.status()))}, ${await p.locator('dialog').innerText().catch(() => '')}`.slice(0, 500)) })
const enter = async (p, way, fields) => {
  await press(p, 'Маю код або запрошення'); await press(p, way)
  for (const [k, v] of Object.entries(fields)) await p.getByLabel(k).fill(v)
  await press(p, 'Увійти')
}

test('власник, другий пристрій, друг і загублений телефон', { skip, timeout: 110_000 }, async t => {
  const mac = await device('desk'), phone = await device('phone'), pal = await device('phone')
  const p = await open(mac), q = await open(phone), f = await open(pal)

  await t.test('власник входить кодом і бачить дванадцять слів', async () => {
    await enter(p, 'Маю запрошення чи код власника', { 'Код запрошення або власника': 'test 0000 test', 'Як тебе називати': 'Я', 'Назва цього пристрою': 'Mac' })
    await p.locator('.words li').nth(11).waitFor()
    assert.equal(await p.locator('.words li').count(), 12)
    await press(p, 'Слова записано', 'dialog')
    await p.getByText(/Я, Mac/).waitFor()
  })

  await t.test('другий пристрій за кодом бачить те саме, без мережі пише своє', async () => {
    await press(p, 'Додати пристрій')
    const code = await p.locator('.code-box b').innerText()
    await data(p, a => a.capture('Записано на Mac'))
    await enter(q, 'Маю код з іншого пристрою', { 'Код, 8 знаків': code, 'Назва цього пристрою': 'Телефон' })
    await until(q, 'Записано на Mac')
    await phone.ctx.setOffline(true)
    await data(q, a => { a.over(null); a.capture('У літаку') }); await data(p, a => a.capture('Тим часом удома'))
    await phone.ctx.setOffline(false)
    await Promise.all([until(p, 'У літаку'), until(q, 'Тим часом удома')])
  })

  await t.test('той самий текст змінено на двох пристроях: видно обидві версії, людина обирає', async () => {
    const step = (d, text) => data(d, (a, text) => { const c = Object.values(a.db.world().cards).find(c => c.title === 'Записано на Mac'); a.edit(c.id, { firstStep: text }) }, text)
    await phone.ctx.setOffline(true)
    await step(q, 'Знайти папку'); await q.waitForTimeout(50); await step(p, 'Відкрити пошту'); await p.waitForTimeout(50); await ask(p); await p.waitForTimeout(600)
    await phone.ctx.setOffline(false); await ask(q)
    await q.waitForFunction(() => window.plavnyk.db.live.store.conflicts().length === 1, null, { timeout: 12_000 })
    await data(q, a => a.over({ k: 'card', id: Object.values(a.db.world().cards).find(c => c.title === 'Записано на Mac').id }))
    await q.getByText('На іншому пристрої записано інакше: «Знайти папку».').waitFor()
    await press(q, 'Взяти цю версію')
    await q.getByText(/записано інакше/).waitFor({ state: 'detached' })
    assert.equal((await cardOf(q, 'Записано на Mac')).firstStep, 'Знайти папку')
    await data(q, a => a.over(null)); await ask(q); await q.waitForTimeout(600); await ask(p)
    await p.waitForFunction(() => window.plavnyk.db.live.store.conflicts().length === 0 && Object.values(window.plavnyk.db.world().cards).some(c => c.firstStep === 'Знайти папку'), null, { timeout: 12_000 })
  })

  await t.test('повернути, як у файлі: те саме стає й на другому пристрої, дорога назад теж', async () => {
    const title = d => data(d, a => Object.values(a.db.world().cards).find(c => /^У літа/.test(c.title)).title), is = (d, x) => d.waitForFunction(x => { void window.plavnyk.db.live.sync.engine.sync(); return Object.values(window.plavnyk.db.world().cards).some(c => c.title === x) }, x, { timeout: 12_000, polling: 300 })
    const [file] = await Promise.all([p.waitForEvent('download'), press(p, 'Зберегти копію', 'dialog')]), path = join(dir, 'world.json'); await file.saveAs(path)
    // На телефоні зіпсували, і Mac дізнається про це аж тоді, коли звіряється перед поверненням.
    await data(q, a => { const c = Object.values(a.db.world().cards).find(c => c.title === 'У літаку'); a.act([{ table: 'cards', id: c.id, set: { title: 'У літа???' } }]) }); await ask(q); await q.waitForTimeout(600)
    await p.getByLabel('Файл, як у якому повернути').setInputFiles(path)
    await p.locator('dialog .back').getByText('У літа???').waitFor()
    await press(p, 'Повернути, як у файлі', '.paper-foot'); assert.equal(await title(p), 'У літаку')
    await is(q, 'У літаку')
    await press(p, 'Налаштування'); await press(p, /^Повернути, як було до того/); await is(q, 'У літа???')
    await data(p, a => { const c = Object.values(a.db.world().cards).find(c => c.title === 'У літа???'); a.act([{ table: 'cards', id: c.id, set: { title: 'У літаку' } }]) })
    await press(p, 'Налаштування')
    // Без мережі програма про це каже.
    await mac.ctx.setOffline(true); await p.getByLabel('Файл, як у якому повернути').setInputFiles(path)
    await p.getByText(/Зараз немає звʼязку із сервером/).waitFor()
    await mac.ctx.setOffline(false); await press(p, 'Закрити', 'dialog')
  })

  await t.test('друг за запрошенням має свій порожній простір', async () => {
    await press(p, 'Запросити'); await press(p, 'Створити код')
    await p.locator('.code-box').getByText(/^Запрошення/).waitFor()
    const code = await p.locator('.code-box b').innerText()
    await enter(f, 'Маю запрошення чи код власника', { 'Код запрошення або власника': code, 'Як тебе називати': 'Друг', 'Назва цього пристрою': 'Його телефон' })
    await f.locator('.words li').nth(11).waitFor()
    await data(f, a => a.capture('Таємниця друга')); await f.waitForTimeout(1500)
    assert.equal(await cardOf(f, 'Записано на Mac'), null)
    assert.equal(await cardOf(p, 'Таємниця друга'), null)
  })

  await t.test('сповіщення: пристрій підписується на сервері, змінює вибір і відписується', async () => {
    // Справжньої служби Google чи Apple тут немає: підписку браузера вигадано, решта шляху справжня.
    await mac.ctx.grantPermissions(['notifications'], { origin: new URL(url).origin })
    await p.evaluate(async () => {
      const text = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
      const { publicKey } = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
      const keys = { p256dh: text(await crypto.subtle.exportKey('raw', publicKey)), auth: text(crypto.getRandomValues(new Uint8Array(16))) }, endpoint = 'https://fcm.googleapis.com/fcm/send/e2e'
      let now = null
      PushManager.prototype.getSubscription = async () => now
      PushManager.prototype.subscribe = async o => (now = { endpoint, options: { applicationServerKey: o.applicationServerKey.slice().buffer }, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => { now = null; return true } })
    })
    const calls = []
    p.on('response', r => { if (/\/api\/push$/.test(r.url())) calls.push([r.request().method(), r.status(), r.request().postDataJSON()]) })
    await data(p, a => a.over({ k: 'settings' }))
    await press(p, 'Увімкнути на цьому пристрої')
    await p.getByText('Увімкнено, навіть коли програму закрито').waitFor()
    await p.getByLabel(/Показувати назви справ/).uncheck()
    await p.waitForTimeout(400)
    const puts = calls.filter(c => c[0] === 'PUT')
    assert.deepEqual(puts.map(c => [c[1], c[2].language, c[2].names]), [[200, 'uk', true], [200, 'uk', false]])
    assert.equal(calls.find(c => c[0] === 'GET')[1], 200)
    await press(p, 'Вимкнути тут')
    await p.getByText('На цьому пристрої вимкнено').waitFor()
    await p.waitForTimeout(300)
    assert.deepEqual(calls.at(-1).slice(0, 2), ['DELETE', 200])
  })

  await t.test('Claude: код із налаштувань, дозвіл на сторінці, справа на аркуші, відключення', async () => {
    // Те, що робить сам Claude: реєструється, просить дозвіл і міняє його на ключ.
    const back = 'https://claude.ai/api/mcp/auth_callback', secret = randomBytes(32).toString('base64url')
    const { client_id } = await fetch(`${url}api/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ redirect_uris: [back] }) }).then(r => r.json())
    const door = new URL(`${url}api/oauth/authorize`)
    for (const [k, v] of Object.entries({ response_type: 'code', client_id, redirect_uri: back, state: 's', code_challenge_method: 'S256', code_challenge: createHash('sha256').update(secret).digest('base64url') })) door.searchParams.set(k, v)

    const part = p.locator('.part', { has: p.getByRole('heading', { name: 'Claude' }) })
    await press(p, 'Показати код')
    const code = await part.locator('.code-box b').innerText()
    const site = await mac.ctx.newPage(); site.mode = 'desk'
    await site.goto(door.href)
    await site.getByLabel('Код із «Плавника»').fill(code.toLowerCase())
    const [sent] = await Promise.all([site.waitForResponse(r => r.request().method() === 'POST'), press(site, 'Дозволити')])
    const home = new URL(sent.headers().location)
    assert.equal(home.origin + home.pathname, back)
    const { access_token } = await fetch(`${url}api/oauth/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id, redirect_uri: back, code_verifier: secret, code: home.searchParams.get('code') }) }).then(r => r.json())
    // Програма вже вміє відкриватись без мережі, але адреси Claude собі не забирає.
    await site.goto(`${url}mcp`)
    assert.match(await site.locator('body').innerText(), /unauthorized/)
    await site.close()
    const claude = (name, args) => fetch(`${url}mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${access_token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })
    const said = async (name, args) => JSON.parse((await (await claude(name, args)).json()).result.content[0].text)

    // Програма помічає дозвіл сама, код зникає.
    await p.getByText(/^Claude, підключено/).waitFor({ timeout: 10_000 })
    assert.equal(await part.locator('.code-box').count(), 0)
    const plan = await said('get_plan', {})
    assert.equal(plan.zone, 'Europe/Kyiv')
    await said('add_tasks', { tasks: [{ title: 'Домовлено з Claude', estimate_min: 15 }] })
    await until(p, 'Домовлено з Claude')
    assert.equal(await cardOf(f, 'Домовлено з Claude'), null)

    await press(p, 'Відключити'); await press(p, 'Так, відключити')
    await p.getByText(/^Claude, підключено/).waitFor({ state: 'detached' })
    assert.equal((await claude('get_plan', {})).status, 401)
  })

  await t.test('загублений телефон: відключити й стерти', async () => {
    await press(p, 'Пристрої'); await press(p, 'Відключити й стерти'); await press(p, 'Так, стерти на ньому')
    await ask(q)
    await q.waitForFunction(() => Object.keys(window.plavnyk.db.world().cards).length === 0, null, { timeout: 12_000 })
    await q.reload(); await ready(q)
    assert.equal(await cardOf(q, 'Записано на Mac'), null)
    assert.ok(await cardOf(p, 'Записано на Mac'))
  })

  await t.test('вийти й стерти: незбережене на сервері не зникає мовчки, чуже можна стерти й увійти', async () => {
    await press(f, 'Слова записано', 'dialog'); await ask(f)
    await pal.ctx.setOffline(true)
    await data(f, a => a.capture('Записано в метро'))
    await press(f, 'Вийти', 'dialog'); await press(f, /^Вийти й стерти тут/)
    await f.getByText(/Не все ще дійшло до сервера/).waitFor()
    await f.getByRole('button', { name: 'Стерти все одно' }).waitFor()
    assert.ok(await cardOf(f, 'Записано в метро'))
    await pal.ctx.setOffline(false)
    await press(f, /^Вийти(?! й)/, '.ask')
    await press(f, 'Маю код з іншого пристрою')
    await press(p, 'Додати пристрій'); await p.getByText(/^Введи на новому пристрої/).waitFor()
    const code = p.locator('.code-box b').first(), used = await code.innerText()
    await f.getByLabel('Код, 8 знаків').fill(used); await press(f, 'Увійти')
    await f.getByText(/лежать дані іншої людини/).waitFor()
    await press(f, 'Стерти дані тут')
    await f.waitForFunction(() => !Object.values(window.plavnyk.db.world().cards).some(c => c.title === 'Записано в метро'))
    await f.getByText(/візьми на іншому пристрої новий код/).waitFor()
    await press(p, 'Додати пристрій'); await p.waitForFunction(old => document.querySelector('.code-box b')?.textContent !== old, used)
    await f.getByLabel('Код, 8 знаків').fill(await code.innerText()); await press(f, 'Увійти')
    await until(f, 'Записано на Mac')
  })
  assert.deepEqual([...p.errors, ...q.errors, ...f.errors], [], 'жодних помилок і порушень правил безпеки сторінки')
  await Promise.all([mac, phone, pal].map(d => d.ctx.close()))
})
