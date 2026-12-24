import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ageOf, daysBetween, forecastOf, isLive, placementId, type Card, type Day, type View } from '@app/rules'
import { app, rawThoughts, useApp } from '../data/app.ts'
import { indexAt, type Layout } from '../data/sheet.ts'
import { cap, count, dur, onDay, tillDay, where } from '../text.ts'
import { cx } from '../ui/bits.tsx'
import { useDraggable } from '../ui/drag.ts'
import { ghost } from '../ui/ghost.ts'
import { clamp, rng } from '../ui/motion.ts'
import { tops } from '../sheet/Sheet.tsx'
import { sides } from '../yard/Yard.tsx'
import { PixelSea, type Log } from './pixel.ts'

const goalAwake = (view: View, card: Card): boolean => {
  const d = card.directionId ? view.world.directions[card.directionId] : undefined
  return !d || (d.state === 'active' && (view.world.goals[d.goalId]?.state ?? 'active') === 'active')
}

/** Справи поза сьогоднішнім аркушем: ті, що плавають, і ті, що чекають свого дня. */
export function poolOf(view: View): { card: Card; age: number; zone: string; note: string }[] {
  const out: { card: Card; age: number; zone: string; note: string; rank: number }[] = []
  for (const id in view.world.cards) {
    const card = view.world.cards[id]!
    if (card.state === 'done' || card.state === 'released' || card.state === 'split') continue
    if (view.world.placements[placementId(id, view.day)]?.offAt === null) continue
    const live = isLive(card, view.day), awake = goalAwake(view, card)
    const planned = (view.byCard.get(id) ?? []).filter(p => p.offAt === null && p.day > view.day).map(p => p.day).sort()[0]
    const age = live ? ageOf(view, card) : 0
    const fresh = live && card.touchedAt <= card.createdAt && view.now.at - card.createdAt < 12 * 3600_000
    const rank = !live ? 4 : planned ? 3 : !awake ? 5 : age >= 30 ? 2 : age >= 14 ? 1 : 0
    const note = !live ? (card.until ? `${card.state === 'waiting' ? 'чекає' : 'спить'} ${tillDay(card.until, view.day)}` : 'спить') : planned ? onDay(planned, view.day) : !awake ? 'ціль спить' : age >= 30 ? 'лежить на дні' : age >= 14 ? 'обросло мохом' : fresh ? 'щойно' : ''
    out.push({ card, age, rank, zone: ['Під поверхнею', 'Глибше', 'Дно', 'На інші дні', 'Чекають свого дня', 'Сплять разом із ціллю'][rank]!, note })
  }
  return out.sort((a, b) => a.rank - b.rank || (a.rank === 3 ? 0 : b.card.touchedAt - a.card.touchedAt) || (a.card.id < b.card.id ? -1 : 1))
}

const ruler = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
function linesOf(text: string, width: number): number {
  if (!ruler) return 1
  ruler.font = '600 23px Handjet'
  ruler.letterSpacing = '0.23px'
  let n = 1, x = 0
  for (const word of text.split(' ')) { const a = ruler.measureText(`${word} `).width; if (x && x + a > width + 5) { n++; x = 0 } x += a }
  return n
}

interface LogRow { kind: 'log'; card: Card; note: string; x: number; y: number; w: number; h: number; log: Log }
interface ZoneRow { kind: 'zone'; zone: string; y: number }

