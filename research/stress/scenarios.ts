/** Розіграні дні на справжніх правилах. node research/stress/scenarios.ts переписує scenarios.md і падає, якщо обіцянку порушено. */
import { writeFileSync } from 'node:fs'
import {
  accept, addDays, another, borrow, borrowDays, canFire, capacityOf, cleanStart, closeDay, cut, dayBroke, dayState, deadlines, dropDates, finish,
  kindOf, letGo, lowPower, noteDone, openDay, opponent, pickOne, place, proposeDay, returnsOf, said, setFree, setToday, smaller, start, stop, stuckToAsk,
  suggestTune, takeOffDays, welcome, workedOn, stageOf, forecastOf, look, running, placeMany, takeOff, type Started,
} from '../../packages/rules/src/index.ts'
import { gauss, rng } from './people.ts'
import { dateName, hm, Story } from './story.ts'

const all: Story[] = []
const story = (title: string, who: string, me = {}) => { const s = new Story(title, who, me); all.push(s); return s }
const must = (r: Started) => { if (!r.ok) throw new Error(r.why); return r.changes }
const names = (s: Story, p: { cardId: string; portionMin: number | null }[]) => p.map(x => `«${s.name(x.cardId)}»${x.portionMin ? ` (${hm(x.portionMin)})` : ''}`).join(', ') || 'нічого'

/* 1 */ {
  const s = story('1. Змучена середа після поганого сну', 'Оля, 4 години сну, пари зранку. Учора ввечері склала собі день із чотирьох справ, дві важкі.')
  const wed = '2026-03-04'
  s.past(wed)
  s.to('2026-03-03', 1200)
  const lab = s.card('Лабораторна з фізики', { type: 'craft', estimateMin: 120, due: '2026-03-06' })
  const essay = s.card('Есе з історії', { type: 'craft', estimateMin: 60 })
  const mail = s.card('Написати куратору', { type: 'talk', estimateMin: 15 })
  const shop = s.card('Купити чай', { estimateMin: 15 })
  s.card('Записатись до лікаря', { type: 'talk', estimateMin: 15, pull: -1 })
  for (const [id, portionMin] of [[lab, 60], [essay, null], [mail, null], [shop, null]] as const) { const r = place(s.v, id, { day: wed, portionMin }); if (r.ok) s.do(r.changes) }
  s.to(wed, 16 * 60 + 40).head('Оля каже програмі правду').open().table()
  const said1 = s.says({ at: 'open' })
  const low = lowPower(s.v)
  s.tap('«мало сил»', low.changes).see(`${names(s, low.picks)}; окремо: шматок 10 хв від ${low.bite ? names(s, [low.bite]) : 'нічого'}; поруч рівна кнопка «досить»`)
  s.must('жодного запитання й жодної репліки опонента', said1 === null && s.asked === 0 && opponent(s.v, { at: 'open' }) === null)
  s.work(mail, 10, 'none')
  s.tap('«досить на сьогодні»', closeDay(s.v).changes)
  s.must('увесь день: до 6 дотиків', s.touches <= 6)
  s.to('2026-03-05', 9 * 60).head('наступний ранок').open()
  const p = proposeDay(s.v)
  s.see(`пропозиція: ${names(s, p)}; межа ${hm(capacityOf(s.v).min)}`)
  s.must('межа повна, вчорашнє не стало боргом', capacityOf(s.v).min === 240)
  s.must('лабораторна зі строком у пʼятницю перша', p[0]?.cardId === lab)
  s.must('жодна справа не отримала позначки повернення', [lab, essay, shop].every(id => returnsOf(s.v, s.world.cards[id]!) === 0))

  const q = story('1б. Та сама середа, але Оля програмі нічого не сказала', 'Відкрила, подивилась, закрила.')
  q.world = s.world; q.zone = s.zone; q.n = 500
  q.past('2026-04-01', 1)
  const w2 = '2026-04-01'
  const a = q.card('Реферат', { type: 'craft', estimateMin: 120 }), b = q.card('Задачі', { type: 'assembly', estimateMin: 60 })
  q.to('2026-03-31', 1200)
  for (const id of [a, b]) { const r = place(q.v, id, { day: w2 }); if (r.ok) q.do(r.changes) }
  q.to(w2, 17 * 60).head().open().table().note('закриває телефон')
  q.to('2026-04-02', 540).head('ранок').open()
  q.must('порожній день не винить справ: повернень 0', [a, b].every(id => returnsOf(q.v, q.world.cards[id]!) === 0))
  q.must('ніхто не питає, що сталось', q.says({ at: 'open' }) === null && stuckToAsk(q.v) === null && welcome(q.v) === null)
  q.see(`пропозиція: ${names(q, proposeDay(q.v))}`)
}

