/** Ритм справи: щодня, щовівторка й щочетверга, тричі на тиждень, щомісяця, раз на рік. */
import { byDate, clockOf, onDays, perWeek, repeatOf, weekday, type Card, type Repeat } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { and, repeatWords, shortDay, timesWords } from '../text.ts'
import { Choice } from '../ui/bits.tsx'
import { t } from '@app/lang'

type Kind = 'no' | 'days' | 'times' | 'month' | 'year' | `d${number}`
const kindOf = (r: Repeat | null): Kind => (!r ? 'no' : onDays(r) ? 'days' : perWeek(r) ? 'times' : byDate(r) ? r.month === undefined ? 'month' : 'year' : `d${Math.round(r.everyDays)}`)

export function Rhythm({ card }: { card: Card }) {
  const { view } = useApp(), r = card.repeat, kind = kindOf(r), today = clockOf(view.now.at, view.now.zone).day, base = card.at?.day ?? card.due ?? today
  const put = (x: Partial<Repeat>) => app.setRepeat(card.id, repeatOf(x)), days = r ? onDays(r) ?? [] : []
  const pick = (k: Kind) => {
    if (k === 'no') app.setRepeat(card.id, null)
    else if (k === 'days') put({ days: [weekday(base)] })
    else if (k === 'times') put({ times: 3 })
    else if (k === 'month') put({ date: Number(base.slice(8)) })
    else if (k === 'year') put({ date: Number(base.slice(8)), month: Number(base.slice(5, 7)) - 1 })
    else put({ everyDays: Number(k.slice(1)), from: r?.from })
  }
  const list: [Kind, string][] = [['no', t('Ні', 'No')], ['d1', t('Щодня', 'Every day')], ['days', t('У дні тижня', 'On certain days')], ...(card.at ? [] : [['times', t('Кілька разів на тиждень', 'Some times a week')] as [Kind, string]]), ['d7', t('Щотижня', 'Every week')], ['d2', t('Через день', 'Every other day')], ['d3', t('Кожні три дні', 'Every three days')], ['d14', t('Раз на два тижні', 'Every two weeks')], ['month', t('Щомісяця', 'Every month')], ['year', t('Щороку', 'Every year')]]
  // Проміжок, якого в переліку немає («кожні 10 днів»), теж має бути видно.
  if (r && !list.some(([k]) => k === kind)) list.push([kind, repeatWords(r)])
  return <>
    <Choice<Kind> label={t('Повторюється', 'Repeats')} value={kind} options={list} onPick={pick} />
    {kind === 'days' && <fieldset className="choice"><legend>{repeatWords(r!)}</legend>
      <div className="week-row">{[0, 1, 2, 3, 4, 5, 6].map(d => <button key={d} type="button" className="chip" aria-pressed={days.includes(d)} onClick={() => { const next = days.includes(d) ? days.filter(x => x !== d) : [...days, d]; if (next.length) put({ days: next }) }}>{shortDay(d)}</button>)}</div>
      <p className="hint">{t('Пропущене не накопичується: чекає лише до наступного разу.', `Missed ones don't pile up: they only wait until the next time.`)}</p></fieldset>}
    {kind === 'times' && <><Choice<number> label={t('Скільки разів', 'How many times')} value={r!.times!} options={[1, 2, 3, 4, 5, 6].map(n => [n, timesWords(n)] as const)} onPick={times => put({ times })} />
      <p className="hint">{t('У які дні, байдуже. Щопонеділка рахунок починається з нуля.', `Any days will do. The count starts from zero every Monday.`)}</p></>}
    {(kind === 'month' || kind === 'year') && <p className="hint">{and([repeatWords(r!)])}. {card.at ? t('Щоб змінити число, зміни день події.', 'To change the date, change the day of the event.') : t('Щоб змінити число, постав інший строк нижче.', 'To change the date, set another deadline below.')}</p>}
    {kind[0] === 'd' && kind !== 'days' && <Choice label={t('Наступна рахується', 'The next one counts')} value={r!.from} options={[['done', t('Відколи зроблено', `From when it's done`)], ['calendar', t('За календарем', 'By the calendar')]]} onPick={from => put({ everyDays: r!.everyDays, from })} />}
  </>
}
