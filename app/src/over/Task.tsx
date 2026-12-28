/** Справа докладно: назва, чотири гнізда й те, що лежить в одному з них. Той самий аркуш розбирає думки по одній. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { estimated, firstPace, forecastOf, isLive, isLong, joinBack, keep, monthSpan, similar, type Card, type Direction, type Energy, type Id, type WorkType } from '@app/rules'
import { app, dirsOf, goalsOf, HOME, HOUSE, looksHome, named, rawThoughts, useApp } from '../data/app.ts'
import type { Slot } from '../data/slots.ts'
import { cap, count, dur, guess, nextDays, onDay, paceWords, whenWords } from '../text.ts'
import { Hull } from '@app/cards'
import { Act, Choice, Dialog } from '../ui/bits.tsx'
import { Row, Slots } from '../ui/Slots.tsx'
import { Sizes, sizeOf } from '../ui/Sizes.tsx'
import { Steps } from '../ui/Steps.tsx'
import { PaceEdit } from '../ui/Pace.tsx'
import { DayChip, Ways } from '../bar/Bar.tsx'
import { LinkLine, linkRows } from '../bar/Links.tsx'
import { Times, ToCalendar } from './Times.tsx'
import { t } from '@app/lang'

const types = (): [WorkType, string][] => [['routine', t('Рутина', 'Routine')], ['assembly', t('Збирання', 'Assembly')], ['scout', t('Розвідка', 'Scouting')], ['repair', t('Лагодження', 'Repair')], ['craft', t('Творення', 'Making')], ['talk', t('Розмова', 'Talking')]]
const closed = (c: Card) => c.state === 'done' || c.state === 'released' || c.state === 'split'
/** Одночасно розгорнуто лише один рядок: решта поруч каже своє одним словом. */
function useOne(first: string | null = null) { const [one, set] = useState(first); return (k: string) => ({ open: one === k, onToggle: () => set(one === k ? null : k) }) }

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

/** Поле, що росте разом із назвою: довгу думку видно всю. Enter записує. head: назва справи, без підпису над нею. */
function Line({ label, value, onSave, placeholder, head }: { label: string; value: string; onSave: (v: string) => void; placeholder?: string; head?: boolean }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  const save = () => { const now = v.trim(); if (now !== value) onSave(now) }, last = useRef(save)
  last.current = save
  // Гніздо перемкнули, а поле ще у фокусі: на iPhone дотик по кнопці його не забирає.
  useEffect(() => () => last.current(), [])
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { // Safari до 26.2 не знає field-sizing: там висоту міряємо самі, коли діалог уже відкрито.
    const el = box.current
    if (el && !CSS.supports('field-sizing', 'content')) requestAnimationFrame(() => { el.style.height = 'auto'; if (el.scrollHeight) el.style.height = `${el.scrollHeight + 2}px` })
  }, [v])
  return <label className={head ? 'line-field name' : 'line-field'}><span className={head ? 'sr' : undefined}>{label}</span><textarea ref={box} className="long" rows={1} value={v} placeholder={placeholder} enterKeyHint="done" onChange={e => setV(e.target.value.replace(/\n/g, ' '))} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} /></label>
}

/** Той самий текст змінили на двох пристроях, що не бачили одне одного. Перемогла пізніша версія, друга чекає тут на вибір. */
export function Other({ table, id, field, onTake }: { table: 'cards' | 'goals'; id: Id; field: string; onTake?: (text: string) => void }) {
  useApp()
  const store = app.db.live?.store
  return store?.conflicts().filter(c => c.of.coll === table && c.of.id === id && c.of.field === field).map(c => (
    <div key={c.id}>
      <p className="hint">{t(`На іншому пристрої записано інакше: «${String(c.value)}».`, `Written differently on another device: “${String(c.value)}”.`)}</p>
      <div className="acts"><Act onClick={() => { void store.resolveConflict(c.id, 'saved'); onTake?.(String(c.value)) }}>{t('Взяти цю версію', 'Use this version')}</Act><Act onClick={() => void store.resolveConflict(c.id, 'current')}>{t('Прибрати її', 'Discard it')}</Act></div>
    </div>
  ))
}

/* ---------- що лежить у гніздах ---------- */

/** sorting: у розборі думок звідси нікуди не йдемо, тож лишається тільки те, що відповідають одним дотиком. row: який рядок розгорнути одразу. */
interface PartProps { card: Card; sorting?: boolean; row?: string }

