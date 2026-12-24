/** Паперові діалоги про справи й цілі: картка докладно, розбір думок, ціль, забутий таймер. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { canWake, forecastOf, goalState, joinBack, keep, similar, type Card, type Direction, type Energy, type Goal, type Id, type WorkType } from '@app/rules'
import { app, dirsOf, goalsOf, HOUSE, looksHome, rawThoughts, useApp } from '../data/app.ts'
import { count, dur, onDay } from '../text.ts'
import { Hull } from '@app/cards'
import { Act, Choice, Dialog } from '../ui/bits.tsx'
import { Sizes } from '../bar/Bar.tsx'

const TYPES: [WorkType, string][] = [['routine', 'Рутина'], ['assembly', 'Збирання'], ['scout', 'Розвідка'], ['repair', 'Лагодження'], ['craft', 'Творення'], ['talk', 'Розмова']]

/** Куди належить справа: спершу ціль, потім відсік. */
export function WherePicker({ value, onPick }: { value: Id | null; onPick: (id: Id | null) => void }) {
  const { world } = useApp(), dir = value ? world.directions[value] : undefined, [goal, setGoal] = useState<Id | null>(dir?.goalId ?? null)
  const own = goal ? world.goals[goal] : undefined, live = goalsOf(world), dirs = goal ? dirsOf(world, goal) : []
  const goals = own && !live.includes(own) ? [own, ...live] : live // Ціль уже на воді чи спить: справа все одно показує, чия вона.
  useEffect(() => { setGoal(value ? world.directions[value]?.goalId ?? null : null) }, [value]) // eslint-disable-line
  return (
    <fieldset className="choice where"><legend>Куди належить</legend>
      <div>
        <button type="button" className="chip" aria-pressed={!goal} onClick={() => { setGoal(null); onPick(null) }}>Вільна</button>
        {goals.map(g => <button key={g.id} type="button" className="chip" aria-pressed={goal === g.id} onClick={() => { const d = dirsOf(world, g.id); setGoal(g.id); if (d.length === 1) onPick(d[0]!.id) }}>{g.title}</button>)}
      </div>
      {goal && <div className="dirs"><Hull className="hull mid" of={dirs.length} on={dirs.findIndex(d => d.id === value)} /><div>{dirs.map((d: Direction) => <button key={d.id} type="button" className="chip" aria-pressed={d.id === value} onClick={() => onPick(d.id)}>{d.title}</button>)}{!dirs.length && <p className="hint">У цієї цілі ще немає відсіків. Додай їх на верфі.</p>}</div></div>}
    </fieldset>
  )
}