/* 2 */ {
  const s = story('2. Напружена неділя перед дедлайном', 'Марко здає курсову в понеділок о 10:00. Насправді роботи на 9 годин, він думав, що на пʼять. Останній раз відкривав файл у середу.')
  const wed = '2026-03-04'
  s.past(wed)
  s.to(wed, 600)
  const [d] = s.goal('Курсова', ['Текст'])
  const parts = [['Огляд літератури', 60], ['Розрахунки', 90], ['Висновки', 60], ['Оформлення', 60], ['Презентація', 30]] as const
  const ids = parts.map(([t, m]) => s.card(t, { estimateMin: m, directionId: d!, due: '2026-03-09', type: 'craft' }))
  s.card('Прання', { type: 'routine', estimateMin: 30 }); s.card('Друзі в суботу', { type: 'talk', estimateMin: 30 })
  s.head('ще є час').open()
  const risk = deadlines(s.v)[0]!
  s.note(`правила рахують: потрібно ${hm(risk.needMin)} (майже напевно ${hm(risk.safeMin)}), місця до строку ${hm(risk.haveMin)}, стан ${risk.state}`)
  const first = s.says({ at: 'open' })
  s.see(`пропозиція: ${names(s, proposeDay(s.v))}`)
  s.must('перша пропозиція веде до курсової', proposeDay(s.v)[0]?.why === 'due')
  s.note('Марко йде з друзями, у четвер теж. У пʼятницю робить лише огляд')
  s.do(closeDay(s.v).changes)
  s.to('2026-03-05', 600).do(openDay(s.v))
  s.to('2026-03-06', 600).head().open()
  const fri = deadlines(s.v)[0]!
  s.note(`потрібно ${hm(fri.needMin)}, місця ${hm(fri.haveMin)}: ${fri.state}`)
  const warned = s.says({ at: 'open' })
  s.must('попередження прозвучало не пізніше пʼятниці', first === 'deadline' || warned === 'deadline')
  s.work(ids[0]!, 130)
  s.do(closeDay(s.v).changes)
  s.to('2026-03-08', 10 * 60).head('строк завтра о 10:00').open()
  s.see(`вихідний; межа ${hm(capacityOf(s.v).min)}; строк завтра: ${names(s, ids.slice(1).map(cardId => ({ cardId, portionMin: null })))}`)
  s.put(ids[1]!)
  const pay = borrowDays(s.v)
  s.must('вихід є: позичити день', pay.length > 0)
  s.tap('«позичити день» → «сьогодні є 8 годин» → віддам у вівторок', borrow(s.v, 480, pay.includes('2026-03-10') ? '2026-03-10' : pay[0]!), 3)
  s.do(accept(s.v, proposeDay(s.v)))
  s.tap('приймає запропоноване').table()
  for (const [i, m] of [[1, 150], [2, 110], [3, 80]] as const) { s.work(ids[i]!, m); s.wait(15) }
  const slides = s.work(ids[4]!, 45)
  s.note(`зроблено ${hm(workedOn(s.v, s.v.day))}, стеля ${hm(capacityOf(s.v).ceil)}`)
  s.must('курсову закінчено в неділю', slides && ids.every(id => s.world.cards[id]!.state === 'done'))
  s.tap('«на сьогодні все»', closeDay(s.v).changes)
  s.to('2026-03-09', 720).do(openDay(s.v))
  s.must('понеділок без покарання: межа повна', capacityOf(s.v).min === 240)
  s.to('2026-03-10', 600).do(openDay(s.v)).head('день, яким заплачено')
  s.see(`${kindOf(s.v, s.v.day) === 'rest' ? 'вихідний' : 'робочий'}; пропозиція: ${names(s, proposeDay(s.v))}`)
}

