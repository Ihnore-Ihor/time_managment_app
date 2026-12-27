/**
 * Чи тримається число, яке програма рахує сама: не росте без міри, не стискається до нуля, і скільки йому треба днів.
 * Запуск: node research/stress/guess.ts. Падає, якщо обіцянку зламано. Люди вигадані.
 */
import { apply, addDays, capacityOf, dayRec, emptyWorld, freeToday, instantOf, LIMITS, look, mostFree, noteDone, openDay, setToday, weekday, type Day, type View, type World } from '../../packages/rules/src/index.ts'
import { rng } from '../../packages/rules/test/kit.ts'

interface Who { name: string; /** Справді вільні хвилини цього дня. */ has: (wd: number, r: () => number) => number; /** Яку частку можливого робить. */ does: number; /** Чи каже «сьогодні часу більше», коли відміряне скінчилось. */ says: boolean }
const people: Who[] = [
  { name: 'Рівно 4 год щодня', has: () => 240, does: 1, says: false },
  { name: 'Рівно 7 год, про зайвий час каже', has: () => 420, does: 1, says: true },
  { name: 'Має 6 год, робить годину', has: () => 360, does: 0.25, says: false },
  { name: 'Будні 2–6 год, субота або 0, або 10', has: (wd, r) => (wd < 5 ? 120 + r() * 240 : r() < 0.5 ? 0 : 600), does: 0.9, says: true },
  { name: 'Половина днів пропадає зовсім', has: (_, r) => (r() < 0.5 ? 0 : 300), does: 0.9, says: true },
  { name: 'Завжди робить до упору', has: () => 900, does: 1, says: true },
]
const WEEKS = 10, MON: Day = '2026-03-02', zone = 'Europe/Kyiv'
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!, h = (m: number) => (m / 60).toFixed(1).replace('.', ',')

function live(who: Who, seed: number) {
  const r = rng(seed), out: { wd: number; guess: number; ruler: number; worked: number; has: number; week: number }[] = []
  let world: World = emptyWorld({ auto: [0, 1, 2, 3, 4, 5, 6] }), n = 0
  for (let i = 0; i < WEEKS * 7; i++) {
    const day = addDays(MON, i), wd = weekday(day), has = who.has(wd, r), at = (min: number): View => look(world, { at: instantOf(day, min, zone, 240), zone })
    if (has <= 0) continue
    world = apply(world, openDay(at(600)))
    let v = at(600)
    const guess = freeToday(v), can = has * LIMITS.share * who.does * (0.85 + r() * 0.3)
    const work = (min: number) => { if (min >= 5) world = apply(world, noteDone(v, 'Справа', Math.round(min), () => `n${++n}`)); v = at(780) }
    const first = Math.min(can, capacityOf(v).min)
    work(first)
    if (who.says && can > first + 15 && guess) { // відміряне скінчилось, а час ще є
      world = apply(world, setToday(v, Math.min(mostFree(v, day), Math.ceil(has / 30) * 30))); v = at(780)
      work(Math.min(can, capacityOf(v).min) - first)
    }
    if (guess) out.push({ wd, guess, ruler: capacityOf(at(780)).min, worked: v.worked.get(day) ?? 0, has, week: Math.floor(i / 7) })
    if (dayRec(world, day).guess !== null && (guess && guess > LIMITS.guessMax)) throw new Error(`${who.name}: ${guess}`)
  }
  return out
}

console.log('| Людина | Справді має, год | Оцінка в перший тиждень | через 3 тижні | через 10 тижнів | найменша й найбільша | Зроблено за день, год |\n|:--|--:|--:|--:|--:|:-:|--:|')
for (const who of people) {
  const all = Array.from({ length: 12 }, (_, s) => live(who, s + 1)).flat(), wk = (from: number, to: number) => mid(all.filter(d => d.wd < 5 && d.week >= from && d.week < to).map(d => d.guess))
  const g = all.map(d => d.guess), lo = Math.min(...g), hi = Math.max(...g)
  if (lo < LIMITS.guessMin || hi > LIMITS.guessMax) throw new Error(`${who.name}: оцінка вийшла за межі, ${lo}…${hi}`)
  if (all.some(d => d.worked > 0.7 * 480 * 1.05)) throw new Error(`${who.name}: день довший за найдовший дозволений`)
  console.log(`| ${who.name} | ${h(mid(all.map(d => d.has)))} | ${h(wk(0, 1))} | ${h(wk(3, 4))} | ${h(wk(WEEKS - 2, WEEKS))} | ${h(lo)}–${h(hi)} | ${h(mid(all.map(d => d.worked)))} |`)
  if (/субота/.test(who.name)) { const sat = all.filter(d => d.wd > 4); console.log(`| те саме, вихідні | ${h(mid(sat.map(d => d.has)))} | ${h(mid(sat.filter(d => d.week < 2).map(d => d.guess)))} | ${h(mid(sat.filter(d => d.week > 2 && d.week < 5).map(d => d.guess)))} | ${h(mid(sat.filter(d => d.week >= WEEKS - 2).map(d => d.guess)))} | ${h(Math.min(...sat.map(d => d.guess)))}–${h(Math.max(...sat.map(d => d.guess)))} | ${h(mid(sat.map(d => d.worked)))} |`) }
}
