/** Ланцюжки справ: що спершу, що далі, до чого готуємось. Сюди ведуть лише «Ще» й рядок у справі, яка вже з чимось зв'язана. */
import { useEffect, useRef, useState } from 'react'
import { anchorOf, canBefore, canOrder, chained, dayOf, DAYS_BEFORE, eventDay, GAPS, goalOf, linksOf, readyFor, ripe, waiting, type Card, type Day, type Id, type View } from '@app/rules'
import { app, useApp, type Side } from '../data/app.ts'
import { and, beforeWords, gapWords, lower, onDay, someOf, tillDay, titleOf } from '../text.ts'
import { Act } from '../ui/bits.tsx'
import { HeardRow, useHeard } from '../ui/Heard.tsx'
import { sound } from '../ui/sound.ts'
import { t } from '@app/lang'

const over = (view: View, id: Id) => (view.world.cards[id] ?? view.world.goals[id])?.state === 'done'
/** Події не чекають, до них готуються: у них «спершу» означає справи зі строком від їхньої дати. */
const firsts = (view: View, card: Card): Id[] => (card.at ? readyFor(view.world, card.id).map(c => c.id) : linksOf(card.when).filter(id => (view.world.cards[id] ?? view.world.goals[id]) && (view.world.cards[id] ?? view.world.goals[id])!.state !== 'released'))
const nexts = (view: View, card: Card): Card[] => waiting(view.world, card.id)

/** Що сказати про зв'язки справи. Порожньо, доки вона ні з чим не зв'язана: хто ланцюжків не робить, той їх і не бачить. */
export function linkRows(view: View, card: Card): [string, string][] {
  const { world, day } = view, w = card.when, first = firsts(view, card), left = card.at ? first : first.filter(id => !over(view, id)), next = nexts(view, card)
  const a = w?.id && !card.at ? anchorOf(world, w, day, card) : null, line = chained(world, card)
  const rows: [string, string][] = []
  if (left.length && !(a && ripe(world, card, day))) rows.push([card.at ? t('Готуємо', 'To prepare') : t('Спершу', 'First'), [someOf(world, left), w?.gap && !card.at ? t(`і ${gapWords(w.gap)}`, `then ${gapWords(w.gap)}`) : '', !line && a ? a.day ? onDay(a.day, day) : t('дата ще не відома', 'date not known yet') : ''].filter(Boolean).join(', ')])
  else if (a?.day && a.day > day) rows.push([t('Відкриється', 'Opens'), onDay(a.day, day)])
  if (next.length) rows.push([t('Далі', 'Next'), [someOf(world, next.map(c => c.id)), next.length === 1 && next[0]!.due ? lower(tillDay(next[0]!.due, day)) : ''].filter(Boolean).join(', ')])
  if (card.before) rows.push([t('Строк', 'Due'), t(`${beforeWords(card.before.days)} до «${titleOf(world, card.before.id)}»`, `${beforeWords(card.before.days)} “${titleOf(world, card.before.id)}”`)])
  return rows
}

export function LinkLine({ card }: { card: Card }) {
  const { view } = useApp(), rows = linkRows(view, card)
  if (!rows.length) return null
  return <button type="button" className="ties-line" onClick={() => { if (app.ui.over) app.over(null); app.bar({ k: 'links', id: card.id }) }}>{rows.map(([head, text]) => <span key={head}><b>{head}:</b> {text}</span>)}</button>
}

function Pick({ value, list, word, label, onPick }: { value: number; list: readonly number[]; word: (n: number) => string; label: string; onPick: (n: number) => void }) {
  const all = list.includes(value) ? list : [...list, value].sort((a, b) => a - b)
  return <select value={value} aria-label={label} onChange={e => { sound.play('pick'); onPick(Number(e.target.value)) }}>{all.map(n => <option key={n} value={n}>{word(n)}</option>)}</select>
}

/** Зв'язана справа: назва веде до неї, хрестик розв'язує. */
function Knot({ id, onOff }: { id: Id; onOff: () => void }) {
  const { view } = useApp(), name = titleOf(view.world, id), done = over(view, id), goal = !view.world.cards[id]
  return <span className="knot">
    <button type="button" onClick={() => (goal ? app.over({ k: 'goal', id }) : app.bar({ k: 'links', id }))}><span>{done && <><i aria-hidden="true">✓ </i><span className="sr">{t('Зроблено:', 'Done:')} </span></>}{name}</span></button>
    <button type="button" className="knot-x" aria-label={t(`Розвʼязати з «${name}»`, `Untie from “${name}”`)} onClick={onOff}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2.200" fill="none" /></svg></button>
  </span>
}