function WhenPart({ card, sorting, row }: PartProps) {
  const { view } = useApp(), one = useOne(row ?? (card.at ? 'event' : null)), [other, setOther] = useState(false), days = nextDays(view.day, 7)
  const lies = (view.byCard.get(card.id) ?? []).filter(p => p.offAt === null && p.day >= view.day).map(p => p.day).sort(), far = lies.find(d => !days.includes(d)) ?? ''
  return <>
    {!closed(card) && !card.at && <fieldset className="choice"><legend>{t('На який день', 'Which day')}</legend>
      <div className="days-row">{days.map(d => <DayChip key={d} press day={d} on={lies.includes(d)} onClick={() => app.layOn(card.id, d)} />)}</div>
      {other || far ? <div className="when"><input type="date" min={view.day} value={far} aria-label={t('Інша дата', 'Another date')} onChange={e => { if (e.target.value >= view.day) app.layOn(card.id, e.target.value) }} />{far && <button type="button" className="x" onClick={() => app.layOn(card.id, far)}>{t('Прибрати', 'Remove')}</button>}</div>
        : <button type="button" className="txt" onClick={() => setOther(true)}>{t('Інша дата', 'Another date')}</button>}
    </fieldset>}
    <div className="props">
      <Times card={card} one={one} />
      {!card.at && !card.repeat && !closed(card) && <Row name={t('Дня ще не знаю', `Don't know the day`)} value={cap(whenWords(view.world, card, view.day))} hint={t('приблизно, після чогось, колись', 'roughly, after something, someday')} {...one('vague')}>
        {sorting ? <div className="chips">{([['soon', t('Не дай загубити', `Don't let me lose it`)], ['next', t('Наступного місяця', 'Next month')], ['some', t('Колись', 'Someday')]] as const).map(([k, name]) => <button key={k} type="button" className="chip" aria-pressed={k === 'soon' && !!card.when && !card.when.from} onClick={() => (k === 'soon' ? app.soon(card.id) : k === 'next' ? app.around(card.id, monthSpan(view.day, 1)) : app.someday(card.id))}>{name}</button>)}</div>
          : <div className="acts"><Ways card={card} out={() => app.over(null)} /></div>}
      </Row>}
    </div>
    {!sorting && <ToCalendar card={card} />}
  </>
}

