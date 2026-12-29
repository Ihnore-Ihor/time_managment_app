/**
 * Довідник не бреше: кожну відповідь тут виконано в самій програмі.
 * Перевірка відкриває запис, бере з нього назви кнопок і робить те, що написано. Назва, яку ніхто не натиснув і не побачив, теж помилка.
 * Новий запис у src/guide/entries.ts потребує сценарію тут. Чи є такі назви в програмі взагалі, перевіряє test/guide.test.ts.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test, { after, before } from 'node:test'
import { ask, backend, bar, card, cardOf, data, hit, launch, noServer, onDay, own, person, press, serve, titles, until, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Одна людина з довідником у руках. who: та сама людина, що вже щось робила. */
async function reader(mode, at, who) {
  const { page: p, ctx } = who ?? await person(b, mode)
  if (!who) { await visit(p, site.url); await own(p) }
  const box = p.locator(`dialog.guide li[data-at="${at}"]`)
  const open = async () => { await data(p, (a, at) => a.over({ k: 'help', at }), at); await box.locator('.answer').waitFor() }
  await open()
  const keys = await box.locator('.key').allInnerTexts(), lines = await box.locator('.say li span').allInnerTexts()
  await data(p, a => a.over(null))
  const used = new Set(), know = name => { assert.ok(keys.includes(name), `у відповіді немає «${name}», є: ${keys.join(', ')}`); used.add(name) }
  const phone = mode !== 'desk', sea = () => data(p, a => { a.bar(null); a.go('sea') }), day = () => data(p, a => { a.bar(null); a.go('day') })
  /** Кнопка з цією назвою: ціле імʼя або назва з приміткою під нею. */
  const button = (name, from = p) => from.locator('button, a').filter({ visible: true }).filter({ hasText: new RegExp(`^\\s*${esc(name)}`) }).or(from.getByRole('button', { name, exact: true }).filter({ visible: true }))
  const push = async (name, from) => {
    // Під екраном таймера лежить аркуш із такими самими словами.
    const all = button(name, from ?? (await p.locator('.focus').count() ? p.locator('.focus') : p)); await all.first().waitFor({ timeout: 5000 }).catch(() => { throw new Error(`немає кнопки «${name}»`) })
    // «Ще» не має влучити в «Ще трохи».
    const exact = all.filter({ hasText: new RegExp(`^\\s*${esc(name)}\\s*$`) }).or(all.filter({ has: p.locator(`:scope > span:text-is("${name}")`) }))
    await hit(p, await exact.count() ? exact : all)
  }
  const see = async (name, how = l => l) => { know(name); await how(p.getByText(name, { exact: true }).or(p.getByLabel(name)).or(p.locator('span', { hasText: new RegExp(`^${esc(name)}`) })).or(button(name))).filter({ visible: true }).first().waitFor({ timeout: 5000 }).catch(() => { throw new Error(`«${name}» не видно`) }) }
  return {
    p, ctx, mode, phone, keys, lines, open, box, sea, day, push, see, know,
    /** Натиснути те, що названо у відповіді. */
    tap: async (name, from) => { know(name); await push(name, from) },
    /** Кнопка під відповіддю. */
    go: async () => { await open(); await hit(p, box.locator('.answer > .acts .act').first()) },
    add: (...list) => data(p, (a, l) => { for (const x of [...l].reverse()) a.capture(x); a.bar(null); a.dropSlip() }, list),
    put: (...list) => data(p, (a, l) => { for (const t of l) a.putOn(Object.values(a.view.world.cards).find(c => c.title === t).id, { sure: true }); a.bar(null); a.dropSlip() }, list),
    pick: async title => { await hit(p, card(p, title).locator('.tc-face').or(card(p, title)).first()); await bar(p).waitFor() },
    write: async text => { await p.getByLabel('Нова думка').fill(text) },
    field: async (label, text) => { const x = (await p.locator('dialog').count() ? p.locator('dialog') : bar(p)).getByLabel(label, { exact: true }).or((await p.locator('dialog').count() ? p.locator('dialog') : bar(p)).locator('label', { has: p.locator(`:scope > span:text-is("${label}")`) }).locator('input, textarea')).filter({ visible: true }).first(), el = await x.elementHandle(); await el.fill(text); await el.evaluate(e => e.blur()) },
    rest: () => keys.filter(k => !used.has(k)),
    title: f => data(p, `a => (${f})(a)`),
  }
}
const eq = assert.deepEqual, ok = assert.ok
const details = async (h, title) => { await h.sea(); await h.pick(title); await h.tap('Докладніше'); await h.p.getByRole('dialog').waitFor() }
/** Торкнутись віконця на самій справі. На аркуші справу вже вибрано, тоді title не треба. */
const box = async (h, name, title) => { if (title) { await h.sea(); await h.pick(title) } h.know(name); await hit(h.p, bar(h.p).getByRole('button', { name: new RegExp(`^${esc(name)}(:|$)`) })); await h.p.getByRole('dialog').waitFor() }
const dialog = h => h.p.locator('dialog')
const goal = (h, title = 'Човен', dirs = ['Каркас', 'Вітрила']) => data(h.p, (a, [title, dirs]) => { a.saveGoal(null, { title, kind: 'goal', doneWhen: '', due: null }, dirs.map(x => ({ id: null, title: x }))); a.over(null); a.bar(null); a.dropSlip?.() }, [title, dirs])
const settings = async (h, part) => { await h.go(); await h.p.locator(`dialog [data-part=${part}][data-here]`).waitFor(); ok(await h.p.locator(`dialog [data-part=${part}] > h3`).evaluate(x => { const r = x.getBoundingClientRect(), b = x.closest('.paper-body').getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1 }), 'потрібну частину видно одразу') }

/** Записи, у яких самі пояснення: робити за ними нічого. Те, що вони кажуть, перевіряють інші тести. */
const WORDS_ONLY = { 'start/words': 'словник', 'time/silent': 'packages/rules/test/notices.test.ts і e2e/notices.test.mjs', 'own/install': 'кнопки браузера, не програми; установку перевіряє e2e/pwa.test.mjs', 'misc/limits': 'чого немає, того не натиснеш' }
/** Потрібен сервер і другий пристрій. */
const SERVER = ['own/device', 'own/friend', 'own/key', 'own/gone', 'own/claude', 'own/out']

