/** Вибір годин. Налаштування й «Чому стільки?» беруть той самий список, щоб одне місце не заперечувало інше. */
import { LIMITS, type Min } from '@app/rules'
import { dur } from '../text.ts'

const LONGEST = 720
const STEPS: readonly Min[] = Array.from({ length: LONGEST / LIMITS.freeStep + 1 }, (_, i) => i * LIMITS.freeStep)

/** own: числа поза кроком, що вже були тут (давніший запис, інший пристрій). Їх видно й після того, як вибрано інше. */
export function HourPick({ value, own = [], label, zero, can, onPick }: { value: Min; own?: readonly Min[]; label?: string; /** Як зветься нуль. */ zero: string; can?: (m: Min) => boolean; onPick: (m: Min) => void }) {
  const list = [...new Set([...STEPS, ...own, value])].sort((a, b) => a - b)
  return <select value={value} aria-label={label} onChange={e => onPick(Number(e.target.value))}>{list.map(m => <option key={m} value={m} disabled={can && !can(m)}>{m ? dur(m) : zero}</option>)}</select>
}
