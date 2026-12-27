/** Паперові діалоги про справи й цілі: картка докладно, розбір думок, ціль, забутий таймер. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { canWake, estimated, firstPace, forecastOf, goalState, isLive, isLong, joinBack, keep, monthSpan, similar, type Card, type Direction, type Energy, type Goal, type Id, type WorkType } from '@app/rules'
import { aboardIn, app, awakeIn, dirsOf, type Dated, goalsOf, HOME, HOUSE, looksHome, named, rawThoughts, useApp } from '../data/app.ts'
import { count, dur, guess, onDay, whenWords } from '../text.ts'
import { Hull } from '@app/cards'
import { Act, Choice, Dialog } from '../ui/bits.tsx'
import { Sizes, sizeOf } from '../ui/Sizes.tsx'
import { PaceEdit } from '../ui/Pace.tsx'
import { LinkLine } from '../bar/Links.tsx'
import { Rhythm } from './Rhythm.tsx'
import { Times } from './Times.tsx'
import { t } from '@app/lang'

const types = (): [WorkType, string][] => [['routine', t('Рутина', 'Routine')], ['assembly', t('Збирання', 'Assembly')], ['scout', t('Розвідка', 'Scouting')], ['repair', t('Лагодження', 'Repair')], ['craft', t('Творення', 'Making')], ['talk', t('Розмова', 'Talking')]]

/** Куди належить справа: спершу ціль, потім відсік. */
export function WherePicker({ value, onPick }: { value: Id | null; onPick: (id: Id | null) => void }) {
  const { world } = useApp(), dir = value ? world.directions[value] : undefined, [goal, setGoal] = useState<Id | null>(dir?.goalId ?? null)
  const own = goal && world.goals[goal] ? named(world.goals[goal]) : undefined, live = goalsOf(world), dirs = goal ? dirsOf(world, goal) : []
  const goals = own && !live.some(g => g.id === own.id) ? [own, ...live] : live // Ціль уже на воді чи спить: справа все одно показує, чия вона.
  useEffect(() => { setGoal(value ? world.directions[value]?.goalId ?? null : null) }, [value]) // eslint-disable-line
  return (
    <fieldset className="choice where"><legend>{t('Куди належить', 'Belongs to')}</legend>
      <div>
        <button type="button" className="chip" aria-pressed={!goal} onClick={() => { setGoal(null); onPick(null) }}>{t('Вільна', 'No goal')}</button>
        {goals.map(g => <button key={g.id} type="button" className="chip" aria-pressed={goal === g.id} onClick={() => { const d = dirsOf(world, g.id); setGoal(g.id); if (d.length === 1) onPick(d[0]!.id) }}>{g.title}</button>)}
      </div>
      {goal && <div className="dirs"><Hull className="hull mid" of={dirs.length} on={dirs.findIndex(d => d.id === value)} /><div>{dirs.map((d: Direction) => <button key={d.id} type="button" className="chip" aria-pressed={d.id === value} onClick={() => onPick(d.id)}>{d.title}</button>)}{!dirs.length && <p className="hint">{t('У цієї цілі ще немає відсіків. Додай їх на верфі.', 'This goal has no sections yet. Add them at the shipyard.')}</p>}</div></div>}
    </fieldset>
  )
}

