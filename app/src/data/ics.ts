/** Подія для календаря телефона чи компʼютера. Календар дзвонить сам, без нашого сервера й без мережі. */
import { addDays, byDate, every, forecastOf, instantAt, isLong, leadsOf, noticePrefs, onDays, type Card, type Clock, type Repeat, type View } from '@app/rules'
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
/** min від'ємне: після початку, тобто того самого дня зранку. */
const alarm = (min: number, text: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(text)}`, `TRIGGER:${min > 0 ? '-' : ''}PT${Math.abs(min)}M`, 'END:VALARM']
/** Подія чи строк на весь день починається опівночі, а нагадують зранку: за стільки днів, скільки просила людина, без її слова напередодні. */
const mornings = (view: View, card: Card): number[] => {
  const prefs = noticePrefs(view.world), { morningMin } = prefs
  if (card.remind && card.at && !card.at.noHour) return leadsOf(card, prefs).map(m => m + card.at!.roadMin - card.at!.min)
  return card.remind ? [...new Set(card.remind.map(m => Math.floor(m / 1440)))].map(d => d * 1440 - morningMin) : [1440 - 9 * 60]
}

const WEEK = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
/** Ритм мовою календарів. Число, якого в місяці немає, стає останнім його днем, тож 29–31 просимо «останній із можливих». */
function rrule(r: Repeat): string {
  const days = onDays(r)
  if (days) return `RRULE:FREQ=WEEKLY;BYDAY=${days.map(d => WEEK[d]).join(',')}`
  if (byDate(r)) {
    const n = r.date!, by = n > 28 ? `BYMONTHDAY=${Array.from({ length: n - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : `BYMONTHDAY=${n}`
    return r.month === undefined ? `RRULE:FREQ=MONTHLY;${by}` : `RRULE:FREQ=YEARLY;BYMONTH=${r.month + 1};${by}`
  }
  return `RRULE:FREQ=DAILY;INTERVAL=${every(r)}`
}
/** null: у справи немає ні години, ні строку. */
export function calendarFile(view: View, card: Card): string | null {
  const zone = view.now.zone, at = (c: Clock) => instantAt(view.world, c, zone), min = forecastOf(view, card).min
  let when: string[], leads: number[]
  const many: boolean = isLong(view.world, card.at)
  if (card.at && (card.at.noHour || many)) { // відомий лише день або їх кілька: подія на весь день
    when = [`DTSTART;VALUE=DATE:${date(card.at.day)}`, `DTEND;VALUE=DATE:${date(addDays(card.at.to && card.at.to > card.at.day ? card.at.to : card.at.day, 1))}`, ...(card.repeat ? [rrule(card.repeat)] : [])]
    leads = mornings(view, card)
  } else if (card.at) {
    const start = at(card.at)
    const long = Math.max(5, card.estimateMin ?? Math.max(60, min))
    // Щотижневе лишається о своїй годині й після переведення годинника, тому без поясу: «о сьомій там, де ти є».
    when = card.repeat ? [`DTSTART:${date(card.at.day)}T${hhmm(card.at.min).replace(':', '')}00`, `DURATION:PT${long}M`, rrule(card.repeat)]
      : [`DTSTART:${utc(start)}`, `DTEND:${utc(start + long * 60_000)}`]
    leads = (card.remind ? leadsOf(card, noticePrefs(view.world)) : [noticePrefs(view.world).leadMin]).map(m => m + card.at!.roadMin)
  } else if (card.bell) {
    const start = at(card.bell)
    when = [`DTSTART:${utc(start)}`, `DTEND:${utc(start + 15 * 60_000)}`]
    leads = [0]
  } else if (card.due) {
    when = [`DTSTART;VALUE=DATE:${date(card.due)}`, `DTEND;VALUE=DATE:${date(addDays(card.due, 1))}`]
    leads = mornings(view, card)
  } else return null
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Plavnyk//UK', 'BEGIN:VEVENT', `UID:${card.id}@plavnyk`, `DTSTAMP:${utc(view.now.at)}`, ...when,
    `SUMMARY:${esc(card.title)}`, ...(card.firstStep ? [`DESCRIPTION:${esc(card.firstStep)}`] : []), ...leads.flatMap(m => alarm(m, card.title)), 'END:VEVENT', 'END:VCALENDAR',
  ].map(fold).join('\r\n') + '\r\n'
}
