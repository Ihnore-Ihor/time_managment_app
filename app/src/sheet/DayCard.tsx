import { memo, useEffect, useRef } from 'react'
import { goalOf, returnsOf, type Day } from '@app/rules'
import { app, dirsOf, useApp } from '../data/app.ts'
import { indexAt, type Box, type Layout, type Row } from '../data/sheet.ts'
import { useDraggable } from '../ui/drag.ts'
import { anim, calm, EASE, rng, SPRING } from '../ui/motion.ts'
import { sound } from '../ui/sound.ts'
import { cx, Hull } from '../ui/bits.tsx'
import { dur, where } from '../text.ts'
import { ghost } from '../ui/ghost.ts'

export interface CardProps { row: Row; box: Box; layout: Layout; day: Day; pending: boolean; sel: boolean; running: number | null; small: boolean }

/** Справа на аркуші: папір, доки це план, і дошка, коли зроблено. */
export const DayCard = memo(function DayCard({ row, box, layout, day, pending, sel, running, small }: CardProps) {
  const { view, ui } = useApp()
  const { card } = row, ref = useRef<HTMLElement>(null), face = useRef<HTMLDivElement>(null)
  const done = card.state === 'done', over = !done && box.y + box.h > layout.capY + 2 && (pending || box.to > layout.capMin + 5)
  const dream = over && box.y >= layout.capY - 4
  const goal = goalOf(view.world, card), dirs = goal ? dirsOf(view.world, goal.id) : []
  const place = where(view.world, card)
  const stuck = !done && !small && box.half === null && box.h > 118 && returnsOf(view, card) >= view.limits.returnsToAsk

  useEffect(() => app.on(e => {
    if (e.t === 'landed' && e.id === card.id) {
      const tilt = rng(card.id)() > 0.5 ? 1.2 : -1.2
      void anim(face.current, [{ transform: `translateY(-14px) rotate(${tilt}deg) scale(1.03)` }, { transform: 'none' }], { duration: 280, easing: SPRING })
      const el = ref.current, box = el?.closest('.scroll')
      if (el && box) {
        const top = new DOMMatrix(getComputedStyle(el).transform).m42
        if (top < box.scrollTop || top + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: Math.max(0, top - 40), behavior: calm() ? 'auto' : 'smooth' })
      }
    }
  }), [card.id])

  // Два цвяхи по черзі, і папір стає деревом.
  const wasDone = useRef(done)
  useEffect(() => {
    if (wasDone.current === done) return
    wasDone.current = done
    if (!done) return
    const el = ref.current!
    sound.nail(0)
    void anim(face.current, [{ transform: 'translateY(-5px) rotateX(16deg)', filter: 'brightness(1.35)' }, { transform: 'none', filter: 'none' }], { duration: 300, easing: SPRING })
    el.querySelectorAll('.nails i').forEach((n, i) => {
      void anim(n, [{ transform: 'translateY(-16px) scale(1.7)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 130, delay: i * 110, fill: 'backwards', easing: EASE })
      setTimeout(() => sound.nail(i + 1), i * 110)
    })
    if (goal && !calm()) fly(el)
  }, [done, goal])

  const drag = done || pending ? null : {
    start: ({ x, y }: { x: number; y: number }) => {
      app.set({ drag: card.id, bar: null, sel: null })
      ghost.open(card.title, dur(row.costMin), ref.current!.getBoundingClientRect(), true)
      ghost.move(x, y)
    },
    move: (p: { x: number; y: number; vx: number }) => { ghost.move(p.x, p.y, p.vx); ghost.mix(ghost.overWater(p.x, p.y) ? 0 : 8) },
    end: ({ x, y, cancel }: { x: number; y: number; cancel: boolean }) => {
      const field = ref.current?.parentElement?.getBoundingClientRect()
      ghost.close()
      app.set({ drag: null })
      if (cancel || !field) return
      if (ghost.overWater(x, y)) { app.toWater(card.id); return }
      app.reorder(card.id, indexAt(layout, y - field.top, (x - field.left) / field.width, card.id))
    },
  }
  useDraggable(ref, drag)

  const time = running !== null ? `Іде ${dur(running)}` : done ? (card.actualMin ? dur(card.actualMin) : '') : dur(row.portionMin ?? row.costMin - row.heavyMin)
  return (
    <article
      ref={ref} data-id={card.id}
      className={cx('card', done && 'done', over && 'over', dream && 'dream', small && 'small', box.half !== null && 'half', sel && 'sel', pending && 'pending', running !== null && 'run', ui.drag === card.id && 'lifted')}
      style={{ transform: `translateY(${box.y}px)`, height: box.h - 5, left: box.half === 1 ? '50.5%' : 0, width: box.half === null ? '100%' : '49.5%' }}
      onKeyDown={e => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); app.nudge(card.id, e.key === 'ArrowUp' ? -1 : 1) } }}
    >
      <div className="face" ref={face}>
        {done
          ? <span className="nails" aria-hidden="true"><i /><i /></span>
          : <button type="button" className="nail" aria-label={`Зроблено: ${card.title}`} disabled={pending || day > view.day} onClick={() => app.finishCard(card.id)} />}
        <button type="button" className="body" aria-pressed={sel} onClick={() => { if (running !== null) app.set({ small: false, bar: null, sel: null }); else if (!pending) app.select(card.id) }}>
          <span className="t">{card.title}</span>
          {!small && (place || row.portionMin !== null) && <span className="w">{goal && dirs.length > 0 && <Hull n={dirs.length} on={dirs.findIndex(d => d.id === card.directionId)} />}<span>{row.portionMin !== null && !done ? `Шматок. ${place}` : place}</span></span>}
          {done && <span className="sr">, зроблено</span>}
        </button>
        <span className="time">{time}</span>
      </div>
      {over && !dream && <span className="melt" aria-hidden="true" style={{ top: Math.max(0, layout.capY - box.y - 14) }} />}
      {dream && <span className="melt all" aria-hidden="true" />}
      {stuck && <button type="button" className="throat" onClick={() => app.over({ k: 'stuck', id: card.id })}>Поверталась тричі. Чому?</button>}
    </article>
  )
})

/** Дошка летить у човен. Сцена сама кладе її на місце, коли зміняться дані. */
function fly(el: HTMLElement): void {
  const to = document.querySelector('.yard-aim')?.getBoundingClientRect(), from = el.getBoundingClientRect()
  if (!to || !from.width) return
  const c = document.createElement('div')
  c.className = 'flying'
  c.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${Math.min(from.height, 64)}px`
  document.body.append(c)
  const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - 30
  void anim(c, [
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.55}px, ${dy * 0.8 - 30}px) scale(.42) rotate(-9deg)`, opacity: 1, offset: 0.6 },
    { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(4deg)`, opacity: 0.9 },
  ], { duration: 420, delay: 160, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'both' }).then(() => { c.remove(); sound.plank() })
}