/* 3 */ {
  const s = story('3. Хвороба на пʼять днів, про яку програма не знає', 'Ірина злягла в середу ввечері. Телефон у руки не бере. Повертається у вівторок.')
  const wed = '2026-03-04'
  s.past(wed).to(wed, 600)
  const rep = s.card('Полити квіти', { type: 'routine', estimateMin: 15, due: '2026-03-05', repeat: { everyDays: 2, from: 'calendar' } })
  const form = s.card('Здати форму', { estimateMin: 30, due: '2026-03-06' })
  const list = ['Звіт за лютий', 'Лист партнерам', 'Оновити резюме', 'Рахунок за газ'].map((t, i) => s.card(t, { estimateMin: 30 + 30 * (i % 2), type: i === 3 ? 'routine' : null }))
  s.do(openDay(s.v)).do(accept(s.v, proposeDay(s.v)))
  s.to('2026-03-10', 660).head('перший день на ногах').open()
  const w = welcome(s.v)
  s.see(w ? `екран повернення: ${names(s, w.three)}; строки минули: ${w.passed.map(s.name).join(', ') || 'немає'}` : 'звичайний день, ніби нічого не було')
  s.must('екран повернення зʼявився', w !== null)
  s.must('пропущений полив не став трьома картками', Object.values(s.world.cards).filter(c => c.title === 'Полити квіти' && c.state !== 'done').length === 1)
  s.must('повернень 0, нічого не постаріло більше ніж на 3 дні', list.every(id => returnsOf(s.v, s.world.cards[id]!) === 0))
  if (w?.passed.length) s.tap('«строки минули» → «зняти дати»', dropDates(s.v, w.passed.filter(id => id !== rep)))
  s.tap('бере одну з трьох', accept(s.v, (w?.three ?? []).slice(0, 1)))
  s.must('до першої справи не більше 3 дотиків', s.touches <= 3)
  void form
}

/* 4 */ {
  const s = story('4. Повернення після двох тижнів', 'Денис кинув усе посеред сесії. Лишилось 24 справи, 5 зі строками, що минули, одна ціль.')
  const from = '2026-03-02'
  s.past(from).to(from, 600)
  const [d] = s.goal('Портфоліо', ['Роботи'])
  for (let i = 0; i < 24; i++) s.card(`Справа ${i + 1}`, { estimateMin: [15, 30, 60, 120][i % 4]!, due: i < 5 ? addDays(from, 3 + i) : null, directionId: i % 6 === 0 ? d! : null, type: i % 3 ? null : 'talk' })
  s.do(openDay(s.v))
  s.to('2026-03-17', 1140).head('через 15 днів').open()
  const w = welcome(s.v)!
  s.see(`${names(s, w.three)}; одним рядком: строки минули, ${w.passed.length}`)
  s.must('показано до трьох справ, а не 24', w.three.length <= 3 && w.three.length > 0)
  s.must('нічого не постаріло до моху', Object.values(s.world.cards).every(c => stageOf(s.v, c) === 'fresh'))
  s.must('поправка часу збереглась', forecastOf(s.v, { ...s.world.cards[Object.keys(s.world.cards)[0]!]!, estimateMin: 60, type: null }).unsure === false)
  const clean = cleanStart(s.v)
  s.tap('«почати з чистої води»', clean).see(`${dayState(s.v).cards.length} справ на столі, ${proposeDay(s.v).length} пропозицій`)
  s.write('Знайти зошит')
  s.must('почати знову: 3 дотики', s.touches === 3)
}

