/** Рядки гнізда «Коли»: подія, строк, повторення, нагадування. Порожніх полів не видно, доки рядка не торкнулись. */
import { useEffect, useState } from 'react'
import { addDays, awayHits, clockOf, eventEnd, isLong, later, moveEvent, noticePrefs, repeatOf, tomorrowBell, type Card, type Clock, type Happening } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { calendarFile } from '../data/ics.ts'
import { and, atTime, cap, count, dueWords, dur, eventWhen, hhmm, onDay, repeatWords, tillDay } from '../text.ts'
import { Act, Choice } from '../ui/bits.tsx'
import { Row } from '../ui/Slots.tsx'
import { Rhythm } from './Rhythm.tsx'
import { save } from './Settings.tsx'
import { t } from '@app/lang'

/** День і година разом. dayOnly: вистачить дня, година може бути ще невідома; без цього нічого не змінюється, доки названо лише одне. */
function When({ value, label, dayOnly, onSet }: { value: Clock & Partial<Happening> | null; label: string; dayOnly?: boolean; onSet: (c: Clock & Partial<Happening> | null) => void }) {
  const { view } = useApp(), today = clockOf(view.now.at, view.now.zone).day
  const [day, setDay] = useState(value?.day ?? ''), [time, setTime] = useState(value && !value.noHour ? hhmm(value.min) : '')
  useEffect(() => { setDay(value?.day ?? ''); setTime(value && !value.noHour ? hhmm(value.min) : '') }, [value?.day, value?.min, value?.noHour]) // eslint-disable-line
  const put = (d: string, h: string) => {
    setDay(d); setTime(h)
    const [hour, min] = h.split(':').map(Number)
    if (d && h) onSet({ day: d, min: hour! * 60 + min! }); else if (d && dayOnly) onSet({ day: d, min: 720, noHour: true })
  }
  return (
    <div className="when">
      <input type="date" value={day} aria-label={t(`${label}, день`, `${label}, day`)} onChange={e => put(e.target.value, time)} />
      <input type="time" value={time} aria-label={t(`${label}, година`, `${label}, time`)} onChange={e => put(day || today, e.target.value)} />
      {value && <button type="button" className="x" aria-label={t(`${label}: прибрати`, `${label}: remove`)} onClick={() => onSet(null)}>{t('Прибрати', 'Remove')}</button>}
    </div>
  )
}

const DAY = 1440
const leadName = (m: number): string => (m === 0 ? t('Того дня', 'On the day') : m >= DAY ? t(`За ${count(m / DAY, ['день', 'дні', 'днів'], ['day', 'days'])}`, `${count(m / DAY, ['день', 'дні', 'днів'], ['day', 'days'])} before`) : t(`За ${dur(m)}`, `${dur(m)} before`))

/** За скільки до події чи строку озватись. */
function Leads({ card }: { card: Card }) {
  const { view } = useApp(), prefs = noticePrefs(view.world), set = (s: Partial<Card>) => app.edit(card.id, s)
  const leads = card.at && !card.at.noHour ? [5, 15, 30, 60, 120, DAY, 3 * DAY] : [0, DAY, 3 * DAY, 7 * DAY], own = card.remind
  // Цілі доби додаються до звичного нагадування перед подією, хвилини його замінюють.
  const far = own?.filter(m => m >= DAY) ?? [], usual = own === null || !!card.at && !card.at.noHour && own.length > 0 && far.length === own.length
  const toggle = (m: number) => { const next = own?.includes(m) ? own.filter(x => x !== m) : [...(own ?? []), m].sort((a, b) => a - b); set({ remind: next.length ? next : null }) }
  const byRule = card.at?.noHour ? t('Як завжди, зранку того дня', 'As usual, that morning') : card.at ? (prefs.event ? t(`Як завжди, за ${dur(prefs.leadMin)}`, `As usual, ${dur(prefs.leadMin)} before`) : t('Як завжди, мовчки', 'As usual, silent')) : t('Як завжди', 'As usual')
  return <fieldset className="choice"><legend>{card.at ? t('Коли нагадати про подію', 'When to remind about the event') : t('Коли нагадати про строк', 'When to remind about the deadline')}</legend>
    <div>
      <button type="button" className="chip" aria-pressed={usual} onClick={() => set({ remind: card.at && !card.at.noHour && far.length ? far : null })}>{byRule}</button>
      {leads.map(m => <button key={m} type="button" className="chip" aria-pressed={!!own?.includes(m)} onClick={() => toggle(m)}>{leadName(m)}</button>)}
      <button type="button" className="chip" aria-pressed={own?.length === 0} onClick={() => set({ remind: [] })}>{t('Не нагадувати', `Don't remind`)}</button>
    </div>
    {!card.at && own === null && <p className="hint">{t('Напередодні, а велику справу ще й тоді, коли час братися. Якщо вона вже має свій день, програма мовчить.', `The day before, and for a big task also when it's time to start. If it already has its own day, the app stays quiet.`)}</p>}
  </fieldset>
}

