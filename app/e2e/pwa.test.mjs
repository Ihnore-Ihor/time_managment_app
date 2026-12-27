/** Встановлення, робота без мережі, нова версія. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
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

test('значки: жодного чужого кольору по краях, кістка посередині й не вилазить, адреса змінюється разом із малюнком', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url)
  const { icons } = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'))
  const links = await p.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll(l => l.map(x => x.getAttribute('href')))
  assert.equal(links.length, 2)
  for (const src of [...links, ...icons.map(i => i.src)]) {
    const [path, mark] = src.replace('./', '').split('?v='), file = readFileSync(join(DIST, path))
    assert.equal(mark, createHash('sha256').update(file).digest('hex').slice(0, 8), `${path}: малюнок змінено, а адреса стара; npm run icons`)
    const see = await p.evaluate(async src => {
      const img = new Image(); img.src = src; await img.decode()
      const n = img.naturalWidth || 512, c = new OffscreenCanvas(n, n), x = c.getContext('2d'); x.drawImage(img, 0, 0, n, n)
      const { data } = x.getImageData(0, 0, n, n), box = [n, n, 0, 0]
      let edge = 0, far = 0
      for (let i = 0; i < n * n; i++) {
        if (data[i * 4] < 200) continue // тло й сітка темні, кістка світла
        const px = i % n, py = Math.floor(i / n)
        box[0] = Math.min(box[0], px); box[1] = Math.min(box[1], py); box[2] = Math.max(box[2], px + 1); box[3] = Math.max(box[3], py + 1)
        edge = Math.max(edge, Math.abs(px + 0.5 - n / 2) / n, Math.abs(py + 0.5 - n / 2) / n); far = Math.max(far, Math.hypot(px + 0.5 - n / 2, py + 0.5 - n / 2) / n)
      }
      return { mid: [(box[0] + box[2]) / 2 / n, (box[1] + box[3]) / 2 / n], wide: (box[2] - box[0]) / n, edge, far }
    }, src)
    assert.ok(see.edge < 0.46, `${path}: світле аж біля краю (${see.edge})`)
    assert.ok(see.mid.every(v => Math.abs(v - 0.5) < 0.012), `${path}: кістка не посередині (${see.mid})`)
    assert.ok(see.wide > 0.65, `${path}: кістка замала (${see.wide})`)
    if (path.includes('maskable')) assert.ok(see.far <= 0.4, `${path}: круг обріже кістку (${see.far})`)
  }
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

/** Сусідня збірка: той самий код із позначкою й іншим номером версії. */
function nextBuild(t) {
  const dir = mkdtempSync(join(tmpdir(), 'plavnyk-')), next = join(dir, 'next')
  cpSync(DIST, next, { recursive: true })
  const js = readdirSync(join(next, 'assets')).find(f => /^index-.*\.js$/.test(f)), sw = readFileSync(join(next, 'sw.js'), 'utf8')
  writeFileSync(join(next, 'assets', js), readFileSync(join(next, 'assets', js), 'utf8') + '\n;window.nextVersion = true')
  writeFileSync(join(next, 'sw.js'), sw.replace(/VERSION = '[^']+'/, "VERSION = 'next'"))
  t.after(() => rmSync(dir, { recursive: true }))
  return next
}
/** Людина з програмою, що вже стоїть на пристрої, і день із однією справою. */
async function settledIn(t, mode) {
  const mine = await serve()
  t.after(() => mine.stop())
  const { page: p, ctx } = await person(b, mode)
  await visit(p, mine.url); assert.ok(await installed(p))
  await data(p, a => { a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }]); a.over(null); a.capture('Старша за версію 20 хв'); a.dropSlip(); a.present() })
  t.after(() => ctx.close())
  await saved(p)
  return { p, ctx, mine }
}
const line = p => p.locator('.slip').filter({ hasText: 'Є новіша програма' })
/** Вікно знов на передньому плані: саме тоді програма питає про нову версію. */
const front = p => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
const arrived = p => p.waitForFunction(() => window.plavnyk.ui.news)

