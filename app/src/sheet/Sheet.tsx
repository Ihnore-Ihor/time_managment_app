import { useEffect, useState } from 'react'
import { DaySheet, fitLine, useDrag, useDropStrip, useStage, useTarget } from '@app/cards'
import { borrowDays, dayBroke, eveningOf, isGuess, leftOf, liveCards, nextUp, pressing, proposeDay, tillEvening, todayParts, upTos, type Card, type Day, type Id, type Pick, type World } from '@app/rules'
import { app, isToday, local, pileOf, reviewWeek, useApp, type Snap } from '../data/screen.ts'
import { sheetOf, useSteady } from '../data/cards.ts'
import { cap as big, dayHead, dayName, dayTitle, dueWord, dur, hhmm, onDay, plainDay, where, whyOf } from '../text.ts'
import { cx, newsWords } from '../ui/bits.tsx'
import { calm } from '../ui/motion.ts'
import { bedNow, StartNext, UpTo } from '../ui/Night.tsx'
import { pieceOf } from '../bar/Bar.tsx'
import { onAction } from '../ui/Wire.tsx'
import { sides } from '../yard/Yard.tsx'
import { isEn, t } from '@app/lang'

/** Стосик дощок біля дому: справи, що не належать жодній цілі, теж кудись складаються. */
const Pile = ({ n }: { n: number }) => {
  const rows = [4, 3, 2, 1], out: { x: number; y: number }[] = []
  rows.forEach((k, r) => { for (let i = 0; i < k; i++) out.push({ x: 6 + r * 6 + i * 12, y: 55 - r * 6 }) })
  return <g className="pile">{out.slice(0, n).map((p, i) => <rect key={i} x={p.x} y={p.y} width="11" height="5" className={i === Math.min(n, out.length) - 1 ? 'last' : undefined} />)}</g>
}
/** Дошка лягає на стосик, коли туди долетіла картка й коли його не затуляє смужка дій. */
function useLanded(n: number): number {
  const stage = useStage(), hidden = useApp().ui.bar !== null, [shown, set] = useState(n)
  useEffect(() => {
    if (calm() || n <= shown) { set(n); return }
    if (hidden) return
    const wait = setTimeout(() => set(n), stage.closing.size ? 900 : 240)
    return () => clearTimeout(wait)
  }, [n, hidden]) // eslint-disable-line
  return shown
}
const EveningArt = ({ pile }: { pile: number }) => (
  <svg className="eve-art" viewBox="0 0 200 74" aria-hidden="true">
    <Pile n={useLanded(pile)} />
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="bevel"><path d="M4 60H60L66 56H128L134 60H196" /><path d="M72 56V32L92 18 112 32V56M66 35 92 15 118 35M100 24V13H106V28" /><path d="M84 56V42H96V56" /><path className="moored" d="M150 60 145 52H178L172 60M160 52V24L174 46H160" /><path className="ripple" d="M8 67H40M112 67H140" /><path className="ripple late" d="M52 67H96M152 67H190" /><path className="wisp" d="M103 11 101 8 104 5 102 2" /></g>
    <path className="win" d="M101 38H109V46H101Z" />
  </svg>
)

export const HEAD = 64
const homeLives = (w: World) => Object.values(w.goals).some(g => g.kind === 'base' && g.state === 'active')
export const tops = (ui: Snap['ui']) => ui.mode === 'phone' ? { yard: Math.round(Math.min(128, ui.h * 0.16)), water: 84 + ui.sab } : { yard: Math.round(ui.h * 0.27), water: 112 + ui.sab }
/** Скільки аркуша визирає знизу, коли на екрані верф: лише заголовок, над смужкою «додому». */
export const PEEK = 62
export const peekOf = (ui: Snap['ui']) => PEEK + ui.sab

/** Скільки пікселів займає хвилина, щоб відміряний день улазив в екран разом із вечором. */
function scale(ui: Snap['ui'], min: number, taken: number, offer: number): { ppm: number; evening: number } {
  const evening = ui.mode === 'phone' ? 82 : 108, day = Math.max(60, min)
  const avail = (ui.mode === 'desk' ? ui.h - 40 : ui.h - tops(ui).yard - tops(ui).water) - HEAD - 14 - taken
  return { ppm: Math.max(offer / day, Math.min(2.6, Math.max(1.35, (avail - evening) / day))), evening }
}

