import { describe, expect, it } from 'vitest'
import { FOV, distance, isTall, nearest, viewOf } from '../src/stations.ts'
import { flatShapes, frameOf, isStern, sternPoint } from '../src/flat/layout.ts'
import { DAY, NIGHT, readPalette } from '../src/theme.ts'
import { ribs, SIGN_POLYS } from '../src/bone.ts'
import { MARKS, MATERIALS, MODELS } from '../src/volume/models.ts'
import { HARBOUR_MAX } from '../src/volume/world.ts'
import { model } from '../src/volume/geo.ts'
import { describe as say, labelsOf } from '../src/Sea.tsx'
import { SEA, finished } from '../demo/data.ts'
import { shownLoad, type Station } from '../src/types.ts'

const ALL: Station[] = ['yard', 'harbour', 'pier', 'deep', 'bone'], SIZES = [[390, 844], [320, 568], [820, 1180], [1180, 820], [1440, 900], [2560, 1080]]

describe('камера', () => {
  it('потрібний шматок світу влазить у кожен екран', () => {
    for (const s of ALL) for (const [w, h] of SIZES) { const v = viewOf(s, w / h), d = distance(v, w / h), H = 2 * Math.tan((FOV * Math.PI) / 360) * d; expect(H).toBeGreaterThanOrEqual(v.h - 1e-6); expect(H * (w / h)).toBeGreaterThanOrEqual(v.w - 1e-6) }
  })
  it('на телефоні верф видно з корми', () => { expect(viewOf('yard', 390 / 844).turn).toBe(180); expect(isTall(390 / 844)).toBe(true) })
  it('найближчий предмет, а далі за межу нічого', () => {
    const s = [{ hit: 'a', pts: [[0, 0], [100, 0]] as [number, number][] }, { hit: 'b', pts: [[50, 40]] as [number, number][] }]
    expect(nearest(s, 50, 10, 60)).toBe('a'); expect(nearest(s, 50, 35, 60)).toBe('b'); expect(nearest(s, 50, 200, 60)).toBeNull()
  })
})
describe('плаский двійник', () => {
  it('має ті самі предмети, що й дані, і всі вони на екрані', () => {
    for (const [W, H] of SIZES) {
      const of = (s: Station) => flatShapes(s, SEA, W, H)
      expect(of('yard').shapes.map((q) => q.hit.id)).toEqual(SEA.goal!.sections.map((q) => q.id))
      expect(of('bone').shapes.map((q) => q.hit.id)).toEqual(SEA.stuck!.causes.map((q) => q.id))
      expect(new Set(of('harbour').shapes.map((q) => q.hit.id))).toEqual(new Set(SEA.harbour!.map((q) => q.id)))
      expect(of('deep').shapes).toHaveLength(SEA.thoughts!.length)
      for (const s of ['yard', 'bone'] as const) for (const a of of(s).anchors) { expect(a.x).toBeGreaterThan(0); expect(a.x).toBeLessThan(W); expect(a.y).toBeGreaterThan(0); expect(a.y).toBeLessThan(H) }
    }
  })
  it('з корми далекий відсік вищий за ближній', () => {
    expect(isStern('yard', SEA, 390, 600)).toBe(true); expect(isStern('yard', { ...SEA, goal: finished(SEA.goal!) }, 390, 600)).toBe(false)
    const y = flatShapes('yard', SEA, 390, 600).anchors.map((a) => a.y); expect([...y].sort((a, b) => b - a)).toEqual(y)
    expect(sternPoint([2, 0, 1])[0]).toBeLessThan(sternPoint([-2, 0, 1])[0])
  })
  it('кадр зберігає пропорції', () => { for (const s of ALL) for (const [W, H] of SIZES) { const f = frameOf(s, W, H); expect(f.w * f.k).toBeCloseTo(W); expect(f.h * f.k).toBeCloseTo(H) } })
})
describe('кістка', () => {
  it('ребер стільки, скільки причин, від трьох до восьми', () => { for (const n of [3, 5, 8]) expect(ribs(n)).toHaveLength(n) })
  it('знак складається з вугільних полігонів', () => { expect(SIGN_POLYS.length).toBeGreaterThan(5); for (const p of SIGN_POLYS) expect(p.length).toBeGreaterThanOrEqual(3) })
  it('слово «кістка» є лише там, де їй місце', () => {
    expect(say(SEA, 'yard')).not.toMatch(/кістк/i); expect(say(SEA, 'deep')).not.toMatch(/кістк/i); expect(say({ ...SEA, goal: finished(SEA.goal!) }, 'yard')).toMatch(/кістк/i)
  })
})
describe('причал', () => {
  it('перевантажений день не топить човна', () => { expect([undefined, 0, 0.3, 1.25].map((load) => shownLoad({ load }))).toEqual([0.5, 0, 0.3, 0.6]) })
})
describe('підписи', () => {
  it('є кнопкою для кожного предмета й кажуть стан словами', () => {
    expect(labelsOf(SEA, 'yard').map((l) => l.note)).toEqual(['обшито', '2 з 4', '1 з 5', '1 з 3', 'на аркуші'])
    expect(labelsOf(SEA, 'bone')).toHaveLength(5); expect(labelsOf(SEA, 'deep')).toHaveLength(0)
    expect(labelsOf({ harbour: Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, name: `${i}`, sections: [] })) }, 'harbour')).toHaveLength(HARBOUR_MAX)
  })
})
describe('кольори', () => {
  it('CSS-змінна перекриває, решта лишається', () => {
    const g = globalThis as { getComputedStyle?: unknown }, was = g.getComputedStyle
    g.getComputedStyle = () => ({ getPropertyValue: (n: string) => ({ '--sea-lamp': ' #ff0000 ', '--sea-mat-paper': '#ffffff', '--sea-sky-top': '#010203' } as Record<string, string>)[n] ?? '' })
    const p = readPalette({} as Element, NIGHT); g.getComputedStyle = was
    expect([p.lamp, p.mats.paper, p.skyTop, p.fog, p.mats.wood]).toEqual(['#ff0000', '#ffffff', '#010203', NIGHT.fog, NIGHT.mats.wood])
    expect(NIGHT.mats.paper).not.toBe('#ffffff')
  })
  it('палітра пікселів уміщується в шейдер, матеріали моделей мають колір', () => { for (const p of [NIGHT, DAY]) { expect(p.pixels.length).toBeLessThanOrEqual(32); for (const m of MATERIALS) expect(p.mats[m], m).toMatch(/^#/) } })
})
describe('моделі з Blender', () => {
  it('розпаковуються без битих чисел', () => { for (const n of Object.keys(MODELS)) { const g = model(n, NIGHT), a = g.attributes.position.array; expect(g.index!.count % 3, n).toBe(0); for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) throw new Error(n); g.dispose() } })
  it('загальна кількість трикутників у межах', () => { expect(Object.values(MODELS).reduce((s, m) => s + m.t, 0)).toBeLessThan(22000); expect(MARKS.yard.fire).toHaveLength(3) })
})
