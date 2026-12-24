import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CardList, useDropStrip, useStage, type CardView } from '@app/cards'
import { app, rawThoughts, useApp } from '../data/app.ts'
import { afloat, sheetOf, useSteady } from '../data/cards.ts'
import { count } from '../text.ts'
import { onAction } from '../ui/Wire.tsx'
import { sides } from '../yard/Yard.tsx'
import { PixelSea, type Log } from './pixel.ts'

export function Water({ inert }: { inert: boolean }) {
  const s = useApp(), { view, ui } = s, stage = useStage(), desk = ui.mode === 'desk', open = ui.place === 'sea' || desk
  const [text, setText] = useState(''), [find, setFind] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null), body = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), sea = useRef<PixelSea>(null)
  // Порядок у воді вирішують правила, тож уся вода приймає картку, а місця не питає.
  const whole = useDropStrip<HTMLElement>('water', 'idea')
  const raw = useMemo(() => rawThoughts(view).length, [view])
  const width = desk ? sides(ui.w).sx : ui.w, surface = desk ? 70 : 12

  const sheet = sheetOf(s), pool = useMemo(() => afloat(view, new Set(sheet.rows.map(r => r.cardId))), [view, sheet])
  const q = find ? text.trim().toLowerCase() : ''
  const cards = useSteady((q ? pool.filter(p => `${p.view.title} ${p.view.goal?.name ?? ''} ${p.view.goal?.part ?? ''}`.toLowerCase().includes(q)) : pool).map(p => p.view))
  const about = useMemo(() => new Map(pool.map(p => [p.view.id, p])), [pool])
  const zone = (c: CardView | null) => (c ? about.get(c.id)?.zone : undefined)

  const draw = useCallback(() => {
    const items: Log[] = open ? [] : cards.slice(0, ui.mode === 'phone' ? 2 : 4).map((c, i) => ({ x: 24 + i * 205, y: 60 + (i % 2) * 6, w: 120 + (i % 3) * 30, h: 36, age: c.age?.stage ?? 'fresh', seed: c.id }))
    sea.current?.draw({ day: document.documentElement.dataset.theme === 'day', scroll: open ? body.current?.scrollTop ?? 0 : 0, total: open ? inner.current?.offsetHeight ?? 400 : 400, items, strip: !open, surface })
  }, [cards, open, surface, ui.mode])

  useLayoutEffect(() => { sea.current ??= new PixelSea(canvas.current!) }, [])
  useLayoutEffect(() => { sea.current!.size(width, desk ? ui.h : ui.h - 62); draw() }, [width, desk, ui.h, draw])
  useEffect(() => {
    const m = new MutationObserver(draw), r = new ResizeObserver(draw)
    m.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); r.observe(inner.current!)
    return () => { m.disconnect(); r.disconnect() }
  }, [draw])
  useEffect(() => app.on(e => {
    if (e.t === 'caught') { const r = input.current?.getBoundingClientRect(); if (r) stage.splash(r.left + Math.min(r.width, 700) / 2, r.top - 6, 16, 'water') }
    if (e.t === 'focus-input') input.current?.focus()
  }), [stage])

  const send = () => { if (find || !text.trim()) return; app.capture(text); setText(''); body.current?.scrollTo({ top: 0 }) }
  return (
    <section ref={whole} className="water" aria-label="Вода: думки" inert={inert}>
      <canvas ref={canvas} className="pix" aria-hidden="true" />
      <div ref={body} className="water-body" inert={!open} onScroll={draw}>
        <div ref={inner} className="water-in">
          {raw > 0 && !find && <button type="button" className="pix-btn sort" onClick={() => app.over({ k: 'sort' })}>Розібрати {count(raw, 'думку', 'думки', 'думок')}</button>}
          {!cards.length && <p className="still">{find ? 'Такого у воді немає' : 'Вода чиста. Кинь сюди все, що в голові'}</p>}
          <CardList zone="water" label="Справи у воді" cards={cards} quick={c => (about.get(c.id)?.free ? 'today' : null)} openId={ui.sel} onToggle={id => app.select(id)} onAction={onAction}
            heading={(c, prev) => (zone(c) !== zone(prev) ? <h2>{zone(c)}</h2> : null)} />
        </div>
      </div>
      <form className="water-head" onSubmit={e => { e.preventDefault(); send() }}>
        <input
          ref={input} className="add" type="text" enterKeyHint={find ? 'search' : 'done'} autoComplete="off" value={text}
          placeholder={find ? 'Що шукаємо' : desk ? (width < 260 ? 'Думка' : 'Кинь думку у воду') : ui.place === 'sea' || ui.w < 360 ? 'Нова думка' : 'Кинь у воду, що в голові'} aria-label={find ? 'Шукати у воді' : 'Нова думка'}
          onChange={e => setText(e.target.value)}
          onPaste={e => { const t = e.clipboardData.getData('text'); if (!find && /\n/.test(t.trim())) { e.preventDefault(); app.capture(t) } }}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (find || text) { setText(''); setFind(false) } else e.currentTarget.blur() } }}
        />
        {!find && text.trim() ? <button type="submit" className="pix-btn">Кинути</button>
          : open && pool.length > 8 ? <button type="button" className="pix-btn" aria-pressed={find} onClick={() => { setFind(!find); setText(''); input.current?.focus() }}>{find ? 'Не шукати' : 'Знайти'}</button> : null}
        {!desk && !text.trim() && !find && <button type="button" className="pix-btn" onClick={() => app.go(ui.place === 'sea' ? 'day' : 'sea')}>{ui.place === 'sea' ? (ui.w < 360 ? 'Аркуш' : 'До аркуша') : 'Усі справи'}</button>}
      </form>
    </section>
  )
}