function SizePart({ card, row }: PartProps) {
  const { view } = useApp(), one = useOne(row), f = forecastOf(view, card), past = similar(view.world, card, 1)[0], set = (s: Partial<Card>) => app.edit(card.id, s)
  const about = [types().find(([k]) => k === card.type)?.[1], card.energy && (card.energy === 'light' ? t('Легка', 'Light') : t('Важка', 'Heavy')), card.pull === 1 ? t('Тягне', 'Draws me in') : card.pull === -1 ? t('Відштовхує', 'Puts me off') : ''].filter(Boolean).map((x, i) => (i ? String(x).toLowerCase() : x)).join(', ')
  return <>
    {!(isLong(view.world, card.at) && !card.at.along) && <fieldset className="choice"><legend>{t('Скільки забере', 'How long it takes')}</legend>
      <Sizes live value={sizeOf(card)} onPick={x => set(estimated(x))} />
      {!card.timebox && !card.at && <p className="hint">{t(`Міра Майстра: ${dur(f.min)}${f.basis === 'blind' ? ', бо оцінки ще немає' : ''}.${past ? ` Схоже «${past.title}» забрало ${dur(past.actualMin!)}, а думалось ${guess(past)}.` : ''}`, `Shipwright's measure: ${dur(f.min)}${f.basis === 'blind' ? `, since there's no guess yet` : ''}.${past ? ` The similar “${past.title}” took ${dur(past.actualMin!)}, though you guessed ${guess(past)}.` : ''}`)}</p>}
      {card.estimateMin !== null && <label className="tick"><input type="checkbox" checked={card.timebox} onChange={e => set({ timebox: e.target.checked })} /><span>{t('Рівно стільки й стоп, навіть якщо не закінчу', 'Exactly this long, then stop, finished or not')}</span></label>}
    </fieldset>}
    <div className="props">
      {!card.at && (!card.repeat || card.pace) && <Row name={t('Робити потроху', 'Do it little by little')} value={card.pace ? cap(paceWords(card.pace)) : ''} hint={t('частками по днях, а не за раз', 'in portions over days, not in one go')} {...one('pace')}>
        <label className="tick"><input type="checkbox" checked={!!card.pace} onChange={e => app.setPace(card.id, e.target.checked ? firstPace(card) : null)} /><span>{t('Не за один раз, а частками по днях', 'Not in one go but in portions over days')}</span></label>
        <PaceEdit card={card} wide />
      </Row>}
      <Row name={t('Яка вона', `What it's like`)} value={about} hint={t('рутина чи творення, легка чи важка', 'routine or making, light or heavy')} {...one('kind')}>
        <Choice label={t('Що це за робота', 'What kind of work')} value={card.type} options={types()} onPick={k => set({ type: card.type === k ? null : k })} />
        <Choice<Energy | 'auto'> label={t('Сили', 'Energy')} value={card.energy ?? 'auto'} options={[['auto', t('За видом роботи', 'By kind of work')], ['light', t('Легка', 'Light')], ['heavy', t('Важка', 'Heavy')]]} onPick={e => set({ energy: e === 'auto' ? null : e })} />
        <Choice<number> label={t('Чи тягне', 'How it feels')} value={card.pull} options={[[1, t('Тягне', 'Draws me in')], [0, t('Рівно', 'Neutral')], [-1, t('Відштовхує', 'Puts me off')]]} onPick={p => set({ pull: p as Card['pull'] })} />
      </Row>
    </div>
  </>
}

function WherePart({ card, sorting }: PartProps) {
  const { view, world } = useApp(), home = named(world.goals[HOME] ?? { id: HOME, title: '' }).title
  return <>
    {!card.directionId && looksHome(view.world, card.title) && <button type="button" className="chip hintchip" onClick={() => app.edit(card.id, { directionId: HOUSE })}>{t(`Схоже на побут. Покласти в «${home}»`, `Looks like a chore. Put it under “${home}”`)}</button>}
    <WherePicker value={card.directionId} onPick={d => app.edit(card.id, { directionId: d })} />
    {!goalsOf(world).length && <><p className="hint">{t('Цілей ще немає, і це не заважає: справа живе й сама.', `No goals yet, and that's fine: a task can live on its own.`)}</p>
      {!sorting && <div className="acts"><Act onClick={() => app.over({ k: 'goal', id: null })}>{t('Закласти першу ціль', 'Lay down your first goal')}</Act></div>}</>}
  </>
}

function StepsPart({ card, sorting, row }: PartProps) {
  const { view } = useApp(), one = useOne(row), set = (s: Partial<Card>) => { if (app.card(card.id)) app.edit(card.id, s) }
  const ties = linkRows(view, card).map(r => r.join(': ')).join('. '), live = !closed(card) && !sorting
  const leave = (k: 'cut' | 'links') => () => { app.over(null); app.bar(k === 'cut' ? { k, id: card.id, place: false } : { k, id: card.id }) }
  return <>
    <fieldset className="choice"><legend>{t('Дрібні кроки всередині', 'Small steps inside')}</legend><Steps card={card} /></fieldset>
    <div className="props">
      <Row name={t('Перший крок', 'First step')} value={card.firstStep} hint={t('рух, який можна почати за дві хвилини', 'a move you can start within two minutes')} {...one('first')}>
        <Line label={t('З чого почнеш', 'Where you start')} value={card.firstStep} placeholder={t('Наприклад: відкрити папку з даними', 'For example: open the data folder')} onSave={v => set({ firstStep: v })} />
      </Row>
      <Row name={t('Готово, коли', 'Done when')} value={card.doneWhen} hint={t('як ти це побачиш', `how you'll know`)} {...one('done')}>
        <Line label={t('Як ти це побачиш', `How you'll know`)} value={card.doneWhen} onSave={v => set({ doneWhen: v })} />
      </Row>
      {live && !card.at && <Row away name={t('Розпиляти', 'Cut up')} hint={t('на кілька окремих справ', 'into several separate tasks')} onToggle={leave('cut')} />}
      {live && <Row away name={t('Звʼязати', 'Link')} value={ties} hint={t('що спершу, що далі, до якої події', 'what goes first, what goes next, for which event')} onToggle={leave('links')} />}
    </div>
  </>
}

const PARTS: Record<Slot, (p: PartProps) => ReactNode> = { when: WhenPart, size: SizePart, where: WherePart, steps: StepsPart }

/** Назва й гнізда стоять, гортається лише те, що під ними: місце кожного гнізда на екрані не міняється ніколи. */
function Bench({ on, onPick, children, ...p }: PartProps & { on: Slot; onPick: (s: Slot) => void; children?: ReactNode }) {
  const { card, sorting } = p, Part = PARTS[on]
  return <div className="bench">
    <Line head label={sorting ? t('Думка', 'Thought') : t('Назва', 'Name')} value={card.title} onSave={v => v && app.card(card.id) && app.edit(card.id, { title: v })} />
    <Slots card={card} on={on} onPick={onPick} />
    <div className="bench-in" key={on}>{children}<Part {...p} /></div>
  </div>
}

/* ---------- справа докладно ---------- */

export function CardSheet({ id, slot, row }: { id: Id; slot?: Slot; row?: string }) {
  const { view } = useApp(), card = view.world.cards[id], [on, setOn] = useState<Slot>(slot ?? 'when'), [first, setFirst] = useState(row)
  // «Повернути» щойно кинуту думку можна й звідси: вона знов у рядку, тож показувати вже нема чого.
  const born = useRef(card?.state), gone = !card || card.state === 'released' && born.current !== 'released'
  useEffect(() => { if (gone) app.over(null) }, [gone])
  if (!card) return null
  const parts = Object.values(view.world.cards).filter(c => c.parentId === id && c.state !== 'released'), parent = card.parentId ? view.world.cards[card.parentId] : null
  const away = (card.state === 'waiting' || card.state === 'sleeping') && !(card.when && isLive(view.world, card, view.day))
  return (
    <Dialog title={t('Справа', 'Task')} className="task" onClose={() => app.over(null)} wide foot={<><Act main onClick={() => app.over(null)}>{t('Зберегти', 'Save')}</Act>{card.state === 'released' ? <Act onClick={() => { app.restore(id); app.over(null) }}>{t('Повернути у воду', 'Return to the water')}</Act> : <Act onClick={() => { app.letGo(id); app.over(null) }}>{t('Відпустити', 'Let go')}</Act>}</>}>
      <Bench card={card} on={on} onPick={s => { setOn(s); setFirst(undefined) }} row={first}>
        <Other table="cards" id={id} field="firstStep" />
        <Other table="cards" id={id} field="doneWhen" />
        {on === 'steps' && parent && <p className="hint">{t(`Шматок від «${parent.title}».`, `A piece of “${parent.title}”.`)}{parent.state === 'split' && <> <button type="button" className="txt" onClick={() => { app.act(joinBack(view, parent.id), t('Складено назад', 'Back in one piece')); app.over(null) }}>{t('Скласти назад', 'Put back together')}</button></>}</p>}
        {on === 'steps' && parts.length > 0 && <p className="hint">{t(`Розпиляна на ${count(parts.length, ['частину', 'частини', 'частин'], ['part', 'parts'])}.`, `Cut into ${count(parts.length, ['частину', 'частини', 'частин'], ['part', 'parts'])}.`)}</p>}
        {on === 'when' && away && <p className="hint">{card.state === 'waiting' ? t('Чекає', 'Waiting') : t('Спить', 'Asleep')}{card.when ? `: ${whenWords(view.world, card, view.day)}` : card.until ? t(`, повернеться ${onDay(card.until, view.day)}`, `, back ${onDay(card.until, view.day)}`) : t(', доки не покличеш', ' until you call it')}. <button type="button" className="txt" onClick={() => app.restore(id)}>{t('Повернути зараз', 'Bring it back now')}</button></p>}
        {on === 'steps' && !closed(card) && <LinkLine card={card} />}
      </Bench>
    </Dialog>
  )
}

/* ---------- розбір думок ---------- */

export function Sort() {
  // Розбирати передусім означає сказати, до чого думка належить. Доки цілей немає, питати про це нема чого.
  const { view, world } = useApp(), [queue] = useState(() => rawThoughts(view).map(c => c.id)), [i, setI] = useState(0), [on, setOn] = useState<Slot>(goalsOf(world).length ? 'where' : 'when')
  const card = view.world.cards[queue[i] ?? '']
  const next = () => setI(i + 1) // гніздо лишається тим самим: хто міряє час усім думкам поспіль, не перемикає його щоразу
  const done = !card || card.state !== 'open'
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
    <Dialog title={queue.length > 1 ? t(`Розбір, ще ${count(queue.length - i, ['думка', 'думки', 'думок'], ['thought', 'thoughts'])}`, `Sorting, ${count(queue.length - i, ['думка', 'думки', 'думок'], ['thought', 'thoughts'])} to go`) : t('Розбір', 'Sorting')} className="task" onClose={() => app.over(null)} wide foot={<>
      <Act onClick={() => take('today')}>{t('На сьогодні', 'For today')}</Act><Act main onClick={() => take('later')}>{t('Хай плаває', 'Let it float')}</Act><Act onClick={() => { app.letGo(card.id); next() }}>{t('Відпустити', 'Let go')}</Act></>}>
      <Bench key={card.id} card={card} on={on} onPick={setOn} sorting />
      <p className="hint may-skip">{t('Усе це можна пропустити. Вистачить і назви.', 'You can skip all of this. A name is enough.')}</p>
    </Dialog>
  )
}
