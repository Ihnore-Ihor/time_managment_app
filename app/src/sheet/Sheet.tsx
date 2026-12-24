import { useState } from 'react'
import { DaySheet, fitLine, useDrag, useDropStrip } from '@app/cards'
import { liveCards, proposeDay, type Id, type World } from '@app/rules'
import { app, isToday, reviewWeek, useApp, type Snap } from '../data/screen.ts'
import { sheetOf, useSteady } from '../data/cards.ts'
import { dayHead, dayTitle, dur, onDay, where, whyOf } from '../text.ts'
import { cx } from '../ui/bits.tsx'
import { onAction } from '../ui/Wire.tsx'
import { sides } from '../yard/Yard.tsx'

const EveningArt = () => (
  <svg className="eve-art" viewBox="0 0 200 74" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="bevel"><path d="M4 60H60L66 56H128L134 60H196" /><path d="M72 56V32L92 18 112 32V56M66 35 92 15 118 35M100 24V13H106V28" /><path d="M84 56V42H96V56" /><path d="M150 60 145 52H178L172 60M160 52V24L174 46H160" /><path d="M8 67H40M52 67H96M112 67H140M152 67H190" /></g>
    <path className="win" d="M101 38H109V46H101Z" />
  </svg>
)

export const HEAD = 64
const homeLives = (w: World) => Object.values(w.goals).some(g => g.kind === 'base' && g.state === 'active')
export const tops = (ui: Snap['ui']) => ui.mode === 'phone' ? { yard: Math.round(Math.min(128, ui.h * 0.16)), water: 84 } : { yard: Math.round(ui.h * 0.27), water: 112 }

/** Скільки пікселів займає хвилина, щоб відміряний день улазив в екран разом із вечором. */
function scale(ui: Snap['ui'], min: number, taken: number, offer: number): { ppm: number; evening: number } {
  const evening = ui.mode === 'phone' ? 82 : 108, day = Math.max(60, min)
  const avail = (ui.mode === 'desk' ? ui.h - 40 : ui.h - tops(ui).yard - tops(ui).water) - HEAD - 14 - taken
  return { ppm: Math.max(offer / day, Math.min(2.6, Math.max(1.35, (avail - evening) / day))), evening }
}

