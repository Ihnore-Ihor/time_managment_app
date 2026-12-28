/** Знайдене під час перевірки 24.12.2026: кожна виправлена помилка має тут свій тест. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, cardOf, data, hit, launch, onDay, person, press, saved, serve, titles, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const at = s => Date.parse(`${s}+02:00`)

/** Пройти знайомство так, як це робить людина. */
async function begin(p, thoughts, free = '4 год') {
  await visit(p, site.url)
  await press(p, 'Почати'); await press(p, free); await press(p, 'Далі')
  await p.getByLabel('Думки, по одній на рядок').fill(thoughts.join('\n'))
  await press(p, 'У воду')
  await p.locator('.start').waitFor({ state: 'detached' })
}
const picks = p => p.locator('.proposal .pick b').allTextContents()

test('після знайомства видно аркуш із пропозицією, розбір лише на вимогу', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Подзвонити мамі 15 хв', 'Написати вступ 1 год', 'Квитки додому до пʼятниці'])
  assert.equal(await p.locator('dialog[open]').count(), 0, 'жодного вікна поверх аркуша')
  const list = await picks(p)
  assert.ok(list.length >= 2, `пропозиція: ${list}`)
  // Розбір: один дотик зі стрічки, а після останньої думки аркуш відкривається сам.
  await press(p, 'Розібрати', '.slip')
  for (let i = 0; i < 6 && await p.locator('dialog').getByLabel('Думка').count(); i++) { await press(p, 'Хай плаває', 'dialog'); await p.waitForTimeout(60) }
  await p.locator('dialog[open]').waitFor({ state: 'detached' })
  // Пропозиція лягає в тому порядку, в якому її показано.
  const shown = await picks(p)
  await press(p, /Покласти все це|^Покласти$/, '.proposal')
  await card(p, shown[0]).waitFor()
  assert.deepEqual(await titles(p, 'day'), shown)
  assert.deepEqual(p.errors, [])
  await ctx.close()
})

test('розбір: «На сьогодні» кладе справу й веде до наступної думки', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Лист', 'Звіт'])
  await press(p, 'Розібрати', '.slip')
  const name = () => p.locator('dialog').getByLabel('Думка').inputValue()
  const first = await name()
  await press(p, 'На сьогодні', 'dialog')
  await p.waitForFunction(t => document.querySelector('dialog textarea')?.value !== t, first)
  assert.deepEqual(await onDay(p), [first])
  assert.notEqual(await name(), first)
  await ctx.close()
})

test('напружена неділя: вихідний не мовчить про завтрашній строк, день можна позичити одним дотиком', async () => {
  const { page: p, ctx } = await person(b, 'phone', { at: at('2026-12-20T11:00:00') })
  await begin(p, ['Курсова 4 год до понеділка', 'Оплатити рахунок 15 хв до сьогодні', 'Погуляти 1 год'])
  await p.getByText('Вихідний, та є строк').waitFor()
  assert.deepEqual(await picks(p), ['Оплатити рахунок', 'Курсова'])
  await press(p, 'Позичити день під це')
  await hit(p, bar(p).getByRole('button', { name: /Середу/ }))
  // День став робочим: тепер звичайна пропозиція, де курсова вже має більший шматок.
  await p.getByText('Ось що сюди ляже').waitFor()
  assert.ok((await picks(p)).includes('Курсова'))
  assert.equal(await data(p, a => a.db.world().days['2026-12-23'].kind), 'rest')
  await ctx.close()
})

test('спокійна неділя: без строків програма нічого не просить', async () => {
  const { page: p, ctx } = await person(b, 'phone', { at: at('2026-12-20T11:00:00') })
  await begin(p, ['Курсова 4 год до пʼятниці', 'Погуляти 1 год'])
  await p.getByText('Вихідний. Можна й порожньо').waitFor()
  assert.equal(await p.locator('.proposal').count(), 0)
  await ctx.close()
})

