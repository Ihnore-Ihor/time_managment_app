/** «Записати зроблене»: робота, якої сьогодні в плані не було. Вибрати справу зі списку або назвати нову, далі сказати, усе чи частину. */
import { useMemo, useRef, useState } from 'react'
import { isAhead, isLive, leftOf, restDay, scoreOf, spentOn, type Card, type Id, type View } from '@app/rules'
import { DidForm } from '../bar/Did.tsx'
import { parseMin } from '../bar/Off.tsx'
import { app, useApp } from '../data/app.ts'
import { about, onDay, where } from '../text.ts'
import { Act, Dialog } from '../ui/bits.tsx'
import { t } from '@app/lang'

const FEW = 5
/** Спершу те, що сьогодні вже було в руках чи на аркуші, далі те, що проситься. Подій тут немає: вони закриваються самі. */
function likely(view: View): Card[] {
  const { world, day } = view, today = new Map((view.byDay.get(day) ?? []).map(p => [p.cardId, p.offAt === null]))
  const near = (c: Card) => (spentOn(view, c.id, day) >= 1 ? 2000 : 0) + (today.get(c.id) === false ? 1000 : today.get(c.id) ? -500 : 0) - (isLive(world, c, day) && !isAhead(world, c, day) ? 0 : 800) + scoreOf(view, c, day).score
  return Object.values(world.cards).filter(c => !c.at && (c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')).map(c => ({ c, s: near(c) })).sort((a, b) => b.s - a.s || b.c.touchedAt - a.c.touchedAt).map(x => x.c)
}

export function Extra() {
  const { view } = useApp(), [text, setText] = useState(''), [pick, setPick] = useState<Id | null>(null), [draft, setDraft] = useState<ReturnType<typeof app.draft> | null>(null), input = useRef<HTMLInputElement>(null)
  const q = text.trim().toLowerCase(), all = useMemo(() => likely(view), [view]), list = all.filter(c => !q || c.title.toLowerCase().includes(q)).slice(0, FEW)
  const same = all.find(c => c.title.toLowerCase() === q), typed = parseMin(text)
  const fresh = () => { if (same) setPick(same.id); else if (q) setDraft(app.draft(typed.title)) }
  const card = pick ? view.world.cards[pick] : draft?.view.world.cards[draft.id]
  const back = () => { setPick(null); setDraft(null) }
  return (
    <Dialog title={card ? card.title : t('Що ще зроблено?', 'What else did you do?')} className="extra" onClose={() => app.shutExtra()} onEsc={card && back}>
      {card ? <div className="bar-col off">
        <DidForm key={card.id} card={card} view={draft?.view ?? view} start={draft ? typed.min : null} onSave={say => app.did(card.id, say, draft?.changes)} />
        <button type="button" className="txt" onClick={back}>{t('Інша справа', 'Another task')}</button>
      </div> : <form className="bar-col" onSubmit={e => { e.preventDefault(); fresh() }}>
        <input ref={input} type="text" value={text} onChange={e => setText(e.target.value)} placeholder={t('Назва справи, можна й нової', 'A task name, a new one is fine')} aria-label={t('Назва справи', 'Task name')} enterKeyHint="next" autoComplete="off" />
        {list.length > 0 && <div className="sug">{list.map(c => { const day = restDay(view, c.id); return <button key={c.id} type="button" onClick={() => setPick(c.id)}><span>{c.title}</span><small>{[about(leftOf(view, c)), day ? onDay(day, view.day) : '', where(view.world, c)].filter(Boolean).join(', ')}</small></button> })}</div>}
        {q && !same && <div className="acts"><Act main={!list.length} type="submit" note={typed.title}>{t('Записати як нову', 'Add as a new task')}</Act></div>}
        {!q && !list.length && <p className="bar-s">{t('Записаних справ немає. Назви те, що зроблено.', 'Nothing is written down yet. Name what you did.')}</p>}
      </form>}
    </Dialog>
  )
}
