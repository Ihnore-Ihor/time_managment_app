import { describe, expect, it } from 'vitest'
import { G, RIPPLES, SEA, SWELL, WAVES, flame, glsl, height, hullOf, omega, pulse, ride } from '../src/tide.ts'

const seconds = (n: number, f: (t: number) => number) => Array.from({ length: n * 10 }, (_, i) => f(i / 10))
const top = (l: number[]) => Math.max(...l.map(Math.abs)), DEG = 180 / Math.PI
const work = hullOf(4.13, 1.26), sea = (t: number) => ride(work, -2, 0.9, 0.1, t, SEA)

describe('хвилі', () => {
  it('довша біжить швидше, а час її проходження росте як корінь із довжини', () => {
    const all = [SWELL, ...WAVES, ...RIPPLES], speed = all.map((w) => omega(w) / w.k)
    expect(speed).toEqual([...speed].sort((a, b) => b - a))
    expect(omega({ k: 1 }) / omega({ k: 4 })).toBeCloseTo(0.5); expect(omega({ k: 1 }) ** 2).toBeCloseTo(G)
  })
  it('море набігає групами: тихіше й бурхливіше по черзі', () => {
    const top20 = Array.from({ length: 12 }, (_, i) => top(seconds(6, (t) => height(0, 0, t + i * 6, SEA))))
    expect(Math.max(...top20) / Math.min(...top20)).toBeGreaterThan(1.4)
  })
  it('шейдер рахує ту саму поверхню, що й човни', () => {
    const f = new Function('p', 'uTime', 'sin', `return ${glsl(WAVES, (w) => `${w.amp}*sin(${w.arg})`)}`) as (p: { x: number; y: number }, t: number, s: typeof Math.sin) => number
    for (const [x, z, t] of [[0, 0, 0], [-2, 0.9, 12.3], [7.5, -8, 640]]) expect(f({ x, y: z }, t, Math.sin) * SEA).toBeCloseTo(height(x, z, t, SEA), 3)
  })
})
describe('човен', () => {
  it('ледь похитується: кілька десятих градуса мало, більше трьох забагато', () => {
    const roll = top(seconds(300, (t) => sea(t).roll)) * DEG, pitch = top(seconds(300, (t) => sea(t).pitch)) * DEG
    expect(roll).toBeGreaterThan(1); expect(roll).toBeLessThan(3); expect(pitch).toBeGreaterThan(0.4); expect(pitch).toBeLessThan(2)
  })
  it('велике судно на тій самій хвилі спокійніше за мале', () => {
    const lift = (k: number) => top(seconds(200, (t) => ride(hullOf(4 * k, 1.3 * k), 0, 0, 0.1, t, SEA).heave))
    expect(lift(3)).toBeLessThan(lift(1)); expect(lift(0.05)).toBeCloseTo(top(seconds(200, (t) => height(0, 0, t, SEA))), 2)
  })
  it('без хвиль стоїть', () => { const r = ride(work, 1, 2, 0.3, 50, 0); expect([r.heave, r.pitch, r.roll].map(Math.abs)).toEqual([0, 0, 0]) })
})
describe('живе', () => {
  it('медуза стискається п\'яту частину часу й третину шляху пропливає вже після поштовху', () => {
    expect(pulse(0).squeeze).toBe(0); expect(pulse(0.2).squeeze).toBeCloseTo(1); expect(pulse(0.6).squeeze).toBe(0)
    expect(1 - pulse(0.45).rise).toBeGreaterThan(0.25); expect(pulse(0.9999).rise).toBeCloseTo(1, 2)
    const l = Array.from({ length: 100 }, (_, i) => pulse(i / 100).rise); expect(l).toEqual([...l].sort((a, b) => a - b))
  })
  it('вогонь дихає в межах', () => { expect(top(seconds(200, (t) => flame(t, 3)))).toBeLessThanOrEqual(1) })
})