test('«Зроблено» на першому рівні дій; у докладній картці кнопка каже «Зберегти»', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Лист 30 хв'])
  await press(p, /^Покласти$/, '.proposal')
  await hit(p, card(p, 'Лист').locator('.tc-face'))
  await press(p, 'Ще', '.tc-bar'); await press(p, 'Докладніше', '.tc-bar')
  assert.equal(await btn(p, 'Готово', 'dialog').count(), 0)
  await press(p, 'Зберегти', 'dialog')
  assert.equal((await cardOf(p, 'Лист')).state, 'open', 'збереження не закриває справу')
  await hit(p, card(p, 'Лист').locator('.tc-face'))
  await press(p, 'Зроблено', '.tc-bar')
  assert.equal((await cardOf(p, 'Лист')).state, 'done')
  // Вільна справа теж лишає слід: дошка на стосику біля дому.
  await p.locator('.eve-art .pile rect').first().waitFor({ state: 'attached' })
  assert.equal(await p.locator('.eve-art .pile rect').count(), 1)
  await ctx.close()
})

test('дні наперед: є що запропонувати, а перенесена справа зникає із сьогодні', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Лист 30 хв', 'Звіт 1 год', 'Квитки 15 хв'])
  await press(p, /Покласти все це/, '.proposal')
  await hit(p, card(p, 'Лист').locator('.tc-face'))
  await press(p, 'Ще', '.tc-bar'); await press(p, 'На інший день', '.tc-bar')
  await hit(p, bar(p).locator('.day-chip').first())
  await p.waitForFunction(() => ![...document.querySelectorAll('.sheet .tc-title')].some(x => x.textContent === 'Лист'))
  assert.ok(!(await onDay(p)).includes('Лист'))
  await data(p, a => { a.capture('Прибрати стіл 20 хв'); a.set({ day: '2026-12-22', bar: { k: 'suggest' } }) })
  const list = await bar(p).locator('.sug span').allTextContents()
  assert.deepEqual(list, ['Прибрати стіл'], 'лише те, що ще не має свого дня')
  await hit(p, bar(p).locator('.sug button').first())
  assert.equal(await data(p, a => (a.view.byDay.get('2026-12-22') ?? []).filter(x => x.offAt === null).length), 2)
  await ctx.close()
})

test('вечір: перша справа справді стоїть на наступному робочому дні, навіть завелика', async () => {
  const { page: p, ctx } = await person(b, 'phone', { at: at('2026-12-25T18:00:00') }) // пʼятниця
  await begin(p, ['Курсова 8 год до середи'])
  await press(p, 'Досить на сьогодні')
  await p.getByText('Завтра вихідний').waitFor()
  await p.getByText('У понеділок почну з:').waitFor()
  await press(p, 'Записати')
  const plan = await data(p, a => Object.values(a.db.world().placements).filter(x => x.offAt === null).map(x => [x.day, x.portionMin > 0]))
  assert.deepEqual(plan, [['2026-12-28', true]])
  await ctx.close()
})

test('порожній відсік бере справи, які вже плавають у воді', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Купити молоко', 'Написати вступ диплома 1 год', 'Погуляти'])
  await data(p, a => { a.saveGoal(null, { title: 'Диплом' }, [{ id: null, title: 'Текст' }, { id: null, title: 'Захист' }]); a.go('yard'); const g = Object.values(a.db.world().goals).find(x => x.title === 'Диплом'); a.set({ boat: g.id, sec: Object.values(a.db.world().directions).find(d => d.goalId === g.id && d.title === 'Текст').id }) })
  const rows = p.locator('.panel .row.pixel')
  assert.match(await rows.first().textContent(), /вступ диплома/, 'схоже на назву цілі стоїть першим')
  await hit(p, rows.first())
  assert.ok((await cardOf(p, 'Написати вступ диплома')).directionId)
  await ctx.close()
})

test('Майстер називає себе', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Написати вступ 1 год'])
  await data(p, a => { const c = Object.values(a.db.world().cards)[0]; a.edit(c.id, { estimateMin: null }); a.putOn(c.id) })
  await press(p, '1 год', '.tc-bar')
  await p.locator('.master').getByText('Майстер, тут він міряє час').waitFor()
  await ctx.close()
})