/** Нагадування саме про цю справу. Близьке одним дотиком, точне двома полями. */
function BellPart({ card }: { card: Card }) {
  const { view } = useApp(), now = clockOf(view.now.at, view.now.zone), p = noticePrefs(view.world), eve = Math.min(18 * 60, p.quietFrom - 60)
  const bellOf = (c: ReturnType<typeof later>) => (c[0]?.set as Partial<Card> | undefined)?.bell, hour = bellOf(later(view, card.id, 60)), next = bellOf(tomorrowBell(view, card.id)) // у пʼятницю це вже понеділок
  return <>
    <div className="chips">
      {hour && <button type="button" className="chip" onClick={() => app.bellAt(card.id, hour)}>{t('За годину', 'In an hour')}</button>}
      {now.min < eve - 60 && <button type="button" className="chip" onClick={() => app.bellAt(card.id, { day: now.day, min: eve })}>{t(`Увечері ${atTime(eve)}`, `This evening ${atTime(eve)}`)}</button>}
      {next && <button type="button" className="chip" onClick={() => app.bellAt(card.id, next)}>{`${cap(onDay(next.day, now.day))} ${atTime(next.min)}`}</button>}
    </div>
    <When label={t('Нагадування', 'Reminder')} value={card.bell} onSet={c => app.bellAt(card.id, c)} />
  </>
}