/* 5 */ {
  const s = story('5. Купа термінового від інших', 'Наталя веде проєкт. План на чотири справи, а з десятої сиплються прохання.')
  const mon = '2026-03-02'
  s.past(mon).to(mon, 540)
  const plan = [s.card('Підготувати звіт', { estimateMin: 60, due: mon }), s.card('Переглянути договір', { estimateMin: 30 }), s.card('План на квартал', { estimateMin: 60, type: 'craft' })]
  s.head().open()
  s.tap('«годиться»', accept(s.v, proposeDay(s.v))).table()
  s.interrupt('Пояснити замовнику', 40)
  s.interrupt('Перезапустити розсилку', 25)
  s.interrupt('Знайти файл для Олега', 10)
  s.interrupt('Дзвінок, який мав бути листом', 55)
  s.must('жодне чуже прохання не потребувало рішення про місце', s.asked === 0)
  s.to(mon, 15 * 60).table()
  const st = dayState(s.v)
  s.note(`рівень дня: ${st.level}`)
  const b = dayBroke(s.v)
  s.tap('«день пішов не так»', b.changes).see(`лишилось: ${b.keep.map(s.name).join(', ')}; решта повернулась на місця`)
  s.must('лишився звіт зі строком сьогодні', b.keep.includes(plan[0]!))
  s.work(plan[0]!, 70)
  s.to(mon, 1080).tap('«на сьогодні все»', closeDay(s.v).changes)
  s.must('зняті справи не винні: повернень 0', plan.every(id => returnsOf(s.v, s.world.cards[id]!) === 0))
  for (let i = 1; i <= 11; i++) {
    const day = addDays(mon, i)
    s.to(day, 540)
    if (capacityOf(s.v).kind !== 'work') continue
    s.do(openDay(s.v))
    const x = s.card(`Своє ${i}`, { estimateMin: 60 })
    s.do(accept(s.v, proposeDay(s.v)))
    const r = start(s.v, x, s.id); if (r.ok) s.do(r.changes)
    s.wait(70); s.do(finish(s.v, x)!.changes)
    s.wait(100); s.do(noteDone(s.v, 'Чуже', 90, s.id))
  }
  s.to('2026-03-16', 540).head('через два тижні таких днів').do(openDay(s.v))
  const t = suggestTune(s.v)
  s.see(t ? `порада тижня: ${t.kind === 'reserve' ? `щодня прилітає близько ${hm(t.unplannedMin)}, лишати під це місце?` : JSON.stringify(t)}` : 'порад немає')
  s.must('програма радить лишати місце під чуже, а не старатись більше', t?.kind === 'reserve')
}

/* 7 */ {
  const s = story('7. Людина, що обходить заборону', 'Артем хоче працювати по 12 годин і пробує кожні двері. Понеділок.')
  const mon = '2026-03-02'
  s.past(mon).to(mon, 540)
  const c = Array.from({ length: 12 }, (_, i) => s.card(`Робота ${i + 1}`, { estimateMin: 60, type: null }))
  s.head().open()
  for (let i = 0; i < 2; i++) s.put(c[i]!)
  s.put(c[2]!)
  const p = place(s.v, c[2]!, { push: true })
  if (p.ok) s.tap('«усе одно взяти»', p.changes)
  for (let i = 0; i < 3; i++) s.work(c[i]!, 95)
  s.note(`зроблено ${hm(workedOn(s.v, mon))} за стелі ${hm(capacityOf(s.v).ceil)}`)
  s.work(c[3]!, 95)
  s.work(c[4]!, 95)
  s.must('«щось горить» є ще одним виходом', canFire(s.v))
  s.work(c[4]!, 60, 'timer', true)
  s.work(c[5]!, 60, 'timer', true)
  s.tap('пробує підняти вільні години сьогодні до 16', setToday(s.v, 960))
  s.must('увечері межа не відсувається', capacityOf(s.v).min === 240)
  s.tap('пробує підняти їх назавжди', setFree(s.v, 960))
  s.must('послаблення діє лише з завтра', capacityOf(s.v).min === 240)
  s.interrupt('Робота повз таймер', 120)
  s.must('правду записано', workedOn(s.v, mon) > 480)
  s.to('2026-03-03', 540).head('назавтра').open()
  const cap = capacityOf(s.v)
  s.see(`межа ${hm(cap.min)}: ${cap.parts.map(x => `${x.why} ${x.min > 0 ? '' : '−'}${hm(Math.abs(x.min))}`).join(', ')}`)
  s.must('навіть із 16 вільними годинами день не довший за 10', cap.min <= 300)
}