/** Скільки літер дати стає поруч із кнопками: ширина рядка без них, поділена на середню літеру. */
function headRoom(ui: Snap['ui']): number {
  const desk = ui.mode === 'desk', w = desk ? sides(ui.w).dw - 24 : ui.w, tight = ui.w < 360 || ui.h <= 480
  return (w - (tight ? 231 : 243) - (isEn() ? 12 : 0)) / (desk && ui.w > 1256 && ui.h > 480 ? 14.1 : 10.9)
}

export function Sheet({ inert }: { inert: boolean }) {
  const s = useApp(), { view, ui } = s, sheet = sheetOf(s), { day, cap, load, rows, pend, home } = sheet, today = isToday(s)
  const around = useDropStrip<HTMLElement>('day', 'plan', true), cards = useSteady(sheet.cards)
  const review = today && !s.demo ? reviewWeek(view) : null
  const picks = today && !rows.length && cap.kind === 'work' ? proposeDay(view) : []
  // Вихідний лишається вихідним, але завтрашній строк він не ховає.
  const hot = !rows.length && cap.kind !== 'work' ? pressing(view, day) : []
  // Аркуш уже складено, а сьогоднішня частка довгої справи лишилась у воді: сказати один раз, без наполягань.
  const parts = today && rows.length > 0 && !ui.lesson && local.get('parts') !== day ? todayParts(view) : []
  // Час на цей день рахувала програма, а вечір уже ближче, ніж треба справам: зайве вертається у воду одним дотиком.
  const late = today && !pend && !ui.lesson && load.loadMin - cap.min > 5 && isGuess(view, day) && cap.parts.some(p => p.why === 'evening') && local.get('late') !== day && !bedNow(view) && dayBroke(view, Infinity).back.length > 0
  // Одне за раз: ніч важливіша за все, що ще можна зробити сьогодні.
  const mine = today && !pend && !ui.lesson, stretched = mine && nextUp(view) !== null, bed = mine && !stretched && bedNow(view) && local.get('bed') !== day
  const nudge = stretched ? <Stretched day={day} /> : bed ? <Bed day={day} /> : late ? <Late day={day} /> : parts.length > 0 ? <Parts picks={parts} day={day} /> : null
  const full = Math.max(cap.min, cap.parts[0]!.min)
  const { ppm, evening } = scale(ui, full, ((s.demo && !ui.lesson) || review ? 66 : 0) + (nudge ? 66 : 0), picks.length ? 116 + picks.length * 72 : hot.length ? 110 + Math.min(3, hot.length) * 72 : 0)
  const over = load.loadMin - cap.min, free = cap.min - load.loadMin
  // «Не влазить» каже про справи, що ще попереду. Коли їх немає, зайвим є вже зроблене.
  const out = Math.min(over, load.loadMin - load.workedMin)
  const words = pend || over > 5 && out >= 5 ? t(`Не влазить ${dur(Math.max(5, pend ? over : out))}`, `${dur(Math.max(5, pend ? over : out))} over`)
    : over > 5 ? t(`Зроблено понад метр: ${dur(over)}`, `Done past the ruler: ${dur(over)}`)
      : cap.kind === 'off' && view.away.has(day) && load.workedMin <= 0 ? t('День поза справами', 'A day away from tasks')
      : cap.kind !== 'work' && !rows.length ? t('Вихідний', 'Day off')
        : !rows.length ? `${ui.w < (cap.min % 60 ? 430 : 360) ? t('Чисто', 'Clean') : t('Чистий аркуш', 'Clean sheet')}, ${dur(cap.min)}`
          : free < 10 ? t('Аркуш повний', 'The sheet is full') : t(`Вільно ${dur(free)}`, `${dur(free)} free`)
  // Побут має своє місце понад метром; на телефоні про нього досить сказати, коли робота вже не влазить.
  const homeWords = load.homeLeft >= 15 && cap.kind === 'work' && homeLives(view.world) && (ui.mode !== 'phone' || (free < 30 && !pend)) ? t(`, для дому ще ${dur(load.homeLeft)}`, `, ${dur(load.homeLeft)} more for home`) : ''
  // Нема з чого вибирати: тоді порожнє місце кличе записати першу думку.
  const bare = !rows.length && !liveCards(view).some(c => c.state === 'open')
  const running = cards.find(c => c.state === 'running')?.id
  // Згорнутий аркуш є смужкою, як і верф: вона називає місце й лише розгортає його. Дні вибирають на самому аркуші.
  const shut = ui.place !== 'day', title = ui.mode === 'tablet' ? dayTitle(day) : dayHead(day, headRoom(ui))

  return (
    <section ref={around} className="sheet" aria-label={today ? t('Сьогодні', 'Today') : t(`Аркуш ${onDay(day, view.day)}`, `Sheet, ${plainDay(day, view.day)}`)} inert={inert}>
      <div className="sheet-in">
        <header className={shut ? 'head shut' : 'head'}>
          {shut ? <h1><button type="button" className="unfold" onClick={() => app.go('day')}><span>{t('Аркуш', 'Sheet')}</span><small className={over > 5 || pend ? 's-over' : undefined}>{ui.mode === 'phone' ? dayHead(day, 14) : dayTitle(day)}, {words[0]!.toLowerCase() + words.slice(1)}</small></button></h1>
            : <><h1><button type="button" className="date" aria-expanded={ui.bar?.k === 'days'} aria-label={t(`${title}. Вибрати інший день`, `${title}. Pick another day`)} onClick={() => app.bar(ui.bar?.k === 'days' ? null : { k: 'days' })}>{title}<Leaf /></button></h1>
              <Left words={words} home={homeWords} over={over > 5 || !!pend} /></>}
          <div className="head-act">
            {shut ? null : today ? <button type="button" className="low" onClick={() => app.tired()}>{t('Мало сил', 'Low energy')}</button> : <button type="button" className="low" onClick={() => app.set({ day: null, bar: null, sel: null })}>{t('Сьогодні', 'Today')}</button>}
            <button type="button" className="gear ask-q" aria-label={t('Як користуватись', 'How it works')} onClick={() => app.over({ k: 'help' })}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.6" d="M6.500 9V6.500L9 4H15L17.500 6.500V9.500L12 13V16" /><path fill="currentColor" d="M12 18l2 2-2 2-2-2z" /></svg></button>
            <button type="button" className="gear" data-news={(ui.news && !ui.lesson) || undefined} aria-label={ui.news && !ui.lesson ? `${t('Налаштування', 'Settings')}. ${newsWords()}` : t('Налаштування', 'Settings')} onClick={() => app.over({ k: 'settings' })}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.4" d="M3 7h10M19 7h2M3 17h2M11 17h10" /><path fill="currentColor" d="M16 3l4 4-4 4-4-4zM8 13l4 4-4 4-4-4z" /></svg></button>
          </div>
        </header>
        <div className="scroll">
          {s.demo && !ui.lesson && <div className="nudge"><p>{t('Це приклад. Твої справи лежать окремо.', 'This is an example. Your own tasks are kept apart.')}</p><button type="button" onClick={() => app.demo(false)}>{t('Вийти з прикладу', 'Leave the example')}</button></div>}
          {review && <div className="nudge"><p>{t('Минулий тиждень готовий до огляду. Хвилин пʼять.', 'Last week is ready to review. About five minutes.')}</p><button type="button" onClick={() => app.over({ k: 'review' })}>{t('Оглянути', 'Review')}</button></div>}
          {nudge}
          <DaySheet
            label={dayTitle(day)} cards={cards} limitMin={cap.min} debtMin={full - cap.min} homeMin={home} ppm={ppm} openId={ui.sel ?? pend?.id} quick={c => (c.id === pend?.id || day > view.day ? null : 'done')}
            onToggle={id => { if (id === pend?.id) return; if (id === running && today) app.set({ small: false, bar: null, sel: null }); else app.select(id) }} onAction={onAction}
            onFree={() => { if (!bare) app.bar({ k: 'suggest' }); else { if (ui.mode !== 'desk') app.go('sea'); app.ring({ t: 'focus-input' }) } }} freeText={bare ? t('Кинь у воду першу думку', 'Toss in your first thought') : cap.kind === 'off' && view.away.has(day) ? t('Поклади щось, лише як хочеться', 'Add something only if you feel like it') : cap.kind !== 'work' ? t('Вихідний. Можна й порожньо', 'Day off. Empty is fine') : rows.length ? t('Покласти ще щось', 'Add something else') : t('Узяти щось із води', 'Take something from the water')} free={picks.length > 0 ? <Proposal /> : hot.length > 0 && <RestDue cards={hot} day={day} capMin={cap.min} />}
          >
            <div className="evening" style={{ minHeight: evening }}>
              <span className="pile-aim" ref={useTarget<HTMLSpanElement>('pile')} aria-hidden="true" />
              <EveningArt key={day} pile={pileOf(view, day)} />
              {today && <div><button type="button" className="enough" onClick={() => app.endDay()}>{t('Досить на сьогодні', 'Enough for today')}</button>
                <button type="button" className="txt" onClick={() => app.over({ k: 'extra' })}>{t('Записати зроблене', 'Add what I did')}</button></div>}
            </div>
          </DaySheet>
        </div>
      </div>
    </section>
  )
}