export function Times({ card, one }: { card: Card; one: (k: string) => { open: boolean; onToggle: () => void } }) {
  const { view } = useApp(), set = (s: Partial<Card>) => app.edit(card.id, s), now = clockOf(view.now.at, view.now.zone).day
  const long = isLong(view.world, card.at), hits = long ? awayHits(view, card.id, card.at!).due.map(id => view.world.cards[id]!.title) : []
  // Щомісячна справа тримається числа: новий строк означає й нове число.
  const dueOn = (due: string | null) => { const r = card.repeat; set({ due, ...(due && r?.date && !card.at && { repeat: repeatOf({ date: Number(due.slice(8)), ...(r.month !== undefined && { month: Number(due.slice(5, 7)) - 1 }) }) }) }) }
  return <>
    <Row name={t('Подія', 'Event')} value={card.at ? cap(eventWhen(card.at, now)) : ''} hint={t('лікар, потяг, екзамен, поїздка', 'a doctor, a train, an exam, a trip')} {...one('event')}>
      <When dayOnly label={t('Подія', 'Event')} value={card.at} onSet={c => app.setEvent(card.id, c && { ...(card.at ? { ...moveEvent(card.at, c.day), noHour: undefined } : {}), ...c, roadMin: c.noHour ? 0 : card.at?.roadMin ?? 0 })} />
      <p className="hint">{card.at ? t('Подія стоїть у своєму дні, навіть коли він повний: місце звільняє решта справ.', 'An event stays on its day even when the day is full: other tasks make room for it.') : t('Те, що не чекатиме. Години ще не знаєш? Вистачить дня.', `Things that won't wait. Don't know the time yet? The day is enough.`)}</p>
      {card.at && <label className="line-field last-day"><span>{t('Останній день, якщо їх кілька', 'Last day, if it runs for several')}</span><input type="date" min={card.at.day} max={addDays(card.at.day, 91)} value={long ? eventEnd(view.world, card.at) : ''} onChange={e => { const to = e.target.value; if (!to || to >= card.at!.day) app.setEvent(card.id, { ...card.at!, to: to > card.at!.day ? to : undefined, along: to > card.at!.day ? card.at!.along : undefined }) }} /></label>}
      {long && <label className="tick"><input type="checkbox" checked={!!card.at!.along} onChange={e => app.setEvent(card.id, { ...card.at!, along: e.target.checked || undefined })} /><span>{t('Решта справ у ці дні йде як завжди', 'Other tasks go on as usual on those days')}<small>{t('Гості чи виставка. Без цього дні події вільні від справ.', `Guests or an exhibition. Without this, the days of the event stay free of tasks.`)}</small></span></label>}
      {hits.length > 0 && <p className="hint">{t(`На ці дні припадає строк: ${and(hits.map(c => `«${c}»`))}. Краще встигнути раніше або зрушити.`, `A deadline falls on those days: ${and(hits.map(c => `“${c}”`))}. Better to finish earlier or move it.`)}</p>}
      {card.at && !card.at.noHour && <Choice label={t('Дорога туди', 'Getting there')} value={card.at.roadMin} options={[0, 15, 30, 45, 60, 90].map(m => [m, m ? dur(m) : t('Без дороги', 'No trip')] as const)} onPick={roadMin => app.setEvent(card.id, { ...card.at!, roadMin })} />}
      {card.at && <Leads card={card} />}
    </Row>
    <Row name={t('Строк', 'Deadline')} value={card.due ? cap(tillDay(card.due, view.day)) : ''} hint={t('до якого дня зробити', 'the day to finish by')} {...one('due')}>
      <label className="line-field"><span>{t('Зробити до (строк)', 'Due by')}</span><input type="date" value={card.due ?? ''} onChange={e => dueOn(e.target.value || null)} /></label>
      {card.before && <p className="hint">{t(`Рахується від чужої дати: ${dueWords(view.world, card.before)}. Інша дата тут цей звʼязок скасує.`, `Counted from another date: ${dueWords(view.world, card.before)}. Setting a date here breaks that link.`)}</p>}
      {!card.due && !card.before && <p className="hint">{t('Знаєш строк лише приблизно? Постав найраніший можливий.', 'Only know the deadline roughly? Set the earliest one it could be.')}</p>}
      {card.due && !card.at && <Leads card={card} />}
    </Row>
    <Row name={t('Повторення', 'Repeats')} value={card.repeat ? cap(repeatWords(card.repeat)) : ''} hint={t('щодня, щотижня, щороку', 'every day, week or year')} {...one('repeat')}><Rhythm card={card} /></Row>
    <Row name={t('Нагадування', 'Reminder')} value={card.bell ? cap(eventWhen(card.bell, now)) : ''} hint={t('озватись про справу в певну годину', 'a nudge about the task at a set time')} {...one('bell')}><BellPart card={card} /></Row>
  </>
}

/** Файл .ics для будь-якого календаря. */
export const ToCalendar = ({ card }: { card: Card }) => ((card.at || card.bell || card.due) ? <div className="acts"><Act note={t('дзвонить сам, без мережі', 'rings by itself, no network needed')} onClick={() => save(t('Плавник.ics', 'Driftwood.ics'), calendarFile(app.view, app.card(card.id)!)!, 'text/calendar')}>{t('Додати в календар', 'Add to calendar')}</Act></div> : null)
