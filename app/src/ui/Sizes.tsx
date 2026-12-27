/**
 * «Скільки забере?» Швидка відповідь є одним дотиком, як і була. Хто хоче інакше, бере проміжок або своє число;
 * «не знаю» стоїть поруч і нічим не гірше: справа без оцінки теж має місце в дні.
 */
import { useState } from 'react'
import { roughOf, type Card, type Min, type Rough } from '@app/rules'
import { dur, durRange } from '../text.ts'
import { sound } from './sound.ts'
import { Act } from './bits.tsx'
import { t } from '@app/lang'

/** Відповідь: число, проміжок або «не знаю». */
export type Size = Min | Rough | null
export const sizeOf = (card: Card): Size => roughOf(card) ?? card.estimateMin

const QUICK: readonly Min[] = [15, 30, 60, 120, 240, 480]
const ROUGH: readonly Rough[] = [[15, 30], [30, 60], [60, 120], [60, 180], [120, 240], [240, 480]].map(([from, to]) => ({ from: from!, to: to! }))
/** Від 5 хвилин до 100 годин: що довша справа, то рідший крок. Точніше на око однаково не буває. */
const STEPS: readonly Min[] = ([[5, 60, 5], [75, 240, 15], [270, 720, 30], [780, 1440, 60], [1800, 3000, 300], [3600, 6000, 600]] as const).flatMap(([a, b, step]) => Array.from({ length: (b - a) / step + 1 }, (_, i) => a + i * step))

function TimePick({ label, value, over = 0, onPick }: { label: string; value: Min | null; /** Лише довше за це. */ over?: Min; onPick: (m: Min) => void }) {
  const list = value && !STEPS.includes(value) ? [...STEPS, value].sort((a, b) => a - b) : STEPS
  return <select aria-label={label} value={value ?? ''} onChange={e => { sound.play('pick'); onPick(Number(e.target.value)) }}>
    {!value && <option value="" disabled>{t('скільки', 'time')}</option>}
    {list.filter(m => m > over || m === value).map(m => <option key={m} value={m}>{dur(m)}</option>)}
  </select>
}

/**
 * live: вибране діє одразу (картка справи). Без нього свій час чекає на «Записати», бо відповідь одразу кладе справу в день.
 * rough, unknown: чи доречні тут проміжок і «не знаю». blind: скільки візьмемо, якщо людина не знає.
 */
export function Sizes({ value, onPick, live, rough = true, unknown = true, blind }: { value?: Size; onPick: (x: Size) => void; live?: boolean; rough?: boolean; unknown?: boolean; blind?: Min }) {
  const range = value && typeof value === 'object' ? value : null, exact = typeof value === 'number' ? value : null
  const [mode, setMode] = useState<'rough' | 'own' | null>(range ? 'rough' : exact && !QUICK.includes(exact) ? 'own' : null)
  const [own, setOwn] = useState<Min | null>(null), [from, setFrom] = useState<Min | null>(null), [to, setTo] = useState<Min | null>(null)
  const a = from ?? range?.from ?? null, b = to ?? range?.to ?? null, one = own ?? exact
  const pick = (x: Size, step = 0) => { sound.play('count', { step }); setOwn(null); setFrom(null); setTo(null); onPick(x) }
  const edge = (x: Min | null, y: Min | null) => { const top = x && y && y <= x ? null : y; setFrom(x); setTo(top); if (live && x && top) onPick({ from: x, to: top }) }
  const turn = (m: 'rough' | 'own') => { sound.play('pick'); setMode(mode === m ? null : m) }
  return <div className="size">
    {mode === null && <div className="sizes">{QUICK.map((m, i) => <button key={m} type="button" aria-pressed={!range && exact === m} onClick={() => pick(m, i)}>{dur(m)}</button>)}</div>}
    {mode === 'rough' && <>
      <div className="sizes">{ROUGH.map((r, i) => <button key={i} type="button" aria-pressed={range?.from === r.from && range.to === r.to} onClick={() => pick(r, i)}>{durRange(r.from, r.to)}</button>)}</div>
      <div className="by-hand">
        <span>{t('від', 'from')}</span><TimePick label={t('Щонайменше', 'At least')} value={a} onPick={m => edge(m, b)} />
        <span>{t('до', 'to')}</span><TimePick label={t('Щонайбільше', 'At most')} value={b} over={a ?? 5} onPick={m => edge(a, m)} />
        {!live && a && b && <Act main onClick={() => pick({ from: a, to: b })}>{t('Записати', 'Save')}</Act>}
      </div>
    </>}
    {mode === 'own' && <div className="by-hand">
      <TimePick label={t('Свій час', 'Custom time')} value={one} onPick={m => (live ? pick(m) : setOwn(m))} />
      {!live && own && <Act main onClick={() => pick(own)}>{t('Записати', 'Save')}</Act>}
    </div>}
    <div className="sizes how">
      {rough && <button type="button" aria-pressed={mode === 'rough'} onClick={() => turn('rough')}>{t('Приблизно', 'Roughly')}</button>}
      <button type="button" aria-pressed={mode === 'own'} onClick={() => turn('own')}>{t('Свій час', 'Custom')}</button>
      {unknown && <button type="button" aria-pressed={value === null && mode === null} onClick={() => { setMode(null); pick(null) }}>{t('Не знаю', 'Not sure')}{blind && <small>{t(`візьму ${dur(blind)}`, `use ${dur(blind)}`)}</small>}</button>}
    </div>
  </div>
}
