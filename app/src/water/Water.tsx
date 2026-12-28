import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDropStrip, useStage } from '@app/cards'
import { app, rawThoughts, useApp } from '../data/app.ts'
import { drift, sheetOf } from '../data/cards.ts'
import { NO_CHOICE } from '../data/heard.ts'
import { useSeaClock } from '../ui/alive.ts'
import { HeardRow, useHeard } from '../ui/Heard.tsx'
import { tops } from '../sheet/Sheet.tsx'
import { sides } from '../yard/Yard.tsx'
import { Logs } from './Logs.tsx'
import { PixelSea } from './pixel.ts'
import { t } from '@app/lang'

export function Water({ inert, alive }: { inert: boolean; alive: boolean | null }) {
  const s = useApp(), { view, ui } = s, stage = useStage(), desk = ui.mode === 'desk', open = ui.place === 'sea' || desk
  const [text, setText] = useState(''), [find, setFind] = useState(false), heard = useHeard(find ? '' : text)
  const canvas = useRef<HTMLCanvasElement>(null), body = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), pix = useRef<PixelSea>(null)
  // Порядок у воді вирішують правила, тож уся вода приймає картку, а місця не питає.
  const whole = useDropStrip<HTMLElement>('water', 'idea')
  const raw = useMemo(() => rawThoughts(view).length, [view])
  const width = desk ? sides(ui.w).sx : ui.w, surface = desk ? 70 : 12

  const sheet = sheetOf(s), sea = useMemo(() => drift(view, new Set(sheet.rows.map(r => r.cardId))), [view, sheet])
  const deep = sea.folds.some(f => f.cards.length), q = find ? text.trim().toLowerCase() : ''

  // На телефоні й планшеті з-під аркуша видно лише смужку води, решту рядків малювати нема чого.
  const paint = useRef(() => {}), clock = useSeaClock(alive === null ? null : alive && (open || ui.place === 'day'), 8, () => paint.current()), rows = open ? undefined : tops(ui).water
  const draw = useCallback(() => {
    pix.current?.draw({ day: document.documentElement.dataset.theme === 'day', scroll: open ? body.current?.scrollTop ?? 0 : 0, total: open ? inner.current?.offsetHeight ?? 400 : 400, items: [], strip: !open, surface, t: clock.t, rows })
  }, [open, surface, clock, rows])
  paint.current = draw

  useLayoutEffect(() => { pix.current ??= new PixelSea(canvas.current!) }, [])
  useLayoutEffect(() => { pix.current!.size(width, desk ? ui.h : ui.h - 62); draw() }, [width, desk, ui.h, draw])
  useEffect(() => {
    const m = new MutationObserver(draw), r = new ResizeObserver(draw)
    m.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); r.observe(inner.current!)
    return () => { m.disconnect(); r.disconnect() }
  }, [draw])
  useEffect(() => app.on(e => {
    if (e.t === 'caught') { const r = input.current?.getBoundingClientRect(); if (r) stage.splash(r.left + Math.min(r.width, 700) / 2, r.top - 6, 16, 'water') }
    if (e.t === 'focus-input') input.current?.focus()
    // Повернута думка знов у полі, але лише коли там порожньо: нове важливіше.
    if (e.t === 'draft' && !e.draft.dir && !input.current?.value.trim()) { setFind(false); setText(e.draft.text); heard.setChoice(e.draft.choice ?? NO_CHOICE) }
  }), [stage])

  const send = (more?: boolean) => { if (find || !text.trim()) return; if (more) app.captureMore(text, {}, heard.choice); else app.capture(text, {}, { choice: heard.choice }); setText(''); body.current?.scrollTo({ top: 0 }) }
  return (
    <section ref={whole} className="water" aria-label={t('Вода: думки', 'Water: thoughts')} inert={inert}>
      <canvas ref={canvas} className="pix" aria-hidden="true" />
      <div ref={body} className="water-body" inert={!open} onScroll={draw}>
        <div ref={inner} className="water-in">
          {raw > 0 && !find && <button type="button" className="pix-btn sort" onClick={() => app.over({ k: 'sort' })}>{raw > 1 ? t('Розібрати думки', 'Sort the thoughts') : t('Розібрати думку', 'Sort the thought')}</button>}
          <Logs sea={sea} find={q} sel={ui.sel} />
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
          : open && (deep || find) ? <button type="button" className="pix-btn" aria-pressed={find} onClick={() => { setFind(!find); setText(''); input.current?.focus() }}>{find ? t('Не шукати', 'Stop') : t('Знайти', 'Find')}</button> : null}
        {!desk && !text.trim() && !find && <button type="button" className="pix-btn" onClick={() => app.go(ui.place === 'sea' ? 'day' : 'sea')}>{ui.place === 'sea' ? (ui.w < 360 ? t('Аркуш', 'Sheet') : t('До аркуша', 'To the sheet')) : t('До води', 'To the water')}</button>}
        <HeardRow of={heard} pixel onMore={!find && !!text.trim() && !ui.lesson && (() => send(true))} />
      </form>
    </section>
  )
}
