/** Випадкові люди тиснуть що завгодно в будь-якому порядку. Обіцянки мають триматися завжди. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  accept, addDays, another, answered, around, askLeft, asks, apply, awayHits, borrow, borrowDays, cleanStart, closeDay, comeBack, cut, dayBroke, dayState, deadlines, emptyWorld, endOffDays, enough, finish, fixSession,
  forgotten, goalDates, hazeAsk, instantOf, joinBack, keep, later, letGo, link, look, lowPower, newCard, newDirection, newGoal, nextRing, noteDone, notYet, openDay, opponent, paceState, pickOne, place, placeMany,
  powerBack, estimated, proposeDay, reopen, restore, reviewList, ringing, running, said, scout, setEvent, setFree, setGoal, setHours, setOutside, setPace, setStrict, setToday, sleep, sleepGoal, smaller, soon, start, stop, stuckBecause, stuckMap, stuckToAsk,
  suggestTune, swap, takeOffDays, tell, tellLeft, timer, todayParts, undo, waitFor, waitOn, weekHours, weekState, welcome,
  type Change, type StuckWhy, type World,
} from '../src/index.ts'
import { emptyDay, emptyWeek } from '../src/world.ts'
import { rng } from './kit.ts'

const ZONES = ['Europe/Kyiv', 'America/New_York', 'Asia/Tokyo', 'Pacific/Auckland']
/** Усі числа справжні, усі відмови з виходом, нічого не зникло. */
function sane(w: World, at: number, zone: string, before: World) {
  const v = look(w, { at, zone })
  for (let i = 0; i < 3; i++) {
    const s = dayState(v, addDays(v.day, i))
    for (const n of [s.homeLeft, s.capacity.homeMin, s.loadMin, s.workedMin, s.freeMin, s.capacity.min, s.capacity.ceil]) assert.ok(Number.isFinite(n) && n >= 0, `число ${n}`)
    assert.ok(s.capacity.ceil >= s.capacity.min)
    assert.ok(s.capacity.min + s.capacity.homeMin <= 1400 * 0.7 + 5 && s.capacity.min <= 600)
  }
  for (const [t, table] of Object.entries(before)) if (t !== 'me') for (const id in table as object) assert.ok((w as never)[t][id], `${t} ${id} зникло`)
  const pool = proposeDay(v)
  assert.ok(pool.length <= 5)
  // Запас 5 хв на округлення кожної справи та вага третьої важкої.
  if (pool.length) {
    const was = dayState(v)
    const now = dayState(look(apply(w, accept(v, pool)), v.now))
    assert.ok(now.loadMin <= Math.max(was.loadMin, was.capacity.min) + 5 * pool.length, `пропозиція не влазить: ${JSON.stringify({ was, pool, now })}`)
  }
  for (const m of [opponent(v, { at: 'open' }), opponent(v, { at: 'closed' })]) if (m) for (const n of Object.values(m.facts)) if (typeof n === 'number') assert.ok(Number.isFinite(n))
  welcome(v); reviewList(v); suggestTune(v); stuckToAsk(v); stuckMap(v); weekState(v); weekHours(v); pickOne(v); timer(v)
  for (const d of deadlines(v)) assert.ok(d.safeMin >= d.needMin && d.haveMin >= 0)
  for (const g in w.goals) goalDates(v, g)
  for (const id in w.cards) {
    const c = w.cards[id]!, s = paceState(v, c)
    askLeft(v, c)
    if (!s) continue
    assert.ok(s.shortMin >= 0 && s.leftMin >= 0 && s.days.every(d => Number.isFinite(d.min) && d.min >= 0 && d.day >= v.day), JSON.stringify(s))
    for (const d of s.days) assert.ok(c.pace!.min || d.min <= Math.max(15, dayState(v, d.day).capacity.min), `частка понад межу: ${JSON.stringify([d, c.pace])}`)
  }
  const parts = todayParts(v)
  assert.ok(parts.length <= 3 && parts.every(p => p.costMin > 0 && Number.isFinite(p.costMin)))
  const all = asks(v)
  assert.equal(new Set(all.map(a => a.cardId)).size, all.length, 'про одну справу одне запитання')
  for (const a of all) {
    assert.ok(['open', 'waiting', 'sleeping'].includes(w.cards[a.cardId]!.state))
    // Будь-яке запитання можна закрити словами «ще не знаю», і сьогодні воно не повториться.
    const next = asks(look(apply(w, notYet(v, a.cardId)), v.now)).find(x => x.cardId === a.cardId)
    assert.ok(!next || next.why !== a.why || next.otherId !== a.otherId, `запитання повторюється: ${JSON.stringify([a, next, w.cards[a.cardId]!.when])}`)
  }
  const one = hazeAsk(v)
  if (one) assert.ok(w.cards[one.cardId])
  assert.ok(nextRing(v) > v.now.at && nextRing(v) <= v.now.at + 50 * 3_600_000, 'будильник завжди попереду й не далі завтрашнього ранку')
  for (const n of ringing(v)) {
    assert.ok(n.at <= v.now.at && v.now.at < n.till)
    if (n.kind !== 'limit' && n.kind !== 'timer') for (const x of [n.cardId, ...n.items.map(i => i.cardId)]) if (x) assert.ok(['open', 'waiting', 'sleeping'].includes(w.cards[x]!.state), 'дзвонить закрите')
    assert.ok(n.kind !== 'day' || n.items.length > 0)
    assert.ok(n.items.filter(i => i.why === 'ask').length <= 1)
  }
  return v
}