test('виріз і смужка «додому» нічого не затуляють', async () => {
  const { page: p, ctx } = await person(b)
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34, left: 0, right: 0 } })
  await visit(p, site.url, '#demo')
  const box = s => p.locator(s).first().boundingBox()
  const inside = (r, what) => { assert.ok(r, what); assert.ok(r.y >= 58, `${what} під вирізом: ${r.y}`); assert.ok(r.y + r.height <= 844 - 33, `${what} під смужкою: ${r.y + r.height}`) }
  inside(await box('.strip span'), 'Верф'); inside(await box('.water-head .add'), 'поле думки')
  await data(p, a => a.go('yard')); await p.waitForTimeout(100)
  inside(await box('.boat-head'), 'назва човна'); inside(await box('.tabs'), 'вкладки'); inside(await box('.unfold'), 'смужка аркуша')
  await data(p, a => a.go('sea')); await p.waitForTimeout(100)
  inside(await box('.water-head .add'), 'поле думки у воді'); inside(await box('.unfold'), 'смужка над водою')
  await data(p, a => { a.go('day'); a.over({ k: 'settings' }) }); await p.waitForTimeout(100)
  assert.ok((await box('dialog header')).y >= 59, 'заголовок діалогу')
  await ctx.close()
})

test('програму закрили в ту саму мить, коли щось змінили: зміна на місці', async () => {
  const { page: p, ctx } = await person(b)
  await begin(p, ['Лист 30 хв'])
  for (let i = 0; i < 6; i++) {
    await p.evaluate(n => { plavnyk.capture(`Остання мить ${n}`); location.reload() }, i).catch(() => {})
    await p.waitForLoadState('load'); await p.waitForFunction(() => window.plavnyk?.db && document.querySelector('#app'))
  }
  const have = await data(p, a => Object.values(a.db.world().cards).map(c => c.title).filter(t => t.startsWith('Остання')).length)
  assert.equal(have, 6)
  assert.equal(await p.evaluate(() => localStorage.getItem('plavnyk:tail')), null, 'недописаного не лишилось')
  await ctx.close()
})

