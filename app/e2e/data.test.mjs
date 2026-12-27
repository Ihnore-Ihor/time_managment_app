/** Дані: копія у файл і назад, дві вкладки, приклад не чіпає справжнього, файл із подвійного натискання. */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after, before } from 'node:test'
import { pathToFileURL } from 'node:url'
import { FILE, cardOf, data, launch, person, press, ready, saved, serve, visit } from './kit.mjs'

let b, site, dir
before(async () => { [b, site] = await Promise.all([launch(), serve()]); dir = mkdtempSync(join(tmpdir(), 'plavnyk-')) })
after(async () => { await b?.close(); await site?.stop(); rmSync(dir, { recursive: true, force: true }) })
const settle = p => data(p, a => { a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }]); a.over(null) })

test('копія: зберегти у файл і повернути на чистому пристрої', async () => {
  const one = await person(b, 'desk'), p = one.page
  await visit(p, site.url); await settle(p)
  await data(p, a => a.capture('Купити фарбу 30 хв\nПодзвонити Олені'))
  await press(p, 'Налаштування')
  const [file] = await Promise.all([p.waitForEvent('download'), press(p, 'Зберегти копію', 'dialog')])
  const path = join(dir, 'copy.json'); await file.saveAs(path)
  assert.match(file.suggestedFilename(), /^Плавник \d{4}-\d\d-\d\d\.json$/)
  const [text] = await Promise.all([p.waitForEvent('download'), press(p, 'Прочитати текстом', 'dialog')])
  await text.saveAs(join(dir, 'list.md')); assert.match(readFileSync(join(dir, 'list.md'), 'utf8'), /Купити фарбу/)

  const two = await person(b, 'phone'), q = two.page
  await visit(q, site.url)
  await q.getByLabel('Файл копії').setInputFiles(path)
  await q.getByText(/З копії повернуто/).first().waitFor()
  assert.equal((await cardOf(q, 'Купити фарбу')).estimateMin, 30)
  await saved(q); await q.reload(); await ready(q)
  assert.ok(await cardOf(q, 'Подзвонити Олені'))
  // Зіпсований файл нічого не ламає.
  const bad = join(dir, 'bad.json'); writeFileSync(bad, readFileSync(path, 'utf8').slice(0, 400))
  await press(q, 'Налаштування')
  await q.getByLabel('Файл копії').setInputFiles(bad)
  await q.locator('.tc-bar[data-open]').getByText(/копі/i).first().waitFor()
  assert.ok(await cardOf(q, 'Купити фарбу'))
  // Змінене після копії лишається, і програма так і каже, а не «усе вже є».
  await data(q, a => { const c = Object.values(a.db.world().cards).find(c => c.title === 'Купити фарбу'); a.act([{ table: 'cards', id: c.id, set: { title: 'Купити лак' } }]) })
  await press(q, 'Налаштування')
  await q.getByLabel('Файл копії').setInputFiles(path)
  await q.locator('.tc-bar[data-open]').getByText(/Змінене або прибране після копії лишилося/).waitFor()
  assert.ok(await cardOf(q, 'Купити лак'))
  assert.deepEqual([...p.errors, ...q.errors], [])
  await one.ctx.close(); await two.ctx.close()
})

