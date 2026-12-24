import { useLayoutEffect, useRef, useState } from 'react'
import { capacityOf, dayState, loadOf, proposeDay, running, timer, type Id, type World } from '@app/rules'
import { app, isToday, reviewWeek, rowsOf, shownDay, useApp, type Snap } from '../data/screen.ts'
import { atFor, layoutDay } from '../data/sheet.ts'
import { dayTitle, dur, onDay, where, whyOf } from '../text.ts'
import { cx } from '../ui/bits.tsx'
import { DayCard } from './DayCard.tsx'

const EveningArt = () => (
  <svg className="eve-art" viewBox="0 0 200 74" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="bevel"><path d="M4 60H60L66 56H128L134 60H196" /><path d="M72 56V32L92 18 112 32V56M66 35 92 15 118 35M100 24V13H106V28" /><path d="M84 56V42H96V56" /><path d="M150 60 145 52H178L172 60M160 52V24L174 46H160" /><path d="M8 67H40M52 67H96M112 67H140M152 67H190" /></g>
    <path className="win" d="M101 38H109V46H101Z" />
  </svg>
)

export const HEAD = 64
const homeLives = (w: World) => Object.values(w.goals).some(g => g.kind === 'base' && g.state === 'active')

/** Скільки пікселів займає хвилина, щоб відміряний день улазив в екран разом із вечором. */
function scale(s: Snap, cap: number, taken: number): { ppm: number; evening: number } {
  const { ui } = s, phone = ui.mode === 'phone', evening = phone ? 82 : 108
  const avail = (ui.mode === 'desk' ? ui.h - 40 : ui.h - tops(ui).yard - tops(ui).water) - HEAD - 14 - taken
  return { ppm: Math.min(2.6, Math.max(1.35, (avail - evening) / Math.max(60, cap))), evening }
}
export const tops = (ui: Snap['ui']) => ui.mode === 'phone' ? { yard: Math.round(Math.min(128, ui.h * 0.16)), water: 84 } : { yard: Math.round(ui.h * 0.27), water: 112 }

