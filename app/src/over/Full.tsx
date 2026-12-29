/** Екрани на весь зріст: одна справа, мало сил, вечір, кістка в горлі, спуск, повернення. Тло дає верф. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addDays, capacityOf, dayRec, dropDates, endOf, eventDay, forecastOf, goalState, isAhead, isEventOn, isOpen, kindOf, liveCards, nextUp, payDayOf, scoreOf, spentOn, timer, welcome, cleanStart,
  placementId, type Card, type Id,
} from '@app/rules'
import { aboardIn, app, local, useApp, type Over } from '../data/app.ts'
import { after, cap, dayName, dur, hhmm, nextDays, nextOn, onDay, plainDay, plural, where } from '../text.ts'
import { Act, Slip } from '../ui/bits.tsx'
import { anim, calm, clamp } from '../ui/motion.ts'
import { StartNext } from '../ui/Night.tsx'
import { t } from '@app/lang'
import { noticeText } from '@app/lang/notice'

/** Фокус переходить на перший зміст екрана, щоб клавіатура й читач одразу були на місці. */
function useArrive(delay = 0) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    void anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: delay ? 500 : 220, delay, fill: 'backwards' })
    ;(el?.querySelector<HTMLElement>('[data-first]') ?? el)?.focus({ preventScroll: true })
  }, [delay])
  return ref
}
const Screen = ({ name, cls, children, delay }: { name: string; cls: string; children: ReactNode; delay?: number }) =>
  <div ref={useArrive(delay)} className={cls} role="dialog" aria-modal={!useApp().ui.lesson} aria-label={name} tabIndex={-1}>{children}</div>

/* ---------- одна справа ---------- */

