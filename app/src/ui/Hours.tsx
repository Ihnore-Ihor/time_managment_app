/** Вибір годин. Налаштування й «Чому стільки?» беруть той самий список, щоб одне місце не заперечувало інше. */
import { LIMITS, type Min } from '@app/rules'
import { dur } from '../text.ts'

const LONGEST = 720
const STEPS: readonly Min[] = Array.from({ length: LONGEST / LIMITS.freeStep + 1 }, (_, i) => i * LIMITS.freeStep)

/** own: числа поза кроком, що вже були тут (давніший запис, інший пристрій). Їх видно й після того, як вибрано інше. */
export function HourPick({ value, own = [], label, zero, auto, can, onPick }: { /** Число, яке рахує програма. Стоїть першим і позначене «≈». */ auto?: { on: boolean; min: Min; can?: boolean; pick: () => void }; value: Min; own?: readonly Min[]; label?: string; /** Як зветься нуль. */ zero: string; can?: (m: Min) => boolean; onPick: (m: Min) => void }) {
  const list = [...new Set([...STEPS, ...own, value])].sort((a, b) => a - b)
  return <select value={auto?.on ? 'auto' : value} aria-label={label} onChange={e => (e.target.value === 'auto' ? auto!.pick() : onPick(Number(e.target.value)))}>
    {auto && <option value="auto" disabled={auto.can === false}>≈ {dur(auto.min)}</option>}{list.map(m => <option key={m} value={m} disabled={can && !can(m)}>{m ? dur(m) : zero}</option>)}
  </select>
}