/** Рядок під датою. Поки картку тримають, він каже, що лишиться, якщо її покласти. */
function Left({ words, home, over }: { words: string; home: string; over: boolean }) {
  const drag = useDrag(), fit = drag && drag.from !== 'day' ? drag.fit : null, bad = fit ? fit.verdict === 'over' || fit.verdict === 'refused' : over
  const now = fit ? fitLine(fit) : words
  return <p className={cx('left', bad && 's-over')}><button type="button" onClick={() => app.bar({ k: 'why' })} aria-label={t(`${now}. Чому стільки?`, `${now}. Why this much?`)}>{now}{home && !fit && <small>{home}</small>}</button></p>
}
/** Листок календаря: за датою стоїть вибір дня, і це має бути видно без здогадів. */
const Leaf = () => <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d="M2 4h14v12H2zM5.500 1v4M12.500 1v4" /><path fill="currentColor" d="M2 6h14v2H2zM9 10h4v4H9z" /></svg>

/** Напружена неділя: строк уже завтра, а день відпочинку. Програма каже це прямо й дає два виходи. */
function RestDue({ cards, day, capMin }: { cards: Card[]; day: Day; capMin: number }) {
  const { view } = useApp(), need = cards.reduce((sum, c) => sum + leftOf(view, c), 0), pay = need > capMin + 5 ? borrowDays(view, day) : []
  return (
    <div className="proposal">
      <p>{t('Вихідний, та є строк. Решта почекає.', `A day off, but there's a deadline. The rest can wait.`)}</p>
      <ul>{cards.slice(0, 3).map(c => <li key={c.id}><button type="button" className="pick" onClick={() => app.putOn(c.id, { day })}><b>{c.title}</b><small>{[dueWord(c.due!, view.day), dur(leftOf(view, c)), where(view.world, c)].filter(Boolean).join(', ')}</small></button></li>)}</ul>
      {pay.length > 0 && <button type="button" className="enough take" onClick={() => app.bar({ k: 'borrow', id: cards.length > 1 ? null : cards[0]!.id, day, at: null, payDays: pay, start: false })}>{t('Позичити день під це', 'Borrow a day for this')}</button>}
    </div>
  )
}

