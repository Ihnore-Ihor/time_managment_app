// Маленький човен згори для картки, вкладки чи списку: носом угору, відсіки смугами.
import type { Goal } from '../types.ts'

/** section позначає відсік, якому належить картка. Стан видно заповненням, а не лише кольором. */
export function BoatIcon({ goal, section, size = 24, title }: { goal: Pick<Goal, 'sections'>; section?: string; size?: number; title?: string }) {
  const n = Math.max(1, goal.sections.length), w = (t: number) => 7.4 * Math.min(1, 0.72 + t * 0.7) * Math.max(0, 1 - Math.max(0, t - 0.45) ** 1.7 / 0.36) // t від корми до носа
  const y = (t: number) => 22.5 - t * 21, N = 18
  const edge = (a: number, b: number) => { const p: string[] = []; for (let i = 0; i <= N; i++) { const t = a + ((b - a) * i) / N; p.push(`${(12 - w(t)).toFixed(2)} ${y(t).toFixed(2)}`) } for (let i = N; i >= 0; i--) { const t = a + ((b - a) * i) / N; p.push(`${(12 + w(t)).toFixed(2)} ${y(t).toFixed(2)}`) } return `M${p.join('L')}Z` }
  return <svg width={size} height={size} viewBox="0 0 24 24" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
    <path d={edge(0, 1)} fill="none" stroke="currentColor" strokeWidth={1.3} />
    {goal.sections.map((s, i) => { const k = s.planks.length ? s.planks.filter((p) => p.state === 'done').length / s.planks.length : 0, a = i / n, g = 0.018, on = s.id === section; return k > 0 || on ? <path key={s.id} d={edge(a + g, a + (1 / n) * (on ? 1 : k) - g)} fill={on ? 'var(--lamp, #f0b45c)' : 'var(--wood, #9c7750)'} /> : null })}
  </svg>
}
