/** Записка пробного плавання: одне речення, світло на потрібному місці й розкладений метр замість смуги поступу. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { t } from '@app/lang'
import { app, useApp } from '../data/app.ts'
import { Act, cx, RuleMark } from '../ui/bits.tsx'
import { calm, clamp } from '../ui/motion.ts'
import { sound } from '../ui/sound.ts'
import { CHAPTERS, stepsOf } from './chapters.ts'

/** Чим людина щойно ходила. Слухаємо завжди: клавіша, що відкрила навчання, натиснута ще до нього. */
let byKey = false
addEventListener('keydown', () => { byKey = true }, true)
addEventListener('pointerdown', () => { byKey = false }, true)

interface Box { x: number; y: number; w: number; h: number }
interface Seen { say: string; box: Box | null; el: HTMLElement | null }

const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } }
const same = (a: Box | null, b: Box | null, by = 0) => a === b || (!!a && !!b && (['x', 'y', 'w', 'h'] as const).every(k => Math.abs(a[k] - b[k]) <= by))
const cross = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const grow = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 })

/** Перше з названих місць, яке справді видно й можна торкнутись. */
function find(aim: string[] = []): HTMLElement | null {
  for (const q of aim) for (const el of document.querySelectorAll<HTMLElement>(q)) {
    const r = el.getBoundingClientRect()
    if (r.width && r.height && !el.closest('[inert]') && getComputedStyle(el).visibility !== 'hidden') return el
  }
  return null
}

/** Догорнути до місця, але лише всередині того, що гортається: сама програма стоїть нерухомо. */
function reveal(el: HTMLElement): boolean {
  const pane = el.closest('.scroll, .water-body, .eve, .focus, .low-box, .panel, .tc-bar-in, .tabs, .days-row')
  if (!pane || pane === el) return false
  const a = el.getBoundingClientRect(), b = pane.getBoundingClientRect()
  const by = (from: number, to: number, lo: number, hi: number) => (from < lo ? from - lo : to > hi ? Math.min(to - hi, from - lo) : 0)
  const top = by(a.top, a.bottom, b.top + (pane.matches('.water-body') ? 100 : 6), Math.min(b.bottom, innerHeight) - 8), left = by(a.left, a.right, b.left, Math.min(b.right, innerWidth)), was = [pane.scrollTop, pane.scrollLeft]
  if (Math.abs(top) < 2 && Math.abs(left) < 2) return false
  pane.scrollBy({ top, left, behavior: calm() ? 'auto' : 'smooth' })
  return !calm() || pane.scrollTop !== was[0] || pane.scrollLeft !== was[1]
}

/** Де стати записці: поруч із місцем, але не на ньому й не на смужці дій. */
function settle(w: number, h: number, aim: Box | null): { x: number; y: number } {
  const W = innerWidth, H = innerHeight, sat = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0
  const lo = 8 + sat, hi = Math.max(lo, H - h - 10), bar = document.querySelector('.tc-bar[data-open]'), busy = bar ? boxOf(bar) : null
  const mid = (W - w) / 2, cx = aim ? clamp(aim.x + aim.w / 2 - w / 2, 10, Math.max(10, W - w - 10)) : mid
  const at: [number, number][] = aim ? [[cx, aim.y + aim.h + 18], [cx, aim.y - h - 18], [aim.x + aim.w + 18, aim.y + aim.h / 2 - h / 2], [aim.x - w - 18, aim.y + aim.h / 2 - h / 2], [cx, lo], [cx, hi]] : [[mid, hi], [mid, lo]]
  let best = { x: mid, y: hi }, low = Infinity
  at.forEach(([x0, y0], i) => {
    const x = clamp(x0, 10, Math.max(10, W - w - 10)), y = clamp(y0, lo, hi), me = { x, y, w, h }
    const cost = (aim ? cross(me, grow(aim, 10)) * 8 : 0) + (busy ? cross(me, busy) * 3 : 0) + (aim ? Math.abs(y + h / 2 - aim.y - aim.h / 2) + Math.abs(x + w / 2 - aim.x - aim.w / 2) * 0.4 : 0) + i
    if (cost < low) { low = cost; best = { x, y } }
  })
  return { x: Math.round(best.x), y: Math.round(best.y) }
}

