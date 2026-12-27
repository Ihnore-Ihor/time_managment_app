import { expect, test } from 'vitest'
import { parseThought } from '../src/data/parse.ts'
import { facts, NOW, PLAIN, READS } from './phrases.ts'

const read = (s: string) => { const t = parseThought(s, NOW.day, NOW)!; return `${t.title} | ${facts(t)}`.replace(/ \| $/, '') }
const lines = (s: string) => s.trim().split('\n')

for (const [name, text] of Object.entries(READS)) test(`читається: ${name}`, () => {
  const all = lines(text).map(l => l.split(' => '))
  expect(all.map(([s]) => `${s} => ${read(s!)}`)).toEqual(all.map(([s, want]) => `${s} => ${want}`))
})
for (const [name, text] of Object.entries(PLAIN)) test(`лишається як є: ${name}`, () => {
  expect(lines(text).map(read)).toEqual(lines(text))
})
