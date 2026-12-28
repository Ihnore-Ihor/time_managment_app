/** Вечір, ніч і світанок: день кінчається, коли людина лягає, а не опівночі й не о четвертій. Числа рахує packages/rules (test/night.test.ts), тут видно екран. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { ask, backend, bar, btn, data, launch, noServer, person, press, saved, serve, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const MON = '2026-12-21', TUE = '2026-12-22', HOUR = 3600_000
const at = (day, time) => Date.parse(`${day}T${time}:00+02:00`)
/** Людина, про чий час нічого не сказано: рахує програма. */
const auto = p => data(p, a => { a.act([{ table: 'me', id: 'me', set: { auto: [0, 1, 2, 3, 4, 5, 6] } }]); a.over(null); a.present() })
const jump = async (p, when) => { await p.evaluate(ms => jump(ms - Date.now()), when); await data(p, a => { a.seen = null; a.tick() }) }
const touch = p => data(p, a => a.present())
const day = p => data(p, a => a.view.day)
const left = p => p.locator('.sheet .left').innerText()
const put = (p, ...list) => data(p, (a, l) => { for (const x of l) { const [id] = a.capture(x); a.putOn(id, { sure: true }) } a.bar(null); a.dropSlip() }, list)

for (const [lang, w] of [
  ['uk', { over: /^Не влазить/, up: 'Ще не лягаю', till: 'До 02:00', still: 'Понеділок триває, доки ти не ляжеш.', next: 'Почати вівторок' }],
  ['en', { over: / over$/, up: `I'm staying up`, till: 'Until 02:00', still: 'It stays Monday until you go to sleep.', next: 'Start Tuesday' }],
]) test(`пізній вечір, ${lang}: одне слово повертає час, а день триває до сну`, { timeout: 60_000 }, async t => {
  const { page: p, ctx } = await person(b, 'phone', { at: at(MON, '12:00'), lang })
  await visit(p, site.url); await auto(p); await put(p, 'Лист 30 хв', 'Прибрати 30 хв', 'Читати 40 хв'); await jump(p, at(MON, '22:06'))

  await t.test('рядок під датою каже, що не влазить, а не що лишилось', async () => {
    assert.match(await left(p), w.over)
    await press(p, w.up); await press(p, w.till, '.nudge')
    assert.deepEqual(await p.locator('.nudge').allInnerTexts(), [])
    assert.doesNotMatch(await left(p), w.over)
    await data(p, a => a.bar({ k: 'why' }))
    assert.equal(await btn(p, w.till, '.tc-bar').getAttribute('aria-pressed'), 'true')
    await data(p, a => { a.bar(null); a.dropSlip() })
  })
  await t.test('о першій ночі й о пів на пʼяту той самий аркуш', async () => {
    for (const x of ['01:00', '03:40', '04:30']) { await jump(p, at(TUE, x)); await touch(p); assert.equal(await day(p), MON, x) }
    await p.getByText(w.still).waitFor()
  })
  await t.test('наступний день починають дотиком, і аркуш чистий', async () => {
    await press(p, w.next)
    assert.equal(await day(p), TUE)
    assert.equal(await p.getByText(w.still).count(), 0)
    await jump(p, at(TUE, '06:00')); await touch(p); assert.equal(await day(p), TUE)
  })
  await saved(p); await p.reload(); await p.waitForSelector('#app'); assert.equal(await day(p), TUE)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('ніч без програми: день міняється сам, а звична година вчиться з вечорів', { timeout: 60_000 }, async t => {
  const { page: p, ctx } = await person(b, 'phone', { at: at(MON, '20:00') })
  await visit(p, site.url); await auto(p); await put(p, 'Лист 40 хв')
  await t.test('людина лягла о пів на другу', async () => {
    await jump(p, at(TUE, '01:30')); await touch(p); assert.equal(await day(p), MON)
    await jump(p, at(TUE, '11:00')); assert.equal(await day(p), TUE)
    assert.deepEqual(await p.locator('.nudge').allInnerTexts(), [])
  })
  await t.test('за тиждень о десятій вечора програма вже не каже, що день скінчився', async () => {
    for (let i = 1; i <= 7; i++) for (const h of ['12:00', '23:00', '26:40']) {
      const [hh, mm] = h.split(':').map(Number)
      await jump(p, at(MON, '00:00') + i * 24 * HOUR + hh * HOUR + mm * 60_000); await touch(p)
    }
    await jump(p, at('2026-12-29', '22:06')); await touch(p); await data(p, a => { a.over(null); a.bar(null) }); await put(p, 'Звіт 1 год', 'Пошта 1 год')
    assert.equal(await p.getByText('Ще не лягаю').count(), 0)
    assert.doesNotMatch(await left(p), /^Не влазить/)
    await data(p, a => a.over({ k: 'settings', at: 'hours' }))
    await p.getByText(/^Зараз рахує до 0[23]:/).waitFor()
    await p.getByText(/^Тишу й ранок зсунуто/).waitFor()
  })
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('лягати раніше: ціль у налаштуваннях, увечері одне спокійне речення', { timeout: 60_000 }, async () => {
  const { page: p, ctx } = await person(b, 'small', { at: at(MON, '18:00') })
  await visit(p, site.url); await auto(p); await put(p, 'Лист 40 хв')
  await data(p, a => a.over({ k: 'settings', at: 'hours' }))
  await press(p, 'Скажу годину'); await p.getByLabel('Зазвичай закінчую о').fill('02:30')
  await p.getByLabel('Хочу лягати раніше').check(); await p.getByLabel('Зрештою закінчувати о').fill('00:30')
  await p.getByText(/^Сьогодні день до 02:00/).waitFor()
  await p.getByLabel('Сповістити за пів години до кінця дня').check()
  assert.deepEqual(await data(p, a => { const { endsAt, aimEnd, notices } = a.db.world().me; return [endsAt, aimEnd, notices.bed] }), [150, 30, true])
  await data(p, a => a.over(null))
  for (const x of ['23:00']) { await jump(p, at(MON, x)); await touch(p) }
  assert.deepEqual(await p.locator('.nudge').allInnerTexts(), [])
  await jump(p, at(TUE, '02:05')); await touch(p)
  await p.getByText('Можна згортатись: сьогодні день до 02:00.').waitFor()
  await press(p, 'Ще трохи'); await p.getByText('Можна згортатись').waitFor({ state: 'detached' }); assert.deepEqual(await p.locator('.nudge').allInnerTexts(), [])
  // Передумати так само легко.
  await data(p, a => a.over({ k: 'settings', at: 'hours' })); await p.getByLabel('Хочу лягати раніше').uncheck(); await press(p, 'Помічає програма')
  assert.deepEqual(await data(p, a => { const { endsAt, aimEnd } = a.db.world().me; return [endsAt, aimEnd] }), [null, null])
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('два пристрої на світанку: другий не перегортає аркуш, доки людина сидить за першим', { skip: noServer, timeout: 90_000 }, async () => {
  const server = await backend()
  try {
    // Сервер живе за справжнім годинником, тож беремо пояс, у якому зараз шоста ранку.
    const off = ((6 - new Date().getUTCHours() + 36) % 24) - 12, zone = `Etc/GMT${off > 0 ? '-' : '+'}${Math.abs(off)}`
    const open = async mode => { const x = await person(b, mode, { at: Date.now(), ctx: { timezoneId: zone } }); await visit(x.page, server.url); return x }
    const [mac, phone] = [await open('desk'), await open('phone')], p = mac.page, q = phone.page
    const join = (x, how) => data(x, (a, how) => { const { account, engine } = a.db.live.sync; return (how.link ? account.link(how.link) : account.join(how)).then(() => engine.sync()) }, how)
    await join(p, { code: 'TEST-0000-TEST', name: 'Я', deviceName: 'Mac' })
    const { today, was } = await data(p, a => { a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 240, 240], endsAt: 270 } }]); a.over(null); const t = a.view.day, d = new Date(`${t}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return { today: t, was: d.toISOString().slice(0, 10) } })
    const code = await data(p, a => a.db.live.sync.account.createLinkCode())
    await join(q, { link: { code: code.code, deviceName: 'Телефон' } })
    // Сьогодні ще ніхто не починав, і телефон про це знає. Далі він закритий.
    await data(p, (a, d) => a.act([{ table: 'days', id: d, set: { seen: false } }]), today); await ask(p); await p.waitForTimeout(500); await ask(q)
    await q.waitForFunction(d => window.plavnyk.db.world().days[d]?.seen === false, today); await saved(q); await q.goto(`${server.url}api/health`)
    await data(p, (a, d) => a.act([{ table: 'days', id: d, set: { seen: true, up: { at: a.now().at - 60_000, by: a.now().at + 3 * 3600_000 } } }]), was); await ask(p); await p.waitForFunction(() => window.plavnyk.db.live.sync.engine.status().unsent === 0)
    await visit(q, server.url)
    assert.deepEqual(await data(q, (a, d) => [a.view.day, a.db.world().days[d]?.seen], today), [was, false])
    assert.deepEqual([...p.errors, ...q.errors], [])
    await mac.ctx.close(); await phone.ctx.close()
  } finally { await server.stop() }
})
