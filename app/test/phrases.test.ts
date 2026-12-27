import { expect, test } from 'vitest'
import { parseThought, type Choice } from '../src/data/parse.ts'
import { facts, MAYBE, NOW, PLAIN, READS } from './phrases.ts'

const with_ = (no: string[] = [], yes: string[] = []): Choice => ({ no: new Set(no), yes: new Set(yes) })
const parse = (s: string, choice?: Choice) => parseThought(s, NOW.day, NOW, choice)!
const read = (s: string) => { const t = parse(s); return `${t.title} | ${facts(t)}`.replace(/ \| $/, '') }
const lines = (s: string) => s.trim().split('\n')

for (const [name, text] of Object.entries(READS)) test(`читається: ${name}`, () => {
  const all = lines(text).map(l => l.split(' => '))
  expect(all.map(([s]) => `${s} => ${read(s!)}`)).toEqual(all.map(([s, want]) => `${s} => ${want}`))
})
for (const [name, text] of Object.entries(PLAIN)) test(`лишається як є: ${name}`, () => {
  expect(lines(text).map(read)).toEqual(lines(text))
})
test('неясне лише пропонується, а після згоди діє', () => {
  for (const l of lines(MAYBE)) {
    const [s, want] = l.split(' => ') as [string, string], t = parse(s), m = t.marks.filter(x => !x.on)
    expect(`${s} => ${m.map(x => `${x.kind} | ${x.words}`).join()}`).toBe(l)
    expect(facts(t), s).toBe('')
    const yes = parse(s, with_([], [m[0]!.key]))
    expect(facts(yes), `${want} після згоди`).not.toBe('')
    expect(yes.marks.find(x => x.key === m[0]!.key)?.on, s).toBe(true)
  }
})
test('скасувати можна все, і тоді записане лишається словами', () => {
  const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim()
  for (const l of Object.values(READS).flatMap(lines)) {
    const s = l.split(' => ')[0]!, no: string[] = []
    let t = parse(s)
    // Скасоване могло поступитись іншому здогадові, тож знімаємо, доки щось діє.
    for (let k = 0; k < 8 && t.marks.some(m => m.on); k++) { no.push(...t.marks.filter(m => m.on).map(m => m.key)); t = parse(s, with_(no)) }
    expect(`${s}: ${facts(t)}`).toBe(`${s}: `)
    expect(bare(s).endsWith(bare(t.title)), `${s} => ${t.title}`).toBe(true)
    if (!/^(нагада|remind)/i.test(s)) expect(bare(t.title)).toBe(bare(s))
  }
})
test('скасоване одне не чіпає решти', () => {
  const s = 'Стоматолог у пʼятницю о 14:30 на 40 хв', t = parse(s), key = (k: string) => t.marks.find(m => m.kind === k)!.key
  expect(facts(t)).toBe('at 12-25 14:30 est 40')
  expect([parse(s, with_([key('size')]))].map(x => `${x.title} | ${facts(x)}`)).toEqual(['Стоматолог на 40 хв | at 12-25 14:30'])
  expect([parse(s, with_([key('clock')]))].map(x => `${x.title} | ${facts(x)}`)).toEqual(['Стоматолог о 14:30 | on 12-25 est 40'])
  // Дня не стало, тож і година лишається словами: вигадувати інший день не можна.
  expect([parse(s, with_([key('day')]))].map(x => `${x.title} | ${facts(x)}`)).toEqual(['Стоматолог у пʼятницю о 14:30 | est 40'])
})
test('«о 7» можна перевести на вечір одним дотиком', () => {
  const t = parse('Тренування завтра о 7'), alt = t.marks.find(m => m.kind === 'alt')!
  expect([t.at?.min, alt.min]).toEqual([7 * 60, 19 * 60])
  const u = parse('Тренування завтра о 7', with_([], [alt.key]))
  expect([u.title, u.at?.min, u.marks.find(m => m.kind === 'alt')?.min]).toEqual(['Тренування', 19 * 60, 7 * 60])
})