export function Coach() {
  const s = useApp(), l = s.ui.lesson!, steps = stepsOf(l.ch), step = steps[l.step], chapter = CHAPTERS[l.ch], key = `${l.ch}:${l.step}:${l.visit}`
  const [seen, setSeen] = useState<Seen & { key: string }>({ key: '', say: '', box: null, el: null }), [did, setDid] = useState('')
  const [at, setAt] = useState<{ x: number; y: number } | null>(null), note = useRef<HTMLElement>(null)

  // Місце може їхати: світло стає на нього, коли воно зупинилось. Стежимо лише під час навчання.
  const watch = useRef<{ box: Box | null; scrolled: Element | null }>({ box: null, scrolled: null })
  const peek = useCallback((timed: boolean) => {
    if (!step) return
    const hint = step.hint(app.snapshot()), el = find(hint.aim), box = el ? boxOf(el) : null, w = watch.current
    // За краєм екрана місця ще немає: воно або саме в'їжджає, або до нього треба догорнути.
    let still = timed && same(w.box, box)
    if (el && still && w.scrolled !== el) { w.scrolled = el; if (reveal(el)) still = false }
    if (timed) w.box = box
    if (box && (box.y + box.h / 2 < 0 || box.y + box.h / 2 > innerHeight || box.x + box.w / 2 > innerWidth || box.x + box.w / 2 < 0)) still = false
    setSeen(old => {
      const next = { key, say: hint.say, box: still ? box : old.key === key && old.el === el ? old.box : null, el }
      return old.key === key && old.say === next.say && old.el === el && same(old.box, next.box, 1) ? old : next
    })
  }, [key, step])
  useLayoutEffect(() => { watch.current = { box: null, scrolled: null }; peek(false); const every = setInterval(() => peek(true), 110); return () => clearInterval(every) }, [peek])
  useLayoutEffect(() => peek(false), [s, peek])

  // Зроблено: світло гасне, щоб було видно, що сталось, і лише тоді йде наступна підказка.
  const done = did === key || !!step?.done?.(s, l.was)
  useEffect(() => { if (done && did !== key) { setDid(key); sound.play('count', { step: Math.min(5, l.step) }) } }, [done, did, key, l.step])
  useEffect(() => { if (did !== key) return; const wait = setTimeout(() => app.nextStep(), 420); return () => clearTimeout(wait) }, [did, key])

  const ready = seen.key === key, box = ready && !done ? seen.box : null, say = ready ? seen.say : step?.hint(s).say ?? ''
  useLayoutEffect(() => {
    const el = note.current
    if (!el || done) return
    const next = settle(el.offsetWidth, el.offsetHeight, box)
    setAt(old => (old && old.x === next.x && old.y === next.y ? old : next))
  }, [box, say, done, s.ui.w, s.ui.h, s.ui.bar])

  // Хто ходить клавіатурою, того крок веде просто до місця; хто читає, тому «Далі» вже під рукою.
  useEffect(() => {
    if (!ready || done) return
    const now = document.activeElement
    if (now?.matches('.coach .back')) return // вертається далі, а не робить крок
    const lost = !now || now === document.body || note.current?.contains(now) || !!now.closest('[inert]')
    if (!step?.done) { if (byKey || lost) note.current?.querySelector<HTMLElement>('.act')?.focus({ preventScroll: true }) }
    else if (byKey && lost && seen.el) (seen.el.matches('button, input') ? seen.el : seen.el.querySelector<HTMLElement>('.tc-face') ?? seen.el.querySelector<HTMLElement>('button, input'))?.focus({ preventScroll: true })
  }, [key, ready, done, seen.el]) // eslint-disable-line

  /** Смужка дій, що вернулась разом із кроком, забирає фокус собі, і другий Enter пішов би вперед. Тож фокус лишається тут. */
  const back = (e: MouseEvent<HTMLButtonElement>) => {
    const btn = e.currentTarget, here = document.activeElement === btn
    app.stepBack()
    if (here) requestAnimationFrame(() => { if (btn.isConnected) btn.focus({ preventScroll: true }) })
  }

  if (!step) return null
  const end = !chapter, lastStep = l.step === steps.length - 1
  return (
    <>
      {box && <div className="spot" key={`${key}:${box.x}:${box.y}`} aria-hidden="true" style={{ left: box.x - 5, top: box.y - 5, width: box.w + 10, height: box.h + 10 }} />}
      <aside ref={note} className={cx('coach', done && 'did')} aria-label={t('Пробне плавання', 'Sea trial')} style={at ? { transform: `translate(${at.x}px, ${at.y}px)` } : { visibility: 'hidden' }}>
        <div className="coach-in">
          <header><RuleMark /><b>{chapter?.name() ?? t('Пробне плавання', 'Sea trial')}</b>{l.all && !end && <small>{t(`${l.ch + 1} з ${CHAPTERS.length}`, `${l.ch + 1} of ${CHAPTERS.length}`)}</small>}</header>
          <p role="status">{say}</p>
          <footer>
            {!end && <span className="links" aria-hidden="true">{steps.map((_, i) => <i key={i} data-on={i < l.step || (i === l.step && done) || undefined} data-now={i === l.step || undefined} />)}</span>}
            {!end && <button type="button" className="txt" onClick={() => app.leaveLesson(!l.all)}>{t('Вийти', 'Exit')}</button>}
            {l.back && <button type="button" className="txt back" onClick={back}>{t('Назад', 'Back')}</button>}
            {step.done ? <Act disabled={done} onClick={() => step.auto?.(app)}>{t('Покажи', 'Show me')}</Act>
              : <Act main onClick={() => app.nextStep()}>{end ? t('До моїх справ', 'To my tasks') : lastStep && !l.all ? t('Готово', 'Got it') : t('Далі', 'Next')}</Act>}
          </footer>
        </div>
      </aside>
    </>
  )
}
