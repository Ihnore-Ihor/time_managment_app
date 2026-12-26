/** Година події, дорога й нагадування у справі. */
import { useEffect, useState } from 'react'
import { clockOf, noticePrefs, type Card, type Clock, type Happening } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { calendarFile } from '../data/ics.ts'
import { count, dur, hhmm, whenWords } from '../text.ts'
import { Act, Choice } from '../ui/bits.tsx'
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

export function Times({ card }: { card: Card }) {
  const { view } = useApp(), prefs = noticePrefs(view.world), set = (s: Partial<Card>) => app.edit(card.id, s)
  const leads = card.at && !card.at.noHour ? [5, 15, 30, 60, 120, DAY, 3 * DAY] : [0, DAY, 3 * DAY, 7 * DAY], own = card.remind
  const toggle = (m: number) => { const next = own?.includes(m) ? own.filter(x => x !== m) : [...(own ?? []), m].sort((a, b) => a - b); set({ remind: next.length ? next : null }) }
  const byRule = card.at?.noHour ? t('Як завжди, зранку того дня', 'As usual, that morning') : card.at ? (prefs.event ? t(`Як завжди, за ${dur(prefs.leadMin)}`, `As usual, ${dur(prefs.leadMin)} before`) : t('Як завжди, мовчки', 'As usual, silent')) : t('Як завжди', 'As usual')
  return <>
    <fieldset className="choice"><legend>{t('Станеться саме', 'Happens on its own')}</legend>
      <When dayOnly label={t('Подія', 'Event')} value={card.at} onSet={c => app.setEvent(card.id, c && { ...c, roadMin: c.noHour ? 0 : card.at?.roadMin ?? 0 })} />
      <p className="hint">{card.at ? t('Подія стоїть у своєму дні, навіть коли він повний: місце звільняє решта справ.', 'An event stays on its day even when the day is full: other tasks make room for it.') : t('Лікар, потяг, екзамен: те, що не чекатиме. Години ще не знаєш? Вистачить дня.', `A doctor, a train, an exam: things that won't wait. Don't know the time yet? The day is enough.`)}</p>
    </fieldset>
    {card.at && !card.at.noHour && <Choice label={t('Дорога туди', 'Getting there')} value={card.at.roadMin} options={[0, 15, 30, 45, 60, 90].map(m => [m, m ? dur(m) : t('Без дороги', 'No trip')] as const)} onPick={roadMin => app.setEvent(card.id, { ...card.at!, roadMin })} />}
    <label className="line-field"><span>{t('Зробити до (строк)', 'Due by')}</span><input type="date" value={card.due ?? ''} onChange={e => set({ due: e.target.value || null })} /></label>
    {!card.due && <p className="hint">{t('Знаєш строк лише приблизно? Постав найраніший можливий.', 'Only know the deadline roughly? Set the earliest one it could be.')}</p>}
    {!card.at && !card.repeat && card.state !== 'done' && card.state !== 'released' && <div className="acts"><Act note={whenWords(view.world, card, view.day) || undefined} onClick={() => { app.over(null); app.bar({ k: 'vague', id: card.id }) }}>{t('Дня ще не знаю', `Don't know the day yet`)}</Act></div>}
    {(card.at || card.due) && <fieldset className="choice"><legend>{card.at ? t('Коли нагадати про подію', 'When to remind about the event') : t('Коли нагадати про строк', 'When to remind about the deadline')}</legend>
      <div>
        <button type="button" className="chip" aria-pressed={own === null} onClick={() => set({ remind: null })}>{byRule}</button>
        {leads.map(m => <button key={m} type="button" className="chip" aria-pressed={!!own?.includes(m)} onClick={() => toggle(m)}>{leadName(m)}</button>)}
        <button type="button" className="chip" aria-pressed={own?.length === 0} onClick={() => set({ remind: [] })}>{t('Не нагадувати', `Don't remind`)}</button>
      </div>
      {!card.at && own === null && <p className="hint">{t('Напередодні, а велику справу ще й тоді, коли час братися. Якщо вона вже має свій день, програма мовчить.', `The day before, and for a big task also when it's time to start. If it already has its own day, the app stays quiet.`)}</p>}
    </fieldset>}
    <fieldset className="choice"><legend>{t('Нагадати про справу', 'Remind me about this task')}</legend>
      <When label={t('Нагадування', 'Reminder')} value={card.bell} onSet={c => app.bellAt(card.id, c)} />
    </fieldset>
    {(card.at || card.bell || card.due) && <div className="acts"><Act note={t('дзвонить сам, без мережі', 'rings by itself, no network needed')} onClick={() => save(t('Плавник.ics', 'Driftwood.ics'), calendarFile(app.view, app.card(card.id)!)!, 'text/calendar')}>{t('Додати в календар', 'Add to calendar')}</Act></div>}
  </>
}