test('200 випадкових життів по 60 дій: жодна обіцянка не ламається', () => {
  const WHY: StuckWhy[] = ['big', 'unclear', 'waiting', 'unwanted', 'needless']
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed)
    const any = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)]!
    let ids = 0
    const id = () => `f${++ids}`
    let zone = any(ZONES)
    let at = instantOf('2026-03-23', 540, zone, 240) // поруч перехід на літній час
    let w = emptyWorld(r() < 0.3 ? { free: [0, 60, 300, 960, 0, 480, 30], outside: [480, 480, 0, 720, 480, 0, 0] } : r() < 0.2 ? { shifts: { from: '2026-03-20', days: [{ free: 60, outside: 720 }, { free: 300, outside: 0 }, { free: 0, outside: 0 }] } } : seed % 3 === 0 ? { auto: seed % 2 ? [0, 1, 2, 3, 4, 5, 6] : [1, 5], outside: [0, 360, 0, 480, 0, 0, 0] } : {})
    const v0 = look(w, { at, zone })
    w = apply(w, [newGoal(v0.now, 'g', 'Ціль', { due: '2026-04-10' }), newDirection(v0.now, 'd', 'g', 'Напрямок'), newGoal(v0.now, 'b', 'Дім', { kind: 'base' }), newDirection(v0.now, 'h', 'b', 'Побут')])
    for (let step = 0; step < 60; step++) {
      const v = look(w, { at, zone })
      const cards = Object.keys(w.cards)
      const c = cards.length ? any(cards) : 'немає'
      const refuse = (x: { ok: boolean; why?: string; options?: unknown[] }) => { if (!x.ok && x.why !== 'gone') assert.ok(x.options!.length > 0, 'відмова без виходу') }
      let ch: Change[] = []
      switch (Math.floor(r() * 44)) {
        case 0: case 1: case 2: case 3: ch = [newCard(w, v.now, id(), `Справа ${ids}`, {
          ...estimated(any([null, 5, 15, 60, 240, 6000, { from: 5, to: 10 }, { from: 60, to: 180 }, { from: 15, to: 6000 }])), type: any([null, 'craft', 'routine', 'talk']), due: r() < 0.3 ? addDays(v.day, Math.floor(r() * 9) - 2) : null,
          directionId: any([null, null, 'd', 'h']), repeat: r() < 0.2 ? { everyDays: any([0, 1, 7]), from: any(['done', 'calendar']), ...any([{}, {}, { days: [1, 3] }, { days: [] }, { times: 3 }, { times: 99 }, { date: 31 }, { date: 29, month: 1 }]) } : null, timebox: r() < 0.1,
          pace: r() < 0.15 ? { min: any([null, 30, 600]), days: any([null, [0, 2], [6]]) } : null,
        })]; break
        case 4: case 5: { const x = place(v, c, { day: addDays(v.day, Math.floor(r() * 3)), push: r() < 0.3, portionMin: r() < 0.3 ? 30 : null }); refuse(x); if (x.ok) ch = x.changes; break }
        case 6: case 7: case 8: { const x = start(v, c, id, { fire: r() < 0.2 }); refuse(x); if (x.ok) ch = x.changes; break }
        case 9: ch = stop(v); break
        case 10: case 11: case 12: ch = finish(v, c, any([{}, { said: 'about' as const }, { said: 'much' as const }, { min: 20 }, { min: -5 }]))?.changes ?? []; break
        case 13: ch = noteDone(v, 'Щойно', any([null, 15, 200]), id); break
        case 14: ch = lowPower(v).changes; break
        case 15: ch = powerBack(v); break
        case 16: ch = dayBroke(v).changes; break
        case 17: ch = closeDay(v).changes; break
        case 18: ch = w.cards[c] ? cut(v, c, [{ title: 'А', min: any([5, 60, 300]) }, { title: 'Б' }, { title: ' ' }, { title: 'В', min: 300 }], id)?.changes ?? [] : []; break
        case 19: ch = joinBack(v, c); break
        case 20: ch = w.cards[c] ? any([letGo, restore, keep, reopen])(v, c) : []; break
        case 21: ch = w.cards[c] ? any([waitFor(v, c, addDays(v.day, 2)), sleep(v, c), smaller(v, c)]) : []; break
        case 22: ch = w.cards[c] ? stuckBecause(v, c, any(WHY)).changes : []; break
        case 23: { const p = borrowDays(v); ch = p.length ? borrow(v, any([null, 60, 900]), p[0]!) : []; break }
        case 24: ch = any([setToday(v, any([0, 60, 1400]), addDays(v.day, any([0, 0, 1]))), setOutside(v, any([0, 180, 600]), addDays(v.day, any([0, 0, 2]))), setHours(v, { auto: any([null, [0, 5], [0, 1, 2, 3, 4, 5, 6]]) }), setFree(v, any([60, 900])), setStrict(v, any(['soft', 'normal', 'hard'] as const))]); break
        case 25: ch = accept(v, proposeDay(v)); break
        case 26: { const m = opponent(v, { at: 'idle' }); ch = m ? said(v, m) : []; break }
        case 27: ch = r() < 0.2 ? takeOffDays(v, v.day, addDays(v.day, 2)).changes : r() < 0.2 ? cleanStart(v) : another(v, c).changes; break
        case 28: ch = forgotten(v).flatMap(s => fixSession(v, s.id, 30)); break
        case 30: case 31: ch = setEvent(v, c, r() < 0.2 ? null : { day: addDays(v.day, Math.floor(r() * 5) - 1), min: Math.floor(r() * 1440), roadMin: any([0, 0, 30]) }); break
        case 32: ch = w.cards[c] ? r() < 0.5 ? later(v, c, any([10, 60])) : [{ table: 'cards', id: c, set: { remind: any([null, [], [15], [1440], [60, 2880]]) } }] : []; break
        case 33: ch = w.cards[c] ? any([soon(v, c), answered(v, c), notYet(v, c)]) : []; break
        case 34: { const from = addDays(v.day, Math.floor(r() * 60) - 10); ch = around(v, c, { from, to: addDays(from, any([0, 6, 30, 90])) }); break }
        case 35: ch = waitOn(v, c, any<{ id: string } | { what: string }>([{ id: any([...cards, 'g', 'b']) }, { what: '' }, { what: 'після справи 3' }])); break
        case 36: ch = w.cards[c] ? any([tell(v, c, addDays(v.day, Math.floor(r() * 40))), link(v, c, any(cards)), scout(v, c, 'Перший крок', id)?.changes ?? []]) : []; break
        case 37: for (const a of asks(v).slice(0, 3)) ch = [...ch, ...notYet(v, a.cardId)]; break
        case 38: ch = setPace(v, c, any([null, { min: null, days: null }, { min: 45, days: null }, { min: null, days: [1, 3, 5] }, { min: 20, days: [] }])); break
        case 39: ch = tellLeft(v, c, any(['almost', 'half', 'begun', 5, 90, null] as const)); break
        case 40: ch = r() < 0.7 ? enough(v, c, id, any([undefined, undefined, 0, 25])) : w.cards[c] ? comeBack(v, c, 40) : []; break
        case 41: { const day = addDays(v.day, Math.floor(r() * 6) - 2), at = { day, min: any([60, 600]), roadMin: 0, to: addDays(day, any([-1, 0, 2, 9, 400])), along: r() < 0.3 }; awayHits(v, c, at); ch = setEvent(v, c, at); break }
        case 42: ch = endOffDays(v); break
        case 43: { const g = any(['g', 'b']); ch = r() < 0.5 ? sleepGoal(v, g) : setGoal(g, 'active'); break }
        case 29: ch = r() < 0.5 ? placeMany(v, cards).changes : w.cards[c] ? swap(v, c, cards.slice(0, 1).filter(x => x !== c)) : []; break
      }
      const next = apply(w, ch)
      // «Повернути» повертає всі записи, що вже були.
      const back = apply(next, undo(w, ch))
      for (const t of ['cards', 'days', 'placements'] as const) for (const k in w[t]) assert.deepEqual(back[t][k], w[t][k])
      assert.equal(look(back, v.now).day, v.day, '«Повернути» перенесло людину в інший день')
      for (const k in back.days) if (!w.days[k]) assert.deepEqual(back.days[k], emptyDay(k))
      for (const k in back.weeks) if (!w.weeks[k]) assert.deepEqual(back.weeks[k], emptyWeek(k))
      at += any([0, 1, 10, 45, 200, 900, 5000]) * 60_000
      if (r() < 0.03) zone = any(ZONES)
      let seen = sane(next, at, zone, w)
      if (r() < 0.3) {
        w = apply(next, openDay(seen))
        seen = sane(w, at, zone, next)
        assert.deepEqual(openDay(seen), [], 'повторне відкриття щось міняє')
      } else w = next
      assert.ok(Object.values(w.sessions).filter(s => s.end === null && s.fixedMin === null).length <= 1, 'два таймери')
      running(w)
    }
  }
})