/** Сьогоднішні частки, що ще не лягли на вже складений аркуш. */
function Parts({ picks, day }: { picks: Pick[]; day: Day }) {
  const { view } = useApp(), names = picks.map(p => `${view.world.cards[p.cardId]!.title}, ${dur(p.costMin)}`)
  return <div className="nudge parts-now"><p>{t('На сьогодні є ще: ', 'Also for today: ')}{names.join('; ')}</p><div>
    <button type="button" onClick={() => (picks.length > 1 ? app.acceptPicks(picks) : app.putOn(picks[0]!.cardId, { day, sure: true }))}>{t('Покласти', 'Add it')}</button>
    <button type="button" onClick={() => { local.set('parts', day); app.set({}) }}>{t('Не сьогодні', 'Not today')}</button></div></div>
}

/** Половина дня пішла на інше: лишити те, що ще влізе. Або день кінчається зовсім не тоді, як думає програма. */
function Late({ day }: { day: Day }) {
  const { view } = useApp(), left = Math.round(tillEvening(view) / 30) * 30, till = hhmm(eveningOf(view)), [ask, setAsk] = useState(false)
  if (ask) return <div className="nudge parts-now"><p>{t('До котрої сьогодні?', 'Until what time tonight?')}</p><UpTo onPick={() => setAsk(false)} /></div>
  return <div className="nudge parts-now"><p>{left >= 30 ? t(`До ${till} лишилось близько ${dur(left)}, усе вже не влізе.`, `About ${dur(left)} left until ${till}, so not everything will fit.`) : t(`День для справ рахую до ${till}, тож усе не влізе.`, `I count the day for tasks until ${till}, so not everything will fit.`)}</p><div>
    {upTos(view).length > 0 && <button type="button" onClick={() => setAsk(true)}>{t('Ще не лягаю', `I'm staying up`)}</button>}
    <button type="button" onClick={() => app.broke(Infinity)}>{t('Лишити, що влізе', 'Keep what fits')}</button>
    <button type="button" onClick={() => { local.set('late', day); app.set({}) }}>{t('Не чіпати', 'Leave it all')}</button></div></div>
}

