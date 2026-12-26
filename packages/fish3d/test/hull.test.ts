import { describe, expect, it } from 'vitest'
import { HULLS, MAX_ROWS, ends, planHull, side, slice } from '../src/hull.ts'
import { hullFor, progress, weightFromHours, type Goal, type HullKind } from '../src/types.ts'

const goal = (sizes: number[], kind?: HullKind): Goal => ({ id: 'g', name: 'Ціль', kind, sections: sizes.map((n, i) => ({ id: `s${i}`, name: `${i}`, planks: Array.from({ length: n }, (_, k) => ({ id: `s${i}p${k}`, state: k % 3 ? 'idea' : 'done', weight: ((k % 3) + 1) as 1 | 2 | 3 })) })) })

describe('човен із даних', () => {
  it('кожна справа має рівно одне місце, місця не накладаються', () => {
    for (const kind of Object.keys(HULLS) as HullKind[]) for (const sizes of [[1], [4, 4, 5, 3, 3], [0, 2, 13], [30, 1, 1, 1, 1, 1, 1, 1]]) {
      const g = goal(sizes, kind), p = planHull(g)
      for (const s of p.sections) {
        expect(s.planks.map((q) => q.id).sort()).toEqual(g.sections[s.index].planks.map((q) => q.id).sort())
        for (const a of s.planks) {
          expect(a.x0).toBeGreaterThanOrEqual(s.x0 - 1e-9); expect(a.x1).toBeLessThanOrEqual(s.x1 + 1e-9)
          expect(a.v0).toBeGreaterThanOrEqual(-1e-9); expect(a.v1).toBeLessThanOrEqual(1 + 1e-9)
          for (const b of s.planks) if (a !== b) expect(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-9 && Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0) > 1e-9).toBe(false)
        }
        const cols = new Set(s.planks.map((q) => q.x0)); for (const c of cols) expect(s.planks.filter((q) => q.x0 === c).length).toBeLessThanOrEqual(MAX_ROWS)
      }
    }
  })
  it('зміна стану не рухає дошки', () => {
    const a = goal([4, 5]), b: Goal = { ...a, sections: a.sections.map((s) => ({ ...s, planks: s.planks.map((q) => ({ ...q, state: 'done' })) })) }
    const at = (g: Goal) => planHull(g).sections.flatMap((s) => s.planks.map((q) => [q.id, q.x0, q.x1, q.v0, q.v1]))
    expect(at(b)).toEqual(at(a))
    expect(planHull(b).sections.every((s) => s.done)).toBe(true)
  })
  it('порожній відсік не вважається обшитим, порожня ціль не ламає корпус', () => {
    expect(planHull(goal([0, 2])).sections[0].done).toBe(false)
    expect(planHull(goal([])).frames.length).toBeGreaterThan(1)
  })
  it('борт іде від скули до планширу по обидва боки', () => {
    for (const kind of Object.keys(HULLS) as HullKind[]) { const x = 0, q = slice(kind, x), [a, b] = ends(kind); expect(a).toBeLessThan(b); expect(side(kind, x, 0, 1)[2]).toBeCloseTo(q.cw); expect(side(kind, x, 1, -1)[2]).toBeCloseTo(-q.gw); expect(side(kind, x, 1, 1)[1]).toBeCloseTo(q.gy) }
  })
  it('вага з годин і поступ', () => {
    expect([0.25, 1.5, 5].map(weightFromHours)).toEqual([1, 2, 3])
    expect(progress(goal([3, 3]))).toEqual({ done: 2, all: 6 })
    expect(['shalanda', 'chaika', 'barkas']).toContain(hullFor(goal([1, 1, 1, 1, 1, 1, 1])))
  })
})