export function Sheet({ inert }: { inert: boolean }) {
  const s = useApp(), { view, ui } = s, sheet = sheetOf(s), { day, cap, load, rows, pend, home } = sheet, today = isToday(s)
  const around = useDropStrip<HTMLElement>('day', 'plan', true), cards = useSteady(sheet.cards)
  const review = today && !s.demo ? reviewWeek(view) : null
  const picks = today && !rows.length && cap.kind === 'work' ? proposeDay(view) : []
  const full = Math.max(cap.min, cap.parts[0]!.min)
  const { ppm, evening } = scale(ui, full, s.demo || review ? 66 : 0, picks.length ? 116 + picks.length * 72 : 0)
  const over = load.loadMin - cap.min, free = cap.min - load.loadMin
  const words = pend ? `Не влазить ${dur(Math.max(5, over))}`
    : over > 5 ? `Понад метр на ${dur(over)}`
      : cap.kind !== 'work' && !rows.length ? 'Вихідний'
        : !rows.length ? `${ui.w < 360 ? 'Чисто' : 'Чистий аркуш'}, ${dur(cap.min)}`
          : free < 10 ? 'Аркуш повний' : `Вільно ${dur(free)}`
  // Побут має своє місце понад метром; на телефоні про нього досить сказати, коли робота вже не влазить.
  const homeWords = load.homeLeft >= 15 && cap.kind === 'work' && homeLives(view.world) && (ui.mode !== 'phone' || (free < 30 && !pend)) ? `, для дому ще ${dur(load.homeLeft)}` : ''
  // Нема з чого вибирати: тоді порожнє місце кличе записати першу думку.
  const bare = !rows.length && !liveCards(view).some(c => c.state === 'open')
  const running = cards.find(c => c.state === 'running')?.id

  return (
    <section ref={around} className="sheet" aria-label={today ? 'Сьогодні' : `Аркуш ${onDay(day, view.day)}`} inert={inert}>
      <div className="sheet-in">
        <header className="head">
          <h1><button type="button" className="date" aria-expanded={ui.bar?.k === 'days'} onClick={() => (ui.place !== 'day' ? app.go('day') : app.bar(ui.bar?.k === 'days' ? null : { k: 'days' }))}>{ui.mode === 'tablet' ? dayTitle(day) : dayHead(day, ui.mode === 'desk' ? sides(ui.w).dw : ui.w)}<Tick /></button></h1>
          <Left words={words} home={homeWords} over={over > 5 || !!pend} />
          <div className="head-act">
            {today ? <button type="button" className="low" onClick={() => app.tired()}>Мало сил</button> : <button type="button" className="low" onClick={() => app.set({ day: null, bar: null, sel: null })}>Сьогодні</button>}
            <button type="button" className="gear" aria-label="Налаштування" onClick={() => app.over({ k: 'settings' })}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.4" d="M3 7h10M19 7h2M3 17h2M11 17h10" /><path fill="currentColor" d="M16 3l4 4-4 4-4-4zM8 13l4 4-4 4-4-4z" /></svg></button>
          </div>
        </header>
        <div className="scroll">
          {s.demo && <div className="nudge"><p>Це приклад. Твої справи лежать окремо.</p><button type="button" onClick={() => app.demo(false)}>Вийти з прикладу</button></div>}
          {review && <div className="nudge"><p>Минулий тиждень готовий до огляду. Хвилин пʼять.</p><button type="button" onClick={() => app.over({ k: 'review' })}>Оглянути</button></div>}
          <DaySheet
            label={dayTitle(day)} cards={cards} limitMin={cap.min} debtMin={full - cap.min} homeMin={home} ppm={ppm} openId={ui.sel ?? pend?.id} quick={c => (c.id === pend?.id || day > view.day ? null : 'done')}
            onToggle={id => { if (id === pend?.id) return; if (id === running && today) app.set({ small: false, bar: null, sel: null }); else app.select(id) }} onAction={onAction}
            onFree={() => { if (!bare) app.bar({ k: 'suggest' }); else { if (ui.mode !== 'desk') app.go('sea'); app.ring({ t: 'focus-input' }) } }} freeText={bare ? 'Кинь у воду першу думку' : cap.kind !== 'work' ? 'Вихідний. Можна й порожньо' : rows.length ? 'Покласти ще щось' : 'Узяти щось із води'} free={picks.length > 0 && <Proposal />}
          >
            <div className="evening" style={{ minHeight: evening }}>
              <EveningArt />
              {today && <button type="button" className="enough" onClick={() => app.endDay()}>Досить на сьогодні</button>}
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
  return <p className={cx('left', bad && 's-over')}><button type="button" onClick={() => app.bar({ k: 'why' })} aria-label={`${now}. Чому стільки?`}>{now}{home && !fit && <small>{home}</small>}</button></p>
}
const Tick = () => <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.500 6 6.500 11 1.500" fill="none" stroke="currentColor" strokeWidth="2.200" /></svg>

/** Готовий день на вибір: зайве прибрати, решту взяти одним дотиком. */
function Proposal() {
  const { view } = useApp()
  const [off, setOff] = useState<ReadonlySet<Id>>(new Set())
  const picks = proposeDay(view, view.limits.proposeCards, [...off])
  if (!picks.length) return <button type="button" className="take-any" onClick={() => app.bar({ k: 'suggest' })}>Узяти щось із води</button>
  return (
    <div className="proposal">
      <p>Ось що сюди ляже. Зайве прибери.</p>
      <ul>{picks.map(p => {
        const c = view.world.cards[p.cardId]!
        return <li key={p.cardId}><button type="button" className="pick" onClick={() => app.acceptPicks([p])} aria-label={`Покласти лише «${c.title}»`}><b>{c.title}</b><small>{[p.portionMin !== null ? `шматок на ${dur(p.portionMin)}` : dur(p.costMin), whyOf(view.world, c, p.why) || where(view.world, c)].filter(Boolean).join(', ')}</small></button>
          <button type="button" className="x" aria-label={`Не «${c.title}»`} onClick={() => setOff(new Set([...off, p.cardId]))}>Не цю</button></li>
      })}</ul>
      <button type="button" className="enough take" onClick={() => app.acceptPicks(picks)}>{picks.length > 1 ? 'Покласти все це' : 'Покласти'}</button>
    </div>
  )
}

