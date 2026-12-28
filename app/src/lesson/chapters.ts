/** Пробне плавання: сім коротких розділів у справжній програмі. Крок каже одне речення, показує місце й чекає, доки людина зробить сама. */
import { addDays, placementId, running, type Id, type World } from '@app/rules'
import { t } from '@app/lang'
import { cap } from '../text.ts'
import type { App, Snap } from '../data/app.ts'
import { GEAR, L, type Prop } from './world.ts'

export interface Hint { say: string; /** Куди світити: перше, що зараз видно на екрані. */ aim?: string[] }
export interface Step {
  /** Залежить від того, що людина вже відкрила: збилась з дороги, і крок веде назад. */
  hint: (s: Snap) => Hint
  /** Зроблено. Без цього крок лише розповідає й чекає на «Далі». */
  done?: (s: Snap, was: World) => boolean
  skip?: (s: Snap) => boolean
  /** «Показати»: програма робить крок сама. */
  auto?: (a: App) => void
  enter?: (a: App) => void
}
export interface Chapter { id: string; name: () => string; /** Відповідь одним поглядом для того, хто лише забув. */ about: () => string; sheet: Prop[]; done?: Prop[]; next?: Prop[]; steps: Step[] }

/* ---------- слова ---------- */

const finger = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
/** Пальцем «торкнись дати», мишею «натисни дату»: відмінок різний. Назвам у лапках він байдужий. */
const uk = (of: string, what = of) => (finger() ? `торкнись ${of}` : `натисни ${what}`)
const en = (what: string) => (finger() ? `tap ${what}` : `click ${what}`)
const typed = () => !!document.querySelector<HTMLInputElement>('.water-head .add')?.value.trim()

/* ---------- де людина зараз ---------- */

const wide = (s: Snap) => s.ui.mode === 'desk'
const open = (s: Snap, id: Id) => s.ui.bar?.k === 'card' && s.ui.bar.id === id
const laid = (s: Snap, id: Id) => s.world.placements[placementId(id, s.view.day)]?.offAt === null
const onSheet = (w: World, day: string) => Object.values(w.placements).filter(p => p.day === day && p.offAt === null).length
const made = (w: World) => Object.values(w.cards).filter(c => c.state === 'done').length
const last = (s: Snap): Id => Object.values(s.world.cards).filter(c => !c.id.startsWith('l:')).sort((a, b) => b.createdAt - a.createdAt)[0]?.id ?? ''

const SWITCH = '.water-head .pix-btn:last-child', MAIN = '.tc-bar .act.main'
const water = (id: Id) => `.water li.tc-card[data-id="${id}"]`, paper = (id: Id) => `.sheet li.tc-card[data-id="${id}"]`

/** Дорога до справи у воді. На телефоні й планшеті воду спершу треба відкрити. */
function atWater(s: Snap, id: Id, say: string): Hint {
  if (wide(s) || s.ui.place === 'sea') return { say, aim: [water(id)] }
  if (s.ui.place === 'yard') return toSheet()
  return { say: t(`Вода за кнопкою «До води». ${cap(uk('її'))}.`, `The water is behind “To the water”. ${cap(en('it'))}.`), aim: [SWITCH] }
}
const toSheet = (): Hint => ({ say: t(`Час на аркуш. ${cap(uk('«До аркуша»'))}.`, `Time for the sheet. ${cap(en('“To the sheet”'))}.`), aim: ['.to-sheet'] })
/** Дорога до справи на аркуші. */
function atSheet(s: Snap, hint: Hint): Hint {
  if (s.ui.day) return { say: t(`Це інший день. ${cap(uk('«Сьогодні»'))}.`, `This is another day. ${cap(en('“Today”'))}.`), aim: ['.head .low'] }
  if (wide(s) || s.ui.place === 'day') return hint
  return s.ui.place === 'yard' ? toSheet() : { say: t(`Час на аркуш. ${cap(uk('«До аркуша»'))}.`, `Time for the sheet. ${cap(en('“To the sheet”'))}.`), aim: [SWITCH] }
}
const sizing = (): Hint => ({ say: t('Скільки це забере? Приблизної відповіді досить.', 'How long will it take? A rough answer is enough.'), aim: ['.tc-bar .size'] })