test('нова версія: чекає згоди, а дані лишаються', async t => {
  const next = nextBuild(t), { p, mine } = await settledIn(t)
  mine.root = next
  await p.reload(); await ready(p)
  assert.equal(await p.evaluate(() => window.nextVersion), undefined, 'без згоди працює та сама версія')
  await line(p).waitFor()
  await Promise.all([p.waitForEvent('load'), press(p, 'Оновити')])
  await ready(p)
  assert.equal(await p.evaluate(() => window.nextVersion), true)
  assert.ok(await cardOf(p, 'Старша за версію'))
  assert.deepEqual(await p.evaluate(() => caches.keys()), ['plavnyk-next'], 'стара версія прибрана')
  await p.waitForTimeout(400); assert.equal(await line(p).count(), 0, 'після оновлення рядка немає')
  assert.deepEqual(p.errors, [])
})

test('рядок про нову версію чекає на людину, переживає перезавантаження, поступається «Повернути», далі лишається знак', async t => {
  const next = nextBuild(t), { p, mine } = await settledIn(t, 'phone')
  mine.root = next; await front(p); await line(p).waitFor()
  await p.waitForTimeout(10_600); assert.equal(await line(p).count(), 1, 'біля вікна нікого не було, рядок на місці')
  for (let i = 0; i < 2; i++) { await p.reload(); await ready(p); await line(p).waitFor() }
  await data(p, a => a.capture('Нова думка')); assert.equal(await line(p).count(), 0, 'спершу слово про щойно зроблене')
  await data(p, a => a.dropSlip()); await line(p).waitFor()
  await p.mouse.move(200, 300); await p.waitForTimeout(10_600)
  assert.equal(await line(p).count(), 0, 'людина була тут десять секунд, рядок більше не затуляє аркуша')
  await press(p, 'Налаштування. Є новіша програма'); await btn(p, 'Оновити', 'dialog').waitFor(); await press(p, 'Закрити', 'dialog')
  assert.equal(await line(p).count(), 0)
  await p.reload(); await ready(p); await line(p).waitFor()
})

test('рядок про нову версію не перериває: таймер, навчання, вечір і діалог лишаються такими, як були', async t => {
  const next = nextBuild(t), { p, mine } = await settledIn(t, 'phone')
  const id = (await cardOf(p, 'Старша за версію')).id
  await data(p, (a, id) => { a.putOn(id, { sure: true }); a.startCard(id) }, id); await p.locator('.focus').waitFor()
  mine.root = next; await front(p); await arrived(p); await p.waitForTimeout(300)
  assert.equal(await line(p).count(), 0); assert.ok(await p.locator('.focus').isVisible())
  await data(p, a => a.learn(0)); await p.locator('.coach').waitFor(); assert.equal(await line(p).count(), 0)
  await data(p, a => a.leaveLesson()); await p.locator('.focus').waitFor(); assert.equal(await line(p).count(), 0)
  await data(p, a => { a.stopTimer(); a.over(null); a.bar(null) }); await line(p).waitFor()
  await data(p, a => a.over({ k: 'settings' })); await p.locator('dialog').waitFor(); assert.equal(await line(p).count(), 0)
  await data(p, a => { a.over(null); a.endDay() }); await p.locator('.eve').waitFor(); assert.equal(await line(p).count(), 0)
  await saved(p); await p.reload(); await ready(p); await p.locator('.eve').waitFor(); await arrived(p); assert.equal(await line(p).count(), 0)
  // Хто не хоче чекати ранку, оновиться з налаштувань вечора.
  await press(p, 'Налаштування', '.eve')
  await Promise.all([p.waitForEvent('load'), press(p, 'Оновити', 'dialog')]); await ready(p)
  assert.equal(await p.evaluate(() => window.nextVersion), true)
  assert.deepEqual(p.errors, [])
})

test('два вікна: одне оновилось, у другому кнопка теж працює', async t => {
  const next = nextBuild(t), { p, ctx, mine } = await settledIn(t, 'desk')
  const q = await ctx.newPage(); q.setDefaultTimeout(6000); q.mode = 'desk'; await visit(q, mine.url)
  mine.root = next; await front(p); await line(p).waitFor(); await line(q).waitFor()
  await Promise.all([p.waitForEvent('load'), press(p, 'Оновити')]); await ready(p)
  assert.equal(await p.evaluate(() => window.nextVersion), true); assert.equal(await q.evaluate(() => window.nextVersion), undefined, 'друге вікно ніхто не перериває')
  await Promise.all([q.waitForEvent('load'), press(q, 'Оновити')]); await ready(q)
  assert.equal(await q.evaluate(() => window.nextVersion), true)
})