export function Sheet({ inert }: { inert: boolean }) {
  const s = useApp(), { view, ui } = s, day = shownDay(s), today = isToday(s)
  const scroll = useRef<HTMLDivElement>(null)
  const state = dayState(view, day), cap = capacityOf(view, day)
  const pend = ui.bar?.k === 'over' && ui.bar.open && ui.bar.day === day ? ui.bar : null
  const card = pend && view.world.cards[pend.id]
  // Те, що не влізло, видно під рискою, доки людина вибирає.
  const load = card ? loadOf(view, day, { card, portionMin: null }) : state
  const own = rowsOf(view, state)
  const rows = card ? rowsOf(view, { day, cards: load.cards }, { id: card.id, at: pend.at !== null ? atFor(own, card.id, pend.at, view.now.at) : Infinity }) : own
  const review = today && !s.demo ? reviewWeek(view) : null
  const { ppm, evening } = scale(s, Math.max(cap.min, cap.parts[0]!.min), s.demo || review ? 66 : 0)
  const home = Math.max(0, cap.homeMin - load.homeLeft)
  const layout = layoutDay(rows, { cap: cap.min, full: cap.parts[0]!.min, ppm, min: 46, evening, home })
  const live = running(view.world), t = live ? timer(view) : null
  const over = load.loadMin - cap.min, free = cap.min - load.loadMin
  const picks = today && !rows.length && cap.kind === 'work' ? proposeDay(view) : []
  const words = card ? `Не влазить ${dur(Math.max(5, over))}`
    : over > 5 ? `Понад метр на ${dur(over)}`
      : cap.kind !== 'work' && !rows.length ? 'Вихідний'
        : !rows.length ? `Чистий аркуш, ${dur(cap.min)}`
          : free < 10 ? 'Аркуш повний' : `Вільно ${dur(free)}`

  // Побут має своє місце понад метром; на телефоні про нього досить сказати, коли робота вже не влазить.
  const homeWords = load.homeLeft >= 15 && cap.kind === 'work' && homeLives(view.world) && (ui.mode !== 'phone' || (free < 30 && !card)) ? `, для дому ще ${dur(load.homeLeft)}` : ''

  // Смужка дій не має ховати справу, про яку мова.
  const focusId = ui.bar && 'id' in ui.bar ? ui.bar.id : null
  useLayoutEffect(() => {
    const box = scroll.current
    if (!box || !focusId) return
    const id = requestAnimationFrame(() => {
      const el = box.querySelector<HTMLElement>(`.card[data-id="${CSS.escape(focusId)}"]`), bar = document.querySelector<HTMLElement>('.bar')
      if (!el || !bar) return
      const r = el.getBoundingClientRect(), b = bar.getBoundingClientRect(), view = box.getBoundingClientRect()
      const bottom = Math.min(view.bottom, ui.h - b.height)
      if (r.bottom > bottom - 10) box.scrollTop += Math.min(r.bottom - bottom + 14, r.top - view.top - 6)
      else if (r.top < view.top) box.scrollTop -= view.top - r.top + 8
    })
    return () => cancelAnimationFrame(id)
  }, [focusId, ui.bar?.k, ui.h])
  const [barH, setBarH] = useState(0)
  useLayoutEffect(() => {
    const bar = document.querySelector<HTMLElement>('.bar')
    if (!bar) return
    const f = () => setBarH(ui.bar ? bar.offsetHeight : 0)
    f()
    const r = new ResizeObserver(f); r.observe(bar)
    return () => r.disconnect()
  }, [ui.bar])
  const pad = ui.bar ? Math.max(0, barH - (ui.mode === 'desk' ? 0 : tops(ui).water)) + 16 : 10, under = ui.mode === 'desk' ? 0 : 22

  return (
    <section className="sheet" aria-label={today ? 'Сьогодні' : `Аркуш ${onDay(day, view.day)}`} inert={inert}>
      <div className="sheet-in">
        <header className="head">
          <h1><button type="button" className="date" aria-expanded={ui.bar?.k === 'days'} onClick={() => (ui.place !== 'day' ? app.go('day') : app.bar(ui.bar?.k === 'days' ? null : { k: 'days' }))}>{dayTitle(day)}<Tick /></button></h1>
          <p className={cx('left', (over > 5 || !!card) && 's-over')}><button type="button" onClick={() => app.bar({ k: 'why' })} aria-label={`${words}. Чому стільки?`}>{words}{homeWords && <small>{homeWords}</small>}</button></p>
          <div className="head-act">
            {today ? <button type="button" className="low" onClick={() => app.tired()}>Мало сил</button> : <button type="button" className="low" onClick={() => app.set({ day: null, bar: null, sel: null })}>Сьогодні</button>}
            <button type="button" className="gear" aria-label="Налаштування" onClick={() => app.over({ k: 'settings' })}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.4" d="M3 7h10M19 7h2M3 17h2M11 17h10" /><path fill="currentColor" d="M16 3l4 4-4 4-4-4zM8 13l4 4-4 4-4-4z" /></svg></button>
          </div>
        </header>
        <div className="scroll" ref={scroll} style={{ paddingBottom: pad + under }}>
          {s.demo && <div className="nudge"><p>Це приклад. Твої справи лежать окремо.</p><button type="button" onClick={() => app.demo(false)}>Вийти з прикладу</button></div>}
          {review && <div className="nudge"><p>Минулий тиждень готовий до огляду. Хвилин пʼять.</p><button type="button" onClick={() => app.over({ k: 'review' })}>Оглянути</button></div>}
          <div className="plan" style={{ height: layout.height, '--row': `${Math.round(60 * ppm)}px` }}>
            <div className="rule" aria-hidden="true">{layout.links.map(l => <span key={l.n} className={cx('link', l.folded && 'folded', l.home && 'home', l.h < 34 && 'short')} style={{ height: Math.max(1, l.h - 2) }}>{l.h >= 26 && l.n > 0 && <b>{l.n}</b>}</span>)}</div>
            <div className="field">
              {rows.map((r, i) => {
                const box = layout.boxes[i]!, isLive = live?.cardId === r.cardId && today
                return <DayCard key={r.cardId} row={r} box={box} layout={layout} day={day} pending={pend?.id === r.cardId} sel={ui.sel === r.cardId} running={isLive && t ? t.min : null} small={box.h < 74} />
              })}
              {picks.length > 0 ? <Proposal ids={picks.map(p => p.cardId)} /> : !pend && layout.capY - layout.endY > 30 && (
                <button type="button" className="free" style={{ transform: `translateY(${layout.endY}px)`, height: layout.capY - layout.endY - 6 }} onClick={() => app.bar({ k: 'suggest' })}>
                  <span>{cap.kind !== 'work' ? 'Вихідний. Можна й порожньо' : rows.length ? 'Покласти ще щось' : 'Узяти щось із води'}</span>
                </button>
              )}
            </div>
            <div className="evening" style={{ top: layout.capY, height: evening }}>
              <EveningArt />
              {today && <button type="button" className="enough" onClick={() => app.endDay()}>Досить на сьогодні</button>}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
const Tick = () => <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 1.500 6 6.500 11 1.500" fill="none" stroke="currentColor" strokeWidth="2.200" /></svg>

/** Готовий день на вибір: зайве прибрати, решту взяти одним дотиком. */
function Proposal({ ids }: { ids: Id[] }) {
  const { view } = useApp()
  const [off, setOff] = useState<ReadonlySet<Id>>(new Set())
  const picks = proposeDay(view, view.limits.proposeCards, [...off])
  if (!picks.length) return <button type="button" className="free" style={{ height: 120 }} onClick={() => app.bar({ k: 'suggest' })}><span>Узяти щось із води</span></button>
  return (
    <div className="proposal" data-first={ids[0]}>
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