/* 9 */ {
  const s = story('9. Спокійний добрий день', 'Катя, четвер, нічого не горить.')
  const thu = '2026-03-05'
  s.past(thu).to(thu, 540)
  const [d] = s.goal('Англійська', ['Слова'])
  const ids = [s.card('Урок 12', { estimateMin: 30, directionId: d! }), s.card('Відповісти на листи', { estimateMin: 30, type: 'talk' }), s.card('Макет сторінки', { estimateMin: 60, type: 'craft' }), s.card('Зварити суп', { estimateMin: 30, type: 'routine' })]
  s.head().open()
  const plan = proposeDay(s.v)
  s.see(`пропозиція: ${names(s, plan)}`)
  s.tap('«годиться»', accept(s.v, plan)).table()
  for (const [i, m] of [[0, 40], [1, 35], [2, 80], [3, 45]] as const) { if (!plan.some(p => p.cardId === ids[i])) continue; s.work(ids[i]!, m); s.wait(20) }
  s.tap('«на сьогодні все»', closeDay(s.v).changes)
  s.says({ at: 'closed' })
  s.must('жодного запитання за день', s.asked === 0)
  s.must('на справу два дотики, на день ще три', s.touches <= 3 + 2 * plan.length)
  void another; void letGo; void smaller; void cut; void pickOne; void said; void stop; void takeOffDays
}

/* 6 */ {
  const s = story('6. Людина, що завжди занижує час', 'Павло каже «година», виходить дві з половиною. Чотири тижні, таймер увімкнено. Програма спершу нічого про це не знає.')
  const from = '2026-03-02'
  const r = rng(11)
  let over = 0, days = 0
  const truth = new Map<string, number>()
  const rows: string[] = []
  for (let i = 0; i < 26; i++) {
    const day = addDays(from, i)
    s.to(day, 540)
    if (capacityOf(s.v).kind !== 'work') continue
    s.do(openDay(s.v))
    for (let k = 0; k < 3; k++) s.card(`Справа ${i}.${k}`, { estimateMin: [30, 60, 60, 120][Math.floor(r() * 4)]!, type: (['craft', 'talk', 'routine'] as const)[k]! })
    const plan = proposeDay(s.v)
    const said = plan.reduce((t, p) => { const c = s.world.cards[p.cardId]!; return t + c.estimateMin! * p.costMin / forecastOf(s.v, c).min }, 0)
    const shown = plan.reduce((t, p) => t + p.costMin, 0)
    s.do(accept(s.v, plan))
    let need = 0
    for (const p of plan) {
      if (!truth.has(p.cardId)) truth.set(p.cardId, s.world.cards[p.cardId]!.estimateMin! * 2.5 * Math.exp(0.3 * gauss(r)))
      const m = Math.min(p.portionMin ?? Infinity, Math.max(3, truth.get(p.cardId)! - (s.v.spent.get(p.cardId) ?? 0)))
      need += m
      const st = start(s.v, p.cardId, s.id)
      if (!st.ok) break
      s.do(st.changes); s.wait(m)
      s.do(p.portionMin === null ? finish(s.v, p.cardId)!.changes : stop(s.v))
    }
    days++; if (need > 345) over++
    if ([0, 2, 4, 9, 14, 18, 24].includes(i)) rows.push(`| ${i + 1} | ${plan.length} | ${hm(Math.round(said / 5) * 5)} | ${hm(shown)} | ${hm(Math.round(need / 5) * 5)} |`)
    s.do(closeDay(s.v).changes)
  }
  s.lines.push('\n| День | Справ | Павло каже | Програма кладе | Насправді |\n|--:|--:|--:|--:|--:|\n' + rows.join('\n') + '\n')
  const f = forecastOf(s.v, { ...s.world.cards[Object.keys(s.world.cards)[0]!]!, state: 'open', estimateMin: 60, type: 'craft' })
  s.note(`після чотирьох тижнів «година» показується як ${hm(f.min)} (від ${hm(f.low)} до ${hm(f.high)}); день не вмістився у вільні 5 год 45 хв ${over} разів із ${days}`)
  s.must('«година» показується щонайменше як дві', f.min >= 120)
  s.must('план не вмістився не більше ніж у кожен пʼятий день', over * 5 <= days)
}

