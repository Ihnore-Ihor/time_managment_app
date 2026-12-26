/**
 * Чи допомагає питання «чому не йде?».
 * Усе разом: node research/stress/stuck.ts   Один рядок: node research/stress/stuck.ts 2
 */
import { execFile } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { stuckMap } from '../../packages/rules/src/index.ts'
import { AVERAGE, live, type Person } from './people.ts'

const N = 60
const DAYS = 56
const ROWS: [string, Partial<Person>][] = [
  ['без питання', { tune: { returnsToAsk: 999 } }],
  ['питати після 2 повернень', { tune: { returnsToAsk: 2 } }],
  ['питати після 3 повернень', { tune: { returnsToAsk: 3 } }],
  ['питати після 4 повернень', { tune: { returnsToAsk: 4 } }],
  ['після 2: відповідає, але хід не робить', { acts: 0, tune: { returnsToAsk: 2 } }],
  ['після 2: проминає питання', { answers: 0, tune: { returnsToAsk: 2 } }],
  ['після 2: занижує час у 2 рази', { bias: 2, tune: { returnsToAsk: 2 } }],
  ['після 2: перешкод немає взагалі', { stuck: 0, tune: { returnsToAsk: 2 } }],
  ['після 3: перешкод немає взагалі', { stuck: 0 }],
  ['після 2: перешкода в кожній третій справі', { stuck: 0.35, tune: { returnsToAsk: 2 } }],
]
function row(name: string, set: Partial<Person>): string {
  const p = { ...AVERAGE, ...set, tune: { ...AVERAGE.tune, ...set.tune } }
  let cleared = 0, asks = 0, wrong = 0, sa = 0, done = 0, touches = 0, answers = 0, main = 0, skips = 0
  for (let s = 1; s <= N; s++) {
    const { tally: t, at } = live(p, DAYS, s * 7919)
    asks += t.asks; wrong += t.falseAsks; cleared += t.cleared; sa += t.stuckAll; done += t.done; touches += t.touches; skips += t.skips
    const m = stuckMap(at); answers += m.total; if (m.main) main++
  }
  const w = DAYS / 7
  const pc = (a: number, b: number) => (b ? `${Math.round(100 * a / b)} %` : '-')
  return `| ${name} | ${(asks / N / w).toFixed(1)} | ${pc(wrong, asks)} | ${pc(cleared, sa)} | ${(done / N / w).toFixed(1)} | ${(skips / N / w).toFixed(1)} | ${(touches / N / w / 5).toFixed(1)} | ${(answers / N).toFixed(1)} | ${pc(main, N)} |`
}
if (process.argv[2]) console.log(row(...ROWS[Number(process.argv[2])]!))
else {
  const out: string[] = []
  let next = 0
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let i = next++; i < ROWS.length; i = next++) {
      out[i] = await new Promise<string>((ok, bad) => execFile(process.execPath, [import.meta.filename, String(i)], (e, o) => (e ? bad(e) : ok(o.trim()))))
    }
  }))
  console.log(`${N} вигаданих людей, ${DAYS} днів\n`)
  console.log('| Як питаємо | Питань на тиждень | З них зайвих | Перешкоду прибрано | Справ на тиждень | «Дай іншу» на тиждень | Дотиків у будень | Відповідей за 8 тижнів | Видно головну причину |')
  console.log('| :-- | --: | --: | --: | --: | --: | --: | --: | --: |')
  console.log(out.join('\n'))
}
