/** Сповіщення: чи вміє цей пристрій, що саме дзвонить, коли тиша. */
import { useState, useSyncExternalStore } from 'react'
import { lateHours, prefsNow, type NoticePrefs, type View } from '@app/rules'
import { app } from '../data/app.ts'
import { notifyState, sample, showNames, tryOne, turnOff, turnOn, wall, watchNotify, wish, type Wall, type Way } from '../data/notify.ts'
import { dur, hhmm } from '../text.ts'
import { Act, Choice, Part } from '../ui/bits.tsx'
import { words } from '../ui/server.ts'
import { t } from '@app/lang'

const walls = (): Record<Wall, string> => ({
  file: t('У цьому файлі сповіщень системи немає. Нагадування з годиною видно в самій програмі, поки її відкрито. Щоб подзвонив телефон, відкрий справу й натисни «Додати в календар».', `This file can't show system notifications. Timed reminders appear in the app itself while it's open. To have your phone ring, open a task and choose “Add to calendar”.`),
  home: t('На iPhone та iPad сповіщення приходять лише в програму з початкового екрана. Натисни «Поділитися», далі «На Початковий екран», відкрий її звідти й увімкни їх там.', 'On iPhone and iPad, notifications only reach the app on your Home Screen. Tap Share, then “Add to Home Screen”, open it from there and turn them on.'),
  denied: t('Цій програмі заборонено показувати сповіщення. Дозвіл повертають у налаштуваннях системи або браузера.', 'This app is blocked from showing notifications. You can allow them again in your system or browser settings.'),
  old: t('Цей браузер сповіщень не показує. Нагадування з годиною видно в самій програмі.', `This browser can't show notifications. Timed reminders appear in the app itself.`),
})
const desk = () => !/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.maxTouchPoints < 2
const ways = (): Record<Way, string> => ({
  off: t('На цьому пристрої вимкнено. Нагадування з годиною видно лише в програмі, поки її відкрито.', `Off on this device. Timed reminders only appear in the app while it's open.`),
  open: app.own.live?.sync?.account.info() ? t('Увімкнено, але сервер ще не знає цього пристрою. Поки що сповіщення приходять, коли програма відкрита у вікні позаду.', `On, but the server doesn't know this device yet. For now notifications arrive while the app is open in the background.`)
    : t('Увімкнено, поки програма відкрита у вікні позаду. Щоб сповіщення приходили й до закритої, увійди нижче, у «Пристрої».', `On while the app is open in the background. To get notifications when it's closed too, sign in below under “Devices”.`),
  push: desk() ? t('Увімкнено, навіть коли програму закрито. На компʼютері для цього має працювати браузер.', `On, even when the app is closed. On a computer the browser has to be running.`) : t('Увімкнено, навіть коли програму закрито.', 'On, even when the app is closed.'),
})

const Time = ({ label, value, onSet }: { label: string; value: number; onSet: (min: number) => void }) =>
  <label className="line-field"><span>{label}</span><input type="time" value={hhmm(value)} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); if (e.target.value) onSet(h! * 60 + m!) }} /></label>