export function Focus() {
  const { view, ui } = useApp(), run = timer(view), notice = ui.bar?.k === 'notice' ? ui.bar : null
  const card = run && view.world.cards[run.session.cardId]
  if (!run || !card) return null
  // Коли на день узято лише шматок, міряємо його, а не всю справу: інакше тиждень роботи дивився б на людину щохвилини.
  const bite = app.isPart(card.id) ? view.world.placements[placementId(card.id, run.session.day)]!.portionMin! : null, did = bite === null ? run.totalMin : Math.floor(spentOn(view, card.id, run.session.day))
  const total = did + Math.max(0, run.leftMin), part = clamp(did / Math.max(5, total)), f = bite ?? forecastOf(view, card).min
  const signal = run.signal === 'soft' ? t('Пʼятдесят хвилин поспіль. Добра мить встати.', 'Fifty minutes straight. A good moment to stand up.') : run.signal === 'hard' ? t('Півтори години без перерви. Очі й спина просять паузи.', 'An hour and a half without a break. Your eyes and back want a pause.')
    : run.signal === 'box' ? (bite !== null ? t('Сьогоднішній шматок готовий. Досить чи ще трохи?', `Today's piece is done. Enough, or a bit more?`) : card.timebox ? t('Відведений час вийшов.', 'The set time is up.') : card.at ? t('Міра вийшла. Закрити чи ще трохи?', 'The measure has run out. Finish or a little longer?') : t('Відміряний час вийшов. Ще не все? Натисни «Не за планом», і решті знайдеться місце.', `The measured time is up. Not done yet? Press “Not as planned” and the rest will find its place.`)) : run.signal === 'shut' ? t('Метр на сьогодні скінчився. Далі вже вечір.', `Today's ruler has run out. From here on it's evening.`) : ''
  const wip = ui.wip ? view.world.cards[ui.wip] : null
  return (
    <Screen name={t(`Зараз: ${card.title}`, `Now: ${card.title}`)} cls="focus">
      <div className="big">
        <div className="grow" aria-hidden="true" style={{ clipPath: `inset(0 ${100 - part * 100}% 0 0)` }} />
        <div className="big-in">
          <p className="fw">{where(view.world, card) || t('Вільна справа', 'Loose task')}</p>
          <h2>{card.title}</h2>
          {card.firstStep && <p className="step">{card.firstStep}</p>}
          {card.checks.length > 0 && <ul className="checks">{card.checks.map(c => <li key={c.id}><label><input type="checkbox" checked={c.done} onChange={e => app.edit(card.id, { checks: card.checks.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span>{c.title}</span></label></li>)}</ul>}
          <p className="clock" role="timer">{run.min < 1 ? t('Щойно почато', 'Just started') : t(`Іде ${dur(run.min)}`, `${dur(run.min)} in`)}</p>
          <p className="usual">{bite !== null ? t(`На сьогодні ${dur(f)}`, `${dur(f)} for today`) : card.timebox ? t(`Рівно ${dur(f)}`, `Exactly ${dur(f)}`) : t(`Міра ${dur(f)}`, `Measured ${dur(f)}`)}{run.totalMin > run.min + 1 ? t(`, разом уже ${dur(run.totalMin)}`, `, ${dur(run.totalMin)} in total`) : ''}</p>
        </div>
      </div>
      {notice && <Ring id={notice.id} kind={notice.kind} />}
      {signal && <p className="signal" role="status">{signal}</p>}
      {wip && !signal && !notice && <p className="signal">{t(`Уже почато ще «${wip.title}». Може, спершу закрити її?`, `“${wip.title}” is under way too. Maybe finish that one first?`)}</p>}
      <div className="acts">
        {bite !== null ? <Act main onClick={() => app.enough(card.id)}><span data-first>{t('Решту потім', 'The rest later')}</span></Act> : <Act main onClick={() => app.finishCard(card.id)}><span data-first>{t('Зроблено', 'Done')}</span></Act>}
        <Act onClick={() => app.stopTimer()}>{t('Пауза', 'Pause')}</Act>
        {bite !== null ? <Act onClick={() => app.finishCard(card.id)}>{t('Уже все', `It's all done`)}</Act> : !card.at && <Act note={t('є нові кроки, не встигаю', 'new steps, not enough time')} onClick={() => app.notWhole(card.id)}>{t('Не за планом', 'Not as planned')}</Act>}
        <Act onClick={() => app.set({ small: true })}>{t('До аркуша', 'To the sheet')}</Act>
      </div>
      {bite !== null && !isOpen(card) && <button type="button" className="txt alone" onClick={() => app.notWhole(card.id)}>{t('Не за планом', 'Not as planned')}</button>}
      {!card.at && bite === null && <button type="button" className="txt alone" onClick={() => { app.set({ small: true }); app.bar({ k: 'when', id: card.id, ask: 'wait' }) }}>{t('Далі йде саме, поклич мене', 'It runs by itself now, call me')}</button>}
    </Screen>
  )
}

/** Нагадування посеред роботи: таймер іде далі, людина вирішує сама. */
function Ring({ id, kind }: { id: Id; kind: 'event' | 'bell' }) {
  const { view } = useApp(), text = view.world.cards[id] && noticeText(view, { kind, cardId: id, items: [], signal: null })
  if (!text) return null
  return <div className="signal ring" role="alert"><p><b>{text.title}.</b> {text.body}.</p><div className="acts"><Act onClick={() => app.answerBell(id, 'ok')}>{t('Зрозуміло', 'Got it')}</Act><Act onClick={() => app.answerBell(id, 10)}>{t('За 10 хв', 'In 10 min')}</Act></div></div>
}

/* ---------- мало сил ---------- */

export function Low({ over }: { over: Extract<Over, { k: 'low' }> }) {
  const { view } = useApp(), card = over.pick ? view.world.cards[over.pick.cardId] : null
  return (
    <Screen name={t('Мало сил', 'Low energy')} cls="low-box">
      <h2 data-first tabIndex={-1}>{t('Мало сил', 'Low energy')}</h2>
      <p>{card ? t('Одна легка справа або нічого. Обидві відповіді добрі.', 'One easy task or nothing at all. Both answers are fine.') : t('Легкого зараз нічого немає. Цього досить.', `Nothing easy around right now. That's enough.`)}</p>
      <div className="two">
        {card && over.pick && <button type="button" className="one" onClick={() => { if (over.pick!.portionMin !== null) app.acceptPicks([over.pick!]); app.startCard(card.id) }}><b>{card.title}</b><small>{over.pick.portionMin ? t(`лише ${dur(over.pick.portionMin)}`, `only ${dur(over.pick.portionMin)}`) : dur(over.pick.costMin)}</small></button>}
        <button type="button" className="none" onClick={() => app.endDay()}><b>{t('Досить на сьогодні', 'Enough for today')}</b><small>{t('решта почекає у воді', 'the rest will wait in the water')}</small></button>
      </div>
      <button type="button" className="txt" onClick={() => app.over(null)}>{t('Лишити аркуш легким', 'Keep the sheet light')}</button>
      <button type="button" className="txt" onClick={() => app.strong()}>{t('Сили повернулись', `Energy's back`)}</button>
    </Screen>
  )
}

/* ---------- вечір ---------- */

export function Evening() {
  const { view } = useApp(), rec = dayRec(view.world, view.day), end = endOf(view, view.day), over = end.overMin, tomorrow = addDays(view.day, 1), rest = kindOf(view, tomorrow) !== 'work'
  // Перебір повертає перший робочий день: у пʼятницю це понеділок. Борг правила рахують від повного метра, тож у втомі він коротшим не стає.
  const pay = payDayOf(view, view.day) ?? tomorrow, back = nextOn(pay, view), tom = cap(nextOn(tomorrow, view)), itself = tom.replace(/^On /, '')
  const less = capacityOf(view, pay).parts.reduce((sum, p) => (p.why === 'yesterday' || p.why === 'fire' ? sum - p.min : sum), 0)
  // У пʼятницю ввечері наступним є понеділок: на вихідний програма нічого не планує.
  const next = nextDays(tomorrow, 7).find(d => kindOf(view, d) === 'work') ?? tomorrow
  const planned = (view.byDay.get(next) ?? []).filter(p => p.offAt === null).map(p => view.world.cards[p.cardId]!)
  const [step, setStep] = useState(''), [said, setSaid] = useState(false), [pick, setPick] = useState<Id | null>(null)
  // Найімовірніше завтрашнє перше: те, що почато сьогодні, або що проситься найбільше.
  const list = liveCards(view).filter(c => c.state === 'open' && !isAhead(view.world, c, next)).map(c => ({ c, s: scoreOf(view, c, next).score + (spentOn(view, c.id, view.day) > 0 ? 200 : 0) + (planned.includes(c) ? 100 : 0) })).sort((a, b) => b.s - a.s).slice(0, 3).map(x => x.c)
  const first = view.world.cards[pick ?? ''] ?? list[0]
  // Те, що завтра станеться саме: знати про це ввечері спокійніше, ніж згадати вночі.
  const events = Object.values(view.world.cards).filter(c => (c.state === 'open' || c.state === 'sleeping') && isEventOn(view.world, c, tomorrow)).sort((a, b) => a.at!.min - b.at!.min)
  const done = end.doneIds.map(id => view.world.cards[id]!)
  return (
    <Screen name={t('Вечір', 'Evening')} cls="eve" delay={calm() || rec.closedAt === null || view.now.at - rec.closedAt > 5000 ? 0 : 700}>
      <h2 data-first tabIndex={-1}>{t('На сьогодні все', `That's all for today`)}</h2>
      {done.length ? <ul>{done.map(c => <li key={c.id}>{c.title}{c.state !== 'done' && <small>, {dur(spentOn(view, c.id, view.day))}</small>}</li>)}</ul> : <p>{t('День без дощок теж день.', 'A day without planks is still a day.')}</p>}
      <Slip inside />
      <p>{over > 10 ? less > 0 ? t(`Понад метр вийшло ${dur(over)}, тож ${back} він коротший.`, `You went ${dur(over)} past the ruler, so it's shorter ${back}.`) : rest ? t(`Понад метр вийшло ${dur(over)}. ${tom} вихідний.`, `You went ${dur(over)} past the ruler. ${itself} is a day off.`) : t(`Понад метр вийшло ${dur(over)}. Решта знов у воді.`, `You went ${dur(over)} past the ruler. The rest is back in the water.`)
        : less > 0 ? t(`Решта знов у воді. ${cap(back)} метр коротший на ${dur(less)}.`, `The rest is back in the water. The ruler is ${dur(less)} shorter ${back}.`) : rest ? t(`Решта знов у воді. ${tom} вихідний.`, `The rest is back in the water. ${itself} is a day off.`) : t(`Решта знов у воді. ${tom} буде чистий аркуш.`, `The rest is back in the water. ${itself} starts with a clean sheet.`)}</p>
      {events.length > 0 && <p className="fw">{tom}: {events.map(c => (c.at!.noHour || eventDay(view.world, c.at!) !== tomorrow ? c.title : `${hhmm(c.at!.min)} ${c.title}`)).join(', ')}.</p>}
      {first && !said && (
        <form className="morrow" onSubmit={e => { e.preventDefault(); app.tomorrowFirst(first.id, step.trim(), next); setSaid(true) }}>
          <p>{t(`${cap(nextOn(next, view))} почну з:`, `${cap(nextOn(next, view))} I'll start with:`)}</p>
          <div className="chips">{list.map(c => <button key={c.id} type="button" className="chip" aria-pressed={c.id === first.id} onClick={() => setPick(c.id)}>{c.title}</button>)}</div>
          <div className="line"><input type="text" value={step} onChange={e => setStep(e.target.value)} placeholder={first.firstStep || t('Перший рух, якщо хочеш', 'First move, if you like')} aria-label={t('Перший рух', 'First move')} enterKeyHint="done" /><Act type="submit">{t('Записати', 'Save')}</Act></div>
        </form>
      )}
      {said && first && <p className="fw">{t(`${cap(nextOn(next, view))}: ${after(first.title)}. Тепер можна про це не думати.`, `${cap(nextOn(next, view))}: ${after(first.title)}. You can stop thinking about it now.`)}</p>}
      {nextUp(view) && <div className="nudge"><p>{t(`${cap(dayName(view.day))} триває, доки ти не поспиш.`, `It stays ${dayName(view.day)} until you've slept.`)}</p><StartNext /></div>}
      <button type="button" className="txt" onClick={() => app.over({ k: 'extra' })}>{t('Записати зроблене', 'Add what I did')}</button>
      <button type="button" className="txt" onClick={() => app.reopenDay()}>{t('Розгорнути аркуш знову', 'Unroll the sheet again')}</button>
      <button type="button" className="txt" onClick={() => app.over({ k: 'settings' })}>{t('Налаштування', 'Settings')}</button>
    </Screen>
  )
}

/* ---------- кістка в горлі ---------- */

export function Stuck({ id }: { id: Id }) {
  const { view } = useApp(), card = view.world.cards[id]
  if (!card) return null
  return (
    <Screen name={t('Кістка в горлі', 'A bone in the throat')} cls="stuck">
      <header><h2 data-first tabIndex={-1}>{t('Кістка в горлі', 'A bone in the throat')}</h2><p>{t(`«${card.title}» поверталась тричі. Що тримає?`, `“${card.title}” came back three times. What's holding it?`)}</p></header>
      <div className="acts"><Act onClick={() => app.notStuck(id)}>{t('Не зараз', 'Not now')}</Act></div>
    </Screen>
  )
}

/* ---------- спуск на воду ---------- */

export function Launch({ id }: { id: Id }) {
  const { view } = useApp(), goal = view.world.goals[id], [ready, setReady] = useState(calm())
  useEffect(() => { if (ready) return; const wait = setTimeout(() => setReady(true), 3600); return () => clearTimeout(wait) }, [ready])
  if (!goal) return null
  if (!ready) return <button type="button" className="skip" aria-label={t('Пропустити', 'Skip')} onClick={() => setReady(true)} />
  const st = goalState(view, id), { ahead } = aboardIn(view, id)
  return (
    <Screen name={t(`Ціль «${goal.title}» завершено`, `Goal “${goal.title}” is complete`)} cls="launch">
      <h2 data-first tabIndex={-1}>{t(`«${goal.title}» на воді`, `“${goal.title}” is afloat`)}</h2>
      <p>{goal.doneWhen ? `${goal.doneWhen[0]!.toUpperCase()}${goal.doneWhen.slice(1)}.` : t('Ціль завершено.', 'Goal complete.')}{st ? ` ${st.done} ${plural(st.done, ['дошка', 'дошки', 'дощок'], ['plank', 'planks'])}, ${dur(st.spentMin)}.` : ''}</p>
      {ahead.length > 0 && <p>{t('Попереду ще', 'Still ahead')}: {ahead.map(x => `${x.name}, ${x.when}`).join('; ')}. {t('Нагадаю.', `I'll remind you.`)}</p>}
      <div className="acts"><Act main onClick={() => { app.over(null); app.set({ place: app.ui.mode === 'desk' ? 'day' : 'yard', boat: 'harbour' }) }}>{t('У Гавань', 'To the Harbor')}</Act><Act onClick={() => app.unlaunch(id)}>{t('Ще не завершено', 'Not finished yet')}</Act></div>
    </Screen>
  )
}

/* ---------- повернення після паузи ---------- */

export function Welcome() {
  const { view } = useApp(), [frozen] = useState(() => welcome(view)), [dates, setDates] = useState(false)
  const close = () => { local.set(`welcome:${view.day}`, '1'); app.over(null) }
  const cards = (ids: Id[]) => ids.flatMap(id => view.world.cards[id] ?? [])
  const passed = cards(frozen?.passed ?? []).filter((c: Card) => c.due), first = frozen?.three[0], card = first && view.world.cards[first.cardId]
  return (
    <Screen name={t('Повернення', 'Welcome back')} cls="eve">
      <h2 data-first tabIndex={-1}>{t('Аркуш чистий', 'The sheet is clean')}</h2>
      <p>{t('Нічого не загубилось, усе чекає у воді. Почати можна з одного.', `Nothing got lost, it's all waiting in the water. You can start with just one.`)}</p>
      {card && first && <button type="button" className="one-card" onClick={() => { app.acceptPicks([first]); close() }}><b>{card.title}</b><small>{first.portionMin ? t(`шматок на ${dur(first.portionMin)}`, `a ${dur(first.portionMin)} piece`) : dur(first.costMin)}</small></button>}
      {passed.length > 0 && !dates && <div className="morrow"><p>{passed.length === 1 ? t(`Строк «${passed[0]!.title}» за цей час минув.`, `“${passed[0]!.title}” came due while you were away.`) : t('Деякі строки за цей час минули.', 'Some deadlines passed while you were away.')}</p>
        <div className="chips"><button type="button" className="chip" onClick={() => { app.act(dropDates(view, passed.map(c => c.id)), t('Дати знято', 'Dates cleared')); setDates(true) }}>{t('Зняти дати', 'Clear the dates')}</button><button type="button" className="chip" onClick={() => setDates(true)}>{t('Лишити', 'Keep')}</button></div></div>}
      <div className="acts"><Act onClick={close}>{card ? t('Подивлюсь аркуш', `I'll look at the sheet`) : t('До аркуша', 'To the sheet')}</Act><Act onClick={() => { app.act(cleanStart(view), t('Вода чиста, старе спить', 'The water is clear, old tasks are asleep')); close() }} note={t('старе засне, строки лишаться', 'old tasks go to sleep, deadlines stay')}>{t('Почати з чистої води', 'Start with clear water')}</Act></div>
    </Screen>
  )
}
