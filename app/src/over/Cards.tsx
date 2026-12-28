/** Паперові діалоги про цілі та забутий таймер. Справа й розбір думок: Task.tsx. */
import { useMemo, useState } from 'react'
import { canWake, forecastOf, goalState, type Goal, type Id } from '@app/rules'
import { aboardIn, app, awakeIn, dirsOf, type Dated, named, useApp } from '../data/app.ts'
import { count, dur, onDay } from '../text.ts'
import { Hull } from '@app/cards'
import { Act, Choice, Dialog } from '../ui/bits.tsx'
import { Other } from './Task.tsx'
import { t } from '@app/lang'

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