export function Notices({ view, demo }: { view: View; demo: boolean }) {
  const p = prefsNow(view), own = view.world.me.notices, moved = lateHours(view) !== null && [own.quietFrom, own.quietTo, own.morningMin].some(x => x === undefined), set = (s: Partial<NoticePrefs>) => app.act([{ table: 'me', id: 'me', set: { notices: { ...view.world.me.notices, ...s } } }])
  const tick = (k: 'event' | 'morning' | 'due' | 'hazy' | 'limit' | 'timer', label: string, hint?: string) => <label className="tick"><input type="checkbox" checked={p[k]} onChange={e => set({ [k]: e.target.checked })} /><span>{label}{hint && <small>{hint}</small>}</span></label>
  return (
    <Part id="notices" title={t('Сповіщення', 'Notifications')}>
      {!demo && <Here />}
      <div className="ticks">
        {tick('event', t('Перед подією', 'Before an event'))}
        {p.event && <Choice<number> label={t('За скільки до події', 'How long before the event')} hideLabel value={p.leadMin} options={[5, 10, 15, 30, 60].map(m => [m, t(`За ${dur(m)}`, `${dur(m)} before`)] as const)} onPick={leadMin => set({ leadMin })} />}
        {tick('morning', t('Зранку, що станеться сьогодні', `In the morning, what's happening today`), t('події й справи, що повернулись із чекання', 'events and tasks back from waiting'))}
        {tick('due', t('Строки', 'Deadlines'), t('напередодні й тоді, коли за велику справу час братися', `the day before, and when it's time to start on a big task`))}
        {tick('hazy', t('Справи без дня', 'Tasks with no day'), t('коли стало відомо те, на що вони чекали, і ще одна на початку тижня. «Колись» мовчить завжди', `when what they were waiting for becomes known, plus one at the start of the week. “Someday” always stays silent`))}
        {(p.morning || p.due || p.hazy) && <><Time label={t('О котрій зранку', 'What time in the morning')} value={p.morningMin} onSet={morningMin => set({ morningMin })} />
          <p className="hint">{t('Одне сповіщення на все й лише тоді, коли є що сказати. Якщо програму вже відкрито сьогодні, скаже тільки про завтрашній строк.', `One notification for everything, and only when there's something to say. If you've already opened the app today, it will only mention what's due tomorrow.`)}</p></>}
        {tick('limit', t('Метр скінчився або таймер забуто', 'The ruler has run out or the timer was forgotten'))}
        {tick('timer', t('Міра справи вийшла, час на перерву', `A task's measure has run out, time for a break`))}
      </div>
      <Choice<number> label={t('Скільки разів на день програма може озватися сама', 'How many times a day the app may speak up')} value={p.perDay} options={[[1, '1'], [2, '2'], [3, '3']]} onPick={perDay => set({ perDay })} />
      <div className="when">
        <Time label={t('Тиша з', 'Quiet from')} value={p.quietFrom} onSet={quietFrom => set({ quietFrom })} />
        <Time label={t('до', 'to')} value={p.quietTo} onSet={quietTo => set({ quietTo })} />
      </div>
      {moved && <p className="hint">{t('Тишу й ранок зсунуто, бо день у тебе кінчається за північ. Вибереш свої години, і вони стоятимуть на місці.', 'Quiet hours and the morning are shifted because your day ends past midnight. Pick your own hours, and they will stay put.')}</p>}
      <p className="hint">{t('Події й нагадування, які ставиш саме ти, дзвонять завжди, навіть у тиші. Прострочене й незроблене не дзвонить ніколи.', 'Events and reminders you set yourself always ring, even in quiet hours. Overdue and unfinished tasks never do.')}</p>
    </Part>
  )
}

/** Цей пристрій: дозвіл, пробне сповіщення, назви на замкненому екрані. */
function Here() {
  const state = useSyncExternalStore(watchNotify, notifyState), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [names, setNames] = useState(wish().names)
  const block = wall(), on = state.way !== 'off'
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await f() } catch (e) { setErr(words(e)) } finally { setBusy(false) } }
  const look = sample(names)
  return <>
    <p role="status">{block ? walls()[block] : ways()[state.way]}</p>
    {!block && <>
      <div className="bubble" aria-hidden="true"><b>{look.title}</b><span>{look.body}</span></div>
      <label className="tick"><input type="checkbox" checked={names} onChange={e => { setNames(e.target.checked); void showNames(e.target.checked) }} /><span>{t('Показувати назви справ', 'Show task names')}<small>{t('на замкненому екрані їх бачить кожен, хто поруч', 'anyone nearby can see them on a locked screen')}</small></span></label>
      {err && <p className="trouble" role="alert">{err}</p>}
      <div className="acts">
        {on ? <><Act disabled={busy} onClick={() => void run(tryOne)}>{t('Надіслати пробне', 'Send a test')}</Act><Act disabled={busy} onClick={() => void run(turnOff)}>{t('Вимкнути тут', 'Turn off here')}</Act></>
          : <Act main disabled={busy} onClick={() => void run(turnOn)}>{busy ? t('Хвилинку', 'One moment') : t('Увімкнути на цьому пристрої', 'Turn on for this device')}</Act>}
        {state.way === 'open' && state.trouble && <Act disabled={busy} onClick={() => void run(turnOn)}>{t('Спробувати ще', 'Try again')}</Act>}
      </div>
    </>}
  </>
}
