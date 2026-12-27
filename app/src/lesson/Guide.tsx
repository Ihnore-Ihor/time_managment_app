/** «Як користуватись»: завжди за кнопкою «?». Коротка відповідь тому, хто забув, і пробне плавання тому, хто хоче спробувати руками. */
import { useState } from 'react'
import { t } from '@app/lang'
import { app, passed } from '../data/app.ts'
import { Act, Dialog } from '../ui/bits.tsx'
import { CHAPTERS } from './chapters.ts'

const more = (): [string, string][] => [
  [t('Пиши, як кажеш', `Write it as you'd say it`), t('«О 7 ранку пробіжка», «Полити квіти щосуботи», «Звіт до кінця місяця, години три». Біля рядка видно, що зрозуміло. Торкнись зайвого, і воно лишиться звичайним словом. Те, що з плюсом, діє лише після твого дотику.', `“Run at 7 am”, “Water the plants every Saturday”, “Report by the end of the month, 3 hours”. What was understood shows up next to the line. Tap what's wrong and it stays an ordinary word. Anything with a plus counts only after you tap it.`)],
  [t('Щоб нагадало вчасно', 'Get reminded in time'), t('Допиши годину: «Лікар завтра о 14:00» або «Нагадай о 17:00 полити квіти». Чи вибери справу, далі «Ще» й «Нагадати». Що й коли дзвонить, вирішуєш у налаштуваннях, у «Сповіщеннях».', 'Add a time: “Doctor tomorrow at 14:00” or “Remind me at 17:00 to water the plants”. Or select a task, then “More” and “Remind me”. You decide what rings and when in Settings, under “Notifications”.')],
  [t('Дня ще не знаєш', `You don't know the day yet`), t('Так і пиши: «Карпати влітку», «Поїздка після останнього екзамену», «Навчитись пекти колись». Або вибери справу, далі «Ще» й «Дня ще не знаю». Коли щось стане відомо, програма спитає сама.', `Just write it that way: “Carpathians in the summer”, “Trip after the last exam”, “Learn to bake someday”. Or select a task, then “More” and “Don't know the day”. Once something becomes known, the app asks.`)],
  [t('Справа не на один день', 'More than a day of work'), t('«Підготовка до тесту 10 год до 5 січня потроху», «Читати по 30 хв щодня», «Біг тричі на тиждень», «Карпати з 3 до 7 січня». Програма поділить роботу на дні, а пропущений день не зробить наступний удвічі довшим. Не встигаєш закінчити? Натисни «Не до кінця» й скажи, скільки ще.', `“Study for the test 10 h by January 5 little by little”, “Read 30 min a day”, “Run three times a week”, “Trip January 3-7”. The app splits the work into days, and a missed day won't make the next one twice as long. Can't finish today? Press “Partly done” and say how much is left.`)],
  [t('Передумати', 'Change your mind'), t('Після кожної дії десять секунд видно «Повернути». Далі назад веде Ctrl або ⌘ + Z.', 'After every action you see “Undo” for ten seconds. After that, Ctrl or ⌘ + Z still takes you back.')],
  [t('Перетягнути картку', 'Drag a card'), t('Мишею тягни одразу, пальцем спершу затримай. Усе те саме можна зробити й кнопками знизу.', 'With a mouse just drag, with a finger press and hold first. The buttons at the bottom do all the same things.')],
  [t('Справа повертається знов і знов', 'A task keeps coming back'), t('Після третього разу картка спитає чому. Причин лише пʼять, і на кожну є одна дія.', 'After the third time its card asks why. There are only five reasons, and each has one action.')],
]
const keys = (): [string, string][] => [
  ['?', t('ці підказки', 'these tips')], ['N', t('нова думка', 'new thought')], ['1, 2, 3', t('вода, аркуш, верф', 'water, sheet, shipyard')], ['Enter', t('вибрати справу', 'select a task')],
  [t('Ctrl або ⌘ + Enter', 'Ctrl or ⌘ + Enter'), t('закрити справу або взяти на сьогодні', 'finish a task or take it for today')], ['Alt + ↑ ↓', t('пересунути на аркуші', 'move it on the sheet')], [t('Ctrl або ⌘ + Z', 'Ctrl or ⌘ + Z'), t('повернути', 'undo')], ['Esc', t('крок назад', 'one step back')],
]

export function Guide() {
  const [been] = useState(passed), again = been.length > 0
  return (
    <Dialog title={t('Як користуватись', 'How it works')} wide scroll className="guide" onClose={() => app.shutOver()} foot={<Act main onClick={() => app.learn(null)}>{again ? t('Пройти все плавання знову', 'Take the whole trial again') : t('Пробне плавання, три хвилини', 'Sea trial, three minutes')}</Act>}>
      <p className="lead">{t('Тут можна згадати одне або спробувати все руками. Плавання йде в навчальній воді, твоїх справ воно не торкається.', `Look up one thing or try everything by hand. The trial runs in training water and never touches your tasks.`)}</p>
      <ol className="topics">{CHAPTERS.map((c, i) => (
        <li key={c.id} data-been={been.includes(c.id) || undefined}>
          <div><h3>{c.name()}</h3><p>{c.about()}</p></div>
          <button type="button" className="x" aria-label={t(`Спробувати: ${c.name()}`, `Try it: ${c.name()}`)} onClick={() => app.learn(i)}>{t('Спробувати', 'Try it')}</button>
        </li>
      ))}</ol>
      <ul className="topics">{more().map(([name, text]) => <li key={name}><div><h3>{name}</h3><p>{text}</p></div></li>)}</ul>
      <section><h3>{t('Клавіатура', 'Keyboard')}</h3><dl className="keys">{keys().map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
    </Dialog>
  )
}