const LONG = 'Надзвичайнодовгесловобезжодногопробілущобперевіритикраї', TALK = 'Погодити з науковим керівником остаточний перелік літератури та порядок розділів до захисту'
/** Текст, що виліз за екран або за обрізаний край. Навмисне скорочення трьома крапками не рахуємо. */
const spilled = p => p.evaluate(() => {
  const out = []
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement
    if (!n.data.trim() || el.closest('.sr, .tc-sr, script, style, noscript, option, .tc-warm, .sea-labels')) continue
    const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(), css = getComputedStyle(el)
    if (!q.width || q.bottom < 0 || q.top > innerHeight || css.visibility === 'hidden' || !el.checkVisibility({ opacityProperty: true })) continue
    let clip = [0, innerWidth], cut = false, away = false
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e), b = e.getBoundingClientRect()
      if (c.textOverflow === 'ellipsis' || (c.overflowX !== 'visible' && c.overflowX !== 'clip' && c.overflowX !== 'hidden' && e.scrollWidth > e.clientWidth + 1)) cut = true
      if (c.overflowX !== 'visible' || c.clipPath !== 'none') clip = [Math.max(clip[0], b.left), Math.min(clip[1], b.right)]
      if (b.right < 1 || b.left > innerWidth - 1) away = true
    }
    if (!cut && !away && (q.right > clip[1] + 1.5 || q.left < clip[0] - 1.5)) out.push(`${el.className || el.tagName}: ${n.data.trim().slice(0, 24)} [${Math.round(q.left)}…${Math.round(q.right)}] у [${Math.round(clip[0])}…${Math.round(clip[1])}]`)
  }
  if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push('сторінка ширша за екран')
  for (const box of document.querySelectorAll('.focus, .low-box, .eve, .launch, .start')) { // Верх, що виліз угору понад нульову прокрутку, вже не дістати.
    const top = box.firstElementChild?.getBoundingClientRect().top + box.scrollTop - box.getBoundingClientRect().top
    if (top < 0) out.push(`${box.className}: верх зрізано на ${Math.round(-top)}`)
  }
  return [...new Set(out)]
})
for (const mode of ['phone', 'small', 'desk']) test(`довгі назви не вилазять: ${mode}`, async () => {
  const { page: p, ctx } = await person(b, mode)
  await visit(p, site.url)
  await data(p, (a, [w, t]) => {
    a.over(null); a.act([{ table: 'me', id: 'me', set: { free: [240, 240, 240, 240, 240, 0, 0] } }])
    const g = a.saveGoal(null, { title: w, doneWhen: `${w} ${t}`, why: t }, [{ id: null, title: w }, { id: null, title: t }])
    a.saveGoal(null, { title: t }, [{ id: null, title: 'Один' }])
    const d = Object.values(a.db.world().directions).find(x => x.goalId === g && x.title === w).id
    const [x] = a.capture(`${w} 1 год`, { directionId: d, firstStep: `${w} ${t}`, due: '2026-12-22' }), [y] = a.capture(`${t} 30 хв`, { directionId: d })
    a.capture(`${w}2`); a.capture(t); a.putOn(x, { sure: true }); a.putOn(y, { sure: true }); a.set({ boat: g }); a.bar(null); a.dropSlip()
    window.L = { g, d, x, y }
  }, [LONG, TALK])
  const S = {
    'день': '', 'справа': 'a.select(L.x)', 'вода': `a.go('sea')`, 'верф': `a.go('yard')`, 'відсік': `a.go('yard'); a.set({ sec: L.d })`, 'таймер': 'a.startCard(L.x)', 'пропозиція': `a.act([{ table: 'placements', id: L.x + '@2026-12-21', set: { offAt: 1, offWhy: 'swap' } }, { table: 'placements', id: L.y + '@2026-12-21', set: { offAt: 1, offWhy: 'swap' } }])`,
    'не влазить': `a.edit(L.y, { estimateMin: 400 }); const id = Object.values(a.db.world().cards).find(c => c.title.endsWith('2')).id; a.edit(id, { estimateMin: 200 }); a.putOn(id, { sure: true }); a.bar({ ...a.ui.bar, open: true })`,
    'докладно': `a.over({ k: 'card', id: L.x })`, 'ціль': `a.over({ k: 'goal', id: L.g })`, 'розбір': `a.over({ k: 'sort' })`, 'дії Майстра': `a.bar({ k: 'say', move: { kind: 'monster', subject: L.x, facts: { title: a.card(L.x).title, min: 300 } } })`,
    'кістка в горлі': `a.over({ k: 'stuck', id: L.x })`, 'мало сил': 'a.tired()', 'зроблено': 'a.finishCard(L.x)', 'вечір': 'a.endDay()',
  }
  const bad = []
  await saved(p)
  const base = await p.evaluate(() => JSON.stringify(plavnyk.db.world().placements))
  for (const [name, js] of Object.entries(S)) {
    await p.evaluate(`{ const a = plavnyk, L = window.L; a.over(null); a.bar(null); if (a.view.world.sessions && document.querySelector('.focus')) a.stopTimer(); a.go('day'); a.dropSlip(); ${js} } 0`)
    await p.waitForTimeout(name === 'вечір' ? 900 : 220)
    bad.push(...(await spilled(p)).map(x => `${name}: ${x}`))
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/long-${mode}-${name}.png` })
    if (name === 'пропозиція') await p.evaluate(j => { const was = JSON.parse(j); plavnyk.act(Object.values(was).map(x => ({ table: 'placements', id: x.id, set: { offAt: null, offWhy: null } }))) }, base)
  }
  assert.deepEqual(p.errors, [])
  assert.equal(bad.length, 0, `\n${bad.join('\n')}`)
  await ctx.close()
})