const DO = {
  'start/how': async h => { if (h.phone) { const at = () => data(h.p, a => a.ui.place); await h.tap('До води'); eq(await at(), 'sea'); await h.tap('До аркуша'); eq(await at(), 'day'); await hit(h.p, '.strip'); eq(await at(), 'yard'); await h.tap('До аркуша'); eq(await at(), 'day') } else { h.know('До води'); h.know('До аркуша'); for (const x of ['.water', '.sheet', '.yard']) ok(await h.p.locator(x).isVisible(), x) } },
  'start/first': async h => {
    await h.go(); ok(await h.p.getByLabel('Нова думка').evaluate(x => x === document.activeElement), 'рядок думки вже чекає')
    for (const x of ['Помити вікна', 'Полагодити стілець', 'Купити лампу']) { await h.write(x); await h.p.keyboard.press('Enter') }
    eq((await titles(h.p, 'sea')).sort(), ['Купити лампу', 'Полагодити стілець', 'Помити вікна'])
  },
  'start/example': async h => { await h.go(); await h.see('Про програму'); await h.tap('Подивитись на прикладі'); eq(await data(h.p, a => a.isDemo), true); await h.tap('Вийти з прикладу'); eq(await data(h.p, a => a.isDemo), false) },

  'note/write': async h => { await h.go(); await h.write('Полагодити стілець'); await h.tap('Кинути'); ok(await cardOf(h.p, 'Полагодити стілець')); await h.write('Купити лак'); await h.tap('Докладніше'); await h.p.getByRole('dialog').waitFor(); eq(await h.p.getByLabel('Назва').inputValue(), 'Купити лак') },
  'note/say': async h => {
    await h.open(); await hit(h.p, h.box.locator('.say li button').first())
    eq(await h.p.getByLabel('Нова думка').inputValue(), h.lines[0]); await h.p.keyboard.press('Enter')
    const c = await cardOf(h.p, 'Подзвонити мамі'); eq([c.at.day, c.at.min], ['2026-12-22', 18 * 60])
  },
  'note/wrong': async h => {
    await h.sea(); await h.write('Фільм завтра'); await hit(h.p, h.p.locator('.heard button', { hasText: 'Завтра' })); await h.p.keyboard.press('Enter')
    ok(await cardOf(h.p, 'Фільм завтра')); await h.tap('Повернути'); eq(await h.p.getByLabel('Нова думка').inputValue(), 'Фільм завтра')
  },
  'note/many': async h => {
    await h.go()
    await h.p.getByLabel('Нова думка').evaluate(x => { const d = new DataTransfer(); d.setData('text/plain', 'Перша\nДруга\nТретя'); x.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })) })
    if (await h.p.getByLabel('Нова думка').inputValue()) await h.p.keyboard.press('Enter')
    eq((await titles(h.p, 'sea')).sort(), ['Друга', 'Перша', 'Третя'])
  },
  'note/sort': async h => { await h.add('Перша', 'Друга', 'Третя'); await h.sea(); await h.tap('Розібрати думки'); const d = h.p.locator('dialog'); await h.tap('На сьогодні', d); await h.tap('Хай плаває', d); await h.tap('Відпустити', d); eq((await onDay(h.p)).length, 1); eq(await data(h.p, a => Object.values(a.db.world().cards).filter(c => c.state === 'released').length), 1) },
  'note/lost': async h => {
    await h.add(...Array.from({ length: 14 }, (_, i) => `Справа ${'абвгдежзиклмно'[i]}`)); await h.sea(); await h.see('Решта чекає своєї черги')
    const was = (await titles(h.p, 'sea')).length; await hit(h.p, h.p.locator('.water .fold-top').first()); ok((await titles(h.p, 'sea')).length > was, 'дотик розгорнув решту')
    await h.tap('Знайти'); await h.p.locator('.water input').first().fill('Справа о'); await card(h.p, 'Справа о').first().waitFor()
  },
  'note/edit': async h => { await h.add('Стара назва'); await details(h, 'Стара назва'); for (const x of ['Коли', 'Скільки', 'Куди', 'Кроки']) await h.tap(x, dialog(h)); await h.field('Назва', 'Нова назва'); ok(await cardOf(h.p, 'Нова назва')) },
  'note/drop': async h => {
    await h.add('Зайва 20 хв'); await h.sea(); await h.pick('Зайва'); await h.tap('Ще'); await h.tap('Відпустити'); eq((await cardOf(h.p, 'Зайва')).state, 'released'); await h.tap('Повернути'); eq((await cardOf(h.p, 'Зайва')).state, 'open')
    await h.put('Зайва'); await h.day(); await h.pick('Зайва'); await h.tap('Ще'); await h.tap('Відпустити'); eq((await cardOf(h.p, 'Зайва')).state, 'released')
  },

  'day/today': async h => { await h.add('Лист 20 хв'); await h.sea(); await h.pick('Лист'); await h.tap('На сьогодні'); eq(await onDay(h.p), ['Лист']) },
  'day/pick': async h => { await h.add('Лист 20 хв', 'Звіт 20 хв', 'Есе 20 хв'); await h.day(); await h.tap('Не цю'); await h.tap('Покласти все це'); eq((await onDay(h.p)).length, 2); await h.p.waitForTimeout(500); await h.tap('Покласти ще щось'); await h.p.locator('.tc-bar .sug button').first().waitFor() },
  'day/move': async h => {
    await h.add('Лист 20 хв'); await h.put('Лист'); await h.day(); await h.pick('Лист'); await h.tap('Ще'); await h.tap('На інший день'); await hit(h.p, h.p.locator('.tc-bar .day-chip').first())
    eq(await onDay(h.p), []); eq(await data(h.p, a => a.view.byDay.get('2026-12-22').filter(x => x.offAt === null).length), 1)
    await data(h.p, a => a.set({ day: null })); await h.add('Звіт 20 хв'); await h.sea(); await h.pick('Звіт'); await h.push('На інший день'); await h.tap('Інша дата'); await h.field('День', '2027-02-10'); await h.push('Записати')
    eq(await data(h.p, a => a.view.byDay.get('2027-02-10').length), 1)
  },
  'day/off': async h => {
    await h.add('Лист 20 хв'); await h.put('Лист'); await h.day(); await h.pick('Лист'); await h.tap('Ще'); await h.tap('У воду'); eq(await onDay(h.p), []); eq((await cardOf(h.p, 'Лист')).state, 'open')
    await h.put('Лист'); await h.day(); await h.pick('Лист'); await h.push('Почати'); await h.p.evaluate(() => globalThis.jump(6 * 60_000)); await h.push('Пауза'); await h.day(); await h.pick('Лист'); await h.tap('Ще'); await h.tap('У воду'); eq(await onDay(h.p), [])
  },
  'day/order': async h => { await h.add('Лист 20 хв', 'Звіт 20 хв'); await h.put('Лист', 'Звіт'); await h.day(); eq(await titles(h.p, 'day'), ['Лист', 'Звіт']); await h.pick('Звіт'); await h.tap('Ще'); await h.tap('Вище'); await h.p.waitForTimeout(400); eq(await titles(h.p, 'day'), ['Звіт', 'Лист']); await h.tap('Нижче'); await h.p.waitForTimeout(400); eq(await titles(h.p, 'day'), ['Лист', 'Звіт']) },
  'day/full': async h => { await h.add('Велика 5 год'); await h.sea(); await h.pick('Велика'); await h.push('На сьогодні'); eq(await onDay(h.p), []); await hit(h.p, h.p.locator('.line-out')); for (const x of ['Не брати', 'Потроху']) await h.see(x); if (await h.p.getByText('Ще варіанти').count()) await h.push('Ще варіанти'); await h.see('Розпиляти'); await h.tap('Не брати'); eq((await cardOf(h.p, 'Велика')).state, 'open'); await box(h, 'Скільки', 'Велика') },
  'day/more': async h => {
    await h.add('Лист 2 год', 'Звіт 20 хв'); await h.put('Лист'); await h.sea(); await h.pick('Звіт'); await h.push('На сьогодні'); await hit(h.p, h.p.locator('.line-out')); await h.tap('Ще варіанти'); await h.see('Позичити день'); await h.tap('Усе одно взяти'); eq((await onDay(h.p)).length, 2)
    await h.push('Повернути'); await h.sea(); await h.pick('Звіт'); await h.push('На сьогодні'); await hit(h.p, h.p.locator('.line-out')); await h.push('Ще варіанти'); await h.push('Позичити день'); await hit(h.p, h.p.locator('.tc-bar .act').first()); eq([await data(h.p, a => a.db.world().days['2026-12-22'].kind), (await onDay(h.p)).length], ['rest', 2], 'вибраний день став вихідним, а справа лягла')
  },
  'day/broke': async h => {
    await h.add('Лист 20 хв', 'Звіт 20 хв', 'Есе 20 хв'); await h.put('Лист', 'Звіт', 'Есе'); await h.go(); await h.tap('День пішов не так'); eq((await onDay(h.p)).length, 2)
  },
  'day/days': async h => { await h.go(); await hit(h.p, h.p.locator('.tc-bar .day-chip').nth(1)); eq(await data(h.p, a => a.ui.day), '2026-12-22'); await h.tap('Сьогодні'); eq(await data(h.p, a => a.ui.day), null) },
  'day/week': async h => { await data(h.p, a => a.bar({ k: 'days' })); await h.tap('Огляд тижня'); await h.p.getByRole('dialog').waitFor(); await h.go(); await h.p.getByRole('dialog').waitFor(); h.know('Тихий тиждень') /* packages/rules/test: порада про тихий тиждень */ },

  'do/run': async h => {
    await h.add('Лист 20 хв', 'Звіт 20 хв', 'Есе 20 хв'); await h.put('Лист', 'Звіт'); await h.day(); await h.pick('Лист'); await h.tap('Почати'); eq((await cardOf(h.p, 'Лист')).state, 'open'); await h.tap('Зроблено'); eq((await cardOf(h.p, 'Лист')).state, 'done')
    await h.day(); await hit(h.p, card(h.p, 'Звіт').locator('.tc-quick')); await h.p.waitForTimeout(300); eq((await cardOf(h.p, 'Звіт')).state, 'done')
    await h.sea(); await h.pick('Есе'); await h.tap('Уже зроблено'); await h.push('Записати'); eq((await cardOf(h.p, 'Есе')).state, 'done')
  },
  'do/cannot': async h => {
    await h.add('Лист 2 год', 'Звіт 1 год'); await h.put('Лист'); await data(h.p, a => a.startCard(a.view.byDay.get(a.view.day)[0].cardId)); await h.p.evaluate(() => globalThis.jump(216 * 60_000)); await data(h.p, a => { a.finishCard(a.view.byDay.get(a.view.day)[0].cardId); a.bar(null) })
    await h.sea(); await h.pick('Звіт'); await h.push('Ще'); await h.push('Почати зараз'); await h.p.getByText('Метр на сьогодні скінчився').waitFor(); await h.tap('Горить, мушу зараз')
    eq(await data(h.p, a => Object.values(a.db.world().sessions).some(s => s.end === null)), true); await data(h.p, a => a.stopTimer()); await settings(h, 'limit'); await h.tap('Лише сказати')
  },
  'do/pause': async h => { await h.add('Лист 40 хв'); await h.put('Лист'); await h.day(); await h.pick('Лист'); await h.tap('Почати'); await h.p.evaluate(() => globalThis.jump(5 * 60_000)); await h.tap('Пауза'); eq(await data(h.p, a => Object.values(a.db.world().sessions).some(s => s.end === null)), false); eq(await onDay(h.p), ['Лист']); await h.day(); await h.pick('Лист'); await h.tap('Почати'); await h.tap('До аркуша'); eq(await data(h.p, a => Object.values(a.db.world().sessions).some(s => s.end === null)), true) },
  'do/part': async h => {
    // Вилізли нові кроки, а сили є: допиши й роби далі.
    await h.add('Лист 40 хв', 'Звіт 40 хв'); await h.put('Лист', 'Звіт'); await h.day(); await h.pick('Лист'); await h.push('Почати'); await h.p.evaluate(() => globalThis.jump(10 * 60_000)); await h.tap('Не за планом')
    const step = async x => { await bar(h.p).getByLabel('Новий крок').fill(x); await h.p.keyboard.press('Enter') }
    await step('Знайти адресу 20 хв'); await h.tap('Роблю далі'); const c = await cardOf(h.p, 'Лист'); eq(c.checks.map(x => x.title), ['Знайти адресу']); ok(c.left.min > 30, 'час кроку додався'); await h.p.locator('.focus').waitFor()
    await data(h.p, a => a.stopTimer())
    // Те й інше: кроки є, а решта їде на завтра.
    await h.day(); await h.pick('Звіт'); await h.push('Не за планом'); await step('Перепитати дані'); await h.push('Решту на завтра'); eq((await cardOf(h.p, 'Звіт')).state, 'open')
    eq(await data(h.p, a => a.view.byDay.get('2026-12-22').filter(x => x.offAt === null).length), 1)
  },
  'do/beyond': async h => {
    const did = async (from, all = true) => { if (!all) await h.tap('Частину', from); else h.know('Усе'); await h.tap('Записати', from) }
    // Нова справа, якої ще ніхто не записував, і наявна зі списку.
    await h.add('Лист 40 хв', 'Звіт 40 хв', 'Есе 2 год', 'Ремонт 2 год'); await h.go(); await h.tap('Записати зроблене'); await dialog(h).getByLabel('Назва справи').fill('Полагодити кран 20 хв'); await h.tap('Записати як нову'); await did(dialog(h)); const tap = await cardOf(h.p, 'Полагодити кран'); eq([tap.state, tap.actualMin], ['done', 20])
    await h.day(); await h.push('Записати зроблене'); await h.push('Лист', dialog(h)); await did(dialog(h), false); eq((await cardOf(h.p, 'Лист')).state, 'open'); ok(await data(h.p, a => a.view.world.placements[Object.values(a.view.world.cards).find(c => c.title === 'Лист').id + '@' + a.view.day]))
    // Сьогоднішній шматок закрито, а зроблено ще.
    await h.day(); await h.pick('Лист'); await h.tap('Зроблено більше'); await h.push('Записати', bar(h.p)); ok((await cardOf(h.p, 'Лист')).left.min <= 15)
    // Повний аркуш: відмова сама підказує, що робити, коли справу вже зроблено.
    await h.put('Есе'); await data(h.p, a => a.putOn(Object.values(a.view.world.cards).find(c => c.title === 'Ремонт').id)); await hit(h.p, '.line-out'); await h.tap('Це вже зроблено'); await h.push('Записати', bar(h.p)); eq((await cardOf(h.p, 'Ремонт')).state, 'done')
    // День уже закрито.
    await h.day(); await h.tap('Досить на сьогодні'); await h.push('Записати зроблене', h.p.locator('.eve')); await h.push('Звіт', dialog(h)); await did(dialog(h)); eq((await cardOf(h.p, 'Звіт')).state, 'done'); await h.p.locator('.eve li', { hasText: 'Звіт' }).waitFor()
    await data(h.p, a => a.reopenDay()); await h.add('Пошта 20 хв'); await h.sea(); await h.pick('Пошта'); await h.tap('Уже зроблено'); await h.push('Записати', bar(h.p)); eq((await cardOf(h.p, 'Пошта')).state, 'done')
  },
  'do/call': async h => {
    await h.add('Прання 40 хв', 'Духовка 40 хв'); await h.put('Прання', 'Духовка'); await h.day(); await h.pick('Прання'); await h.push('Почати'); await h.tap('Далі йде саме, поклич мене'); await h.push('30 хв'); ok((await cardOf(h.p, 'Прання')).bell)
    await h.day(); await h.pick('Духовка'); await h.tap('Ще'); await h.tap('Чекаю'); await h.push('1 год'); ok((await cardOf(h.p, 'Духовка')).bell)
  },
  'do/forgot': async h => {
    for (const x of ['Записати', 'Записати й закрити справу']) {
      await h.add(`Лист ${x.length} 30 хв`); const name = `Лист ${x.length}`; await h.put(name); await data(h.p, (a, t) => a.startCard(Object.values(a.view.world.cards).find(c => c.title === t).id), name)
      await h.p.evaluate(() => globalThis.jump(6 * 3600_000)); await data(h.p, a => a.db.flush()); await h.p.reload(); if (x === 'Записати') { h.know('Скільки було насправді?'); await h.p.getByRole('heading', { name: 'Скільки було насправді?' }).waitFor() } await h.push('30 хв', h.p.locator('dialog')); await h.tap(x, h.p.locator('dialog'))
      eq((await cardOf(h.p, name)).state === 'done', x !== 'Записати')
    }
  },
  'do/low': async h => { await h.add('Лист 20 хв', 'Звіт 60 хв'); await h.put('Лист', 'Звіт'); await h.day(); await h.tap('Мало сил'); await h.push('Лишити аркуш легким'); ok((await onDay(h.p)).length < 2); await data(h.p, a => a.bar({ k: 'days' })); await h.tap('Сили повернулись'); eq(await data(h.p, a => !!a.db.world().days[a.view.day].low), false) },
  'do/end': async h => { await h.add('Лист 20 хв'); await h.put('Лист'); await h.go(); await h.tap('Досить на сьогодні'); eq(await onDay(h.p), []); await h.tap('Розгорнути аркуш знову'); eq(await onDay(h.p), ['Лист']) },
  'do/stuck': async h => { await h.add('Лист 20 хв'); for (let i = 0; i < 3; i++) { await h.put('Лист'); await data(h.p, a => a.toWater(Object.keys(a.db.world().cards)[0])); await h.p.evaluate(() => globalThis.jump(24 * 3600_000)); await data(h.p, a => { a.tick(); a.over(null); a.present() }) } await h.sea(); await h.pick('Лист'); await h.tap('Поверталась тричі. Чому?'); eq(await data(h.p, a => a.ui.over.k), 'stuck') },

  'big/guess': async h => { await h.add('Лист', 'Звіт'); await h.sea(); await h.pick('Лист'); await h.push('На сьогодні'); await h.tap('Не знаю'); eq(await onDay(h.p), ['Лист']); await box(h, 'Скільки', 'Звіт'); await h.tap('Приблизно'); await h.p.getByLabel('Щонайменше').waitFor() },
  'big/longer': async h => { await h.add('Лист 40 хв'); await box(h, 'Скільки', 'Лист'); await h.tap('Рівно стільки й стоп, навіть якщо не закінчу', h.p.locator('dialog')).catch(async () => { await h.see('Рівно стільки й стоп, навіть якщо не закінчу'); await h.p.getByLabel('Рівно стільки й стоп, навіть якщо не закінчу').check() }); eq((await cardOf(h.p, 'Лист')).timebox, true); await data(h.p, a => a.over(null)); await h.add('Звіт 40 хв'); await h.put('Звіт'); await h.day(); await hit(h.p, card(h.p, 'Звіт').locator('.tc-quick')); await h.see('Довше'); await h.tap('Швидше') },
  'big/pace': async h => {
    await h.add('Курсова 10 год', 'Есе 3 год'); await box(h, 'Скільки', 'Курсова'); await h.tap('Робити потроху'); await h.p.getByLabel('Не за один раз, а частками по днях').check(); ok((await cardOf(h.p, 'Курсова')).pace)
    await data(h.p, a => a.over(null)); await h.put('Курсова'); await h.day(); await h.pick('Курсова'); await h.push('Ще'); await h.see('Уже все'); await h.tap('Скільки на день'); await h.tap('Знову цілою'); eq((await cardOf(h.p, 'Курсова')).pace, null)
    await data(h.p, a => { const c = Object.values(a.view.world.cards).find(c => c.title === 'Курсова'); a.setPace(c.id, { min: 60, days: null }); a.bar(null) }); await h.day(); await h.put('Курсова'); await h.pick('Курсова'); await h.tap('Решту потім'); ok((await cardOf(h.p, 'Курсова')).state !== 'done')
  },
  'big/cut': async h => { await h.add('Реферат 2 год'); await box(h, 'Кроки', 'Реферат'); await h.tap('Розпиляти'); const i = h.p.locator('.tc-bar .cut-rows input'); await i.nth(0).fill('Чернетка 60 хв'); await i.nth(1).fill('Правки 30 хв'); await h.push('Розпиляти', bar(h.p)); ok(await cardOf(h.p, 'Чернетка')); await h.p.waitForTimeout(500); await data(h.p, a => a.set({ day: null })); await data(h.p, a => a.toWater(Object.values(a.view.world.cards).find(c => c.title === 'Чернетка').id)); await box(h, 'Кроки', 'Чернетка'); await h.tap('Скласти назад'); await h.p.waitForTimeout(200); await h.sea(); await card(h.p, 'Реферат').first().waitFor(); ok((await cardOf(h.p, 'Чернетка')).state !== 'open') },
  'big/steps': async h => { await h.add('Лист 20 хв'); await box(h, 'Кроки', 'Лист'); await h.see('Дрібні кроки всередині'); await h.tap('Перший крок'); await h.field('З чого почнеш', 'Відкрити папку'); await data(h.p, a => a.over(null)); await h.sea(); await h.pick('Лист'); await bar(h.p).getByText('Відкрити папку').waitFor() },
  'big/repeat': async h => { await h.add('Прибирання 20 хв'); await box(h, 'Коли', 'Прибирання'); await h.tap('Повторення'); await h.push('Щотижня', h.p.locator('dialog')); ok((await cardOf(h.p, 'Прибирання')).repeat) },
  'big/chain': async h => {
    await h.add('Пофарбувати 20 хв'); await box(h, 'Кроки', 'Пофарбувати'); await h.tap('Звʼязати'); await h.see('Далі'); await press(h.p, 'Додати справу після цієї', '.tc-bar')
    for (const x of ['Повісити', 'Запросити']) { await h.p.locator('.tc-bar input').fill(x); await h.p.keyboard.press('Enter'); await h.p.waitForTimeout(150) }
    const open = t => data(h.p, (a, t) => { const c = Object.values(a.view.world.cards).find(c => c.title === t); return !c.when }, t)
    eq([await open('Повісити'), await open('Запросити')], [false, false]); await data(h.p, a => { a.bar(null); a.finishCard(Object.values(a.view.world.cards).find(c => c.title === 'Пофарбувати').id) }); await bar(h.p).getByText('Тепер можна:').waitFor()
  },
  'big/ready': async h => {
    await h.add('Свято 28 грудня о 18:00', 'Торт 60 хв'); await box(h, 'Кроки', 'Торт'); await h.tap('Звʼязати'); await h.see('Строк'); await hit(h.p, bar(h.p).getByRole('button', { name: /від дати події/ })); h.know('від дати події'); await hit(h.p, bar(h.p).locator('.sug button', { hasText: 'Свято' }))
    const due = () => data(h.p, a => Object.values(a.view.world.cards).find(c => c.title === 'Торт').due), was = await due(); ok(was && was < '2026-12-29')
    await data(h.p, a => a.setEvent(Object.values(a.view.world.cards).find(c => c.title === 'Свято').id, { day: '2026-12-30', min: 1080, roadMin: 0 })); eq(await due(), was.replace(/\d\d$/, d => String(Number(d) + 2)), 'строк пішов за подією')
  },

  'time/event': async h => { await h.add(h.lines[0]); await data(h.p, a => a.set({ day: '2026-12-22' })); await h.day(); await h.pick('Лікар'); await box(h, 'Коли'); await h.see('Подія'); await h.see('Дорога туди'); await h.push('30 хв', h.p.getByRole('group', { name: 'Дорога туди' })); eq((await cardOf(h.p, 'Лікар')).at.roadMin, 30) },
  'time/due': async h => { await h.add('Квитки'); await box(h, 'Коли', 'Квитки'); await h.tap('Строк'); await h.field('Зробити до (строк)', '2026-12-25'); eq((await cardOf(h.p, 'Квитки')).due, '2026-12-25'); eq(await onDay(h.p), []) },
  'time/trip': async h => { await h.add(h.lines[0]); eq((await cardOf(h.p, 'Карпати')).at.to, '2027-01-07'); eq(await data(h.p, a => a.view.away.has('2027-01-05')), true); await data(h.p, a => a.set({ day: '2027-01-03' })); await h.day(); await h.pick('Карпати'); await box(h, 'Коли'); await h.see('Решта справ у ці дні йде як завжди'); await h.p.getByLabel('Решта справ у ці дні йде як завжди').check(); eq(await data(h.p, a => a.view.away.has('2027-01-05')), false) },
  'time/unknown': async h => {
    for (const [i, x] of ['Приблизно', 'Після чогось', 'Не дай загубити', 'Колись', 'Спершу зʼясувати'].entries()) {
      const name = `Справа ${'абвгд'[i]}`; await h.add(name); await box(h, 'Коли', name); await h.tap('Дня ще не знаю'); await h.tap(x)
      if (x === 'Приблизно') await hit(h.p, h.p.locator('.tc-bar .spans button').last()); if (x === 'Після чогось') { await h.p.locator('.tc-bar input').fill('відпустка'); await h.p.keyboard.press('Enter') } if (x === 'Спершу зʼясувати') { await h.p.locator('.tc-bar input').fill('Спитати друзів'); await h.p.keyboard.press('Enter') }
      const c = await cardOf(h.p, name); ok(c.when || c.state !== 'open' || c.firstStep, `${x}: ${JSON.stringify(c)}`); await data(h.p, a => a.over(null))
    }
  },
  'time/wait': async h => { await h.add('Лист', 'Звіт'); await h.sea(); await h.pick('Лист'); await h.tap('Ще'); await h.tap('Чекаю'); await hit(h.p, h.p.locator('.tc-bar .day-chip').nth(1)); ok((await cardOf(h.p, 'Лист')).until); await h.sea(); await h.pick('Звіт'); await h.push('Ще'); await h.push('Чекаю'); await h.tap('Не знаю, коли'); ok((await cardOf(h.p, 'Звіт')).state !== 'open') },
  'time/remind': async h => { await h.add('Лист'); await box(h, 'Коли', 'Лист'); await h.tap('Нагадування'); await h.tap('За годину'); ok((await cardOf(h.p, 'Лист')).bell); await h.field('Нагадування, день', '2026-12-24'); eq((await cardOf(h.p, 'Лист')).bell.day, '2026-12-24') },
  'time/ring': async h => { await settings(h, 'notices'); await h.see('Сповіщення'); h.know('Увімкнути на цьому пристрої'); h.know('Надіслати пробне') /* e2e/notices.test.mjs і нижче, із сервером */ },
  'time/calendar': async h => { await h.add('Лікар завтра о 14:00'); await data(h.p, a => a.set({ day: '2026-12-22' })); await h.day(); await h.pick('Лікар'); await box(h, 'Коли'); const [file] = await Promise.all([h.p.waitForEvent('download'), h.tap('Додати в календар')]); ok(/\.ics$/.test(file.suggestedFilename())) },

  'goal/new': async h => { await data(h.p, a => a.go('yard')); await h.tap('Нова ціль'); const d = h.p.locator('dialog'); await d.locator('input').first().fill('Човен'); await h.tap('Закласти', d); eq(await data(h.p, a => Object.values(a.db.world().goals).some(g => g.title === 'Човен')), true) },
  'goal/into': async h => {
    await goal(h); await h.add('Дошки 20 хв', 'Цвяхи 20 хв'); await data(h.p, a => { a.go('yard'); a.set({ boat: Object.values(a.db.world().goals).find(g => g.title === 'Човен').id, sec: Object.values(a.db.world().directions).find(d => d.title === 'Каркас').id }) })
    h.know('Нова справа сюди'); await h.p.getByPlaceholder('Нова справа сюди').fill('Щогла'); await h.p.keyboard.press('Enter'); ok((await cardOf(h.p, 'Щогла')).directionId); await data(h.p, a => a.dropSlip()); await h.tap('Узяти справу з води'); await hit(h.p, h.p.locator('.panel .row', { hasText: 'Цвяхи' })); ok((await cardOf(h.p, 'Цвяхи')).directionId)
    await data(h.p, a => a.set({ sec: null })); await box(h, 'Куди', 'Дошки'); await h.push('Човен', h.p.locator('dialog')); await h.push('Вітрила', h.p.locator('dialog')); ok((await cardOf(h.p, 'Дошки')).directionId)
  },
  'goal/base': async h => { await h.go(); await h.tap('Нова ціль'); const d = h.p.locator('dialog'); await h.tap('Опора, триває завжди', d); await d.locator('input').first().fill('Сад'); await h.push('Закласти', d); eq(await data(h.p, a => Object.values(a.db.world().goals).find(g => g.title === 'Сад').kind), 'base') },
  'goal/nap': async h => { await goal(h); await h.go(); await h.tap('Приспати'); const state = () => data(h.p, a => Object.values(a.db.world().goals).find(g => g.title === 'Човен').state); eq(await state(), 'asleep'); await h.tap('Гавань'); await hit(h.p, h.p.locator('.ended button', { hasText: 'Човен' })); await h.tap('Розбудити'); eq(await state(), 'active') },
  'goal/three': async h => { for (const x of ['Перша', 'Друга', 'Третя']) await goal(h, x); await data(h.p, a => a.over({ k: 'goal', id: null })); await h.p.locator('dialog').getByText(/приспати/i).first().waitFor() },
  'goal/launch': async h => {
    await goal(h); await h.add('Дошки 20 хв', 'Цвяхи 20 хв'); await data(h.p, a => { const d = Object.values(a.db.world().directions).find(d => d.title === 'Каркас').id; for (const c of Object.values(a.db.world().cards)) a.edit(c.id, { directionId: d }); a.finishCard(Object.values(a.db.world().cards).find(c => c.title === 'Дошки').id); a.bar(null); a.dropSlip() })
    const state = () => data(h.p, a => Object.values(a.db.world().goals).find(g => g.title === 'Човен').state); await h.go(); await press(h.p, 'Човен. Змінити ціль'); await h.tap('Спустити на воду', h.p.locator('dialog')); await h.p.getByRole('heading', { name: /Спустити/ }).waitFor(); await h.push('Спустити на воду', h.p.locator('dialog')); eq(await state(), 'done'); eq((await cardOf(h.p, 'Цвяхи')).state, 'open')
    await h.tap('Ще не завершено'); eq(await state(), 'active')
  },
  'goal/quit': async h => { await goal(h); await h.go(); await press(h.p, 'Човен. Змінити ціль'); await h.tap('Відпустити', h.p.locator('dialog')); const state = () => data(h.p, a => Object.values(a.db.world().goals).find(g => g.title === 'Човен').state); eq(await state(), 'released'); await data(h.p, a => a.go('yard')); await h.tap('Гавань'); await h.see('Відпущені'); await hit(h.p, h.p.locator('.ended button', { hasText: 'Човен' })); await h.tap('Повернути ціль'); eq(await state(), 'active') },

  'mine/hours': async h => { await settings(h, 'hours'); for (const x of ['Мій час', 'Час на справи', 'Пари, робота']) await h.see(x); await h.p.getByLabel('Пн, час на справи').selectOption('300'); eq(await data(h.p, a => a.db.world().me.free[0]), 300) },
  'mine/auto': async h => { await settings(h, 'hours'); await h.tap('Рахує програма'); ok((await data(h.p, a => a.db.world().me.auto)).length > 0) },
  'mine/shifts': async h => { await settings(h, 'hours'); await h.see('Мій час'); await h.tap('Зміни'); const first = () => data(h.p, a => a.db.world().me.shifts.days[0].outside), was = await first(); await h.tap('Зсунути на день'); await h.tap('Зсунути на день'); ok(was !== await first()) },
  'mine/now': async h => { await h.go(); await h.p.locator('.tc-bar .free-now select').first().selectOption({ index: 2 }); eq(await data(h.p, a => a.db.world().me.free[1]), 240); await h.tap('Звичні години'); await h.p.locator('dialog [data-part=hours][data-here]').waitFor() },
  'mine/why': async h => { await h.go(); await h.p.locator('.tc-bar .parts li').first().waitFor(); ok(/70 %/.test(await h.p.locator('.tc-bar .parts').innerText())) },
  'mine/night': async h => {
    await h.add('Реферат 2 год', 'Лист 1 год'); await h.put('Реферат', 'Лист'); await data(h.p, a => a.act([{ table: 'me', id: 'me', set: { auto: [0, 1, 2, 3, 4, 5, 6] } }, { table: 'days', id: a.view.day, set: { free: null, guess: null } }]))
    await h.p.evaluate(() => jump(12.5 * 3600_000)); await data(h.p, a => a.set({})); await h.day(); await h.tap('Ще не лягаю'); await hit(h.p, '.nudge .chip')
    ok(await data(h.p, a => a.db.world().days[a.view.day].upTo) > 1320)
    await settings(h, 'hours'); await h.see('Коли кінчається твій день?'); await h.tap('Скажу годину'); eq(await data(h.p, a => a.db.world().me.endsAt), 1320)
  },
  'mine/earlier': async h => { await settings(h, 'hours'); await h.see('Мій час'); h.know('Хочу лягати раніше'); await h.p.getByLabel('Хочу лягати раніше').check(); ok(await data(h.p, a => a.db.world().me.aimEnd !== null)); await h.p.getByText(/^Сьогодні день до/).waitFor() },
  'mine/strict': async h => { await settings(h, 'limit'); for (const x of ['Лише сказати', 'Зупинити зовсім', 'Зупинити, з виходом']) { await h.tap(x); eq(await h.p.getByRole('button', { name: x, exact: true }).getAttribute('aria-pressed'), 'true') } },
  'mine/care': async h => { await settings(h, 'limit'); const n = 'Удома багато догляду: малеча, хтось хворіє, ремонт', was = await data(h.p, a => a.view.limits.weekAll); await h.see(n); await h.p.getByLabel(n).check(); ok(await data(h.p, a => a.view.limits.weekAll) < was) },

  'own/offline': async h => { await h.p.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 50)) }); await h.ctx.setOffline(true); await h.p.reload(); await h.p.waitForSelector('#app'); await h.write('У літаку'); await h.p.keyboard.press('Enter'); ok(await cardOf(h.p, 'У літаку')) },
  'own/copy': async h => {
    await h.add('Лист'); await settings(h, 'copy'); await h.see('Копія'); const [file] = await Promise.all([h.p.waitForEvent('download'), h.tap('Зберегти копію')]); ok(/\.json$/.test(file.suggestedFilename()))
    const [text] = await Promise.all([h.p.waitForEvent('download'), h.tap('Прочитати текстом')]); ok(/\.md$/.test(text.suggestedFilename()))
  },
  'own/back': async h => {
    await h.add('Лист'); const id = (await cardOf(h.p, 'Лист')).id, copy = l => h.p.getByLabel(l).setInputFiles({ name: 'копія.json', mimeType: 'application/json', buffer: file }), title = () => data(h.p, (a, id) => a.db.world().cards[id].title, id)
    await settings(h, 'copy'); const [got] = await Promise.all([h.p.waitForEvent('download'), h.push('Зберегти копію')]), file = readFileSync(await got.path())
    await h.see('Повернути з файла'); await copy('Файл копії'); await h.p.locator('.slip', { hasText: 'Усе з цієї копії вже є' }).waitFor()
    await data(h.p, (a, id) => a.edit(id, { title: 'Інше' }), id); await settings(h, 'copy'); await h.see('Повернути, як у файлі'); await copy('Файл, як у якому повернути')
    await h.p.locator('dialog .back li', { hasText: 'Інше' }).waitFor(); eq(await title(), 'Інше'); await h.tap('Повернути, як у файлі', h.p.locator('.paper-foot')); eq(await title(), 'Лист')
    await settings(h, 'copy'); await h.tap('Повернути, як було до того'); eq(await title(), 'Інше')
  },

  'misc/theme': async h => { await settings(h, 'look'); await h.see('Тема'); for (const x of ['Калька, день', 'Як у системі', 'Синька, ніч']) await h.tap(x); eq(await h.p.evaluate(() => localStorage.getItem('plavnyk:theme')), 'night') },
  'misc/calm': async h => { await settings(h, 'look'); for (const x of ['Вигляд', 'Рух', 'Звук']) await h.see(x); await h.push('Повний'); await h.see('Море на тлі'); await h.tap('Нерухоме'); await h.tap('Спокійний') },
  'misc/master': async h => { await settings(h, 'master'); await h.see('Майстер'); await h.p.locator('[data-part=master] input').uncheck(); eq(await data(h.p, a => a.db.world().me.mute), true) },
  'misc/undo': async h => { await h.add('Лист'); await h.sea(); await h.pick('Лист'); await h.push('Ще'); await h.push('Відпустити'); await h.tap('Повернути'); eq((await cardOf(h.p, 'Лист')).state, 'open'); if (!h.phone) { await data(h.p, a => a.letGo(Object.keys(a.db.world().cards)[0])); await h.p.locator('body').press('Control+z'); eq((await cardOf(h.p, 'Лист')).state, 'open') } },
  'misc/oops': async h => { await h.add('Лист 20 хв'); await h.put('Лист'); await h.day(); await h.pick('Лист'); await h.push('Зроблено'); await h.tap('Повернути'); eq((await cardOf(h.p, 'Лист')).state, 'open'); await h.pick('Лист'); await h.push('Зроблено'); await h.p.waitForTimeout(500); await h.day(); await h.pick('Лист'); await h.tap('Ще не зроблено'); eq((await cardOf(h.p, 'Лист')).state, 'open') },
  'misc/away': async h => { await h.add('Лист', 'Звіт'); await h.p.evaluate(() => { const r = window.plavnyk; r.present(); globalThis.jump(9 * 24 * 3600_000) }); await data(h.p, a => a.db.flush()); await h.p.reload(); await h.p.waitForSelector('#app'); await h.tap('Почати з чистої води'); eq((await cardOf(h.p, 'Лист')).state, 'sleeping') },
  'misc/update': async h => { h.know('Є новіша програма'); h.know('Оновити') /* e2e/pwa.test.mjs */; await h.go(); await h.p.getByRole('dialog').waitFor() },
  'misc/keys': async h => {
    if (h.phone) return
    const key = k => h.p.locator('body').press(k), place = () => data(h.p, a => a.ui.place)
    await key('?'); await h.p.locator('dialog.guide').waitFor(); await h.p.keyboard.press('Escape'); await h.p.locator('dialog.guide').waitFor({ state: 'detached' })
    await key('3'); eq(await place(), 'yard'); await key('2'); eq(await place(), 'day'); await key('n'); ok(await h.p.getByLabel('Нова думка').evaluate(x => x === document.activeElement)); await h.p.keyboard.type('Лист'); await h.p.keyboard.press('Enter'); ok(await cardOf(h.p, 'Лист'))
  },
}

