/** Подія для календаря телефона чи компʼютера. Календар дзвонить сам, без нашого сервера й без мережі. */
import { addDays, forecastOf, instantAt, noticePrefs, type Card, type Clock, type View } from '@app/rules'
import { hhmm } from '../text.ts'

const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '')
const date = (day: string) => day.replaceAll('-', '')
const esc = (s: string) => s.replace(/[\\;,]/g, x => `\\${x}`).replace(/\r?\n/g, '\\n')
/** Рядок формату має бути не довшим за 75 байтів, решту переносять із пробілом. */
function fold(line: string): string {
  const out: string[] = [], enc = new TextEncoder()
  let cur = '', n = 0
  for (const ch of line) {
    const b = enc.encode(ch).length
    if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0 }
    cur += ch; n += b
  }
  return [...out, cur].join('\r\n ')
}
const alarm = (min: number, text: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, `TRIGGER:${min ? `-PT${min}M` : 'PT0M'}`, 'END:VALARM']

/** null: у справи немає ні години, ні строку. */
export function calendarFile(view: View, card: Card): string | null {
  const zone = view.now.zone, at = (c: Clock) => instantAt(view.world, c, zone), min = forecastOf(view, card).min
  let when: string[], leads: number[]
  if (card.at?.noHour) { // відомий лише день: подія на весь день
    when = [`DTSTART;VALUE=DATE:${date(card.at.day)}`, `DTEND;VALUE=DATE:${date(addDays(card.at.day, 1))}`, ...(card.repeat ? [`RRULE:FREQ=DAILY;INTERVAL=${Math.max(1, Math.round(card.repeat.everyDays))}`] : [])]
    leads = [15 * 60]
  } else if (card.at) {
    const start = at(card.at)
    const long = Math.max(5, card.estimateMin ?? Math.max(60, min))
    // Щотижневе лишається о своїй годині й після переведення годинника, тому без поясу: «о сьомій там, де ти є».
    when = card.repeat ? [`DTSTART:${date(card.at.day)}T${hhmm(card.at.min).replace(':', '')}00`, `DURATION:PT${long}M`, `RRULE:FREQ=DAILY;INTERVAL=${Math.max(1, Math.round(card.repeat.everyDays))}`]
      : [`DTSTART:${utc(start)}`, `DTEND:${utc(start + long * 60_000)}`]
    leads = (card.remind ?? [noticePrefs(view.world).leadMin]).map(m => m + card.at!.roadMin)
  } else if (card.bell) {
    const start = at(card.bell)
    when = [`DTSTART:${utc(start)}`, `DTEND:${utc(start + 15 * 60_000)}`]
    leads = [0]
  } else if (card.due) {
    when = [`DTSTART;VALUE=DATE:${date(card.due)}`, `DTEND;VALUE=DATE:${date(addDays(card.due, 1))}`]
    leads = [15 * 60] // о девʼятій напередодні: день починається опівночі
  } else return null
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plavnyk//UK', 'BEGIN:VEVENT', `UID:${card.id}@plavnyk`, `DTSTAMP:${utc(view.now.at)}`, ...when,
    `SUMMARY:${esc(card.title)}`, ...(card.firstStep ? [`DESCRIPTION:${esc(card.firstStep)}`] : []), ...leads.flatMap(m => alarm(m, card.title)), 'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n'
}
