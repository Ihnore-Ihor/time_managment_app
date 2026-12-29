/**
 * Довідник: що тут можна і як це зробити. Кожен запис є запитанням, яке людина ставить собі сама, і короткою відповіддю.
 * Правила: до трьох речень або до чотирьох кроків; назви з екрана лише в лапках «…» та “…”, більше в лапках нічого.
 * Лапки звіряє test/guide.test.ts: перейменували кнопку, і перевірка покаже, де її згадано. Слова для пошуку лежать у words.ts.
 */
import { LIMITS } from '@app/rules'
import { count, dur } from '../text.ts'
import { t } from '@app/lang'

/** Розділ налаштувань, на який можна вказати. */
export type PartId = 'look' | 'hours' | 'limit' | 'notices' | 'master' | 'devices' | 'claude' | 'copy' | 'about'
/** Де людина в довіднику: розділ або «розділ/запис», і що шукала. */
export interface Spot { at?: string; find?: string }
/** Куди веде кнопка під відповіддю. */
export type Go = { k: 'settings'; at?: PartId } | { k: 'write' | 'sea' | 'day' | 'yard' | 'days' | 'why' | 'review' | 'goal' }
export interface Entry {
  id: string
  q: string
  say?: string[]
  /** По порядку, одне за одним. */
  steps?: string[]
  /** Кілька рівних речей. */
  list?: string[]
  terms?: [string, string][]
  /** Готові рядки думки. Що з них зрозуміє програма, рахується на місці. */
  lines?: string[]
  go?: Go
  /** Розділ пробного плавання, де це можна спробувати. */
  ch?: string
}
export interface Section { id: string; name: string; about: string; list: Entry[] }

const details = () => t('Вибери справу й натисни «Докладніше» в кутку.', 'Select the task and press “Details” in the corner.')
const week = (n: number) => t(`${count(n, ['раз', 'рази', 'разів'], ['time', 'times'])} за сім днів`, `${n === 2 ? 'twice' : `${n} times`} in seven days`)
const share = () => `${Math.round(LIMITS.share * 100)} %`

