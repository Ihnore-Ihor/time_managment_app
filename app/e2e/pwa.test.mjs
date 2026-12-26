/** Встановлення, робота без мережі, нова версія. */
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { DIST, btn, card, cardOf, data, hit, launch, person, press, ready, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const installed = p => p.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 50)); return !!navigator.serviceWorker.controller })

test('маніфест: є все, щоб програму можна було встановити', async () => {
  const m = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'))
  assert.equal(m.lang, 'uk'); assert.equal(m.display, 'standalone'); assert.ok(m.name && m.short_name && m.start_url && m.background_color)
  const { page: p, ctx } = await person(b)
  await visit(p, site.url)
  for (const i of m.icons) assert.equal(await p.evaluate(async u => (await fetch(u)).status, i.src), 200, i.src)
  assert.ok(m.icons.some(i => i.sizes === '512x512') && m.icons.some(i => /maskable/.test(i.purpose)))
  assert.equal(await p.locator('link[rel="manifest"]').count(), 1); assert.equal(await p.locator('link[rel="apple-touch-icon"]').count(), 1)
  const cdp = await ctx.newCDPSession(p), { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  // in-incognito: перевірка йде в тимчасовому вікні, у звичайному цієї перешкоди немає.
  assert.deepEqual(installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'), [])
  await ctx.close()
})

test('без мережі: відкривається, записує, пам\'ятає, малює верф', async () => {
  const { page: p, ctx } = await person(b, 'phone', { calm: false })
  await visit(p, site.url)
  assert.ok(await installed(p))
  await data(p, a => { a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }]); a.over(null) })
  await saved(p)
  await ctx.setOffline(true)
  await p.reload(); await ready(p)
  await p.getByLabel('Нова думка').fill('Записано в метро 15 хв'); await p.keyboard.press('Enter')
  assert.equal((await cardOf(p, 'Записано в метро')).estimateMin, 15)
  await saved(p); await p.reload(); await ready(p)
  assert.ok(await cardOf(p, 'Записано в метро'))
  await data(p, a => { a.demo(true); a.go('yard') })
  await p.locator('.yard canvas').first().waitFor({ timeout: 15_000 })
  assert.equal(await p.evaluate(() => document.fonts.ready.then(() => document.fonts.check('700 20px Podkova', 'Я'))), true)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('нова версія: чекає згоди, а дані лишаються', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'plavnyk-')), next = join(dir, 'next')
  cpSync(DIST, next, { recursive: true })
  const js = readdirSync(join(next, 'assets')).find(f => /^index-.*\.js$/.test(f)), sw = readFileSync(join(next, 'sw.js'), 'utf8')
  writeFileSync(join(next, 'assets', js), readFileSync(join(next, 'assets', js), 'utf8') + '\n;window.nextVersion = true')
  writeFileSync(join(next, 'sw.js'), sw.replace(/VERSION = '[^']+'/, "VERSION = 'next'"))
  const mine = await serve(), { page: p, ctx } = await person(b)
  await visit(p, mine.url)
  assert.ok(await installed(p))
  await data(p, a => { a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }]); a.over(null); a.capture('Старша за версію') })
  await saved(p)
  mine.root = next
  await p.reload(); await ready(p)
  assert.equal(await p.evaluate(() => window.nextVersion), undefined, 'без згоди працює та сама версія')
  await btn(p, 'Оновити').waitFor()
  await Promise.all([p.waitForEvent('load'), press(p, 'Оновити')])
  await ready(p)
  assert.equal(await p.evaluate(() => window.nextVersion), true)
  assert.ok(await cardOf(p, 'Старша за версію'))
  assert.deepEqual(await p.evaluate(() => caches.keys()), ['plavnyk-next'], 'стара версія прибрана')
  assert.deepEqual(p.errors, [])
  await ctx.close(); await mine.stop(); rmSync(dir, { recursive: true })
})
