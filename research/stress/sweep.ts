/**
 * Прогони багатьох вигаданих людей: чи витримують числа правил різне життя.
 * Усе разом: node research/stress/sweep.ts   Одна таблиця: node research/stress/sweep.ts share
 */
import { execFile } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { forecastOf, liveCards, stageOf } from '../../packages/rules/src/index.ts'
import { AVERAGE, live, type Person } from './people.ts'

const N = 40
type Row = [string, Partial<Person>, number?]
const T: Record<string, { title: string; rows: Row[] }> = {
  share: {
    title: 'Яку частку вільного часу віддавати під план',
    rows: ([['звичайна', {}], ['занижує вдвічі', { bias: 2 }], ['купа чужого термінового', { fires: 0.8, fireMin: 100 }]] as const)
      .flatMap(([n, p]) => [0.6, 0.7, 0.8, 1].map(share => [`${n}, частка ${share}`, { ...p, tune: { share } }] as Row)),
  },
  k: {
    title: 'Чи вчиться поправка часу',
    rows: [
      ['таймер завжди', { bias: 2, timer: 1, tap: 0 }], ['таймер інколи, дотики чесні', { bias: 2 }], ['лише дотики, чесні', { bias: 2, timer: 0, tap: 1 }],
      ['лише дотики, завжди «близько»', { bias: 2, timer: 0, tap: 1, lazyTap: true }], ['ніколи нічого', { bias: 2, timer: 0, tap: 0 }],
      ['оцінює точно', { bias: 1, timer: 1, tap: 0 }], ['перебільшує', { bias: 0.7, timer: 1, tap: 0 }],
    ],
  },
  old: {
    title: 'Числа до випробувань проти чисел після',
    rows: ([['звичайна', {}], ['занижує вдвічі', { bias: 2 }], ['купа чужого термінового', { fires: 0.8, fireMin: 100 }], ['часто без сил', { tired: 0.35 }]] as const)
      .flatMap(([n, p]) => [[`${n}, було`, { ...p, tune: { restMin: 0, borrowPer: 0, gapCounts: 1000, proposeFill: 1, coldDays: 99 } }], [`${n}, стало`, p]] as Row[]),
  },
  age: {
    title: 'Чи не росте купа',
    rows: ([['3 нові на день', { inflow: 3 }], ['6 нових на день', { inflow: 6 }], ['6 нових, без оглядів', { inflow: 6, reviews: false }]] as const)
      .flatMap(([n, p]) => [30, 60].map(staleDays => [`${n}, тоне через ${staleDays} днів`, { ...p, tune: { staleDays } }, 84] as Row)),
  },
}
function row([name, set, days = 42]: Row): string {
  const p = { ...AVERAGE, ...set, tune: { ...AVERAGE.tune, ...set.tune } }
  let over = 0, early = 0, wd = 0, done = 0, touches = 0, od = 0, hour = 0, pool = 0, seen = 0, max = 0, due = 0, dueAll = 0, load = 0, n = 0
  for (let s = 1; s <= N; s++) {
    const { tally: t, at } = live(p, days, s * 7919)
    over += t.overfull; wd += t.loads.length; done += t.done; touches += t.touches; od += t.overDays; max = Math.max(max, t.maxTouches)
    due += t.dueMissed; dueAll += t.dueAll
    load += t.loads.reduce((a, b) => a + b, 0); n += t.loads.length
    const list = liveCards(at)
    pool += list.length; seen += list.filter(c => stageOf(at, c) !== 'stale').length
    const any = Object.values(at.world.cards)[0]!
    hour += forecastOf(at, { ...any, state: 'open', estimateMin: 60, type: null, timebox: false }).min
  }
  void early
  const w = days / 7
  const pc = (a: number, b: number) => (b ? `${Math.round(100 * a / b)} %` : '-')
  return `| ${name} | ${pc(over, wd)} | ${(done / N / w).toFixed(1)} | ${pc(od, wd)} | ${pc(due, dueAll)} | ${Math.round(hour / N)} | ${(load / n / 60).toFixed(1)} | ${Math.round(seen / N)} з ${Math.round(pool / N)} | ${(touches / wd).toFixed(1)} |`
}
const [which, idx] = process.argv.slice(2)
if (idx) console.log(row(T[which!]!.rows[Number(idx)]!))
else {
  const jobs = Object.entries(T).filter(([k]) => !which || k === which).flatMap(([k, t]) => t.rows.map((_, i) => ({ k, i })))
  const out = new Map<string, string>()
  let next = 0
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let j = jobs[next++]; j; j = jobs[next++]) {
      const { k, i } = j
      out.set(`${k}${i}`, await new Promise<string>((ok, bad) => execFile(process.execPath, [import.meta.filename, k, String(i)], (e, o) => (e ? bad(e) : ok(o.trim())))))
    }
  }))
  for (const [k, t] of Object.entries(T)) {
    if (which && which !== k) continue
    console.log(`\n### ${t.title}\n\n| Людина | Днів, де план не вліз у справжній час | Справ на тиждень | Днів понад межу | Закрито після строку | «Година» показується як, хв | План дня, год | Видно з усіх відкритих | Дотиків на день |\n| :-- | --: | --: | --: | --: | --: | --: | --: | --: |`)
    t.rows.forEach((_, i) => console.log(out.get(`${k}${i}`)))
  }
}
