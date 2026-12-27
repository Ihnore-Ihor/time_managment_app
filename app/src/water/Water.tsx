import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CardList, useDropStrip, useStage, type CardView } from '@app/cards'
import { app, rawThoughts, useApp } from '../data/app.ts'
import { afloat, sheetOf, useSteady } from '../data/cards.ts'
import { count } from '../text.ts'
import { useSeaClock } from '../ui/alive.ts'
import { onAction } from '../ui/Wire.tsx'
import { tops } from '../sheet/Sheet.tsx'
import { sides } from '../yard/Yard.tsx'
import { PixelSea } from './pixel.ts'
import { t } from '@app/lang'

export function Water({ inert, alive }: { inert: boolean; alive: boolean | null }) {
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

  // На телефоні й планшеті з-під аркуша видно лише смужку води, решту рядків малювати нема чого.
  const paint = useRef(() => {}), clock = useSeaClock(alive === null ? null : alive && (open || ui.place === 'day'), 8, () => paint.current()), rows = open ? undefined : tops(ui).water
  const draw = useCallback(() => {
    sea.current?.draw({ day: document.documentElement.dataset.theme === 'day', scroll: open ? body.current?.scrollTop ?? 0 : 0, total: open ? inner.current?.offsetHeight ?? 400 : 400, items: [], strip: !open, surface, t: clock.t, rows })
  }, [open, surface, clock, rows])
  paint.current = draw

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
    <section ref={whole} className="water" aria-label={t('Вода: думки', 'Water: thoughts')} inert={inert}>
      <canvas ref={canvas} className="pix" aria-hidden="true" />
      <div ref={body} className="water-body" inert={!open} onScroll={draw}>
        <div ref={inner} className="water-in">
          {raw > 0 && !find && <button type="button" className="pix-btn sort" onClick={() => app.over({ k: 'sort' })}>{t(`Розібрати ${count(raw, ['думку', 'думки', 'думок'], ['thought', 'thoughts'])}`, `Sort ${count(raw, ['думку', 'думки', 'думок'], ['thought', 'thoughts'])}`)}</button>}
          {!cards.length && <p className="still">{find ? t('Такого у воді немає', 'Nothing like that in the water') : t('Вода чиста. Кинь сюди все, що в голові', `The water is clear. Toss in whatever's on your mind`)}</p>}
          <CardList zone="water" label={t('Справи у воді', 'Tasks in the water')} cards={cards} quick={c => (about.get(c.id)?.free ? 'today' : null)} openId={ui.sel} onToggle={id => app.select(id)} onAction={onAction}
            heading={(c, prev) => (zone(c) !== zone(prev) ? <h2>{zone(c)}</h2> : null)} />
        </div>
      </div>
      <form className="water-head" onSubmit={e => { e.preventDefault(); send() }}>
        <input
          ref={input} className="add" type="text" enterKeyHint={find ? 'search' : 'done'} autoComplete="off" value={text}
          placeholder={find ? t('Що шукаємо', 'Look for') : desk ? (width < 260 ? t('Думка', 'Thought') : t('Кинь думку у воду', 'Toss in a thought')) : ui.place === 'sea' || ui.w < 360 ? t('Нова думка', 'New thought') : t('Кинь у воду, що в голові', `What's on your mind?`)} aria-label={find ? t('Шукати у воді', 'Search the water') : t('Нова думка', 'New thought')}
          onChange={e => setText(e.target.value)}
          onPaste={e => { const all = e.clipboardData.getData('text'); if (!find && /\n/.test(all.trim())) { e.preventDefault(); app.capture(all) } }}
          onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); if (find || text) { setText(''); setFind(false) } else e.currentTarget.blur() } }}
        />
        {!find && text.trim() ? <button type="submit" className="pix-btn">{t('Кинути', 'Toss')}</button>
          : open && pool.length > 8 ? <button type="button" className="pix-btn" aria-pressed={find} onClick={() => { setFind(!find); setText(''); input.current?.focus() }}>{find ? t('Не шукати', 'Stop') : t('Знайти', 'Find')}</button> : null}
        {!desk && !text.trim() && !find && <button type="button" className="pix-btn" onClick={() => app.go(ui.place === 'sea' ? 'day' : 'sea')}>{ui.place === 'sea' ? (ui.w < 360 ? t('Аркуш', 'Sheet') : t('До аркуша', 'To the sheet')) : t('Усі справи', 'All tasks')}</button>}
      </form>
    </section>
  )
}