/** Поле, що росте разом із назвою: довгу думку видно всю. Enter записує. */
function Line({ label, value, onSave, placeholder }: { label: string; value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const save = () => { const now = v.trim(); if (now !== value) onSave(now) }
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { // Safari до 26.2 не знає field-sizing: там висоту міряємо самі, коли діалог уже відкрито.
    const el = box.current
    if (el && !CSS.supports('field-sizing', 'content')) requestAnimationFrame(() => { el.style.height = 'auto'; if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px` })
  }, [v])
  return <label className="line-field"><span>{label}</span><textarea ref={box} className="long" rows={1} value={v} placeholder={placeholder} enterKeyHint="done" onChange={e => setV(e.target.value.replace(/\n/g, ' '))} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} /></label>
}

/** Той самий текст змінили на двох пристроях, що не бачили одне одного. Перемогла пізніша версія, друга чекає тут на вибір. */
function Other({ table, id, field, onTake }: { table: 'cards' | 'goals'; id: Id; field: string; onTake?: (text: string) => void }) {
  useApp()
  const store = app.db.live?.store
  return store?.conflicts().filter(c => c.of.coll === table && c.of.id === id && c.of.field === field).map(c => (
    <div key={c.id}>
      <p className="hint">{t(`На іншому пристрої записано інакше: «${String(c.value)}».`, `Written differently on another device: “${String(c.value)}”.`)}</p>
      <div className="acts"><Act onClick={() => { void store.resolveConflict(c.id, 'saved'); onTake?.(String(c.value)) }}>{t('Взяти цю версію', 'Use this version')}</Act><Act onClick={() => void store.resolveConflict(c.id, 'current')}>{t('Прибрати її', 'Discard it')}</Act></div>
    </div>
  ))
}

/* ---------- справа докладно ---------- */

export function CardSheet({ id }: { id: Id }) {
  const { view } = useApp(), card = view.world.cards[id], [check, setCheck] = useState('')
  if (!card) return null
  const f = forecastOf(view, card), past = similar(view.world, card, 1)[0], set = (s: Partial<Card>) => app.edit(id, s)
  const parts = Object.values(view.world.cards).filter(c => c.parentId === id && c.state !== 'released'), parent = card.parentId ? view.world.cards[card.parentId] : null
  return (
    <Dialog title={t('Справа', 'Task')} onClose={() => app.over(null)} wide foot={<><Act main onClick={() => app.over(null)}>{t('Зберегти', 'Save')}</Act>{card.state === 'released' ? <Act onClick={() => { app.restore(id); app.over(null) }}>{t('Повернути у воду', 'Return to the water')}</Act> : <Act onClick={() => { app.letGo(id); app.over(null) }}>{t('Відпустити', 'Let go')}</Act>}</>}>
      <Line label={t('Назва', 'Name')} value={card.title} onSave={v => v && set({ title: v })} />
      {parent && <p className="hint">{t(`Шматок від «${parent.title}».`, `A piece of “${parent.title}”.`)}{parent.state === 'split' && <button type="button" className="txt" onClick={() => { app.act(joinBack(view, parent.id), t('Складено назад', 'Back in one piece')); app.over(null) }}>{t('Скласти назад', 'Put back together')}</button>}</p>}
      {parts.length > 0 && <p className="hint">{t(`Розпиляна на ${count(parts.length, ['частину', 'частини', 'частин'], ['part', 'parts'])}.`, `Cut into ${count(parts.length, ['частину', 'частини', 'частин'], ['part', 'parts'])}.`)}</p>}
      <WherePicker value={card.directionId} onPick={d => set({ directionId: d })} />
      {!(isLong(view.world, card.at) && !card.at.along) && <fieldset className="choice"><legend>{t('Скільки забере', 'How long it takes')}{card.estimateMin ? `: ${guess(card)}` : ''}</legend>
        <Sizes live value={sizeOf(card)} onPick={x => set(estimated(x))} />
        <label className="tick"><input type="checkbox" checked={card.timebox} disabled={!card.estimateMin} onChange={e => set({ timebox: e.target.checked })} /><span>{t('Рівно стільки й стоп, навіть якщо не закінчу', 'Exactly this long, then stop, finished or not')}</span></label>
        {!card.timebox && !card.at && <p className="hint">{t(`Міра Майстра: ${dur(f.min)}${f.basis === 'blind' ? ', бо оцінки ще немає' : ''}.${past ? ` Схоже «${past.title}» забрало ${dur(past.actualMin!)}, а думалось ${guess(past)}.` : ''}`, `Shipwright's measure: ${dur(f.min)}${f.basis === 'blind' ? `, since there's no guess yet` : ''}.${past ? ` The similar “${past.title}” took ${dur(past.actualMin!)}, though you guessed ${guess(past)}.` : ''}`)}</p>}
      </fieldset>}
      {!card.at && (!card.repeat || card.pace) && <fieldset className="choice"><legend>{t('Робити потроху', 'Do it little by little')}</legend>
        <label className="tick"><input type="checkbox" checked={!!card.pace} onChange={e => app.setPace(id, e.target.checked ? firstPace(card) : null)} /><span>{t('Не за один раз, а частками по днях', 'Not in one go but in portions over days')}</span></label>
        <PaceEdit card={card} wide />
      </fieldset>}
      <Line label={t('Перший крок', 'First step')} value={card.firstStep} placeholder={t('Рух, який можна почати за дві хвилини', 'A move you can start within two minutes')} onSave={v => set({ firstStep: v })} />
      <Other table="cards" id={id} field="firstStep" />
      <Line label={t('Готово, коли', 'Done when')} value={card.doneWhen} placeholder={t('Як ти це побачиш', `How you'll know`)} onSave={v => set({ doneWhen: v })} />
      <Other table="cards" id={id} field="doneWhen" />
      <fieldset className="choice"><legend>{t('Дрібні кроки всередині', 'Small steps inside')}</legend>
        <ul className="checks">{card.checks.map(c => <li key={c.id}><label><input type="checkbox" checked={c.done} onChange={e => set({ checks: card.checks.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span>{c.title}</span></label><button type="button" className="x" aria-label={t(`Прибрати «${c.title}»`, `Remove “${c.title}”`)} onClick={() => set({ checks: card.checks.filter(x => x.id !== c.id) })}>{t('Прибрати', 'Remove')}</button></li>)}</ul>
        <form className="add-line" onSubmit={e => { e.preventDefault(); if (check.trim()) { set({ checks: [...card.checks, { id: crypto.randomUUID().slice(0, 8), title: check.trim(), done: false }] }); setCheck('') } }}><input type="text" value={check} onChange={e => setCheck(e.target.value)} placeholder={t('Ще крок', 'One more step')} aria-label={t('Ще крок', 'One more step')} />{check.trim() && <button type="submit" className="x">{t('Додати', 'Add')}</button>}</form>
      </fieldset>
      <Times card={card} />
      {(card.state === 'waiting' || card.state === 'sleeping') && !(card.when && isLive(view.world, card, view.day)) && <p className="hint">{card.state === 'waiting' ? t('Чекає', 'Waiting') : t('Спить', 'Asleep')}{card.when ? `: ${whenWords(view.world, card, view.day)}` : card.until ? t(`, повернеться ${onDay(card.until, view.day)}`, `, back ${onDay(card.until, view.day)}`) : t(', доки не покличеш', ' until you call it')}. <button type="button" className="txt" onClick={() => app.restore(id)}>{t('Повернути зараз', 'Bring it back now')}</button></p>}
      {card.state !== 'done' && card.state !== 'released' && card.state !== 'split' && <fieldset className="choice"><legend>{t('Звʼязки', 'Links')}</legend>
        <LinkLine card={card} />
        <div className="acts"><Act note={t('що спершу, що далі, до якої події', 'what goes first, what goes next, for which event')} onClick={() => { app.over(null); app.bar({ k: 'links', id }) }}>{t('Звʼязати з іншою справою', 'Link to another task')}</Act></div>
      </fieldset>}
      <Rhythm card={card} />
      <Choice label={t('Що це за робота', 'What kind of work')} value={card.type} options={types()} onPick={k => set({ type: card.type === k ? null : k })} />
      <Choice<Energy | 'auto'> label={t('Сили', 'Energy')} value={card.energy ?? 'auto'} options={[['auto', t('За видом роботи', 'By kind of work')], ['light', t('Легка', 'Light')], ['heavy', t('Важка', 'Heavy')]]} onPick={e => set({ energy: e === 'auto' ? null : e })} />
      <Choice<number> label={t('Чи тягне', 'How it feels')} value={card.pull} options={[[1, t('Тягне', 'Draws me in')], [0, t('Рівно', 'Neutral')], [-1, t('Відштовхує', 'Puts me off')]]} onPick={p => set({ pull: p as Card['pull'] })} />
    </Dialog>
  )
}

/* ---------- розбір думок ---------- */

export function Sort() {
  const { view } = useApp(), [queue] = useState(() => rawThoughts(view).map(c => c.id)), [i, setI] = useState(0)
  const card = view.world.cards[queue[i] ?? '']
  const box = useRef<HTMLDivElement>(null)
  const next = () => { setI(i + 1); box.current?.closest('.paper-body')?.scrollTo({ top: 0 }) }
  const done = !card || card.state !== 'open', home = named(view.world.goals[HOME] ?? { id: HOME, title: '' }).title
  useEffect(() => { if (card && card.state !== 'open') next() }) // відпущену чи розпиляну проминаємо
  const end = !queue[i]
  useEffect(() => { if (end) { app.over(null); if (queue.length) app.slip(t('Розібрано. Решта хай плаває', 'Sorted. Let the rest float')) } }, [end]) // eslint-disable-line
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
    <Dialog title={queue.length > 1 ? t(`Розбір, ще ${count(queue.length - i, ['думка', 'думки', 'думок'], ['thought', 'thoughts'])}`, `Sorting, ${count(queue.length - i, ['думка', 'думки', 'думок'], ['thought', 'thoughts'])} to go`) : t('Розбір', 'Sorting')} onClose={() => app.over(null)} wide foot={<>
      <Act onClick={() => take('today')}>{t('На сьогодні', 'For today')}</Act><Act main onClick={() => take('later')}>{t('Хай плаває', 'Let it float')}</Act><Act onClick={() => { app.letGo(card.id); next() }}>{t('Відпустити', 'Let go')}</Act></>}>
      <div ref={box} key={card.id}>
        <Line label={t('Думка', 'Thought')} value={card.title} onSave={v => v && app.edit(card.id, { title: v })} />
        {!card.directionId && looksHome(view.world, card.title) && <button type="button" className="chip hintchip" onClick={() => app.edit(card.id, { directionId: HOUSE })}>{t(`Схоже на побут. Покласти в «${home}»`, `Looks like a chore. Put it under “${home}”`)}</button>}
        <WherePicker value={card.directionId} onPick={d => app.edit(card.id, { directionId: d })} />
        <fieldset className="choice"><legend>{t('Скільки забере, на твоє око', 'How long, by your eye')}</legend><Sizes live value={sizeOf(card)} onPick={x => app.edit(card.id, estimated(x))} />
          {card.estimateMin !== null && <p className="hint">{t(`Майстер покладе ${dur(forecastOf(view, card).min)}.`, `The Shipwright will lay down ${dur(forecastOf(view, card).min)}.`)}</p>}</fieldset>
        <Choice<string> label={t('Коли, якщо дня ще не знаєш', `When, if you don't know the day`)} value={card.when && !card.when.from ? 'soon' : null} options={[['soon', t('Не дай загубити', `Don't let me lose it`)], ['next', t('Наступного місяця', 'Next month')], ['some', t('Колись', 'Someday')]]}
          onPick={v => (v === 'soon' ? app.soon(card.id) : v === 'next' ? app.around(card.id, monthSpan(view.day, 1)) : app.someday(card.id))} />
        <p className="hint">{t('Усе це можна пропустити. Вистачить і назви.', 'You can skip all of this. A name is enough.')}</p>
      </div>
    </Dialog>
  )
}

/* ---------- ціль ---------- */

/** Що не засне разом із ціллю. Людина бачить це до того, як приспить. */
function Awake({ id }: { id: Id }) {
  const { view } = useApp(), list = awakeIn(view, id)
  return list.length ? <><p className="but">{t('Не засне те, що має свою дату. Про це нагадаю, як завжди:', `What has its own date won't fall asleep. I'll still remind you as usual:`)}</p><DateList list={list} /></> : null
}
const DateList = ({ list }: { list: Dated[] }) => <ul className="awake">{list.map(x => <li key={x.key}><b>{x.name}</b><span>{x.when}</span></li>)}</ul>

/** Перед спуском. Спершу позначено все: відпускає справу людина, а не програма. */
export function Aboard({ id }: { id: Id }) {
  const { view } = useApp(), goal = view.world.goals[id], { ahead, rest } = aboardIn(view, id), [drop, setDrop] = useState<ReadonlySet<Id>>(new Set())
  if (!goal) return null
  const keep = rest.filter(x => !drop.has(x.key)).map(x => x.key), gone = rest.length - keep.length
  const flip = (k: Id) => setDrop(s => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n })
  const note = !gone ? t('позначене лишиться у воді', 'checked tasks stay in the water') : !keep.length ? t('незроблене відпущу', `I'll let the unfinished ones go`) : t(`${keep.length} у воду, ${gone} відпущу`, `${keep.length} to the water, ${gone} let go`)
  return (
    <Dialog title={t(`Спустити «${named(goal).title}»?`, `Launch “${named(goal).title}”?`)} onClose={() => app.over(null)} foot={<><Act main note={note} onClick={() => app.launchWith(id, new Set(keep))}>{t('Спустити на воду', 'Launch')}</Act><Act onClick={() => app.over(null)}>{t('Ще не час', 'Not yet')}</Act></>}>
      <p>{t(`${count(rest.length, ['справа ще не зроблена', 'справи ще не зроблені', 'справ ще не зроблено'], ['task is not done yet', 'tasks are not done yet'])}. Позначене лишиться у воді само по собі. З непотрібного зніми позначку, і я його відпущу.`, `${count(rest.length, ['справа ще не зроблена', 'справи ще не зроблені', 'справ ще не зроблено'], ['task is not done yet', 'tasks are not done yet'])}. What stays checked lives on in the water on its own. Uncheck what you no longer need and I'll let it go.`)}</p>
      <ul className="aboard">{rest.map(x => <li key={x.key}><label className="tick"><input type="checkbox" checked={!drop.has(x.key)} onChange={() => flip(x.key)} /><span>{x.name}{x.when && <small>{x.when}</small>}</span></label></li>)}</ul>
      {rest.length > 3 && <button type="button" className="txt" onClick={() => setDrop(keep.length ? new Set(rest.map(x => x.key)) : new Set())}>{keep.length ? t('Зняти всі позначки', 'Uncheck all') : t('Позначити всі', 'Check all')}</button>}
      {ahead.length > 0 && <><p className="but">{ahead.length === 1 ? t('Подія ще попереду. Про неї нагадаю й далі:', `This event is still ahead. I'll keep reminding you:`) : t('Події ще попереду. Про них нагадаю й далі:', `These events are still ahead. I'll keep reminding you:`)}</p><DateList list={ahead} /></>}
    </Dialog>
  )
}