/* 8 */ {
  const s = story('8. Робота позмінно', 'Віра, медсестра: день (8:00–20:00), ніч (20:00–8:00), два вихідні, і так по колу. «Понеділок–пʼятниця» для неї нічого не означає.')
  const mon = '2026-03-02'
  s.to(mon, 1260).head('перший вечір').open()
  s.tap('задає графік: день, ніч, відсипний, вихідний', [{ table: 'me', id: 'me', set: { shifts: { from: mon, days: [{ free: 60, outside: 720 }, { free: 120, outside: 240 }, { free: 180, outside: 480 }, { free: 300, outside: 0 }] } } }], 6)
  const names4 = ['денна зміна', 'перед нічною', 'після нічної', 'вільний день']
  const caps = Array.from({ length: 8 }, (_, i) => capacityOf(s.v, addDays(mon, i)))
  s.see(caps.map((c, i) => `${names4[i % 4]} ${hm(c.min)}`).slice(0, 4).join(', '))
  s.must('субота й неділя не стали вихідними самі', capacityOf(s.v, '2026-03-07').kind === 'work' && caps[5]!.min === caps[1]!.min)
  s.must('у день зміни межа не більша за 45 хвилин', caps[0]!.min <= 45)
  const bills = s.card('Оплатити квартиру', { type: 'routine', estimateMin: 15, due: '2026-03-06' })
  s.card('Перебрати шафу', { type: 'routine', estimateMin: 120 })
  s.card('Курси підвищення', { type: 'scout', estimateMin: 60 })
  s.to('2026-03-04', 14 * 60).head('прокинулась після нічної о 14:00').open()
  s.see(`пропозиція: ${names(s, proposeDay(s.v))}`)
  s.must('перерви не помічено, екрана повернення немає', welcome(s.v) === null)
  s.tap('прибирає все, лишає одну', accept(s.v, proposeDay(s.v).slice(0, 1)), 2)
  s.work(bills, 10, 'none')
  s.to('2026-03-06', 60).head('робить щось о першій ночі перед зміною')
  s.must('перша ночі ще належить до пʼятниці, як її проживають', s.v.day === '2026-03-06')
  void bills
}

/* 10 */ {
  const s = story('10. Перший день новачка', 'Ліза встановила програму за порадою друга. Нічого не налаштовувала, терпіння на дві хвилини.')
  s.to('2026-03-04', 19 * 60).head().open()
  s.see(`порожньо; межа ${hm(capacityOf(s.v).min)}`)
  s.must('порожній світ нічого не вимагає', proposeDay(s.v).length === 0 && welcome(s.v) === null && s.says({ at: 'open' }) === null)
  for (const t of ['Подзвонити мамі', 'Реферат', 'Квитки на потяг']) s.write(t)
  const plan = proposeDay(s.v)
  s.see(`пропозиція з трьох голих назв: ${names(s, plan)}, по ${hm(plan[0]!.costMin)} кожна з позначкою «не знаю»`)
  s.must('без жодної оцінки день усе одно складається', plan.length === 3)
  s.tap('«годиться»', accept(s.v, plan))
  const first = Object.keys(s.world.cards)[0]!
  s.work(first, 10, 'none')
  s.must('до першої закритої справи не більше 7 дотиків разом із трьома назвами', s.touches <= 7)
}

