/** Дрібні спільні частини: кнопка дії, силует човна, метр Майстра, діалог. */
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { sound } from './sound.ts'
import { app, useApp } from '../data/app.ts'

export function Act({ children, note, main, onClick, disabled, autoFocus, type = 'button' }: { children: ReactNode; note?: ReactNode; main?: boolean; onClick?: () => void; disabled?: boolean; autoFocus?: boolean; type?: 'button' | 'submit' }) {
  return <button type={type} className={main ? 'act main' : 'act'} onClick={onClick} disabled={disabled} autoFocus={autoFocus}><span>{children}</span>{note && <small>{note}</small>}</button>
}

const hull = (t: number) => (t < 0.55 ? Math.sin(((t / 0.55) * Math.PI) / 2) ** 0.72 : 1 - 0.32 * ((t - 0.55) / 0.45) ** 2)
/** Силует човна згори: ніс угорі, перший відсік біля корми. on: який відсік позначити; fill: наскільки обшито. */
export function Hull({ n, on = -1, fill, w = 18, h = 30 }: { n: number; on?: number; fill?: number[]; w?: number; h?: number }) {
  const x = (t: number, s: number) => (10 + s * 9 * hull(t)).toFixed(2), y = (t: number) => (1 + t * 32).toFixed(2), g = 0.012
  return <span className="hull" aria-hidden="true"><svg viewBox="0 0 20 34" width={w} height={h}>{Array.from({ length: Math.max(1, n) }, (_, i) => {
    const a = 1 - (i + 1) / n + g, b = 1 - i / n - g, m = (a + b) / 2
    return <path key={i} className={i === on ? 'on' : undefined} style={{ '--f': fill?.[i] ?? 0 }} d={`M${x(a, -1)} ${y(a)}L${x(a, 1)} ${y(a)}L${x(m, 1)} ${y(m)}L${x(b, 1)} ${y(b)}L${x(b, -1)} ${y(b)}L${x(m, -1)} ${y(m)}Z`} />
  })}</svg></span>
}

/** Складаний метр: знак Майстра. */
export const RuleMark = () => (
  <svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true">
    <path fill="var(--brass)" d="M1 20 12 3 16 5.500 5 22.500Z" /><path fill="var(--brass-lo)" d="M12 3 25 21 21.500 23.500 10 7Z" /><path fill="var(--brass)" d="M21 21 33 4 37 6.500 25 23.500Z" />
    <path fill="var(--ink)" d="M8.300 12.200l2 1.300-.6.900-2-1.300zM6 15.600l1.200.8-.6.900-1.200-.8zM28.300 13.200l2 1.300-.6.900-2-1.300zM26 16.600l1.200.8-.6.900-1.200-.8zM15.500 11.500l1.700-1.200.6.900-1.700 1.200z" />
  </svg>
)
export const Master = ({ children }: { children: ReactNode }) => <div className="master"><RuleMark /><p>{children}</p></div>

/** Паперовий діалог на рідному <dialog>: фокус, Esc і пастка для клавіатури від браузера. */
export function Dialog({ title, onClose, children, wide, foot, className = '' }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; foot?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    const cancel = (e: globalThis.Event) => { e.preventDefault(); close.current() }
    d.addEventListener('cancel', cancel)
    return () => { d.removeEventListener('cancel', cancel); d.close() }
  }, [])
  return (
    <dialog ref={ref} className={`paper-box${wide ? ' wide' : ''} ${className}`} aria-labelledby={id} onMouseDown={e => { if (e.target === ref.current) close.current() }}>
      <div className="paper-in">
        <header><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><button type="button" className="x" onClick={() => close.current()}>Закрити</button></header>
        <div className="paper-body">{children}</div>
        <Slip inside />
        {foot && <div className="acts paper-foot">{foot}</div>}
      </div>
    </dialog>
  )
}

/** Ряд рівних відповідей, з яких вибрано одну (або жодної). */
export function Choice<T extends string | number>({ label, value, options, onPick, hideLabel }: { label: string; value: T | null; options: readonly (readonly [T, string])[]; onPick: (v: T) => void; hideLabel?: boolean }) {
  return (
    <fieldset className="choice"><legend className={hideLabel ? 'sr' : undefined}>{label}</legend>
      <div>{options.map(([v, name]) => <button key={v} type="button" className="chip" aria-pressed={v === value} onClick={() => { sound.paper(); onPick(v) }}>{name}</button>)}</div>
    </fieldset>
  )
}

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

/** Клаптик «що сталося» з кнопкою «Повернути». Живе десять секунд. */
export function Slip({ inside }: { inside?: boolean }) {
  const { slip } = useApp().ui
  if (!slip) return null
  return (
    <div className={cx('slip', inside && 'inside')} key={slip.n}>
      <p>{slip.text}</p>
      {slip.act && <button type="button" onClick={() => { app.dropSlip(); slip.act!.run() }}>{slip.act.label}</button>}
      {slip.undo && <button type="button" onClick={() => app.undoLast()}>Повернути</button>}
    </div>
  )
}