export const sections = (): Section[] => [
  {
    id: 'start', name: t('З чого почати', 'Getting started'), about: t('Як тут усе влаштовано й пробне плавання', 'How it all fits together, and the sea trial'),
    list: [
      {
        id: 'how', q: t('Як тут усе влаштовано?', 'How does it all fit together?'),
        list: [
          t('Вода тримає все, що колись треба зробити.', 'The water holds everything you might do someday.'),
          t('Аркуш тримає лише сьогоднішнє.', 'The sheet holds only today.'),
          t('Верф тримає цілі: кожна зроблена справа стає дошкою в човні.', 'The shipyard holds your goals: every finished task becomes a plank in a boat.'),
        ],
        say: [t('На телефоні воду відкриває «До води», а верф ховається в смужці вгорі. Назад завжди веде «До аркуша». На компʼютері все видно разом.', 'On a phone, “To the water” opens the water, and the shipyard hides in the strip at the top. “To the sheet” always takes you back. On a computer you see everything at once.')],
      },
      {
        id: 'first', q: t('З чого почати, коли все порожньо?', 'Where do I start when everything is empty?'),
        steps: [
          t('Кинь у воду все, що в голові, по одній справі на рядок.', `Toss everything on your mind into the water, one task per line.`),
          t('Поклади на сьогодні дві чи три.', 'Put two or three on today.'),
          t('Решту не чіпай, вона зачекає.', 'Leave the rest alone, it can wait.'),
        ],
        say: [t('Час, строк і ціль можна додати потім або ніколи.', 'Time, deadline and goal can come later, or never.')],
        go: { k: 'write' }, ch: 'toss',
      },
      {
        id: 'words', q: t('Що означають метр, дошка й кіль?', 'What do ruler, plank and keel mean?'),
        terms: [
          [t('Метр', 'Ruler'), t('скільки часу на справи має цей день', 'how much time this day has for tasks')],
          [t('Майстер', 'Shipwright'), t('той, хто міряє час: памʼятає, скільки справи забирали насправді', 'the one who measures time and remembers how long tasks really took')],
          [t('Дошка', 'Plank'), t('зроблена справа', 'a finished task')],
          [t('Відсік', 'Section'), t('частина цілі', 'a part of a goal')],
          [t('Кіль', 'Keel'), t('початок нової цілі', 'the start of a new goal')],
          [t('Опора', 'Mainstay'), t('те, що триває завжди: дім, здоровʼя', 'something that never ends, like home or health')],
          [t('Гавань', 'Harbor'), t('місце для завершених, приспаних і відпущених цілей', 'where finished, sleeping and dropped goals stay')],
        ],
      },
      {
        id: 'example', q: t('Можна подивитись, як це виглядає заповненим?', 'Can I see what it looks like filled in?'),
        say: [t('Так. У налаштуваннях, у «Про програму», є «Подивитись на прикладі». Твої справи лежать окремо, а назад веде «Вийти з прикладу».', 'Yes. In Settings, under “About”, there is “See an example”. Your own tasks are kept apart, and “Leave the example” takes you back.')],
        go: { k: 'settings', at: 'about' },
      },
    ],
  },
  {
    id: 'note', name: t('Записати справу', 'Adding tasks'), about: t('Рядок думки, пошук, зміни в справі', 'The thought line, finding and editing tasks'),
    list: [
      {
        id: 'write', q: t('Як записати справу?', 'How do I add a task?'),
        say: [t('Напиши її в рядку води й натисни «Кинути» або Enter. Назви досить, решту можна додати потім.', 'Type it in the water line and press “Toss” or Enter. A name is enough, the rest can come later.'),
          t('Хочеш одразу сказати більше? «Докладніше» під рядком запише справу й відкриє її.', 'Want to say more right away? “Details” under the line saves the task and opens it.')],
        go: { k: 'write' }, ch: 'toss',
      },
      {
        id: 'say', q: t('Що розуміє рядок думки?', 'What does the thought line understand?'),
        say: [t('Час, день, строк, повтори й тривалість. Пиши, як кажеш, у будь-якому порядку: біля рядка одразу видно, що зрозуміло. Торкнись прикладу, щоб спробувати.', `Time, day, deadline, repeats and length. Write it as you'd say it, in any order: what was understood shows up next to the line right away. Tap an example to try it.`)],
        lines: [t('Подзвонити мамі завтра о 18:00', 'Call mom tomorrow at 6 pm'), t('Звіт 2 год до пʼятниці', 'Report 2 h by Friday'), t('Полити квіти щосуботи', 'Water the plants every Saturday'), t('Реферат, десь 1–3 год', 'Essay, about 1-3 h'), t('Карпати влітку', 'Carpathians in the summer')],
      },
      {
        id: 'wrong', q: t('Рядок зрозумів не те. Як виправити?', 'It misread my line. How do I fix it?'),
        say: [
          t('Торкнись зайвого слова під рядком, і воно лишиться просто частиною назви. Слово з плюсом, навпаки, діє лише після дотику.', 'Tap the wrong word by the line, and it stays a plain part of the name. A word with a plus is the opposite: it counts only after you tap it.'),
          t('Справу вже кинуто? Натисни «Повернути», і текст стане назад у рядок.', 'Already tossed it? Press “Undo”, and the text goes back into the line.'),
        ],
      },
      {
        id: 'many', q: t('Як записати багато справ одразу?', 'How do I add many tasks at once?'),
        say: [t('Скопіюй список, де кожна справа з нового рядка, і встав у рядок думки. Кожна стане окремою справою.', 'Copy a list with one task per line and paste it into the thought line. Each one becomes its own task.')],
        go: { k: 'write' },
      },
      {
        id: 'sort', q: t('Що робити з купою нових думок?', 'What do I do with a pile of new thoughts?'),
        say: [t('Угорі води натисни «Розібрати думки». Програма покаже їх по одній, а ти вибереш: «На сьогодні», «Хай плаває» чи «Відпустити». Усе інше там можна пропускати.', 'At the top of the water, press “Sort the thoughts”. The app shows them one by one, and you choose: “For today”, “Let it float” or “Let go”. You can skip everything else there.')],
        go: { k: 'sea' },
      },
      {
        id: 'lost', q: t('Куди поділись мої справи?', 'Where did my tasks go?'),
        say: [
          t(`Нікуди. У воді видно до ${LIMITS.surface} справ, за які можна взятись зараз, а з кожної цілі лише найближчий крок. Інші лежать нижче, під «Решта чекає своєї черги»: торкнись рядка, щоб розгорнути.`, `Nowhere. The water shows up to ${LIMITS.surface} tasks you could pick up now, and only the nearest step of each goal. The others are below, under “The rest is waiting its turn”: tap a row to open it.`),
          t('Шукаєш одну? Коли справ багато, біля рядка думки є «Знайти».', 'Looking for one? When there are many tasks, there is a “Find” button by the thought line.'),
        ],
        go: { k: 'sea' },
      },
      {
        id: 'edit', q: t('Як змінити назву, час чи строк?', 'How do I change the name, time or deadline?'),
        say: [details(), t('Угорі назва, під нею чотири віконця. Те саме відкриває й дотик до віконця на самій справі. Зміни діють одразу, а порожнє може лишатись порожнім.', 'The name is at the top, with four boxes below it. Tapping a box on the task itself opens the same thing. Changes apply right away, and empty boxes can stay empty.')],
        list: [
          t('«Коли»: день, подія, строк, повторення й нагадування.', '“When”: the day, event, deadline, repeats and reminder.'),
          t('«Скільки»: час і те, яка це робота.', '“How long”: the time and the kind of work.'),
          t('«Куди»: ціль і відсік.', '“Goal”: the goal and its section.'),
          t('«Кроки»: з чого почати, дрібні кроки, розпил і звʼязки.', '“Steps”: where to start, small steps, cutting up and links.'),
        ],
        go: { k: 'sea' },
      },
      {
        id: 'drop', q: t('Як видалити справу?', 'How do I delete a task?'),
        say: [
          t('Вибери її, натисни «Ще», далі «Відпустити».', 'Select it, press “More”, then “Let go”.'),
          t('Якщо помилково, одразу натисни «Повернути»: його видно десять секунд.', 'If that was a mistake, press “Undo” right away: it stays for ten seconds.'),
        ],
        go: { k: 'sea' },
      },
    ],
  },
  {
    id: 'day', name: t('Скласти день', 'Planning a day'), about: t('Сьогодні, інші дні, коли не влазить', `Today, other days, when it doesn't fit`),
    list: [
      {
        id: 'today', q: t('Як покласти справу на сьогодні?', 'How do I put a task on today?'),
        say: [t('Вибери її у воді й натисни «На сьогодні». Або перетягни на аркуш: мишею одразу, пальцем спершу затримай.', 'Select it in the water and press “For today”. Or drag it to the sheet: with a mouse right away, with a finger press and hold first.')],
        go: { k: 'sea' }, ch: 'today',
      },
      {
        id: 'pick', q: t('Не знаю, за що взятись. Що порадиш?', `I don't know what to pick. Any suggestions?`),
        say: [t('Порожній аркуш сам пропонує справи, що влізуть. «Покласти все це» бере всі, «Не цю» прибирає зайву. Коли на аркуші вже щось є, натисни під картками «Покласти ще щось».', `An empty sheet suggests tasks that fit. “Add all of these” takes them all, “Not this” drops one. When the sheet already has something on it, press “Add something else” under the cards.`)],
        go: { k: 'day' },
      },
      {
        id: 'move', q: t('Як перенести справу на інший день?', 'How do I move a task to another day?'),
        steps: [t('Вибери справу.', 'Select the task.'), t('Натисни «На інший день». На сьогоднішньому аркуші ця кнопка під «Ще».', `Press “For another day”. On today's sheet this button is under “More”.`), t('Вибери день. Якщо він далеко, натисни «Інша дата».', `Pick a day. If it's far off, press “Another date”.`)],
      },
      {
        id: 'off', q: t('Як прибрати справу з дня?', 'How do I take a task off the day?'),
        say: [t('Вибери її, натисни «Ще», далі «У воду». Справа не зникне, а чекатиме у воді.', `Select it, press “More”, then “To the water”. The task won't disappear, it will wait in the water.`)],
      },
      {
        id: 'order', q: t('Як поміняти справи місцями?', 'How do I reorder tasks?'),
        say: [t('Перетягни картку: мишею одразу, пальцем спершу затримай. Або вибери справу, натисни «Ще», далі «Вище» чи «Нижче».', 'Drag the card: with a mouse right away, with a finger press and hold first. Or select the task, press “More”, then “Up” or “Down”.')],
        go: { k: 'day' },
      },
      {
        id: 'full', q: t('Чому справа не влазить?', `Why doesn't a task fit?`),
        say: [
          t('У кожного дня є метр: стільки часу можна віддати справам. Що довше за вільне місце, лишається у воді, і нічого не губиться.', 'Every day has a ruler: that much time can go to tasks. Whatever is longer than the free space stays in the water, and nothing gets lost.'),
          t('Торкнись рядка, який про це каже, і побачиш виходи: інший день, обмін, «Розпиляти», «Потроху». «Не брати» теж відповідь.', 'Tap the line that says so, and you get the ways out: another day, a swap, “Cut up”, “Little by little”. “Leave it” is an answer too.'),
          t('Метр рахує лише твій час. Якщо справу кілька годин робить компʼютер або хтось інший, постав у «Скільки» тільки ті хвилини, які забере в тебе.', 'The ruler counts only your time. If a computer or someone else works on a task for hours, put only your own minutes into “How long”.'),
        ],
        ch: 'over',
      },
      {
        id: 'more', q: t('Як узяти більше, ніж влазить?', 'How do I take more than fits?'),
        say: [
          t('Коли справа не влізла, торкнись рядка, який про це каже. Якщо виходів багато, решту ховає «Ще варіанти».', `When a task didn't fit, tap the line that says so. If there are many ways out, the rest are under “More options”.`),
          t(`«Усе одно взяти» можна ${week(LIMITS.pushesPer7)}, якщо перебір невеликий, і тоді наступний робочий день коротший. «Позичити день» дає більше сьогодні, а вибраний день стане вихідним.`, `“Take it anyway” works ${week(LIMITS.pushesPer7)} when you go over by a little, and then the next working day gets shorter. “Borrow a day” gives you more today, and the day you pick becomes a day off.`),
        ],
      },
      {
        id: 'broke', q: t('День пішов не так. Що тепер?', 'The day went wrong. What now?'),
        say: [t('Торкнись дати вгорі й натисни «День пішов не так». На аркуші лишиться одна-дві справи, які ще влізуть, решта вернеться у воду. Кнопка зʼявляється, коли є що прибирати.', `Tap the date at the top and press “The day went sideways”. The sheet keeps one or two tasks that still fit, and the rest go back to the water. The button appears when there is something to take off.`)],
        go: { k: 'days' },
      },
      {
        id: 'days', q: t('Як подивитись інші дні?', 'How do I see other days?'),
        say: [t('Торкнись дати вгорі, біля неї календар. Смужка під числом показує, скільки того дня вже зайнято. Назад веде «Сьогодні».', 'Tap the date at the top, the one with the calendar. The strip under each number shows how full that day is. “Today” takes you back.')],
        go: { k: 'days' }, ch: 'ahead',
      },
      {
        id: 'week', q: t('Що таке огляд тижня?', 'What is the week review?'),
        say: [t('Пʼять хвилин раз на тиждень: що зроблено, що робити зі старим, що важливе далі. Програма запропонує сама, а знайти його можна за датою вгорі: «Огляд тижня».', 'Five minutes once a week: what got done, what to do with old tasks, what matters next. The app suggests it by itself, and you can find it behind the date at the top: “Week review”.'),
          t('Після кількох важких тижнів огляд пропонує «Тихий тиждень»: метр тоді вдвічі коротший.', 'After a few hard weeks the review offers a “Quiet week”: the ruler is then half as long.')],
        go: { k: 'review' },
      },
    ],
  },
  {
    id: 'do', name: t('Робити й закривати', 'Doing and finishing'), about: t('Таймер, перерва, зроблено не все, мало сил', 'The timer, breaks, half-done tasks, low energy'),
    list: [
      {
        id: 'run', q: t('Як почати й закрити справу?', 'How do I start and finish a task?'),
        say: [
          t('Вибери її на аркуші. «Почати» вмикає час, «Зроблено» закриває.', 'Select it on the sheet. “Start” runs the clock, “Done” finishes it.'),
          t('Без таймера теж можна: натисни кружок на картці. Справі, якої на аркуші немає, натисни «Уже зроблено».', 'You can skip the timer: press the circle on the card. For a task that is not on the sheet, press “Already done”.'),
        ],
        go: { k: 'day' }, ch: 'do',
      },
      {
        id: 'cannot', q: t('Чому не дає почати?', `Why won't it let me start?`),
        say: [
          t('Метр на сьогодні скінчився: усе відміряне вже зроблено, і програма береже твій вечір. Візьми справу на інший день або натисни «Горить, мушу зараз»: наступний робочий день тоді матиме лише половину метра.', `Today's ruler has run out: the measured work is done, and the app is guarding your evening. Take the task on another day or press “It's urgent, must do it now”: the next working day then gets only half a ruler.`),
          t('Не хочеш, щоб програма зупиняла? У налаштуваннях вибери «Лише сказати».', `Don't want to be stopped? In Settings choose “Just say so”.`),
        ],
        go: { k: 'settings', at: 'limit' },
      },
      {
        id: 'pause', q: t('Як зробити перерву?', 'How do I take a break?'),
        say: [t('Натисни «Пауза»: час стане, а справа лишиться на аркуші. Щоб продовжити, вибери її й натисни «Почати». «До аркуша» лише згортає екран, а таймер іде далі.', 'Press “Pause”: the clock stops, and the task stays on the sheet. To go on, select it and press “Start”. “To the sheet” only folds the screen away while the timer keeps running.')],
      },
      {
        id: 'part', q: t('Вилізли нові кроки або бракує часу. Що робити?', `New steps came up, or time ran short. What now?`),
        steps: [
          t('Натисни «Не за планом» під таймером або на картці.', 'Press “Not as planned” under the timer or on the card.'),
          t('Вилізло щось нове? Допиши кроки, їхній час додасться сам.', 'Something new came up? Add the steps, and their time adds itself.'),
          t('Глянь, скільки ще лишилось, і поправ число, якщо воно не схоже на правду.', `Look at how much is left, and fix the number if it doesn't look right.`),
          t('Є сили й час: «Роблю далі». На сьогодні досить: поруч стоїть день, на який поїде решта.', 'Got the time and energy: “Keep going”. Enough for today: the day for the rest is right next to it.'),
        ],
        say: [t('Нового нічого немає, просто забракло часу? Пропусти другий крок. Те й інше разом? Допиши кроки й віддай решту на інший день. Програма сама знайде найближчий, де є місце.', 'Nothing new, just not enough time? Skip the second step. Both at once? Add the steps and hand the rest to another day. The app finds the nearest one with room.')],
      },
      {
        id: 'beyond', q: t('Зроблено більше, ніж було в плані. Як записати?', 'I did more than I planned. How do I save it?'),
        steps: [
          t('Натисни «Записати зроблене» внизу аркуша. Є сама справа перед очима? На ній те саме робить «Уже зроблено».', 'Press “Add what I did” at the bottom of the sheet. Is the task itself in front of you? Then “Already done” on it does the same.'),
          t('Вибери справу зі списку. Її там немає? Напиши назву й натисни «Записати як нову».', `Pick the task from the list. It isn't there? Type its name and press “Add as a new task”.`),
          t('Скажи, «Усе» чи «Частину», поправ час, якщо він інший, і натисни «Записати».', 'Say “All of it” or “Part of it”, fix the time if it was different, and press “Save”.'),
        ],
        say: [
          t('Зроблене записується завжди: і в повний аркуш, і після «Досить на сьогодні», і після півночі. Решта справи лишається там, де була. Якщо вийшло понад метр, наступний робочий день буде коротший.', 'What is done can always be saved: on a full sheet, after “Enough for today”, and after midnight. The rest of the task stays where it was. If you went past the ruler, the next working day gets shorter.'),
          t('Справа не влазить, бо її вже зроблено? Там, де програма про це каже, натисни «Це вже зроблено». А якщо сьогоднішній шматок закрито, на картці є «Зроблено більше».', `A task doesn't fit because it's already done? Right where the app says so, press “It's already done”. And once today's piece is finished, the card has “Did more”.`),
        ],
        go: { k: 'day' },
      },
      {
        id: 'call', q: t('Справа йде сама. Як не забути вернутись?', 'It runs by itself. How do I remember to come back?'),
        say: [t('Прання чи духовка не потребують тебе поруч. Під таймером натисни «Далі йде саме, поклич мене» й вибери, за скільки. Без таймера те саме робить «Ще», далі «Чекаю».', `Laundry or an oven doesn't need you around. Under the timer press “It runs by itself now, call me” and pick how soon. Without the timer, “More”, then “Waiting” does the same.`)],
      },
      {
        id: 'forgot', q: t('Таймер лишився ввімкненим. Що робити?', 'The timer was left running. What do I do?'),
        say: [t('Коли він іде надто довго, програма сама спитає «Скільки було насправді?». Вибери час і натисни «Записати» або «Записати й закрити справу».', 'When it has run too long, the app asks by itself: “How long was it really?”. Pick a time and press “Save” or “Save and finish the task”.')],
      },
      {
        id: 'low', q: t('Немає сил. Що робити?', `I have no energy. What do I do?`),
        say: [t('Натисни «Мало сил» угорі. Лишиться одна легка справа або нічого, обидві відповіді добрі. Якщо полегшає, торкнись дати й натисни «Сили повернулись».', `Press “Low energy” at the top. You are left with one easy task or nothing at all, and both are fine. If you feel better, tap the date and press “Energy's back”.`)],
        ch: 'low',
      },
      {
        id: 'end', q: t('Як закінчити день?', 'How do I end the day?'),
        say: [t('Натисни «Досить на сьогодні» внизу аркуша. Незроблене саме вернеться у воду. Щоб продовжити, натисни «Розгорнути аркуш знову».', 'Press “Enough for today” at the bottom of the sheet. Whatever is unfinished goes back to the water by itself. To go on, press “Unroll the sheet again”.')],
        go: { k: 'day' },
      },
      {
        id: 'stuck', q: t('Справа повертається знов і знов', 'A task keeps coming back'),
        say: [t(`Після ${count(LIMITS.returnsToAsk, ['повернення', 'повернень', 'повернень'], ['return', 'returns'])} у воду справа спитає «Поверталась тричі. Чому?». Причин лише пʼять: завелика, неясна, чекає на когось, не хочеться або вже не треба. На кожну є одна дія.`, `After ${count(LIMITS.returnsToAsk, ['повернення', 'повернень', 'повернень'], ['return', 'returns'])} to the water the task asks “Came back three times. Why?”. There are only five reasons: too big, unclear, waiting for someone, not in the mood, or no longer needed. Each has one action.`)],
      },
    ],
  },
  {
    id: 'big', name: t('Великі справи й повторення', 'Big and repeating tasks'), about: t('Потроху, частини, ритми, ланцюжки', 'Little by little, pieces, rhythms, chains'),
    list: [
      {
        id: 'guess', q: t('Не знаю, скільки це забере', `I don't know how long it will take`),
        say: [t('Так і скажи: «Не знаю» теж відповідь, програма візьме свою міру. «Приблизно» дає проміжок, наприклад від однієї години до трьох. Змінити можна будь-коли: вибери справу й торкнись «Скільки».', 'Just say so: “Not sure” is an answer too, and the app uses its own measure. “Roughly” takes a range, for example one to three hours. You can change it any time: select the task and tap “How long”.')],
      },
      {
        id: 'longer', q: t('Чому справа займає більше, ніж я думаю?', 'Why does a task take more space than I guessed?'),
        say: [
          t('Майстер памʼятає, скільки схожі справи забирали насправді, і відміряє стільки. Доки він тебе не знає, бере із запасом. Твоя відповідь «Швидше» чи «Довше» після справи робить міру точнішою.', `The Shipwright remembers how long similar tasks really took and measures that much. Until it knows you, it leaves a margin. Answering “Quicker” or “Longer” after a task makes the measure more accurate.`),
          t('Потрібен рівно твій час? Вибери справу, торкнись «Скільки» й познач «Рівно стільки й стоп, навіть якщо не закінчу».', 'Need exactly your time? Select the task, tap “How long” and check “Exactly this long, then stop, finished or not”.'),
        ],
      },
      {
        id: 'pace', q: t('Як робити велику справу потроху?', 'How do I do a big task little by little?'),
        say: [t('Напиши це словами. Або вибери справу, торкнись «Скільки» й розгорни «Робити потроху». Програма поділить роботу на дні й щодня покаже лише сьогоднішню частку. Пропущений день не робить наступний удвічі довшим.', `Say it in words. Or select the task, tap “How long” and unfold “Do it little by little”. The app splits the work into days and shows only today's share. A missed day won't make the next one twice as long.`)],
        list: [
          t('«Решту потім» закриває сьогоднішню частку, «Уже все» закриває справу зовсім.', `“The rest later” finishes today's share, “It's all done” finishes the whole task.`),
          t('«Скільки на день» міняє поділ, а «Знову цілою» скасовує його.', '“How much a day” changes the split, and “Make it whole” cancels it.'),
        ],
        lines: [t('Підготовка до тесту 10 год до 5 січня потроху', 'Study for the test 10 h by January 5 little by little'), t('Читати по 30 хв щодня', 'Read 30 min a day')],
      },
      {
        id: 'cut', q: t('Як розбити справу на частини?', 'How do I split a task into parts?'),
        say: [
          t('Вибери її, торкнись «Кроки», далі «Розпиляти». Назви шматки, хоча б два. Один шматок або зовсім малий стане кроком усередині справи.', 'Select it, tap “Steps”, then “Cut up”. Name the pieces, at least two. A single piece or a tiny one becomes a step inside the task.'),
          t('Щоб зліпити все назад, вибери будь-який шматок, торкнись «Кроки» й натисни «Скласти назад».', 'To glue it back, select any piece, tap “Steps” and press “Put back together”.'),
        ],
      },
      {
        id: 'steps', q: t('Де записати дрібні кроки?', 'Where do I write small steps?'),
        say: [t('Вибери справу й торкнись «Кроки». Там є «Дрібні кроки всередині» і «Перший крок»: його видно щоразу, коли береш справу.', 'Select the task and tap “Steps”. There you have “Small steps inside” and “First step”, which you see every time you pick the task up.')],
      },
      {
        id: 'repeat', q: t('Як зробити, щоб справа повторювалась?', 'How do I make a task repeat?'),
        say: [t('Напиши ритм словами. Або вибери справу, торкнись «Коли» й розгорни «Повторення». Пропущене не накопичується.', `Say the rhythm in words. Or select the task, tap “When” and unfold “Repeats”. Missed ones don't pile up.`)],
        lines: [t('Прибирання щосуботи', 'Cleaning every Saturday'), t('Басейн тричі на тиждень', 'Swimming three times a week'), t('Оплатити інтернет щомісяця', 'Pay for the internet every month')],
      },
      {
        id: 'chain', q: t('Як поставити справи одну за одною?', 'How do I put tasks one after another?'),
        steps: [t('Вибери першу справу, торкнись «Кроки», далі «Звʼязати».', 'Select the first task, tap “Steps”, then “Link”.'), t('У рядку «Далі» додай наступну. Можна кілька поспіль.', 'In the “Next” row, add the one that follows. You can add several in a row.')],
        say: [t('Наступна відкриється сама, щойно буде зроблено попередню.', 'The next one opens by itself as soon as the one before it is done.')],
      },
      {
        id: 'ready', q: t('Як підготуватись до події вчасно?', 'How do I get ready for an event in time?'),
        say: [t('Строк можна рахувати від дати події. Вибери справу, торкнись «Кроки», далі «Звʼязати», і в рядку «Строк» додай «від дати події». Пересунеш подію, і строк піде за нею.', `A deadline can be counted from an event. Select the task, tap “Steps”, then “Link”, and in the “Due” row add “from an event's date”. If the event moves, the deadline follows.`)],
      },
    ],
  },
  {
    id: 'time', name: t('Дати й нагадування', 'Dates and reminders'), about: t('Події, строки, поїздки, сповіщення', 'Events, deadlines, trips, notifications'),
    list: [
      {
        id: 'event', q: t('Як записати подію на певну годину?', 'How do I add an event at a set time?'),
        say: [t('Допиши годину, і справа стане подією свого дня. У вже записаної справи торкнись «Коли» й розгорни «Подія». Там же «Дорога туди»: з нею нагадування прийде раніше.', 'Add a time, and the task becomes an event on its day. On a task you already have, tap “When” and unfold “Event”. “Getting there” is in the same place: it makes the reminder come earlier.')],
        lines: [t('Лікар завтра о 14:00', 'Doctor tomorrow at 14:00'), t('Кіно в суботу з 19:30 до 21:30', 'Cinema on Saturday from 19:30 to 21:30')],
      },
      {
        id: 'due', q: t('Як поставити строк?', 'How do I set a deadline?'),
        say: [t('Напиши, до якого дня. Або вибери справу, торкнись «Коли» й розгорни «Строк». Строк не кладе справу на день, а лише каже, доки вона має бути готова.', `Write which day it's due by. Or select the task, tap “When” and unfold “Deadline”. A deadline doesn't put the task on a day, it only says when it has to be ready.`)],
        lines: [t('Квитки додому до пʼятниці', 'Tickets home by Friday'), t('Звіт до кінця місяця, години три', 'Report by the end of the month, 3 hours')],
      },
      {
        id: 'trip', q: t('Як записати поїздку на кілька днів?', 'How do I add a trip that takes several days?'),
        say: [t('Напиши обидві дати, і ці дні стануть вільними від справ. Якщо подія справам не заважає, наприклад гості, вибери її, торкнись «Коли» й познач «Решта справ у ці дні йде як завжди».', `Write both dates, and those days become free of tasks. If the event doesn't get in the way, like having guests, select it, tap “When” and check “Other tasks go on as usual on those days”.`)],
        lines: [t('Карпати з 3 до 7 січня', 'Carpathians January 3-7')],
      },
      {
        id: 'unknown', q: t('Ще не знаю, коли. Як записати?', `I don't know when yet. How do I write it?`),
        say: [t('Так і напиши. Або вибери справу, торкнись «Коли», далі «Дня ще не знаю».', `Write it just like that. Or select the task, tap “When”, then “Don't know the day”.`)],
        list: [
          t('«Приблизно»: місяць чи пора року.', '“Roughly”: a month or a season.'),
          t('«Після чогось»: коли станеться інше.', '“After something”: once something else happens.'),
          t('«Не дай загубити»: програма питатиме зрідка.', `“Don't let me lose it”: the app asks now and then.`),
          t('«Колись»: не питатиме зовсім.', `“Someday”: it won't ask at all.`),
          t('«Спершу зʼясувати»: зʼявиться малий крок, щоб дізнатись дату.', '“Find out first”: adds a small step for finding out the date.'),
        ],
        lines: [t('Поїздка після останнього екзамену', 'Trip after the last exam'), t('Навчитись пекти колись', 'Learn to bake someday')],
      },
      {
        id: 'wait', q: t('Чекаю на когось. Куди подіти справу?', `I'm waiting for someone. Where does the task go?`),
        say: [t('Вибери її, натисни «Ще», далі «Чекаю» й день, коли спитати знову. До того вона не проситиметься. Дня немає? Є «Не знаю, коли».', `Select it, press “More”, then “Waiting” and the day to ask again. Until then it stays quiet. No day in mind? There's “No idea when”.`)],
      },
      {
        id: 'remind', q: t('Як поставити нагадування?', 'How do I set a reminder?'),
        say: [t('Вибери справу, торкнись «Коли» й розгорни «Нагадування». Можна «За годину», а можна назвати точний день і час.', 'Select the task, tap “When” and unfold “Reminder”. Choose “In an hour” or set the exact day and time.')],
        lines: [t('Нагадай о 17:00 вимкнути духовку', 'Remind me at 17:00 to turn off the oven')],
      },
      {
        id: 'ring', q: t('Як увімкнути сповіщення?', 'How do I turn on notifications?'),
        say: [t('У налаштуваннях, у «Сповіщення», натисни «Увімкнути на цьому пристрої», далі «Надіслати пробне». Кожен пристрій вмикається окремо. На iPhone та iPad спершу постав програму на початковий екран.', 'In Settings, under “Notifications”, press “Turn on for this device”, then “Send a test”. Each device is turned on separately. On iPhone and iPad, put the app on your Home Screen first.')],
        go: { k: 'settings', at: 'notices' },
      },
      {
        id: 'silent', q: t('Чому не дзвонить?', `Why doesn't it ring?`),
        list: [
          t('Події й власні нагадування дзвонять завжди. Решта мовчить у години тиші й не частіше, ніж дозволено на день.', 'Events and your own reminders always ring. The rest stays silent in quiet hours and never comes more often than you allow per day.'),
          t('Прострочене й незроблене не дзвонить ніколи.', 'Overdue and unfinished tasks never ring.'),
          t('Програму вже відкрито сьогодні? Тоді ранкове скаже лише про завтрашній строк.', `Already opened the app today? Then the morning notification only mentions what's due tomorrow.`),
          t('На компʼютері має працювати браузер, на iPhone та iPad програма має стояти на початковому екрані.', 'On a computer the browser has to be running, on iPhone and iPad the app has to be on your Home Screen.'),
        ],
        go: { k: 'settings', at: 'notices' },
      },
      {
        id: 'calendar', q: t('Як додати справу в календар телефона?', `How do I add a task to my phone's calendar?`),
        say: [t('Вибери справу з годиною чи строком, торкнись «Коли» й натисни «Додати в календар». Телефон дзвонитиме сам, навіть без програми. Зміни з календаря назад не приходять.', `Select a task with a time or a deadline, tap “When” and press “Add to calendar”. Your phone will ring by itself, even without the app. Changes made in the calendar don't come back.`)],
      },
    ],
  },
  {
    id: 'goal', name: t('Цілі й човни', 'Goals and boats'), about: t('Нова ціль, перерва, спуск на воду', 'New goals, putting one on hold, launching'),
    list: [
      {
        id: 'new', q: t('Як поставити ціль?', 'How do I set a goal?'),
        say: [t('На верфі натисни «Нова ціль». Дай їй назву й два-пʼять відсіків, тобто частин, з яких вона складається, і натисни «Закласти». Відсіки можна міняти будь-коли.', 'In the shipyard press “New goal”. Give it a name and two to five sections, the parts it is made of, and press “Lay it”. You can change the sections any time.')],
        go: { k: 'goal' }, ch: 'boat',
      },
      {
        id: 'into', q: t('Як додати справу до цілі?', 'How do I add a task to a goal?'),
        say: [
          t('На верфі торкнись відсіку й напиши в «Нова справа сюди». Те, що вже записано, бере «Узяти справу з води».', 'In the shipyard tap a section and type in “New task here”. “Take a task from the water” picks one you already have.'),
          t('Або вибери саму справу й торкнись «Куди».', 'Or select the task itself and tap “Goal”.'),
        ],
        go: { k: 'yard' },
      },
      {
        id: 'base', q: t('Де місце для того, що не закінчується?', 'Where do things that never end go?'),
        say: [t('Для дому, здоровʼя чи побуту закладають опору: «Нова ціль», далі «Опора, триває завжди». Вона не має строку й не займає місця серед активних цілей.', 'Home, health and chores get a mainstay: “New goal”, then “A mainstay, it never ends”. It has no deadline and takes no space among your active goals.')],
        go: { k: 'yard' },
      },
      {
        id: 'nap', q: t('Як відкласти ціль на потім?', 'How do I put a goal on hold?'),
        say: [t('На верфі біля човна натисни «Приспати». Справи цієї цілі зійдуть з аркушів і мовчатимуть, а події й строки нагадають, як завжди. Щоб повернутись до неї, вибери її в «Гавань» і натисни «Розбудити».', 'In the shipyard press “Let it sleep” by the boat. Its tasks leave your sheets and stay quiet, while events and deadlines still remind you. To come back to it, pick it in the “Harbor” and press “Wake up”.')],
        go: { k: 'yard' },
      },
      {
        id: 'three', q: t(`Чому не більше ${LIMITS.activeGoals} цілей одразу?`, `Why no more than ${LIMITS.activeGoals} goals at once?`),
        say: [t('Коли цілей більше, рухається кожна повільніше, а сил іде стільки ж. Щоб закласти ще одну, програма попросить приспати котрусь із них. Приспана ціль нічого не губить. Опори сюди не рахуються.', 'With more goals each one moves slower for the same effort. To add another, the app asks you to let one of them sleep. A sleeping goal loses nothing. Mainstays are not counted.')],
      },
      {
        id: 'launch', q: t('Як завершити ціль?', 'How do I finish a goal?'),
        say: [
          t('На верфі торкнись її назви й натисни «Спустити на воду». Якщо лишилось незроблене, програма спитає, що з ним: позначене лишиться у воді, решту вона відпустить.', 'In the shipyard tap its name and press “Launch”. If something is unfinished, the app asks about it: checked tasks stay in the water, and the rest are let go.'),
          t('Зарано? «Ще не завершено» вертає все.', 'Too early? “Not finished yet” brings everything back.'),
        ],
        go: { k: 'yard' },
      },
      {
        id: 'quit', q: t('Як відмовитись від цілі?', 'How do I give up a goal?'),
        say: [t('На верфі торкнись її назви й натисни «Відпустити». Вона лишиться в «Гавань», у списку «Відпущені», і звідти її завжди вертає «Повернути ціль».', 'In the shipyard tap its name and press “Let go”. It stays in the “Harbor”, in the “Let go” list, and “Bring it back” always returns it from there.')],
        go: { k: 'yard' },
      },
    ],
  },
  {
    id: 'mine', name: t('Мій час і межа дня', 'My time and the daily limit'), about: t('Скільки часу є, зміни, коли метр скінчився', 'How much time you have, shifts, when the ruler runs out'),
    list: [
      {
        id: 'hours', q: t('Як сказати, скільки в мене часу?', 'How do I say how much time I have?'),
        say: [t(`У налаштуваннях, у «Мій час», вибери «Час на справи» для кожного дня. У «Пари, робота» стоять години, зайняті іншим. У план іде ${share()} твого часу, решта лишається на несподіване.`, `In Settings, under “My time”, pick “Time for tasks” for each day. “Classes, job” is for hours taken by other things. ${share().replace(' ', '')} of your time goes into the plan, and the rest is left for surprises.`)],
        go: { k: 'settings', at: 'hours' },
      },
      {
        id: 'auto', q: t('Не знаю, скільки маю часу', `I don't know how much time I have`),
        say: [t('Вибери «Рахує програма». Вона дивиться, як минули схожі дні, скільки лишилось до вечора й скільки забирають пари. Своє число для окремого дня можна поставити будь-коли.', 'Choose “The app counts”. It looks at how similar days went, how much is left until evening, and how much your classes take. You can set your own number for any day whenever you like.')],
        go: { k: 'settings', at: 'hours' },
      },
      {
        id: 'shifts', q: t('Як записати роботу змінами?', 'How do I set up shift work?'),
        say: [t('У «Мій час» вибери «Зміни», далі готовий цикл або свій, день за днем. Якщо він почався не сьогодні, натисни «Зсунути на день».', `Under “My time” choose “Shifts”, then a ready-made cycle or your own, day by day. If it didn't start today, press “Shift by a day”.`)],
        go: { k: 'settings', at: 'hours' },
      },
      {
        id: 'now', q: t('Сьогодні часу більше чи менше. Де це сказати?', 'I have more or less time today. Where do I say so?'),
        say: [t('Торкнись рядка під датою, де видно, скільки вільно, і вибери, скільки часу є сьогодні. Там само можна зменшити пари, якщо їх скасовано. Інші дні не зміняться: для них є «Звичні години».', `Tap the line under the date that shows how much is free, and pick how much time you have today. You can also lower your classes there if they were canceled. Other days won't change: “Usual hours” is for those.`)],
        go: { k: 'why' },
      },
      {
        id: 'why', q: t('Чому метр саме такий?', 'Why is the ruler this long?'),
        say: [t(`Торкнись рядка під датою: там перелічено всі причини. Найчастіше це правило ${share()}, вчорашній перебір або близький вечір.`, `Tap the line under the date: all the reasons are listed there. Most often it's the ${share().replace(' ', '')} rule, going over yesterday, or the evening getting close.`)],
        go: { k: 'why' },
      },
      {
        id: 'night', q: t('Лягаю під ранок або щоразу інакше. Як бути?', 'I go to bed near dawn, or never at the same time'),
        say: [
          t('Так. Вона сама помічає, коли ти закінчуєш, і рахує вечір звідти. День триває, доки ти не ляжеш, навіть якщо вже світає. Почати наступний раніше можна кнопкою вгорі аркуша.', 'Yes. It notices when you finish and counts the evening from there. The day lasts until you go to sleep, even past dawn. To start the next one sooner, use the button at the top of the sheet.'),
          t('Сьогодні сидітимеш довше, ніж завжди? Натисни «Ще не лягаю» або торкнись рядка під датою й вибери годину.', `Staying up later than usual? Press “I'm staying up”, or tap the line under the date and pick a time.`),
          t('Хочеш сталу годину? У налаштуваннях, у «Коли кінчається твій день?», вибери «Скажу годину».', `Want a fixed time? In Settings, under “When does your day end?”, choose “I'll set a time”.`),
        ],
        go: { k: 'settings', at: 'hours' },
      },
      {
        id: 'earlier', q: t('Як поволі почати лягати раніше?', 'How do I slowly start going to bed earlier?'),
        say: [
          t('У налаштуваннях, у «Мій час», познач «Хочу лягати раніше» й вибери годину, до якої хочеш дійти. Щовечора програма кінчатиме день на пів години раніше, ніж виходило останніми ночами.', 'In Settings, under “My time”, check “I want to go to bed earlier” and pick the time you want to get to. Each evening the app ends the day half an hour earlier than your recent nights.'),
          t('Пізня ніч нічого не зриває: відлік просто йде звідти. Найбільше допомагають підйом о тій самій порі й денне світло зранку.', `A late night doesn't break anything: the count just goes on from there. Getting up at the same time and daylight in the morning help the most.`),
        ],
        go: { k: 'settings', at: 'hours' },
      },
      {
        id: 'strict', q: t('Як зробити межу мʼякшою чи суворішою?', 'How do I make the limit softer or stricter?'),
        list: [
          t('«Лише сказати»: попереджає, але не спиняє.', `“Just say so”: warns you but doesn't stop you.`),
          t('«Зупинити, з виходом»: таймер не піде, але є винятки.', `“Stop, with a way out”: the timer won't start, but there are exceptions.`),
          t('«Зупинити зовсім»: без винятків.', '“Stop for good”: no exceptions.'),
        ],
        say: [t('Послабити межу можна до того, як почато роботу.', 'You can loosen the limit only before work starts.')],
        go: { k: 'settings', at: 'limit' },
      },
      {
        id: 'care', q: t('Удома багато догляду. Чи можна це врахувати?', 'I do a lot of care at home. Can the app count that?'),
        say: [t(`Так: у налаштуваннях познач «Удома багато догляду: малеча, хтось хворіє, ремонт». Стеля роботи на тиждень стане нижчою за ${dur(LIMITS.weekAll)}.`, `Yes: in Settings check “A lot of care at home: little ones, someone ill, renovation”. The weekly work ceiling drops below ${dur(LIMITS.weekAll)}.`)],
        go: { k: 'settings', at: 'limit' },
      },
    ],
  },
  {
    id: 'own', name: t('Пристрої, друзі й Claude', 'Devices, friends and Claude'), about: t('Телефон, запрошення, копія, без інтернету', 'Phone, invites, backup, offline'),
    list: [
      {
        id: 'install', q: t('Як поставити програму на телефон чи компʼютер?', 'How do I install the app on a phone or computer?'),
        list: [
          t('iPhone та iPad: відкрий адресу в Safari, «Поділитися», далі «На Початковий екран».', 'iPhone and iPad: open the address in Safari, “Share”, then “Add to Home Screen”.'),
          t('Android: у меню Chrome вибери встановлення на головний екран.', 'Android: in the Chrome menu choose to install it or add it to the home screen.'),
          t('Компʼютер: у Chrome чи Edge натисни значок встановлення в рядку адреси. У Safari на Mac додай її в Dock через меню файла.', 'Computer: in Chrome or Edge press the install icon in the address bar. In Safari on a Mac, add it to the Dock from the File menu.'),
        ],
      },
      {
        id: 'device', q: t('Як мати те саме на іншому пристрої?', 'How do I get the same on another device?'),
        steps: [
          t('Тут: налаштування, «Пристрої», «Додати пристрій». Код діє десять хвилин.', 'Here: Settings, “Devices”, “Add a device”. The code works for ten minutes.'),
          t('Там: та сама адреса, налаштування, «Маю код з іншого пристрою».', 'There: the same address, Settings, “I have a code from another device”.'),
        ],
        say: [t('На iPhone та iPad вводь код у програмі з початкового екрана, а не в Safari.', 'On iPhone and iPad, enter the code in the app from your Home Screen, not in Safari.')],
        list: [t('Одне й те саме змінено по-різному? У «Докладніше» буде видно обидві версії, вибереш потрібну.', 'Changed the same thing in two ways? “Details” will show both versions, and you pick the right one.')],
        go: { k: 'settings', at: 'devices' },
      },
      {
        id: 'offline', q: t('Чи працює без інтернету?', 'Does it work offline?'),
        say: [t('Так. Усе лежить на пристрої. На інші пристрої зміни підуть самі, коли зʼявиться мережа.', `Yes. Everything is stored on the device. Changes go to your other devices by themselves once you're back online.`)],
      },
      {
        id: 'friend', q: t('Як запросити друга?', 'How do I invite a friend?'),
        say: [t('У налаштуваннях, у «Пристрої», натисни «Запросити», далі «Створити код». Код для однієї людини, діє сім днів. Запрошує лише власник.', `In Settings, under “Devices”, press “Invite”, then “Create code”. The code is for one person and works for seven days. Only the owner can invite.`),
          t('Друг відкриває ту саму адресу й натискає «Маю код або запрошення». У нього буде свій простір: чужих справ не бачить ніхто з вас.', `Your friend opens the same address and presses “I have a code or an invite”. They get their own space: neither of you sees the other's tasks.`)],
        go: { k: 'settings', at: 'devices' },
      },
      {
        id: 'key', q: t('Навіщо дванадцять слів?', 'What are the twelve words for?'),
        say: [t('Це ключ на випадок, коли загублено всі пристрої. Програма покаже їх один раз, після входу за запрошенням: запиши на папері. На новому пристрої вибери «Маю 12 слів». Більше ніхто їх не знає, навіть сервер, тож відновити їх не вийде.', `They are the key for when every device is lost. The app shows them once, after you sign in with an invite: write them down on paper. On a new device choose “I have 12 words”. Nobody else knows them, not even the server, so they can't be recovered.`)],
        go: { k: 'settings', at: 'devices' },
      },
      {
        id: 'gone', q: t('Телефон загубився. Що робити?', 'My phone is lost. What do I do?'),
        say: [t('На іншому пристрої відкрий налаштування, натисни «Пристрої», далі «Відключити й стерти» біля загубленого. Дані на ньому зітруться, щойно він вийде в мережу.', 'On another device open Settings, press “Devices”, then “Disconnect and erase” next to the lost one. Its data will be erased as soon as it goes online.')],
        go: { k: 'settings', at: 'devices' },
      },
      {
        id: 'copy', q: t('Як зберегти копію?', 'How do I save a backup?'),
        say: [t('У налаштуваннях, у «Копія», «Зберегти копію» кладе все в один файл. «Прочитати текстом» дає список для очей: повернутися з нього не вийде.', 'In Settings, under “Backup”, “Save a backup” puts everything in one file. “Read as text” gives you a plain list to read, but you can\'t restore from it.')],
        go: { k: 'settings', at: 'copy' },
      },
      {
        id: 'back', q: t('Як повернути все з копії?', 'How do I restore from a backup?'),
        say: [
          t('Щось зникло: «Повернути з файла» додасть те, чого тут бракує, і нічого новішого не затре.', 'Something is gone: “Restore from a file” adds what is missing here and never overwrites anything newer.'),
          t('Хочеш усе, як було: «Повернути, як у файлі» спершу покаже, що зміниться, і лише тоді змінить. Передумаєш, там само буде «Повернути, як було до того».', 'You want everything as it was: “Make it match a file” first shows what will change, and only then changes it. If you change your mind, “Undo that” will be in the same place.'),
        ],
        go: { k: 'settings', at: 'copy' },
      },
      {
        id: 'claude', q: t('Як підключити Claude?', 'How do I connect Claude?'),
        say: [
          t('У налаштуваннях, у «Claude», натисни «Як підключити»: там адреса й кроки, а код дає «Показати код». Розділ видно після входу в «Пристрої».', 'In Settings, under “Claude”, press “How to connect”: the address and the steps are there, and “Show code” gives you the code. The section appears after you sign in under “Devices”.'),
          t('Claude бачить справи й цілі, додає їх, переносить і позначає зробленими. Видалити чи взяти понад метр не може.', `Claude sees your tasks and goals, adds and moves them, and marks them done. It can't delete anything or go past the ruler.`),
        ],
        go: { k: 'settings', at: 'claude' },
      },
      {
        id: 'out', q: t('Як вийти або стерти все?', 'How do I sign out or erase everything?'),
        say: [t('У налаштуваннях, у «Пристрої», натисни «Вийти». Далі вибери: лишити дані тут, «Вийти й стерти тут» чи «Стерти весь запис» на сервері.', 'In Settings, under “Devices”, press “Sign out”. Then choose: keep the data here, “Sign out and erase here”, or “Erase the whole account” on the server.')],
        go: { k: 'settings', at: 'devices' },
      },
    ],
  },
  {
    id: 'misc', name: t('Вигляд і дрібниці', 'Look and small things'), about: t('Тема, мова, рух, скасувати дію, клавіатура', 'Theme, language, motion, undo, keyboard'),
    list: [
      {
        id: 'theme', q: t('Як змінити тему чи мову?', 'How do I change the theme or language?'),
        say: [t('Мова стоїть у налаштуваннях першою, нижче «Тема»: «Синька, ніч», «Калька, день» або «Як у системі». Вибір діє лише на цьому пристрої.', 'The language comes first in Settings, and “Theme” is below it: “Blueprint, night”, “Tracing paper, day” or “Match system”. The choice applies to this device only.')],
        go: { k: 'settings', at: 'look' },
      },
      {
        id: 'calm', q: t('Як вимкнути рух або ввімкнути звук?', 'How do I turn motion off or sound on?'),
        say: [t('У налаштуваннях, у «Вигляд». «Море на тлі» може бути «Нерухоме», а «Рух» «Спокійний»: тоді спокійніше й батареї. Нижче є «Звук».', 'In Settings, under “Look”. “Sea in the background” can be “Still”, and “Motion” can be “Calm”, which is easier on the battery too. “Sound” is below.')],
        go: { k: 'settings', at: 'look' },
      },
      {
        id: 'master', q: t('Як вимкнути поради Майстра?', `How do I turn off the Shipwright's advice?`),
        say: [t('У налаштуваннях, у «Майстер», зніми позначку. Міряти час він не перестане.', 'In Settings, under “Shipwright”, clear the checkbox. It will still measure time.')],
        go: { k: 'settings', at: 'master' },
      },
      {
        id: 'undo', q: t('Як скасувати останню дію?', 'How do I undo the last action?'),
        say: [t('Після кожної дії десять секунд видно «Повернути». З клавіатури далі назад веде Ctrl або ⌘ + Z, доки програму не закрито.', 'After every action you see “Undo” for ten seconds. On a keyboard, Ctrl or ⌘ + Z takes you further back until the app is closed.')],
      },
      {
        id: 'oops', q: t('Справу закрито випадково. Як повернути?', 'I finished a task by mistake. How do I get it back?'),
        say: [t('Одразу натисни «Повернути». Пізніше вибери цю справу на аркуші й натисни «Ще не зроблено».', 'Press “Undo” right away. Later, select the task on the sheet and press “Not done yet”.')],
      },
      {
        id: 'away', q: t('Що буде, якщо довго не заходити?', `What happens if I don't open the app for a while?`),
        say: [t('Нічого не згорить і не накопичиться: справи чекатимуть у воді, а аркуш буде чистий. Якщо старого забагато, натисни «Почати з чистої води»: воно засне, а справи зі строком попереду лишаться.', `Nothing burns down or piles up: tasks wait in the water, and the sheet is clean. If there's too much old stuff, press “Start with clear water”: it goes to sleep, and tasks with a deadline ahead stay.`)],
      },
      {
        id: 'update', q: t('Як отримати нову версію?', 'How do I get a new version?'),
        say: [t('Програма знаходить її сама й показує рядок «Є новіша програма». Натисни «Оновити», записи лишаться на місці. Потім ця кнопка чекає вгорі налаштувань.', 'The app finds it by itself and shows “A newer version is ready”. Press “Update”, and everything you wrote stays in place. Later the same button waits at the top of Settings.')],
        go: { k: 'settings' },
      },
      {
        id: 'keys', q: t('Що можна з клавіатури?', 'What can I do from the keyboard?'),
        terms: [
          ['?', t('цей довідник', 'this handbook')], ['N', t('нова думка', 'new thought')], ['1, 2, 3', t('вода, аркуш, верф', 'water, sheet, shipyard')], ['Enter', t('вибрати справу', 'select a task')],
          [t('Ctrl або ⌘ + Enter', 'Ctrl or ⌘ + Enter'), t('закрити справу або взяти на сьогодні', 'finish a task or take it for today')], ['Alt + ↑ ↓', t('пересунути на аркуші', 'move it on the sheet')], [t('Ctrl або ⌘ + Z', 'Ctrl or ⌘ + Z'), t('повернути', 'undo')], ['Esc', t('крок назад', 'one step back')],
        ],
      },
      {
        id: 'limits', q: t('Чого програма не вміє?', `What can't the app do?`),
        list: [
          t('Спільних справ немає: у кожного свій простір.', 'No shared tasks: everyone has their own space.'),
          t('Повтори бувають не частіше ніж раз на день.', 'Tasks repeat once a day at most.'),
          t('Календар Google чи Apple сюди не читається, справу можна лише додати туди.', `It doesn't read your Google or Apple calendar, you can only add a task there.`),
          t('Відпущену давно справу вже не дістати, хіба що з копії.', `A task you let go long ago can't be brought back, except from a backup.`),
        ],
      },
    ],
  },
]

/** Усі записи одним рядом: для пошуку й перевірок. at: адреса запису в довіднику. */
export const entries = (list = sections()): { at: string; sec: Section; e: Entry }[] => list.flatMap(sec => sec.list.map(e => ({ at: `${sec.id}/${e.id}`, sec, e })))
/** Увесь текст відповіді, без запитання. */
export const answer = (e: Entry): string[] => [...(e.steps ?? []), ...(e.list ?? []), ...(e.say ?? []), ...(e.terms ?? []).map(x => x.join(': '))]