export function Water({ inert }: { inert: boolean }) {
  const s = useApp(), { view, ui } = s, desk = ui.mode === 'desk', open = ui.place === 'sea' || desk
  const [text, setText] = useState(''), [find, setFind] = useState(false), [fonts, setFonts] = useState(0)
  const canvas = useRef<HTMLCanvasElement>(null), body = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), sea = useRef<PixelSea>(null)
  const raw = useMemo(() => rawThoughts(view).length, [view])
  const width = desk ? sides(ui.w).sx : ui.w
  const surface = desk ? 70 : 12

  const { rows, total, first } = useMemo(() => {
    const w = Math.min(width, 760) - 28, left = 14 + Math.max(0, (width - 760) / 2)
    const q = find ? text.trim().toLowerCase() : ''
    const rows: (LogRow | ZoneRow)[] = []
    let y = (desk ? 118 : 104) + (raw > 0 && !find ? 58 : 0), zone = ''
    for (const { card, age, zone: z, note } of poolOf(view)) {
      if (q && !card.title.toLowerCase().includes(q) && !where(view.world, card).toLowerCase().includes(q)) continue
      if (z !== zone) { rows.push({ kind: 'zone', zone: z, y }); y += 40; zone = z }
      let ww = Math.round(clamp(0.42 + forecastOf(view, card).min / 330, 0.5, 1) * w), n = linesOf(card.title, ww - 44)
      while (n > 2 && ww < w) n = linesOf(card.title, (ww = Math.min(w, ww + 12)) - 44)
      const h = 27 + 21 * Math.min(n, 3) - (n > 1 ? 6 : 0), x = left + Math.round(rng(card.id)() * (w - ww))
      const place = [where(view.world, card), note].filter(Boolean).join('. ')
      rows.push({ kind: 'log', card, note: place, x, y, w: ww, h, log: { x, y, w: ww, h, age, seed: card.id, big: (card.estimateMin ?? 0) >= 240 } })
      y += h + (place ? 34 : 18)
    }
    return { rows, total: y + 90, first: rows.filter((r): r is LogRow => r.kind === 'log') }
  }, [view, width, desk, find, text, raw, fonts]) // eslint-disable-line

  useEffect(() => { void document.fonts?.load('600 23px Handjet', 'а').then(() => setFonts(1)) }, [])

  const draw = useCallback(() => {
    const c = sea.current
    if (!c) return
    const items: Log[] = open ? rows.flatMap(r => (r.kind === 'log' && r.card.id !== app.ui.drag ? [r.log] : []))
      : first.slice(0, ui.mode === 'phone' ? 2 : 4).map((r, i) => ({ x: 24 + i * 205, y: 60 + (i % 2) * 6, w: 120 + (i % 3) * 30, h: 36, age: r.log.age, seed: r.card.id, big: false }))
    c.draw({ day: document.documentElement.dataset.theme === 'day', scroll: open ? body.current?.scrollTop ?? 0 : 0, total: open ? total : 400, items, strip: !open, surface })
  }, [rows, first, open, total, surface, ui.mode])

  useLayoutEffect(() => { sea.current ??= new PixelSea(canvas.current!); return () => { sea.current?.stop() } }, [])
  useLayoutEffect(() => { sea.current!.size(width, desk ? ui.h : ui.h - 62); draw() }, [width, desk, ui.h, draw, ui.drag])
  useEffect(() => { const m = new MutationObserver(draw); m.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => m.disconnect() }, [draw])
  useEffect(() => app.on(e => {
    if (e.t === 'splash') sea.current?.splash(Math.min(width, 700) / 2, surface + 4, e.n ?? 16)
    if (e.t === 'focus-input') input.current?.focus()
  }), [width, surface])

  const send = () => { if (find || !text.trim()) return; app.capture(text); setText(''); body.current?.scrollTo({ top: 0 }) }
  return (
    <section className="water" aria-label="Вода: думки" inert={inert}>
      <canvas ref={canvas} className="pix" aria-hidden="true" />
      <div ref={body} className="water-body" inert={!open} onScroll={draw}>
        <div className="water-in" style={{ height: total }}>
          {raw > 0 && !find && <button type="button" className="pix-btn sort" style={{ top: desk ? 112 : 98 }} onClick={() => app.over({ k: 'sort' })}>Розібрати {count(raw, 'думку', 'думки', 'думок')}</button>}
          {!rows.length && <p className="still" style={{ top: 130 }}>{find ? 'Такого у воді немає' : 'Вода чиста'}</p>}
          <ul>{rows.map(r => (r.kind === 'zone' ? <li key={r.zone} className="zone" style={{ top: r.y }}><h2>{r.zone}</h2></li> : <LogItem key={r.card.id} row={r} sel={ui.sel === r.card.id} day={view.day} />))}</ul>
        </div>
      </div>
      <form className="water-head" onSubmit={e => { e.preventDefault(); send() }}>
        <input
          ref={input} className="add" type="text" enterKeyHint={find ? 'search' : 'done'} autoComplete="off" value={text}
          placeholder={find ? 'Що шукаємо' : desk ? 'Кинь думку у воду' : ui.place === 'sea' ? 'Нова думка' : 'Кинь у воду, що в голові'} aria-label={find ? 'Шукати у воді' : 'Нова думка'}
          onChange={e => setText(e.target.value)}
          onPaste={e => { const t = e.clipboardData.getData('text'); if (!find && /\n/.test(t.trim())) { e.preventDefault(); app.capture(t) } }}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (find || text) { setText(''); setFind(false) } else e.currentTarget.blur() } }}
        />
        {!find && text.trim() ? <button type="submit" className="pix-btn">Кинути</button>
          : open && first.length + (find ? 9 : 0) > 8 ? <button type="button" className="pix-btn" aria-pressed={find} onClick={() => { setFind(!find); setText(''); input.current?.focus() }}>{find ? 'Не шукати' : 'Знайти'}</button> : null}
        {!desk && !text.trim() && !find && <button type="button" className="pix-btn" onClick={() => app.go(ui.place === 'sea' ? 'day' : 'sea')}>{ui.place === 'sea' ? 'До аркуша' : 'Усі справи'}</button>}
      </form>
    </section>
  )
}