export function Links({ card }: { card: Card }) {
  const { view } = useApp(), { world, day } = view, first = firsts(view, card), next = nexts(view, card), b = card.before, id = card.id
  const add = (side: Side, name: string, label: string) => <button type="button" className="knot-add" aria-label={label} onClick={() => app.bar({ k: 'tie', id, side })}>+ {name}</button>
  const from = (x: Card) => <Pick value={x.before!.days} list={DAYS_BEFORE} word={beforeWords} label={t(`«${x.title}»: за скільки днів`, `“${x.title}”: how many days before`)} onPick={n => app.daysBefore(x.id, n)} />
  return <>
    <p className="bar-t">{t(`Звʼязки «${card.title}»`, `Links of “${card.title}”`)}</p>
    {!first.length && !next.length && !b && <p className="bar-s">{card.at ? t('Строк підготовки рахуватиметься від цієї події, навіть коли її пересунуть.', 'Preparation is timed from this event, even if it moves.') : t('Наступна справа відкриється сама, щойно зроблено попередню.', 'The next task opens by itself as soon as the one before it is done.')}</p>}
    <dl className="ties">
      <div><dt>{card.at ? t('Готуємо', 'To prepare') : t('Спершу', 'First')}</dt><dd>
        {first.map(x => <span key={x} className="knots"><Knot id={x} onOff={() => app.untie(x, id)} />{card.at && world.cards[x]!.before && from(world.cards[x]!)}</span>)}
        {add('first', t('додати', 'add'), card.at ? t('Додати справу до цієї події', 'Add a task to prepare for this event') : t('Додати справу перед цією', 'Add a task before this one'))}
        {!card.at && first.length > 0 && <label className="gap"><span>{t('Ця відкриється', 'This one opens')}</span><Pick value={card.when?.gap ?? 0} list={GAPS} word={gapWords} label={t('Коли відкриється після попередньої', 'When it opens after the one before')} onPick={n => app.gap(id, n)} /></label>}
      </dd></div>
      <div><dt>{t('Далі', 'Next')}</dt><dd>
        {next.map(c => <span key={c.id} className="knots"><Knot id={c.id} onOff={() => app.untie(id, c.id)} /></span>)}
        {add('next', t('додати', 'add'), t('Додати справу після цієї', 'Add a task after this one'))}
      </dd></div>
      {!card.at && !card.repeat && <div><dt>{t('Строк', 'Due')}</dt><dd>
        {b ? <><span className="knots">{from(card)}<Knot id={b.id} onOff={() => app.untie(id, b.id)} /></span>{card.due && <small>{lower(tillDay(card.due, day))}</small>}</>
          : add('day', t('від дати події', `from an event's date`), t('Рахувати строк від дати події', `Count the deadline from an event's date`))}
      </dd></div>}
    </dl>
    <div className="acts"><Act main onClick={() => app.bar(null)}>{t('Гаразд', 'OK')}</Act><Act onClick={() => app.bar({ k: 'card', id })}>{t('До справи', 'To the task')}</Act></div>
  </>
}

/** Найближчі до цієї: той самий відсік, та сама ціль, далі те, чого щойно торкались. */
function near(view: View, card: Card, c: Card): number {
  return c.directionId && c.directionId === card.directionId ? 0 : goalOf(view.world, c) && goalOf(view.world, c)?.id === goalOf(view.world, card)?.id ? 1 : 2
}