export function Nap({ id }: { id: Id }) {
  const goal = useApp().world.goals[id]
  if (!goal) return null
  return (
    <Dialog title={t(`Приспати «${named(goal).title}»?`, `Let “${named(goal).title}” sleep?`)} onClose={() => app.over(null)} foot={<><Act main onClick={() => app.sleepGoal(id)}>{t('Приспати', 'Let it sleep')}</Act><Act onClick={() => app.over(null)}>{t('Хай не спить', 'Keep it awake')}</Act></>}>
      <p>{t('Її справи зійдуть з аркушів і мовчатимуть, доки не розбудиш її в Гавані.', `Its tasks leave your sheets and stay quiet until you wake it in the Harbor.`)}</p>
      <Awake id={id} />
    </Dialog>
  )
}

export function GoalSheet({ id }: { id: Id | null }) {
  const { view, world } = useApp(), goal = id && world.goals[id] ? named(world.goals[id]) : undefined
  const [title, setTitle] = useState(goal?.title ?? ''), [doneWhen, setDoneWhen] = useState(goal?.doneWhen ?? ''), [why, setWhy] = useState(goal?.why ?? ''), [due, setDue] = useState(goal?.due ?? '')
  const [kind, setKind] = useState<Goal['kind']>(goal?.kind ?? 'goal')
  const [dirs, setDirs] = useState<{ id: Id | null; title: string }[]>(() => { const d = id ? dirsOf(world, id).map(x => ({ id: x.id as Id | null, title: x.title })) : []; return [...d, ...Array.from({ length: Math.max(1, 3 - d.length) }, () => ({ id: null, title: '' }))] })
  // Три цілі вже на стапелях: щоб закласти чи розбудити ще одну, котрась має заснути.
  const wake = canWake(view, id ?? undefined), full = kind === 'goal' && goal?.state !== 'active' && !wake.ok
  const [sleepId, setSleep] = useState<Id | null>(null)
  const st = id ? goalState(view, id) : null
  const setDir = (i: number, v: string) => setDirs(l => { const n = l.map((d, k) => (k === i ? { ...d, title: v } : d)); if (n.length < 8 && n[n.length - 1]!.title) n.push({ id: null, title: '' }); return n })
  const move = (i: number, by: number) => setDirs(l => { const n = [...l], [x] = n.splice(i, 1); n.splice(i + by, 0, x!); return n })
  const save = () => {
    if (!title.trim() || (full && !goal && !sleepId)) return
    app.saveGoal(id, { title: title.trim(), doneWhen: doneWhen.trim().replace(/\.$/, ''), why: why.trim(), due: due || null, kind }, dirs, !goal && full ? sleepId : null)
    app.over(null)
  }
  const filled = dirs.filter(d => d.title.trim()).length
  const swap = full && <fieldset className="choice"><legend>{goal ? t('Три цілі вже на стапелях. Яку приспати замість цієї?', 'Three goals are already on the slipways. Which one should sleep instead?') : t('Три цілі вже на стапелях. Яку приспати, щоб закласти цю?', 'Three goals are already on the slipways. Which one should sleep to make room?')}</legend><div>{wake.active.map(g => <button key={g} type="button" className="chip" aria-pressed={sleepId === g} onClick={() => setSleep(g)}>{world.goals[g]!.title}</button>)}</div>{sleepId && <Awake id={sleepId} />}</fieldset>
  const still = goal?.state === 'asleep' || goal?.state === 'released'
  const rouse = goal && goal.state !== 'active' && <Act main={still} disabled={full && !sleepId} note={full && !sleepId ? t('вибери, яку приспати', 'pick one to let sleep') : undefined} onClick={() => app.wakeGoal(goal.id, full ? sleepId : null)}>{goal.state === 'done' ? t('Ще не завершено', 'Not finished yet') : goal.state === 'released' ? t('Повернути ціль', 'Bring it back') : t('Розбудити', 'Wake up')}</Act>
  return (
    <Dialog title={goal ? t('Ціль', 'Goal') : t('Закласти кіль', 'Lay the keel')} onClose={() => app.over(null)} wide foot={<>{still && rouse}<Act main={!still} onClick={save} disabled={!title.trim() || (full && !goal && !sleepId)}>{goal ? t('Зберегти', 'Save') : t('Закласти', 'Lay it')}</Act>
      {goal?.state === 'active' && <Act onClick={() => app.nap(goal.id)}>{t('Приспати', 'Let it sleep')}</Act>}
      {goal?.state === 'done' && rouse}
      {goal?.state === 'active' && goal.kind === 'goal' && st && st.done > 0 && <Act onClick={() => app.launch(goal.id)}>{t('Спустити на воду', 'Launch')}</Act>}
      {(goal?.state === 'active' || goal?.state === 'asleep') && <Act onClick={() => app.letGoalGo(goal.id)}>{t('Відпустити', 'Let go')}</Act>}</>}>
      {goal && swap}
      {!goal && <Choice label={t('Що це', 'What is it')} value={kind} options={[['goal', t('Ціль, має кінець', 'A goal, it has an end')], ['base', t('Опора, триває завжди', 'A mainstay, it never ends')]]} onPick={setKind} />}
      <label className="line-field"><span>{t('Назва', 'Name')}</span><input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder={kind === 'base' ? t('Наприклад: Дім і здоровʼя', 'For example: Home and health') : t('Наприклад: Диплом', 'For example: Thesis')} /></label>
      {kind === 'goal' && <label className="line-field"><span>{t('Готово, коли', 'Done when')}</span><input type="text" value={doneWhen} onChange={e => setDoneWhen(e.target.value)} placeholder={t('захищено перед комісією', 'defended before the committee')} /></label>}
      {id && <Other table="goals" id={id} field="doneWhen" onTake={setDoneWhen} />}
      <fieldset className="choice"><legend>{kind === 'base' ? t('З чого вона складається', `What it's made of`) : t('Відсіки: що має бути на місці', 'Sections: what has to be in place')}</legend>
        <div className="dirs-edit"><Hull className="hull big" of={Math.max(1, filled)} fill={Array(Math.max(1, filled)).fill(0.5)} />
          <ol>{dirs.map((d, i) => <li key={d.id ?? `n${i}`}><input type="text" value={d.title} onChange={e => setDir(i, e.target.value)} placeholder={[t('Перший відсік', 'First section'), t('Другий', 'Second'), t('Третій', 'Third')][i] ?? t('Ще один', 'One more')} aria-label={t(`Відсік ${i + 1}`, `Section ${i + 1}`)} />{d.title && i > 0 && <button type="button" className="x" aria-label={t(`Вище: ${d.title}`, `Move up: ${d.title}`)} onClick={() => move(i, -1)}>{t('Вище', 'Up')}</button>}</li>)}</ol></div>
        <p className="hint">{t('Вистачить двох-пʼяти. Їх можна міняти будь-коли, справи не зникнуть.', `Two to five is plenty. Change them any time, the tasks won't disappear.`)}</p>
      </fieldset>
      <label className="line-field"><span>{t('Навіщо це тобі', 'Why it matters to you')}</span><textarea rows={2} value={why} onChange={e => setWhy(e.target.value)} placeholder={t('Необовʼязково. Допоможе в сірий день', 'Optional. Helps on a grey day')} /></label>
      {id && <Other table="goals" id={id} field="why" onTake={setWhy} />}
      {kind === 'goal' && <label className="line-field"><span>{t('Строк, якщо він справжній', `Deadline, if it's a real one`)}</span><input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>}
      {!goal && swap}
    </Dialog>
  )
}

