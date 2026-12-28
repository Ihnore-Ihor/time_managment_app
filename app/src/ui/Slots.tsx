/**
 * Гнізда справи: чотири сталі місця з малюнком замість дюжини рівних слів. Порожнє гніздо заглиблене й має назву,
 * заповнене підняте й показує, що в ньому лежить. Той самий ряд стоїть у смужці дій, у «Докладніше» й у розборі думок.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import type { Card } from '@app/rules'
import { useApp } from '../data/app.ts'
import { SLOTS, slotName, slotValue, type Slot } from '../data/slots.ts'
import { anim } from './motion.ts'
import { sound } from './sound.ts'
import { cx } from './bits.tsx'
import { t } from '@app/lang'

/** Малюнки в одну лінію, без заокруглень: аркуш календаря, пісковий годинник, човен, цвяхи з рисками. */
const PICS: Record<Slot, ReactNode> = {
  when: <><path d="M4 6h16v14H4z" /><path d="M4 10.500h16M8.500 3v5M15.500 3v5" /><path fill="currentColor" stroke="none" d="M13 13.500h4v4h-4z" /></>,
  size: <><path d="M5 3h14M5 21h14M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4" /><path fill="currentColor" stroke="none" d="M12 15.500 16 19.500H8z" /></>,
  where: <><path d="M3 15h18l-3.500 6h-11zM12 15V3" /><path fill="currentColor" stroke="none" d="M13.500 4 19.500 12.500h-6z" /></>,
  steps: <><path d="M11.500 5.500H21M11.500 12H21M11.500 18.500H21" /><path fill="currentColor" stroke="none" d="M5.500 2.500 8.500 5.500 5.500 8.500 2.500 5.500zM5.500 9 8.500 12 5.500 15 2.500 12z" /><path strokeWidth="1.500" d="M5.500 16.300 7.700 18.500 5.500 20.700 3.300 18.500z" /></>,
}
export const SlotPic = ({ of }: { of: Slot }) => <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter">{PICS[of]}</svg>

function Cell({ slot, value, on, onPick }: { slot: Slot; value: string; on?: boolean; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null), was = useRef(value), name = slotName(slot)
  // Відповідь лягає в гніздо: коротка пружина показує, куди саме.
  useEffect(() => { if (value && value !== was.current) void anim(ref.current?.querySelector('span'), [{ transform: 'translateY(-7px) scale(.94)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.34, 1.4, .64, 1)' }); was.current = value }, [value])
  return <button ref={ref} type="button" className="slot" data-slot={slot} data-set={value ? '' : undefined} aria-pressed={on} aria-label={value ? `${name}: ${value}` : name} title={value || undefined} onClick={() => { sound.play('pick'); onPick() }}><SlotPic of={slot} /><span>{value || name}</span></button>
}

/** on: яке гніздо відкрите. Без нього ряд лише веде всередину. */
export function Slots({ card, on, onPick }: { card: Card; on?: Slot; onPick: (s: Slot) => void }) {
  const { view } = useApp()
  return <div className="slots" role="group" aria-label={t('Що відомо про справу', `What's known about the task`)}>{SLOTS.map(s => <Cell key={s} slot={s} value={slotValue(view, card, s)} on={on && on === s} onPick={() => onPick(s)} />)}</div>
}

/** Рядок усередині гнізда: назва й те, що вже сказано. Поля з'являються лише після дотику, тож порожньої анкети не видно ніколи. */
export function Row({ name, value, hint, open, away, onToggle, children }: { name: string; value?: string; hint: string; open?: boolean; /** Веде в смужку дій, а не розгортається тут. */ away?: boolean; onToggle: () => void; children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  // Розгорнуте внизу інакше лишилось би за краєм вікна.
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }) }, [open])
  return <div ref={box} className={cx('prop', open && 'open')}>
    <button type="button" className="prop-b" aria-expanded={away ? undefined : !!open} onClick={() => { sound.play('pick'); onToggle() }}>
      <b>{name}</b><small data-set={value ? '' : undefined}>{value || hint}</small>
      <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.200" d={away ? 'M3.500 1 8.500 6 3.500 11' : open ? 'M1 8.500 6 3.500 11 8.500' : 'M1 3.500 6 8.500 11 3.500'} /></svg>
    </button>
    {open && <div className="prop-in">{children}</div>}
  </div>
}