/** Що поставити поруч: справа зі списку або нова, записана тут же. */
export function Tie({ card, side }: { card: Card; side: Side }) {
  const { view } = useApp(), { world, day } = view, [v, setV] = useState(''), ref = useRef<HTMLInputElement>(null), q = v.trim().toLowerCase(), dated = side === 'day', heard = useHeard(dated ? '' : v)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  const cards = Object.values(world.cards).filter(c => c.state === 'open' || c.state === 'waiting' || c.state === 'sleeping')
  const all: { id: Id; title: string; day: Day | null }[] = dated
    ? [...cards, ...Object.values(world.goals)].filter(x => canBefore(view, card.id, x.id)).map(x => ({ id: x.id, title: x.title, day: dayOf(world, x.id, day) })).sort((a, b) => (a.day! < b.day! ? -1 : 1))
    : cards.filter(c => !c.repeat && (side === 'next' ? canOrder(view, card.id, c.id) : canOrder(view, c.id, card.id))).sort((a, b) => near(view, card, a) - near(view, card, b) || b.touchedAt - a.touchedAt).map(c => ({ id: c.id, title: c.title, day: c.at ? eventDay(world, c.at) : null }))
  const list = all.filter(x => !q || x.title.toLowerCase().includes(q)).slice(0, 3), same = q && all.find(x => x.title.toLowerCase() === q)
  const save = () => { if (same) app.tie(card.id, same.id, side); else if (dated) { if (list[0]) app.tie(card.id, list[0].id, side) } else if (q) app.tieNew(card.id, v.trim(), side, heard.choice) }
  const name = t(`«${card.title}»`, `“${card.title}”`), ask = dated ? t(`До чого має бути готова ${name}?`, `What should ${name} be ready for?`) : side === 'next' ? t(`Що далі після ${name}?`, `What comes after ${name}?`) : card.at ? t(`Що підготувати до ${name}?`, `What to prepare for ${name}?`) : t(`Що треба зробити перед ${name}?`, `What has to be done before ${name}?`)
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); save() }}>
    <p className="bar-t">{ask}</p>
    <div className="cut-rows"><label><input ref={ref} type="text" value={v} onChange={e => setV(e.target.value)} placeholder={dated ? t('Назва події, справи чи цілі', 'Name of an event, task or goal') : t('Нова справа або назва наявної', 'A new task or an existing one')} enterKeyHint={dated ? 'done' : 'next'} aria-label={ask} /></label></div>
    <HeardRow of={heard} />
    {list.length > 0 ? <div className="sug">{list.map(x => <button key={x.id} type="button" onClick={() => app.tie(card.id, x.id, side)}><span>{x.title}</span>{x.day && <small>{onDay(x.day, day)}</small>}</button>)}</div>
      : dated && <p className="bar-s">{q ? t('Нічого з датою так не зветься.', 'Nothing with a date has that name.') : t('Подій і строків попереду ще немає. Постав комусь дату, тоді буде від чого рахувати.', `There are no events or deadlines ahead yet. Give something a date first, then there's something to count from.`)}</p>}
    <div className="acts"><Act main type="submit" disabled={dated ? !list.length : !q}>{t('Записати', 'Save')}</Act><Act onClick={() => app.bar(side === 'next' ? null : { k: 'links', id: card.id })}>{side === 'next' ? t('Готово', 'Done') : t('Назад', 'Back')}</Act></div>
  </form>
}

/** Після «зроблено»: що щойно відкрилось і що ще чекає. */
export function OpenedList({ now, soon }: { now: Card[]; soon: { card: Card; day: Day | null; left: Id[] }[] }) {
  const { view } = useApp(), { world, day } = view, s = soon[0]
  return <>
    {now.length > 0 && <><p className="bar-s">{t('Тепер можна:', 'Now you can do:')}</p>
      <div className="sug">{now.slice(0, 3).map(c => { const on = (view.byCard.get(c.id) ?? []).some(p => p.offAt === null && p.day >= day); return <button key={c.id} type="button" onClick={() => (on ? app.bar({ k: 'card', id: c.id }) : app.putOn(c.id, { day }))}><span>{c.title}</span><small>{on ? t('уже має свій день', 'already has its day') : t('покласти на сьогодні', 'put it on today')}</small></button> })}</div></>}
    {s && <p className="bar-s">{s.left.length ? t(`«${s.card.title}» ще чекає на ${and(s.left.slice(0, 3).map(x => `«${titleOf(world, x)}»`))}.`, `“${s.card.title}” still waits for ${and(s.left.slice(0, 3).map(x => `“${titleOf(world, x)}”`))}.`) : s.day ? t(`«${s.card.title}» відкриється ${onDay(s.day, day)}.`, `“${s.card.title}” opens ${onDay(s.day, day)}.`) : ''}</p>}
  </>
}
