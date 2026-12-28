/** Дрібні спільні частини: кнопка дії, метр Майстра, діалог. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { sound } from './sound.ts'
import { app, KEEP_MS, local, useApp } from '../data/app.ts'
import { t } from '@app/lang'
import type { PartId } from '../guide/entries.ts'

export function Act({ children, note, main, first, onClick, disabled, autoFocus, type = 'button' }: { children: ReactNode; note?: ReactNode; main?: boolean; /** Сюди стає фокус, коли смужку відкрито з клавіатури. */ first?: boolean; onClick?: () => void; disabled?: boolean; autoFocus?: boolean; type?: 'button' | 'submit' }) {
  return <button type={type} className={main ? 'act main' : 'act'} data-first={first || undefined} onClick={onClick} disabled={disabled} autoFocus={autoFocus}><span>{children}</span>{note && <small>{note}</small>}</button>
}

/** Розділ налаштувань. */
export const Part = ({ title, id, children }: { title: string; /** Щоб довідник міг показати саме сюди. */ id?: PartId; children: ReactNode }) => <section className="part" data-part={id}><h3 tabIndex={id && -1}>{title}</h3>{children}</section>

/** Складаний метр: знак Майстра. */
export const RuleMark = () => (
  <svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true">
    <path fill="var(--brass)" d="M1 20 12 3 16 5.500 5 22.500Z" /><path fill="var(--brass-lo)" d="M12 3 25 21 21.500 23.500 10 7Z" /><path fill="var(--brass)" d="M21 21 33 4 37 6.500 25 23.500Z" />
    <path fill="var(--ink)" d="M8.300 12.200l2 1.300-.6.900-2-1.300zM6 15.600l1.200.8-.6.900-1.200-.8zM28.300 13.200l2 1.300-.6.900-2-1.300zM26 16.600l1.200.8-.6.900-1.200-.8zM15.500 11.500l1.700-1.200.6.900-1.700 1.200z" />
  </svg>
)
/** Майстер каже одне речення. Першого разу називає себе, далі його впізнають за метром і підписом. */
export function Master({ children }: { children: ReactNode }) {
  const [first] = useState(() => !local.get('master'))
  useEffect(() => { if (first) local.set('master', '1') }, [first])
  return <div className="master"><RuleMark /><div><small>{first ? t('Майстер, тут він міряє час', 'The Shipwright, who measures time here') : t('Майстер', 'Shipwright')}</small><p>{children}</p></div></div>
}

/** Паперовий діалог на рідному <dialog>: фокус, Esc і пастка для клавіатури від браузера. */
export function Dialog({ title, onClose, onEsc, children, wide, foot, className = '', scroll }: { /** Esc робить лише крок назад, коли є куди. */ onEsc?: () => void; /** Діалог лише з текстом: гортати його має й клавіатура. */ scroll?: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean; foot?: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  const close = useRef(onClose), esc = useRef(onEsc)
  close.current = onClose; esc.current = onEsc
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    // Другий Esc поспіль браузер може не дати спинити: тоді вікно зачиняється зовсім.
    const cancel = (e: globalThis.Event) => { const step = e.cancelable && esc.current; e.preventDefault(); (step || close.current)() }
    d.addEventListener('cancel', cancel)
    return () => { d.removeEventListener('cancel', cancel); d.close() }
  }, [])
  return (
    <dialog ref={ref} className={`paper-box${wide ? ' wide' : ''} ${className}`} aria-labelledby={id} onMouseDown={e => { if (e.target === ref.current) close.current() }}>
      <div className="paper-in">
        <header><h2 id={id} tabIndex={-1} autoFocus>{title}</h2><button type="button" className="x" onClick={() => close.current()}>{t('Закрити', 'Close')}</button></header>
        <div className="paper-body" tabIndex={scroll ? 0 : undefined}>{children}</div>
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
      <div>{options.map(([v, name]) => <button key={v} type="button" className="chip" aria-pressed={v === value} onClick={() => { sound.play('pick'); onPick(v) }}>{name}</button>)}</div>
    </fieldset>
  )
}

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export const newsWords = () => t('Є новіша програма', 'A newer version is ready')
/** Рядок про нову версію. Десять секунд йдуть від першого руху людини перед ним, а не від появи: вікно могло стояти без неї. */
function News() {
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined
    const here = () => { wait ??= setTimeout(() => app.quietNews(), KEEP_MS) }, gone = () => { if (document.hidden) { clearTimeout(wait); wait = undefined } }
    const signs = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const
    for (const e of signs) addEventListener(e, here, { passive: true })
    document.addEventListener('visibilitychange', gone)
    return () => { clearTimeout(wait); for (const e of signs) removeEventListener(e, here); document.removeEventListener('visibilitychange', gone) }
  }, [])
  return (
    <div className="slip">
      <p>{newsWords()}</p>
      <button type="button" onClick={() => app.takeNews()}>{t('Оновити', 'Update')}</button>
    </div>
  )
}

/** Клаптик «що сталося» з кнопкою «Повернути». Живе десять секунд. */
export function Slip({ inside }: { inside?: boolean }) {
  const { slip, news } = useApp().ui
  // Нова версія не поспішає: спершу слово про те, що людина щойно зробила.
  if (!slip) return inside || news !== 'call' ? null : <News />
  return (
    <div className={cx('slip', inside && 'inside')} key={slip.n}>
      <p>{slip.text}</p>
      {slip.act && <button type="button" onClick={() => { app.dropSlip(); slip.act!.run() }}>{slip.act.label}</button>}
      {slip.undo && <button type="button" onClick={() => app.undoLast()}>{t('Повернути', 'Undo')}</button>}
    </div>
  )
}