/** Поле, що росте разом із назвою: довгу думку видно всю. Enter записує. */
function Line({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const save = () => { const t = v.trim(); if (t !== value) onSave(t) }
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { // Safari до 26.2 не знає field-sizing: там висоту міряємо самі, коли діалог уже відкрито.
    const el = box.current
    if (el && !CSS.supports('field-sizing', 'content')) requestAnimationFrame(() => { el.style.height = 'auto'; if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px` })
  }, [v])
  return <label className="line-field"><span>{label}</span><textarea ref={box} className="long" rows={1} value={v} placeholder={placeholder} enterKeyHint="done" onChange={e => setV(e.target.value.replace(/\n/g, ' '))} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} /></label>
}

/* ---------- справа докладно ---------- */

export function CardSheet({ id }: { id: Id }) {
  const { view } = useApp(), card = view.world.cards[id], [check, setCheck] = useState('')
  if (!card) return null
  const f = forecastOf(view, card), past = similar(view.world, card, 1)[0], set = (s: Partial<Card>) => app.edit(id, s)
  const parts = Object.values(view.world.cards).filter(c => c.parentId === id && c.state !== 'released'), parent = card.parentId ? view.world.cards[card.parentId] : null
  return (
    <Dialog title="Справа" onClose={() => app.over(null)} wide foot={<><Act main onClick={() => app.over(null)}>Зберегти</Act>{card.state === 'released' ? <Act onClick={() => { app.restore(id); app.over(null) }}>Повернути у воду</Act> : <Act onClick={() => { app.letGo(id); app.over(null) }}>Відпустити</Act>}</>}>
      <Line label="Назва" value={card.title} onSave={v => v && set({ title: v })} />
      {parent && <p className="hint">Шматок від «{parent.title}».{parent.state === 'split' && <button type="button" className="txt" onClick={() => { app.act(joinBack(view, parent.id), 'Складено назад'); app.over(null) }}>Скласти назад</button>}</p>}
      {parts.length > 0 && <p className="hint">Розпиляна на {count(parts.length, 'частину', 'частини', 'частин')}.</p>}
      <WherePicker value={card.directionId} onPick={d => set({ directionId: d })} />
      <fieldset className="choice"><legend>Скільки забере{card.estimateMin ? `: ${dur(card.estimateMin)}` : ''}</legend>
        <Sizes value={card.estimateMin} onPick={m => set({ estimateMin: m, estimateGuessed: false })} />
        <label className="tick"><input type="checkbox" checked={card.timebox} disabled={!card.estimateMin} onChange={e => set({ timebox: e.target.checked })} /><span>Рівно стільки й стоп, навіть якщо не закінчу</span></label>
        {!card.timebox && <p className="hint">Міра Майстра: {dur(f.min)}{f.basis === 'blind' ? ', бо оцінки ще немає' : ''}.{past ? ` Схоже «${past.title}» забрало ${dur(past.actualMin!)}, а думалось ${dur(past.estimateMin!)}.` : ''}</p>}
      </fieldset>
      <Line label="Перший крок" value={card.firstStep} placeholder="Рух, який можна почати за дві хвилини" onSave={v => set({ firstStep: v })} />
      <Line label="Готово, коли" value={card.doneWhen} placeholder="Як ти це побачиш" onSave={v => set({ doneWhen: v })} />
      <fieldset className="choice"><legend>Дрібні кроки всередині</legend>
        <ul className="checks">{card.checks.map(c => <li key={c.id}><label><input type="checkbox" checked={c.done} onChange={e => set({ checks: card.checks.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span>{c.title}</span></label><button type="button" className="x" aria-label={`Прибрати «${c.title}»`} onClick={() => set({ checks: card.checks.filter(x => x.id !== c.id) })}>Прибрати</button></li>)}</ul>
        <form className="add-line" onSubmit={e => { e.preventDefault(); if (check.trim()) { set({ checks: [...card.checks, { id: crypto.randomUUID().slice(0, 8), title: check.trim(), done: false }] }); setCheck('') } }}><input type="text" value={check} onChange={e => setCheck(e.target.value)} placeholder="Ще крок" aria-label="Ще крок" />{check.trim() && <button type="submit" className="x">Додати</button>}</form>
      </fieldset>
      <label className="line-field"><span>Зробити до (строк)</span><input type="date" value={card.due ?? ''} onChange={e => set({ due: e.target.value || null })} /></label>
      {(card.state === 'waiting' || card.state === 'sleeping') && <p className="hint">{card.state === 'waiting' ? 'Чекає' : 'Спить'}{card.until ? `, повернеться ${onDay(card.until, view.day)}` : ', доки не покличеш'}. <button type="button" className="txt" onClick={() => app.restore(id)}>Повернути зараз</button></p>}
      <Choice label="Повторюється" value={card.repeat?.everyDays ?? 0} options={[[0, 'Ні'], [1, 'Щодня'], [2, 'Через день'], [3, 'Кожні три дні'], [7, 'Щотижня'], [30, 'Щомісяця']]} onPick={n => set({ repeat: n ? { everyDays: n, from: card.repeat?.from ?? 'done' } : null })} />
      {card.repeat && <Choice label="Наступна рахується" value={card.repeat.from} options={[['done', 'Відколи зроблено'], ['calendar', 'За календарем']]} onPick={from => set({ repeat: { everyDays: card.repeat!.everyDays, from } })} />}
      <Choice label="Що це за робота" value={card.type} options={TYPES} onPick={t => set({ type: card.type === t ? null : t })} />
      <Choice<Energy | 'auto'> label="Сили" value={card.energy ?? 'auto'} options={[['auto', 'За видом роботи'], ['light', 'Легка'], ['heavy', 'Важка']]} onPick={e => set({ energy: e === 'auto' ? null : e })} />
      <Choice<number> label="Чи тягне" value={card.pull} options={[[1, 'Тягне'], [0, 'Рівно'], [-1, 'Відштовхує']]} onPick={p => set({ pull: p as Card['pull'] })} />
    </Dialog>
  )
}

/* ---------- розбір думок ---------- */

export function Sort() {
  const { view } = useApp(), [queue] = useState(() => rawThoughts(view).map(c => c.id)), [i, setI] = useState(0)
  const card = view.world.cards[queue[i] ?? '']
  const [min, setMin] = useState<number | null | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  const next = () => { setMin(undefined); setI(i + 1); box.current?.closest('.paper-body')?.scrollTo({ top: 0 }) }
  const done = !card || card.state !== 'open'
  useEffect(() => { if (card && card.state !== 'open') next() }) // відпущену чи розпиляну проминаємо
  const end = !queue[i]
  useEffect(() => { if (end) { app.over(null); if (queue.length) app.slip('Розібрано. Решта хай плаває') } }, [end]) // eslint-disable-line
  if (done) return null
  const take = (then: 'today' | 'later') => {
    app.act([...keep(view, card.id)])
    if (then === 'today') {
      app.putOn(card.id, { sure: true })
      // Не влазить: розбір чекає, доки людина вирішить, що зняти.
      const bar = app.ui.bar
      if (bar?.k === 'over') { app.over(null); app.bar({ ...bar, open: true }); return }
    }
    next()
  }
  return (
    <Dialog title={queue.length > 1 ? `Розбір, ще ${count(queue.length - i, 'думка', 'думки', 'думок')}` : 'Розбір'} onClose={() => app.over(null)} wide foot={<>
      <Act onClick={() => take('today')}>На сьогодні</Act><Act main onClick={() => take('later')}>Хай плаває</Act><Act onClick={() => { app.letGo(card.id); next() }}>Відпустити</Act></>}>
      <div ref={box} key={card.id}>
        <Line label="Думка" value={card.title} onSave={v => v && app.edit(card.id, { title: v })} />
        {!card.directionId && looksHome(view.world, card.title) && <button type="button" className="chip hintchip" onClick={() => app.edit(card.id, { directionId: HOUSE })}>Схоже на побут. Покласти в «Дім»</button>}
        <WherePicker value={card.directionId} onPick={d => app.edit(card.id, { directionId: d })} />
        <fieldset className="choice"><legend>Скільки забере, на твоє око</legend><Sizes value={min === undefined ? card.estimateMin : min} onPick={m => { setMin(m); app.edit(card.id, { estimateMin: m }) }} />
          {card.estimateMin !== null && <p className="hint">Майстер покладе {dur(forecastOf(view, card).min)}.</p>}</fieldset>
        <p className="hint">Усе це можна пропустити. Вистачить і назви.</p>
      </div>
    </Dialog>
  )
}

/* ---------- ціль ---------- */

export function GoalSheet({ id }: { id: Id | null }) {
  const { view, world } = useApp(), goal = id ? world.goals[id] : undefined
  const [title, setTitle] = useState(goal?.title ?? ''), [doneWhen, setDoneWhen] = useState(goal?.doneWhen ?? ''), [why, setWhy] = useState(goal?.why ?? ''), [due, setDue] = useState(goal?.due ?? '')
  const [kind, setKind] = useState<Goal['kind']>(goal?.kind ?? 'goal')
  const [dirs, setDirs] = useState<{ id: Id | null; title: string }[]>(() => { const d = id ? dirsOf(world, id).map(x => ({ id: x.id as Id | null, title: x.title })) : []; return [...d, ...Array.from({ length: Math.max(1, 3 - d.length) }, () => ({ id: null, title: '' }))] })
  const wake = canWake(view, id ?? undefined), full = kind === 'goal' && !goal && !wake.ok
  const [sleepId, setSleep] = useState<Id | null>(null)
  const st = id ? goalState(view, id) : null
  const setDir = (i: number, v: string) => setDirs(l => { const n = l.map((d, k) => (k === i ? { ...d, title: v } : d)); if (n.length < 8 && n[n.length - 1]!.title) n.push({ id: null, title: '' }); return n })
  const move = (i: number, by: number) => setDirs(l => { const n = [...l], [x] = n.splice(i, 1); n.splice(i + by, 0, x!); return n })
  const save = () => {
    if (!title.trim() || (full && !sleepId)) return
    if (sleepId) app.act([{ table: 'goals', id: sleepId, set: { state: 'asleep' } }])
    app.saveGoal(id, { title: title.trim(), doneWhen: doneWhen.trim().replace(/\.$/, ''), why: why.trim(), due: due || null, kind }, dirs)
    app.over(null)
  }
  const named = dirs.filter(d => d.title.trim()).length
  return (
    <Dialog title={goal ? 'Ціль' : 'Закласти кіль'} onClose={() => app.over(null)} wide foot={<><Act main onClick={save} disabled={!title.trim() || (full && !sleepId)}>{goal ? 'Зберегти' : 'Закласти'}</Act>
      {goal?.state === 'active' && <Act onClick={() => app.goalState(goal.id, 'asleep')}>Приспати</Act>}
      {goal && goal.state !== 'active' && <Act disabled={goal.kind === 'goal' && !wake.ok} note={goal.kind === 'goal' && !wake.ok ? 'спершу приспи одну з трьох' : undefined} onClick={() => app.goalState(goal.id, 'active')}>{goal.state === 'done' ? 'Ще не завершено' : 'Розбудити'}</Act>}
      {goal?.state === 'active' && goal.kind === 'goal' && st && st.done > 0 && <Act onClick={() => app.launch(goal.id)}>Спустити на воду</Act>}
      {goal && goal.state !== 'done' && <Act onClick={() => app.goalState(goal.id, 'released')}>Відпустити</Act>}</>}>
      {!goal && <Choice label="Що це" value={kind} options={[['goal', 'Ціль, має кінець'], ['base', 'Опора, триває завжди']]} onPick={setKind} />}
      <label className="line-field"><span>Назва</span><input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder={kind === 'base' ? 'Наприклад: Дім і здоровʼя' : 'Наприклад: Диплом'} /></label>
      {kind === 'goal' && <label className="line-field"><span>Готово, коли</span><input type="text" value={doneWhen} onChange={e => setDoneWhen(e.target.value)} placeholder="захищено перед комісією" /></label>}
      <fieldset className="choice"><legend>{kind === 'base' ? 'З чого вона складається' : 'Відсіки: що має бути на місці'}</legend>
        <div className="dirs-edit"><Hull className="hull big" of={Math.max(1, named)} fill={Array(Math.max(1, named)).fill(0.5)} />
          <ol>{dirs.map((d, i) => <li key={d.id ?? `n${i}`}><input type="text" value={d.title} onChange={e => setDir(i, e.target.value)} placeholder={['Перший відсік', 'Другий', 'Третій'][i] ?? 'Ще один'} aria-label={`Відсік ${i + 1}`} />{d.title && i > 0 && <button type="button" className="x" aria-label={`Вище: ${d.title}`} onClick={() => move(i, -1)}>Вище</button>}</li>)}</ol></div>
        <p className="hint">Вистачить двох-пʼяти. Їх можна міняти будь-коли, справи не зникнуть.</p>
      </fieldset>
      <label className="line-field"><span>Навіщо це тобі</span><textarea rows={2} value={why} onChange={e => setWhy(e.target.value)} placeholder="Необовʼязково. Допоможе в сірий день" /></label>
      {kind === 'goal' && <label className="line-field"><span>Строк, якщо він справжній</span><input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>}
      {full && <fieldset className="choice"><legend>Три цілі вже на стапелях. Яку приспати, щоб закласти цю?</legend><div>{wake.active.map(g => <button key={g} type="button" className="chip" aria-pressed={sleepId === g} onClick={() => setSleep(g)}>{world.goals[g]!.title}</button>)}</div></fieldset>}
    </Dialog>
  )
}

/* ---------- забутий таймер ---------- */

export function Forgot({ id }: { id: Id }) {
  const { view } = useApp(), s = view.world.sessions[id], card = s && view.world.cards[s.cardId]
  const opts = useMemo(() => { const f = card ? forecastOf(view, card).min : 30; return [...new Set([15, 30, f, Math.round((f * 1.5) / 15) * 15, 120])].filter(x => x > 0).sort((a, b) => a - b) }, [card?.id]) // eslint-disable-line
  const [min, setMin] = useState<number | null>(null)
  if (!s || !card) return null
  const day = s.day === view.day ? 'сьогодні' : onDay(s.day, view.day)
  return (
    <Dialog title="Скільки було насправді?" onClose={() => app.fixTime(id, forecastOf(view, card).min, false)} foot={<><Act main disabled={min === null} onClick={() => app.fixTime(id, min!, false)}>Записати</Act><Act disabled={min === null} onClick={() => app.fixTime(id, min!, true)}>Записати й закрити справу</Act></>}>
      <p>Таймер «{card.title}» ішов {day} надто довго. Мабуть, про нього забули.</p>
      <div className="sizes even">{opts.map(m => <button key={m} type="button" aria-pressed={min === m} onClick={() => setMin(m)}>{dur(m)}</button>)}<button type="button" className="unknown" aria-pressed={min === 0} onClick={() => setMin(0)}>Зовсім не робилось</button></div>
    </Dialog>
  )
}