/** Уже світає, а людина не лягала: попередній день триває, доки вона не засне або сама не почне наступний. */
const Stretched = ({ day }: { day: Day }) => <div className="nudge"><p>{t(`${big(dayName(day))} триває, доки ти не ляжеш.`, `It stays ${dayName(day)} until you go to sleep.`)}</p><StartNext /></div>

/** «Лягати раніше»: сьогоднішня година настала. Кажемо один раз і без докору. */
function Bed({ day }: { day: Day }) {
  const { view } = useApp()
  return <div className="nudge parts-now"><p>{t(`Можна згортатись: сьогодні день до ${hhmm(eveningOf(view))}.`, `Time to wrap up: today runs until ${hhmm(eveningOf(view))}.`)}</p><div>
    <button type="button" onClick={() => app.endDay()}>{t('Досить на сьогодні', 'Enough for today')}</button>
    <button type="button" onClick={() => { local.set('bed', day); app.set({}) }}>{t('Ще трохи', 'A little longer')}</button></div></div>
}

/** Готовий день на вибір: зайве прибрати, решту взяти одним дотиком. */
function Proposal() {
  const { view } = useApp()
  const [off, setOff] = useState<ReadonlySet<Id>>(new Set())
  const picks = proposeDay(view, view.limits.proposeCards, [...off])
  if (!picks.length) return <button type="button" className="take-any" onClick={() => app.bar({ k: 'suggest' })}>{t('Узяти щось із води', 'Take something from the water')}</button>
  return (
    <div className="proposal">
      <p>{t('Ось що сюди ляже. Зайве прибери.', `Here's what fits. Drop what you don't want.`)}</p>
      <ul>{picks.map(p => {
        const c = view.world.cards[p.cardId]!
        return <li key={p.cardId}><button type="button" className="pick" onClick={() => app.acceptPicks([p])} aria-description={t('Покласти лише цю', 'Add only this one')}><b>{c.title}</b><small>{[pieceOf(c, p), whyOf(view.world, c, p.why) || where(view.world, c)].filter(Boolean).join(', ')}</small></button>
          <button type="button" className="x" aria-label={t(`Не цю: «${c.title}»`, `Not this: “${c.title}”`)} onClick={() => setOff(new Set([...off, p.cardId]))}>{t('Не цю', 'Not this')}</button></li>
      })}</ul>
      <button type="button" className="enough take" onClick={() => app.acceptPicks(picks)}>{picks.length > 1 ? t('Покласти все це', 'Add all of these') : t('Покласти', 'Add it')}</button>
    </div>
  )
}