function LogItem({ row, sel, day }: { row: LogRow; sel: boolean; day: Day }) {
  const ref = useRef<HTMLLIElement>(null), { card } = row, layout = useRef<Layout | null>(null)
  useDraggable(ref, {
    start: ({ x, y }) => {
      const r = ref.current!.getBoundingClientRect()
      app.set({ drag: card.id, bar: null, sel: null, ...(app.ui.mode === 'desk' ? {} : { place: 'day' as const }) })
      ghost.open(card.title, dur(forecastOf(app.view, card).min), r, false)
      ghost.move(x, y)
    },
    move: ({ x, y, vx }) => {
      ghost.move(x, y, vx)
      const edge = app.ui.mode === 'desk' ? (x - (row.w + 20)) / 90 : (app.ui.h - tops(app.ui).water + 40 - y) / 90
      ghost.mix(clamp(edge) * 8)
      ghost.aim(ghost.overSheet(x, y))
    },
    end: ({ x, y, cancel }) => {
      const ok = !cancel && ghost.overSheet(x, y), field = document.querySelector('.sheet .field')?.getBoundingClientRect()
      ghost.close()
      app.set({ drag: null })
      layout.current = currentLayout()
      if (ok) app.putOn(card.id, { at: field && layout.current ? indexAt(layout.current, y - field.top, (x - field.left) / field.width) : null })
      else app.ring({ t: 'splash', n: 12 })
    },
  })
  return (
    <li ref={ref} className={cx('log', sel && 'sel')} data-id={card.id} style={{ top: row.y, left: row.x, width: row.w, opacity: app.ui.drag === card.id ? 0 : undefined }}>
      <button type="button" style={{ height: row.h }} aria-pressed={sel} onClick={() => app.select(card.id)}><span>{card.title}</span></button>
      {row.note && <p>{cap(row.note)}</p>}
      {card.due && daysBetween(day, card.due) < 14 && <p className="due">{cap(tillDay(card.due, day))}</p>}
    </li>
  )
}

/** Розкладка, яку зараз видно на аркуші, прочитана з екрана. */
function currentLayout(): Layout | null {
  const cards = [...document.querySelectorAll<HTMLElement>('.sheet .card')]
  return {
    capY: 0, capMin: 0, endY: 0, endMin: 0, height: 0, links: [],
    boxes: cards.map(el => ({ id: el.dataset.id!, y: new DOMMatrix(getComputedStyle(el).transform).m42, h: el.offsetHeight, half: el.classList.contains('half') ? (el.offsetLeft > 10 ? 1 : 0) : null, from: 0, to: 0 })),
  }
}