/** Усі записи довідника, як їх бачить людина: розділ за розділом. */
async function contents(p) {
  await data(p, a => a.over({ k: 'help' })); const out = []
  for (const id of await p.locator('.toc [data-sec]').evaluateAll(l => l.map(x => x.dataset.sec))) { await hit(p, p.locator(`.toc [data-sec=${id}]`)); out.push(...await p.locator('.asks > li').evaluateAll(l => l.map(x => x.dataset.at))); await hit(p, '.paper-foot .main') }
  return out
}

const only = process.env.ONLY?.split(',')
test('кожен запис довідника має свій сценарій', async () => {
  const { page: p, ctx } = await person(b, 'phone'); await visit(p, site.url); await own(p)
  const all = await contents(p), told = [...Object.keys(DO), ...Object.keys(WORDS_ONLY), ...SERVER]
  eq([all.filter(x => !told.includes(x)), told.filter(x => !all.includes(x))], [[], []]); eq(p.errors, [])
  await ctx.close()
})
for (const lang of ['uk', 'en']) test(`кожна відповідь вміщається на найменшому екрані: ${lang}`, async () => {
  const { page: p, ctx } = await person(b, 'small', { lang }), bad = []; await visit(p, site.url); await own(p)
  for (const at of await contents(p)) {
    await data(p, a => a.over(null)); await p.locator('dialog').waitFor({ state: 'detached' }); await data(p, (a, at) => a.over({ k: 'help', at }), at); await p.locator('dialog.guide').waitFor(); await p.waitForTimeout(50)
    bad.push(...(await p.evaluate(() => { const box = document.querySelector('dialog.guide').getBoundingClientRect(), li = document.querySelector('li[data-open]')?.getBoundingClientRect(), page = document.querySelector('.guide .paper-body').getBoundingClientRect(), out = li ? [] : ['не розгорнуто']
      if (li && (li.top < page.top - 1 || li.bottom > page.bottom + 1 && li.top > page.top + 1)) out.push('відповідь не видно')
      for (const e of document.querySelectorAll('dialog.guide *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > box.right + 1 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth && !e.matches('p, li') && getComputedStyle(e).display !== 'inline')) out.push(`${e.tagName}.${e.className}: ${e.textContent.slice(0, 40)}`) }
      return out })).map(x => `${at} ${x}`))
  }
  eq(bad, []); eq(p.errors, []); await ctx.close()
})
for (const mode of ['phone', 'desk']) test(`як написано, так і працює: ${mode}`, { concurrency: 4 }, async t => {
  await Promise.all(Object.entries(DO).filter(([at]) => !only || only.includes(at)).map(([at, f]) => t.test(at, { timeout: 60_000 }, async () => {
    const h = await reader(mode, at)
    try { await f(h); eq(h.rest(), [], 'назви, які ніхто не спробував'); eq(h.p.errors, []) }
    catch (e) { if (process.env.SHOTS) await h.p.screenshot({ path: `${process.env.SHOTS}/${mode}-${at.replace('/', '_')}.png` }).catch(() => {}); e.message = `${e.message}\nсмуга: ${await bar(h.p).innerText({ timeout: 300 }).catch(() => '')}`.slice(0, 900); throw e }
    finally { await h.ctx.close() }
  })))
})

test('пристрої, друзі, Claude: як написано, так і працює', { skip: noServer, timeout: 110_000 }, async t => {
  const server = await backend(), all = []
  t.after(async () => { await Promise.all(all.map(x => x.ctx.close())); await server.stop() })
  // Сервер живе за справжнім годинником.
  const come = async (mode, fresh) => { const x = await person(b, mode, { at: Date.now() }); all.push(x); await visit(x.page, server.url); if (!fresh) await own(x.page); return x }
  const as = (who, at) => reader(who.page.mode, at, who), done = h => { eq(h.rest(), [], 'назви, які ніхто не спробував'); eq(h.p.errors, []) }
  const enter = async (p, fields) => { for (const [k, v] of Object.entries(fields)) await p.getByLabel(k).fill(v); await press(p, 'Увійти', 'dialog') }
  const words = async p => { await p.locator('.words li').nth(11).waitFor(); const l = await p.locator('.words li').allInnerTexts(); await press(p, 'Слова записано', 'dialog'); return l.join(' ') }
  const me = await come('desk'), phone = await come('phone'), pal = await come('phone', true)
  let secret
  await t.test('own/device', async () => {
    let h = await as(me, 'own/device'); await settings(h, 'devices'); await press(h.p, 'Маю запрошення чи код власника'); await enter(h.p, { 'Код запрошення або власника': 'test 0000 test', 'Як тебе називати': 'Я' }); secret = await words(h.p)
    await data(h.p, a => a.capture('Своя справа')); await h.see('Пристрої'); await h.tap('Додати пристрій'); const code = await h.p.locator('.code-box b').innerText()
    const q = await as(phone, 'own/device'); await settings(q, 'devices'); await q.tap('Маю код з іншого пристрою'); h.know('Маю код з іншого пристрою'); await enter(q.p, { 'Код, 8 знаків': code }); await q.p.getByText(/^Я, /).waitFor()
    await ask(h.p); await until(q.p, 'Своя справа')
    h.know('Докладніше') /* дві версії того самого: e2e/sync.test.mjs */; done(h)
  })
  await t.test('own/friend', async () => {
    const h = await as(me, 'own/friend'); await settings(h, 'devices'); await h.see('Пристрої'); await h.tap('Запросити'); await h.tap('Створити код'); await h.p.locator('.code-box').getByText(/^Запрошення/).waitFor(); const code = await h.p.locator('.code-box b').innerText()
    h.know('Маю код або запрошення'); await press(pal.page, 'Маю код або запрошення'); await press(pal.page, 'Маю запрошення чи код власника'); await enter(pal.page, { 'Код запрошення або власника': code, 'Як тебе називати': 'Друг' }); await words(pal.page)
    await pal.page.waitForTimeout(800); eq(await cardOf(pal.page, 'Своя справа'), null); done(h)
  })
  await t.test('own/gone', async () => {
    const h = await as(me, 'own/gone'); await settings(h, 'devices'); await h.tap('Пристрої', h.p.locator('dialog .acts')); await h.tap('Відключити й стерти'); await h.push('Так, стерти на ньому'); await h.p.waitForTimeout(500)
    await data(phone.page, a => void a.db.live.sync.engine.sync()); await phone.page.waitForFunction(() => !Object.keys(window.plavnyk.db.world().cards).length, null, { timeout: 12_000 }); done(h)
  })
  await t.test('own/key', async () => {
    const h = await as(await come('phone'), 'own/key'); await settings(h, 'devices'); await h.tap('Маю 12 слів'); await enter(h.p, { 'Дванадцять слів через пробіл': secret }); await h.p.getByText(/^Я, /).waitFor(); done(h)
  })
  await t.test('own/claude', async () => {
    const fresh = await as(await come('phone'), 'own/claude'); await fresh.go(); await fresh.p.locator('dialog [data-part=devices][data-here]').waitFor() // до входу розділу ще немає, тож показуємо, де увійти
    const h = await as(me, 'own/claude'); await settings(h, 'claude'); await h.see('Claude'); await h.see('Пристрої'); await h.tap('Як підключити'); await h.p.getByLabel('Адреса для Claude').waitFor(); await h.tap('Показати код'); await h.p.locator('[data-part=claude] .code-box b').waitFor(); done(h)
  })
  await t.test('own/out', async () => {
    const h = await as(me, 'own/out'); await settings(h, 'devices'); await h.see('Пристрої'); await h.tap('Вийти'); await h.see('Стерти весь запис'); await h.tap('Вийти й стерти тут'); await h.p.waitForTimeout(800); await h.p.waitForSelector('#app'); eq(await cardOf(h.p, 'Своя справа'), null); done(h)
  })
})