/* ---------- забутий таймер ---------- */

export function Forgot({ id }: { id: Id }) {
  const { view } = useApp(), s = view.world.sessions[id], card = s && view.world.cards[s.cardId]
  const opts = useMemo(() => { const f = card ? forecastOf(view, card).min : 30; return [...new Set([15, 30, f, Math.round((f * 1.5) / 15) * 15, 120])].filter(x => x > 0).sort((a, b) => a - b) }, [card?.id]) // eslint-disable-line
  const [min, setMin] = useState<number | null>(null)
  if (!s || !card) return null
  const day = s.day === view.day ? t('сьогодні', 'today') : onDay(s.day, view.day)
  return (
    <Dialog title={t('Скільки було насправді?', 'How long was it really?')} onClose={() => app.fixTime(id, forecastOf(view, card).min, false)} foot={<><Act main disabled={min === null} onClick={() => app.fixTime(id, min!, false)}>{t('Записати', 'Save')}</Act><Act disabled={min === null} onClick={() => app.fixTime(id, min!, true)}>{t('Записати й закрити справу', 'Save and finish the task')}</Act></>}>
      <p>{t(`Таймер «${card.title}» ішов ${day} надто довго. Мабуть, про нього забули.`, `The “${card.title}” timer ran far too long ${day}. It was probably forgotten.`)}</p>
      <div className="sizes even">{opts.map(m => <button key={m} type="button" aria-pressed={min === m} onClick={() => setMin(m)}>{dur(m)}</button>)}<button type="button" className="unknown" aria-pressed={min === 0} onClick={() => setMin(0)}>{t('Зовсім не робилось', `Didn't work on it at all`)}</button></div>
    </Dialog>
  )
}