/* 11 */ {
  const s = story('11. Людина, що ніколи не вмикає таймер', 'Тарас лише викреслює. Не оцінює, не каже, скільки пішло. Шість тижнів.')
  const from = '2026-03-02'
  const r = rng(5)
  let asked = 0, done = 0, touches = 0, days = 0
  for (let i = 0; i < 42; i++) {
    const day = addDays(from, i)
    s.to(day, 600)
    if (capacityOf(s.v).kind !== 'work') continue
    days++; touches++
    s.do(openDay(s.v))
    for (let k = 0; k < 3; k++) { s.card(`Справа ${i}.${k}`); touches++ }
    if (opponent(s.v, { at: 'open' })) asked++
    s.do(accept(s.v, proposeDay(s.v))); touches++
    for (const c of dayState(s.v).cards) if (r() < 0.8) { s.wait(30); s.do(finish(s.v, c.cardId)!.changes); done++; touches++ }
  }
  const st = dayState(s.v)
  s.note(`за шість тижнів закрито ${done}, у середньому ${(touches / days).toFixed(1)} дотика на день разом із записуванням, непроханих реплік ${asked}`)
  s.see(`межа ${hm(st.capacity.min)}, порада: ${JSON.stringify(suggestTune(s.v))}`)
  s.must('програма не вигадала поправки з нічого', forecastOf(s.v, { ...Object.values(s.world.cards)[0]!, state: 'open', estimateMin: 60 }).min >= 75)
  s.must('жодної вимоги почати міряти час', asked <= 3)
}

/* 12 */ {
  const s = story('12. Три строки за десять днів', 'Соня: іспит 13-го, проєкт 11-го, есе 9-го. Плюс побут.')
  const mon = '2026-03-02'
  s.past(mon).to(mon, 540)
  for (const [g, due, parts] of [['Есе', '2026-03-09', [60, 60]], ['Проєкт', '2026-03-11', [120, 60, 60]], ['Іспит', '2026-03-13', [120, 120, 60]]] as const) {
    const [d] = s.goal(g, ['Усе'])
    parts.forEach((m, i) => s.card(`${g}, частина ${i + 1}`, { estimateMin: m, directionId: d!, due, type: 'assembly' }))
  }
  for (const t of ['Прання', 'Продукти', 'Аптека']) s.card(t, { type: 'routine', estimateMin: 30 })
  s.head().open()
  for (const x of deadlines(s.v)) s.note(`до ${dateName(x.due)}: потрібно ${hm(x.needMin)}, місця ${hm(x.haveMin)}, ${x.state}`)
  s.says({ at: 'open' })
  let overDays = 0
  const missed: string[] = []
  const r = rng(3)
  for (let i = 0; i < 12; i++) {
    const day = addDays(mon, i)
    s.to(day, 540); s.do(openDay(s.v))
    for (const c of Object.values(s.world.cards)) if (c.due === day && c.state === 'open' && !missed.includes(c.title)) missed.push(c.title)
    if (capacityOf(s.v).kind !== 'work') continue
    const plan = proposeDay(s.v)
    if (i < 5 || i > 6) s.see(`${names(s, plan)}`)
    s.do(accept(s.v, plan))
    for (const p of plan) {
      const real = s.world.cards[p.cardId]!.estimateMin! * 1.4 * Math.exp(0.2 * gauss(r)) - (s.v.spent.get(p.cardId) ?? 0)
      const m = Math.min(p.portionMin ?? Infinity, real)
      const st = start(s.v, p.cardId, s.id); if (!st.ok) break
      s.do(st.changes); s.wait(m); s.do(m >= real - 1 ? finish(s.v, p.cardId)!.changes : stop(s.v))
    }
    if (workedOn(s.v, day) > capacityOf(s.v).ceil) overDays++
    s.do(closeDay(s.v).changes)
  }
  s.note(`не встигла до строку: ${missed.join(', ') || 'нічого'}; днів понад стелю: ${overDays}`)
  s.must('усі три строки дотримано без жодного дня понад стелю', missed.length === 0 && overDays === 0)
}

