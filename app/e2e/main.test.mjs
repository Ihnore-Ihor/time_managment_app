/** Увесь шлях людини на телефоні: від першого запуску до огляду тижня. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { bar, btn, card, cardOf, data, hit, launch, onDay, person, press, ready, saved, serve, slot, visit } from './kit.mjs'

let b, site
before(async () => { [b, site] = await Promise.all([launch(), serve()]) })
after(async () => { await b?.close(); await site?.stop() })
const HOUR = 3_600_000
/** Усі записи людини однаковим порядком. */
const everything = p => data(p, a => { const w = a.db.world(); return JSON.stringify(['me', 'goals', 'directions', 'cards', 'placements', 'sessions'].map(k => (k === 'me' ? w.me : Object.keys(w[k]).sort().map(i => Object.entries(w[k][i]).sort())))) })

test('від думки до човна: записати, розібрати, відміряти, зробити, закрити день, повернутись', { timeout: 120_000 }, async t => {
  const { page: p, ctx } = await person(b)
  await visit(p, site.url)

  await t.test('знайомство: три кроки й перші думки', async () => {
    await press(p, 'Почати')
    await press(p, '4 год')
    await press(p, 'Далі')
    await p.getByLabel('Думки, по одній на рядок').fill('Написати вступ\nПодзвонити мамі 15 хв\nВибрати тему\nКвитки додому до пʼятниці')
    await press(p, 'У воду')
    assert.equal((await cardOf(p, 'Подзвонити мамі')).estimateMin, 15)
    assert.equal((await cardOf(p, 'Квитки додому')).due, '2026-12-25')
  })

  await t.test('ціль із відсіками', async () => {
    await p.keyboard.press('Escape')
    await press(p, /Верф|Закласти|ціл/i, '.yard')
    await data(p, a => a.over({ k: 'goal', id: null }))
    await p.getByLabel('Назва').fill('Диплом')
    await p.getByLabel('Готово, коли').fill('захищено перед комісією')
    await p.getByLabel('Відсік 1').fill('Текст')
    await p.getByLabel('Відсік 2').fill('Захист')
    await press(p, 'Закласти')
    const g = await data(p, a => Object.values(a.db.world().goals).find(x => x.title === 'Диплом'))
    assert.equal(g.state, 'active')
    assert.equal(await data(p, (a, id) => Object.values(a.db.world().directions).filter(d => d.goalId === id).length, g.id), 2)
  })

  await t.test('розбір: куди належить і скільки забере', async () => {
    await data(p, a => a.go('sea'))
    await press(p, /^Розібрати/)
    let n = 0
    while (await p.locator('dialog').getByLabel('Думка').count()) {
      n++
      const name = await p.locator('dialog').getByLabel('Думка').inputValue()
      if (/вступ|тему/.test(name)) { await slot(p, 'where'); await press(p, 'Диплом', 'dialog'); await press(p, 'Текст', 'dialog'); await slot(p, 'size') }
      if (/тему/.test(name)) await press(p, '30 хв', 'dialog')
      if (/вступ/.test(name)) await press(p, '1 год', 'dialog')
      await press(p, 'Хай плаває', 'dialog')
    }
    assert.ok(n >= 3, `розібрано ${n}`)
    await p.locator('dialog[open]').waitFor({ state: 'detached' })
    const c = await cardOf(p, 'Вибрати тему')
    assert.equal(c.estimateMin, 30)
    assert.ok(c.directionId)
  })

  await t.test('на день: одним дотиком, а міра чесна', async () => {
    await data(p, a => a.go('sea'))
    for (const name of ['Написати вступ', 'Вибрати тему', 'Подзвонити мамі']) {
      await data(p, a => a.go('sea'))
      await hit(p, card(p, name).locator('.tc-quick, .tc-ship').first())
      await p.waitForTimeout(80)
    }
    assert.deepEqual((await onDay(p)).sort(), ['Вибрати тему', 'Написати вступ', 'Подзвонити мамі'])
  })

  await t.test('таймер: почати, зупинити, закрити, ціль росте', async () => {
    await hit(p, card(p, 'Вибрати тему').locator('.tc-face'))
    await press(p, 'Почати', '.tc-bar')
    await p.locator('.focus').waitFor()
    await p.evaluate(h => jump(h), HOUR / 2)
    await press(p, /Зроблено|Готово/, '.focus')
    const c = await cardOf(p, 'Вибрати тему')
    assert.equal(c.state, 'done')
    assert.ok(c.actualMin >= 29 && c.actualMin <= 31, `вийшло ${c.actualMin} хв`)
    // На верфі у відсіку «Текст» з'явилась дошка.
    await data(p, a => a.go('yard'))
    await press(p, /^Текст/, '.yard')
    await p.locator('.panel').getByRole('button', { name: /Вибрати тему/ }).waitFor()
    await data(p, a => a.go('day'))
  })

  await t.test('не влазить: один рядок, далі чесний вибір', async () => {
    await data(p, a => a.go('sea'))
    await p.getByLabel('Нова думка').fill('Прибрати комору 4 год')
    await p.keyboard.press('Enter')
    await hit(p, card(p, 'Прибрати комору').locator('.tc-quick').first())
    await bar(p).getByText(/Не влазить/).waitFor()
    assert.ok(!(await onDay(p)).includes('Прибрати комору'), 'справа лишилась у воді')
    await hit(p, bar(p).getByRole('button').first())
    await press(p, /Розпиляти/, '.tc-bar')
    await bar(p).waitFor()
    await p.keyboard.press('Escape')
  })

  await t.test('усе лишається після перезавантаження', async () => {
    const was = await everything(p)
    await saved(p); await p.reload(); await ready(p)
    assert.ok(was.length > 1000)
    assert.ok(was === await everything(p), 'після перезавантаження дані інші')
  })

  await t.test('кінець дня, завтрашнє перше, новий ранок', async () => {
    await data(p, a => a.go('day'))
    await press(p, 'Досить на сьогодні')
    await p.getByRole('heading', { name: 'На сьогодні все' }).waitFor()
    await press(p, 'Записати')
    await p.evaluate(h => jump(h), 23 * HOUR)
    await p.reload(); await ready(p)
    assert.equal((await onDay(p)).length, 1, 'завтрашнє перше вже на аркуші')
    assert.equal(await p.locator('.eve').count(), 0)
    // Закрити справу: один дотик по самій картці.
    const [name] = await onDay(p)
    await hit(p, card(p, name).locator('.tc-quick'))
    assert.equal((await cardOf(p, name)).state, 'done')
  })

  await t.test('огляд тижня', async () => {
    await p.evaluate(h => jump(h), 6 * 24 * HOUR)
    await p.reload(); await ready(p)
    if (await p.locator('.eve').count()) await press(p, /аркуш/i, '.eve')
    await press(p, 'Оглянути')
    for (let i = 0; i < 6 && !(await btn(p, 'Огляд закінчено', 'dialog').count()); i++) await press(p, 'Далі', 'dialog')
    await press(p, 'Огляд закінчено', 'dialog')
    assert.equal(await btn(p, 'Оглянути').count(), 0, 'огляд не просять удруге')
  })
  assert.deepEqual(p.errors, [])
  await ctx.close()
})