test('повернути, як у файлі: видно, що зміниться, потім міняється, і дорога назад лишається', async () => {
  const { page: p, ctx } = await person(b, 'phone')
  await visit(p, site.url); await settle(p)
  await data(p, a => a.capture('Обпалити миску 30 хв\nПідписати листівки'))
  const card = id => data(p, (a, id) => a.db.world().cards[id], id), [bowl, cards] = await data(p, a => ['Обпалити миску', 'Підписати листівки'].map(x => Object.values(a.db.world().cards).find(c => c.title === x).id))
  await press(p, 'Налаштування')
  const [file] = await Promise.all([p.waitForEvent('download'), press(p, 'Зберегти копію', 'dialog')]), path = join(dir, 'before.json'); await file.saveAs(path)

  // Той самий файл одразу: міняти нема чого.
  const choose = () => p.getByLabel('Файл, як у якому повернути').setInputFiles(path), box = p.locator('dialog'), go = () => press(p, 'Повернути, як у файлі', '.paper-foot')
  await choose(); await box.getByText('Твої справи вже такі самі, як у файлі.').waitFor(); await press(p, 'Добре')

  await data(p, (a, [bowl, cards]) => { a.over(null); a.act([{ table: 'cards', id: bowl, set: { title: 'ммм', estimateMin: 400 } }]); a.letGo(cards); a.capture('Помити вікно') }, [bowl, cards])
  await press(p, 'Налаштування'); await choose()
  await box.getByText('Ось що стане іншим на всіх твоїх пристроях:').waitFor()
  const rows = await box.locator('.back li').allInnerTexts()
  assert.deepEqual(rows.map(r => r.replace(/\s+/g, ' ')), ['Підписати листівки повернеться', 'ммм назва «Обпалити миску», оцінка 30 хв'])
  await box.getByText(/записано після копії: 1 справа/).waitFor()
  await press(p, 'Лишити, як є'); assert.equal((await card(bowl)).title, 'ммм', 'саме лише дивитись нічого не міняє')
  await choose(); await go()
  await p.getByText('Усе, як у файлі').first().waitFor()
  assert.deepEqual([(await card(bowl)).title, (await card(bowl)).estimateMin, (await card(cards)).state], ['Обпалити миску', 30, 'open'])
  assert.ok(await cardOf(p, 'Помити вікно'))

  // Рядок «Повернути» давно зник, програму закрили: дорога назад однаково є.
  await saved(p); await p.reload(); await ready(p); await data(p, a => a.over(null))
  await data(p, (a, id) => a.act([{ table: 'cards', id, set: { title: 'Обпалити дві миски' } }]), bowl)
  await press(p, 'Налаштування'); await press(p, /^Повернути, як було до того/)
  assert.deepEqual([(await card(bowl)).title, (await card(bowl)).estimateMin, (await card(cards)).state], ['Обпалити дві миски', 400, 'released'])
  await press(p, 'Налаштування'); assert.equal(await p.getByRole('button', { name: /^Повернути, як було до того/ }).count(), 0)
  // Чужий файл: нічого не сталось, і видно чому.
  const bad = join(dir, 'other.json'); writeFileSync(bad, '{"a":1}')
  await p.getByLabel('Файл, як у якому повернути').setInputFiles(bad); await p.locator('.tc-bar[data-open]').getByText(/не копія Плавника/).waitFor()
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('дві вкладки показують те саме', async () => {
  const { page: p, ctx } = await person(b, 'desk')
  await visit(p, site.url); await settle(p); await saved(p)
  const q = await ctx.newPage(); await visit(q, site.url)
  await data(p, a => a.capture('Із першої вкладки'))
  await q.getByText('Із першої вкладки').first().waitFor()
  await data(q, a => a.capture('Із другої вкладки'))
  await p.getByText('Із другої вкладки').first().waitFor()
  await ctx.close()
})

test('приклад не торкається справжніх справ', async () => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url); await settle(p)
  await data(p, a => { a.capture('Моя справжня справа'); a.demo(true); a.capture('Вигадана справа') })
  await press(p, 'Вийти з прикладу')
  assert.ok(await cardOf(p, 'Моя справжня справа')); assert.equal(await cardOf(p, 'Вигадана справа'), null)
  await ctx.close()
})

test('файл, відкритий подвійним натисканням: працює й пам\'ятає без сервера', async () => {
  const { page: p, ctx } = await person(b, 'desk'), url = pathToFileURL(FILE).href, asked = []
  p.on('request', r => { if (/^https?:/.test(r.url())) asked.push(r.url()) })
  await visit(p, url)
  await settle(p); await data(p, a => a.capture('Запис у файлі')); await saved(p)
  await p.reload(); await ready(p)
  assert.ok(await cardOf(p, 'Запис у файлі'))
  await press(p, 'Налаштування')
  await p.getByText('У цьому файлі синхронізації немає').waitFor()
  assert.deepEqual(asked, []); assert.deepEqual(p.errors, [])
  await ctx.close()
})