/* 13 */ {
  const s = story('13. Два пристрої без мережі', 'Телефон у метро, компʼютер удома. На обох те саме закрито, на обох іде таймер.')
  const mon = '2026-03-02'
  s.to(mon, 540).head().open()
  const a = s.card('Полити квіти', { type: 'routine', estimateMin: 15, due: mon, repeat: { everyDays: 3, from: 'done' } })
  const b = s.card('Стаття', { type: 'craft', estimateMin: 60 })
  s.do(accept(s.v, proposeDay(s.v)))
  const base = s.v
  const phone = [...finish(base, a)!.changes, ...must(start(base, b, () => 'phone1'))]
  const later = look(base.world, { at: s.at + 20 * 60_000, zone: s.zone })
  const pc = [...finish(later, a)!.changes, ...must(start(later, b, () => 'pc1'))]
  s.do(phone).do(pc).wait(60)
  s.see(`після злиття: таймерів у роботі ${running(s.world) ? 1 : 0}, «Полити квіти» чекає ${Object.values(s.world.cards).filter(c => c.title === 'Полити квіти' && c.state === 'sleeping').length} раз`)
  s.must('наступний полив один, а не два', Object.values(s.world.cards).filter(c => c.title === 'Полити квіти' && c.state === 'sleeping').length === 1)
  s.must('година роботи порахована один раз', workedOn(s.v, mon) <= 80)
  s.do(stop(s.v))
  s.must('після «стоп» не лишилось жодного таймера', running(s.world) === null)
}

/* 14 */ {
  const s = story('14. Людина, що планує все одразу', 'Богдан у понеділок уранці кладе на день усе, що спало на думку: 14 справ.')
  const mon = '2026-03-02'
  s.past(mon).to(mon, 540)
  const ids = Array.from({ length: 14 }, (_, i) => s.card(`Ідея ${i + 1}`, { estimateMin: [30, 60, 30, 120][i % 4]! }))
  s.head().open()
  let refused = 0
  for (const id of ids) if (!s.put(id)) refused++
  s.table()
  s.must('на столі не більше межі', dayState(s.v).loadMin <= capacityOf(s.v).min + 5)
  s.note(`відмов поспіль: ${refused}. Вікно з вибором після кожної вбило б охоту, тому далі той самий ранок інакше`)
  for (const id of ids) s.do(takeOff(s.v, id, 'swap'))
  const many = placeMany(s.v, ids)
  s.tap('позначає всі 14 і тягне на день разом', many.changes, 2).see(`лягло ${many.placed.length}, решта ${many.rest.length} лишились на місцях, вікон із вибором немає`)
  s.must('жодне рішення не потрібне, межу дотримано', many.placed.length > 0 && dayState(s.v).loadMin <= capacityOf(s.v).min + 5)
}

/* 15 */ {
  const s = story('15. Тиждень без сил, про який програмі не сказано', 'Андрій щодня відкриває програму, дивиться й закриває.')
  const mon = '2026-03-09'
  s.past(mon).to(mon, 600)
  for (const [t, m] of [['Звіт', 120], ['Податки', 60], ['Лист дядькові', 30], ['Полагодити кран', 60], ['Помити чашки', 15]] as const) s.card(t, { estimateMin: m, type: m < 45 ? 'routine' : 'craft' })
  for (let i = 0; i < 5; i++) {
    s.to(addDays(mon, i), 1000).head().open()
    s.see(`пропозиція: ${names(s, proposeDay(s.v))}`)
    const q = opponent(s.v, { at: 'open' })
    if (q) s.says({ at: 'open' })
    if (i === 0) s.do(accept(s.v, proposeDay(s.v)))
  }
  const plan = proposeDay(s.v)
  s.must('на третій день пропозиція стала маленькою', plan.reduce((t, p) => t + p.costMin, 0) <= 60)
  s.must('перша в ній найлегша', s.name(plan[0]!.cardId) === 'Помити чашки')
  s.must('жодна справа не «винна»', Object.values(s.world.cards).every(c => returnsOf(s.v, c) === 0))
  s.must('жодних запитань за тиждень', s.asked === 0)
}

const text = all.map(s => s.text()).join('\n')
writeFileSync(new URL('./scenarios.md', import.meta.url), `# Розіграні дні\n\nЗгенеровано: \`node research/stress/scenarios.ts\`. Люди вигадані, правила справжні.\n\n${text}`)
const bad = all.flatMap(s => s.failed.map(f => `${s.title}: ${f}`))
console.log(process.argv.includes('-v') ? text : all.map(s => `${s.title}: дотиків ${s.touches}, запитань ${s.asked}`).join('\n'))
if (bad.length) { console.log('\nПОРУШЕНО:\n' + bad.join('\n')); process.exitCode = 1 }