/* ---------- розділи ---------- */

export const CHAPTERS: Chapter[] = [
  {
    id: 'toss', sheet: ['call'],
    name: () => t('Записати думку', 'Jot down a thought'),
    about: () => t('Напиши її в рядку води й натисни Enter. Час і день можна дописати словами: «Звіт 2 год до пʼятниці».', 'Type it in the water line and press Enter. You can add a time and a day in words: “Report 2 h by Friday”.'),
    steps: [
      {
        hint: s => (!wide(s) && s.ui.place === 'yard' ? toSheet() : typed()
          ? { say: finger() ? t('Тепер торкнись «Кинути».', 'Now tap “Toss”.') : t('Тепер натисни Enter.', 'Now press Enter.'), aim: ['.water-head [type=submit]', '.water-head'] }
          : { say: t('Напиши тут будь-що, що тримаєш у голові. Наприклад, «Купити батарейки 10 хв».', 'Write down anything on your mind. For example, “Buy batteries 10 min”.'), aim: ['.water-head .add'] }),
        done: (s, was) => Object.keys(s.world.cards).length > Object.keys(was.cards).length,
        auto: a => { a.capture(t('Купити батарейки 10 хв', 'Buy batteries 10 min')) },
      },
      {
        skip: s => wide(s) || s.ui.place === 'sea',
        hint: s => (s.ui.place === 'yard' ? toSheet() : { say: t(`Думка вже у воді. ${cap(uk('«До води»'))}, щоб її побачити.`, `Your thought is in the water now. ${cap(en('“To the water”'))} to see it.`), aim: [SWITCH] }),
        done: s => s.ui.place === 'sea',
        auto: a => a.go('sea'),
      },
      { hint: s => ({ say: t('Ось вона. Кидай сюди все підряд, розбереш потім. Слова «о 7 ранку», «щосуботи» чи «до пʼятниці» програма зрозуміє сама й покаже біля рядка.', 'There it is. Toss in everything and sort it later. The app understands words like “at 7 am”, “every Saturday” or “by Friday” and shows them next to the line.'), aim: [water(last(s)), '.folds'] }) },
    ],
  },
  {
    id: 'today', sheet: ['call'],
    name: () => t('Скласти день', 'Plan your day'),
    about: () => t('Торкнись справи у воді й вибери «На сьогодні». Що довша справа, то вища її картка, а метр ліворуч показує, скільки дня вже зайнято.', 'Tap a task in the water and choose “For today”. The longer the task, the taller its card, and the ruler on the left shows how much of the day is taken.'),
    steps: [
      {
        hint: s => atWater(s, L('tent'), t(`Вибери, що робити сьогодні. ${cap(uk('«Перевірити намет»'))}.`, `Pick something to do today. ${cap(en('“Check the tent”'))}.`)),
        done: (s, was) => s.ui.bar?.k === 'card' || s.ui.bar?.k === 'size' || onSheet(s.world, s.view.day) > onSheet(was, s.view.day),
        auto: a => { a.go('sea'); a.bar({ k: 'card', id: L('tent') }) },
      },
      {
        skip: s => onSheet(s.world, s.view.day) > 1,
        hint: s => (s.ui.bar?.k === 'size' ? sizing() : s.ui.bar?.k === 'card' ? { say: t('Віконця кажуть, коли це, скільки забере й для якої цілі. Порожні можна не чіпати. «На сьогодні» покладе справу на аркуш.', 'The boxes say when it is, how long it takes and which goal it serves. You can leave them empty. “For today” puts the task on your sheet.'), aim: [MAIN] }
          : atWater(s, L('tent'), t(`${cap(uk('«Перевірити намет»'))} ще раз.`, `${cap(en('“Check the tent”'))} again.`))),
        done: (s, was) => onSheet(s.world, s.view.day) > onSheet(was, s.view.day),
        auto: a => a.putOn(L('tent'), { sure: true }),
      },
      { enter: a => a.bar(null), hint: s => atSheet(s, { say: t('Це твій день. Що довша справа, то вища її картка, а метр ліворуч показує, скільки дня вже зайнято.', 'This is your day. The longer the task, the taller its card, and the ruler on the left shows how much of the day is taken.'), aim: ['.sheet .tc-ruler'] }) },
      { hint: s => atSheet(s, { say: t('А тут видно, скільки ще вільно. Програма бере 70 % твого часу на справи, решту лишає на несподіване. Коли часу сьогодні більше чи менше, торкнись і скажи.', 'And here is how much is still free. The app plans 70% of your time for tasks and leaves the rest for surprises. If you have more or less time today, tap here and say so.'), aim: ['.left button'] }) },
    ],
  },
  {
    id: 'over', sheet: ['call', 'tent', 'food'],
    name: () => t('Коли не влазить', `When it doesn't fit`),
    about: () => t('Перенеси, обміняй, розпиляй або візьми шматок. Доки не вибереш, справа лишається у воді, і нічого не губиться.', 'Move it, swap it, cut it up or take a piece. Until you choose, the task stays in the water and nothing gets lost.'),
    steps: [
      {
        hint: s => atWater(s, L('bag'), t(`На аркуші вже три справи. Спробуй додати велику: ${uk('«Зашити спальник»')}.`, `Three tasks are on the sheet already. Try adding a big one: ${en('“Mend the sleeping bag”')}.`)),
        done: s => open(s, L('bag')) || s.ui.bar?.k === 'over' || laid(s, L('bag')),
        auto: a => { a.go('sea'); a.bar({ k: 'card', id: L('bag') }) },
      },
      {
        skip: s => s.ui.bar?.k === 'over',
        hint: s => (s.ui.bar?.k === 'size' ? sizing() : open(s, L('bag')) ? { say: t('Постав її теж на сьогодні.', 'Put this one on today too.'), aim: [MAIN] } : atWater(s, L('bag'), t(`${cap(uk('«Зашити спальник»'))} ще раз.`, `${cap(en('“Mend the sleeping bag”'))} again.`))),
        done: s => s.ui.bar?.k === 'over' || laid(s, L('bag')),
        auto: a => a.putOn(L('bag'), { sure: true }),
      },
      {
        skip: s => laid(s, L('bag')),
        hint: s => (s.ui.bar?.k === 'over' ? { say: t(`Не влазить, і програма каже це одразу. ${cap(uk('цього рядка', 'цей рядок'))}, щоб побачити виходи.`, `It doesn't fit, and the app says so right away. ${cap(en('this line'))} to see the ways out.`), aim: ['.line-out'] }
          : open(s, L('bag')) ? { say: t('Постав її ще раз на сьогодні.', 'Put it on today once more.'), aim: [MAIN] } : atWater(s, L('bag'), t(`${cap(uk('«Зашити спальник»'))} ще раз.`, `${cap(en('“Mend the sleeping bag”'))} again.`))),
        done: s => (s.ui.bar?.k === 'over' && s.ui.bar.open) || laid(s, L('bag')),
        auto: a => { if (a.ui.bar?.k !== 'over') a.putOn(L('bag'), { sure: true }); if (a.ui.bar?.k === 'over') a.bar({ ...a.ui.bar, open: true }) },
      },
      {
        skip: s => s.ui.bar?.k !== 'over',
        hint: s => (s.ui.bar?.k === 'cut' ? { say: t('Назви перший шматок. Решта почекає у воді.', 'Name the first piece. The rest will wait in the water.'), aim: ['.cut-rows'] }
          : s.ui.bar?.k === 'borrow' ? { say: t('Вибери, який день натомість стане вихідним.', 'Pick the day that becomes a day off instead.'), aim: ['.tc-bar .acts'] }
            : { say: t('Вибери будь-який вихід. Перше завжди найлегше, а можна й не брати зовсім.', `Pick any way out. The first one is always the easiest, and leaving it is fine too.`), aim: ['.tc-bar .acts'] }),
        done: s => !s.ui.bar || !['over', 'cut', 'borrow'].includes(s.ui.bar.k),
        auto: a => { const b = a.ui.bar, later = b?.k === 'over' ? b.options.find(o => o.kind === 'later') : null; if (later) a.choose(later); else a.bar(null) },
      },
      {
        enter: a => { if (a.ui.bar?.k !== 'note') a.bar(null) },
        hint: () => ({ say: `${t('Нічого не загубилось: чого немає на аркуші, те чекає у воді.', `Nothing got lost: whatever isn't on the sheet is waiting in the water.`)} ${finger() ? t('Картку можна й перетягнути, якщо затримати на ній палець.', 'You can also drag a card if you hold your finger on it.') : t('Картку можна й перетягнути мишею.', 'You can also drag a card with the mouse.')}` }),
      },
    ],
  },
  {
    id: 'do', sheet: ['call', 'tent'],
    name: () => t('Робити й закривати', 'Do it and finish it'),
    about: () => t('Торкнись справи на аркуші: «Почати» вмикає час, «Зроблено» закриває. Потім скажи, скільки вийшло, і програма вчитиметься твого темпу.', 'Tap a task on the sheet: “Start” runs the clock, “Done” finishes it. Then say how long it took, and the app will learn your pace.'),
    steps: [
      {
        hint: s => atSheet(s, { say: t(`Пора щось зробити. ${cap(uk('«Перевірити намет»'))}.`, `Time to do something. ${cap(en('“Check the tent”'))}.`), aim: [paper(L('tent'))] }),
        done: (s, was) => s.ui.bar?.k === 'card' || !!running(s.world) || made(s.world) > made(was),
        auto: a => a.bar({ k: 'card', id: L('tent') }),
      },
      {
        skip: s => !!running(s.world) || s.ui.bar?.k === 'done',
        hint: s => (s.ui.bar?.k === 'card' ? { say: t('«Почати» вмикає час і прибирає з очей усе інше.', '“Start” runs the clock and clears everything else out of sight.'), aim: [MAIN] } : atSheet(s, { say: t(`${cap(uk('«Перевірити намет»'))} ще раз.`, `${cap(en('“Check the tent”'))} again.`), aim: [paper(L('tent'))] })),
        done: (s, was) => !!running(s.world) || made(s.world) > made(was),
        auto: a => a.startCard(L('tent')),
      },
      {
        skip: s => s.ui.bar?.k === 'done',
        hint: s => {
          const run = running(s.world)
          if (run && !s.ui.small) return { say: t(`Поки йде справа, видно лише її. Закінчиш, ${uk('«Зроблено»')}.`, `While you work, this task is all you see. When you finish, ${en('“Done”')}.`), aim: ['.focus .act.main'] }
          return atSheet(s, { say: t(`Закінчену справу закриває кружок на картці. ${cap(uk('його'))}.`, `The circle on a card finishes the task. ${cap(en('it'))}.`), aim: [`${paper(run?.cardId ?? L('tent'))} .tc-quick`] })
        },
        done: (s, was) => made(s.world) > made(was),
        auto: a => a.finishCard(running(a.view.world)?.cardId ?? L('tent')),
      },
      {
        skip: s => s.ui.bar?.k !== 'done' || s.ui.bar.asked,
        hint: () => ({ say: t('Скільки вийшло насправді? Тут можна й навмання.', 'How long did it really take? Any answer will do here.'), aim: ['.tc-bar .acts'] }),
        done: s => s.ui.bar?.k !== 'done' || s.ui.bar.asked,
        auto: a => a.sayActual({ said: 'about' }),
      },
      { hint: () => ({ say: t('Скільки думалось, скільки відміряно, скільки вийшло. З цього програма вчиться твого темпу й міряє дедалі точніше.', 'Your guess, the measure, the real time. The app learns your pace from these and measures better each time.'), aim: ['.tc-bar .chain'] }) },
    ],
  },
  {
    id: 'boat', sheet: ['call', 'food'], done: ['tent'],
    name: () => t('Цілі й човни', 'Goals and boats'),
    about: () => t('Ціль є човном, а відсіки є його частинами. Кожна зроблена справа стає дошкою, і готовий човен спускають на воду.', 'A goal is a boat, and its sections are the parts. Every finished task becomes a plank, and a finished boat gets launched.'),
    steps: [
      {
        skip: s => wide(s) || s.ui.place === 'yard',
        hint: s => (s.ui.place === 'sea' ? atSheet(s, { say: '' }) : { say: t(`Перевірений намет став дошкою. Дошки складаються на верфі: ${uk('її вгорі')}.`, `The checked tent became a plank. Planks add up at the shipyard: ${en('it at the top')}.`), aim: ['.strip'] }),
        done: s => s.ui.place === 'yard',
        auto: a => a.go('yard'),
      },
      {
        hint: s => (!wide(s) && s.ui.place !== 'yard' ? { say: t(`Верф угорі. ${cap(uk('її'))}.`, `The shipyard is at the top. ${cap(en('it'))}.`), aim: ['.strip', SWITCH] }
          : document.querySelector('.sea-labels') ? { say: t(`Ціль тут є човном, а її відсіки є його частинами. ${cap(uk('відсіку «Речі»', 'відсік «Речі»'))}.`, `A goal is a boat here, and its sections are the parts. ${cap(en('the “Gear” section'))}.`), aim: [`.sea-labels [data-id="${GEAR}"]`] }
            // На низькому екрані підписам тісно, тож відсік вибирають просто на човні.
            : { say: t(`Ціль тут є човном, а її відсіки є його частинами. ${cap(uk('борту', 'борт'))}.`, `A goal is a boat here, and its sections are the parts. ${cap(en('the hull'))}.`), aim: ['.yard-aim'] }),
        done: s => s.ui.sec !== null,
        auto: a => a.set({ sec: GEAR, bar: null, sel: null }),
      },
      { hint: () => ({ say: t('Тут усе про відсік: що можна взяти, що чекає своєї черги, що вже зроблено. У воді з цілі плаває лише найближчий крок, решта випливе сама.', `Everything about this section: what you can pick up, what's waiting its turn, what's done. In the water a goal shows only its nearest step, and the rest will surface by itself.`), aim: ['.panel'] }) },
      { enter: a => a.set({ sec: null, bar: null, sel: null }), hint: () => ({ say: t('Нову ціль закладають тут. Коли всі дошки на місці, човен спускають на воду, і він лишається в Гавані.', 'New goals start here. When all the planks are in place, you launch the boat and it stays in the Harbor.'), aim: ['.tabs button:last-child'] }) },
    ],
  },
  {
    id: 'low', sheet: ['route', 'food', 'call'], done: ['tent'],
    name: () => t('Коли мало сил', `When you're low on energy`),
    about: () => t('«Мало сил» лишає одну легку справу. «Досить на сьогодні» закриває день, скільки б там не лишилось: решта сама повертається у воду.', '“Low energy” leaves you one easy task. “Enough for today” closes the day no matter how much is left: the rest goes back to the water by itself.'),
    steps: [
      {
        hint: s => atSheet(s, { say: t(`Буває день, коли сил нема. Тоді ${uk('«Мало сил»')}.`, `Some days there's just no energy. Then ${en('“Low energy”')}.`), aim: ['.head .low'] }),
        done: s => s.ui.over?.k === 'low' || s.ui.over?.k === 'evening',
        auto: a => a.tired(),
      },
      {
        skip: s => s.ui.over?.k !== 'low',
        hint: () => ({ say: t(`Лишається одна легка справа або нічого, обидві відповіді добрі. Зараз ${uk('«Досить на сьогодні»')}.`, `One easy task or nothing at all, both answers are fine. For now ${en('“Enough for today”')}.`), aim: ['.low-box button.none'] }),
        done: s => s.ui.over?.k !== 'low',
        auto: a => a.endDay(),
      },
      {
        skip: s => s.ui.over?.k === 'evening',
        enter: a => { if (running(a.view.world)) a.stopTimer() },
        hint: s => atSheet(s, { say: t('Закрити день можна будь-коли, скільки б там не лишилось.', 'You can close the day at any moment, no matter how much is left.'), aim: ['.enough'] }),
        done: s => s.ui.over?.k === 'evening',
        auto: a => a.endDay(),
      },
      { hint: () => ({ say: t('Решта сама повернулась у воду, докорів не буде. Можна записати, з чого почнеться завтра.', 'The rest went back to the water by itself, no guilt. You can note down what tomorrow starts with.'), aim: ['.eve .morrow', '.eve h2'] }) },
    ],
  },
  {
    id: 'ahead', sheet: ['call', 'food'], done: ['tent'], next: ['route'],
    name: () => t('Інші дні й огляд тижня', 'Other days and the week review'),
    about: () => t('Торкнись дати: там дні наперед і огляд тижня.', 'Tap the date: the days ahead and the week review are there.'),
    steps: [
      {
        hint: s => atSheet(s, { say: t(`За датою сховано дні наперед. ${cap(uk('її'))}.`, `The days ahead are behind the date. ${cap(en('it'))}.`), aim: ['.date'] }),
        done: s => s.ui.bar?.k === 'days' || s.ui.day !== null,
        auto: a => a.bar({ k: 'days' }),
      },
      {
        skip: s => s.ui.day !== null,
        hint: s => (s.ui.bar?.k === 'days' ? { say: t('Смужка під числом показує, скільки дня вже зайнято. Відкрий завтрашній.', 'The strip under each number shows how full that day is. Open tomorrow.'), aim: ['.tc-bar .day-chip:nth-child(2)'] } : atSheet(s, { say: t(`${cap(uk('дати ще раз', 'дату ще раз'))}.`, `${cap(en('the date again'))}.`), aim: ['.date'] })),
        done: s => s.ui.day !== null,
        auto: a => a.set({ day: addDays(a.view.day, 1), bar: null, sel: null, place: 'day' }),
      },
      {
        hint: () => ({ say: t(`Справи на інші дні можна класти вже зараз. ${cap(uk('«Сьогодні»'))}, щоб повернутись.`, `You can plan other days ahead of time. ${cap(en('“Today”'))} to come back.`), aim: ['.head .low'] }),
        done: s => s.ui.day === null,
        auto: a => a.set({ day: null, bar: null, sel: null }),
      },
      { hint: s => atSheet(s, { say: t('Раз на тиждень програма запропонує огляд: що зроблено, що відпустити. Знайти його самому можна теж за датою.', `Once a week the app offers a review: what got done, what to let go. You can also find it yourself behind the date.`), aim: ['.date'] }) },
    ],
  },
]

/** Останнє слово великого плавання. */
export const LAST: Step = { hint: s => atSheet(s, { say: t(`Оце й усе. Забудеш щось, ${uk('«?»')}: там короткі відповіді й кожен розділ цього плавання.`, `That's all of it. If you forget something, ${en('“?”')}: short answers and every part of this trial are there.`), aim: ['.ask-q'] }) }
/** Кроки розділу; після сьомого стоїть прощання. */
export const stepsOf = (ch: number): Step[] => CHAPTERS[ch]?.steps ?? [LAST]
