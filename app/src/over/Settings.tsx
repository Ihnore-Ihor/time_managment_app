/** Налаштування: вигляд, час, сповіщення, Майстер, пристрої, копія. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { addDays, aimedEnd, clockOf, daysBetween, endMin, guessOf, nights, setCare, setEnd, setHours, setStrict, usualEnd, weekday, workedOn, LIMITS, STRICT, type Me, type Strict, type View } from '@app/rules'
import { AccountError, BackupError, exportBackup, formatCode, importBackup, type DeviceInfo, type InviteInfo, type PersonInfo } from '@app/sync'
import { openBackup, worldToText } from '@app/sync/world'
import { app, local, useApp } from '../data/app.ts'
import { atTime, cap, count, dur, hhmm, onDay, shortDay } from '../text.ts'
import { Act, Choice, Dialog, newsWords, Part } from '../ui/bits.tsx'
import { LANGS } from '../ui/lang.ts'
import { calm } from '../ui/motion.ts'
import { serverSays, words } from '../ui/server.ts'
import { HourPick } from '../ui/Hours.tsx'
import { setMotion, setSea, setSound, setTheme, useTheme } from '../ui/theme.ts'
import { lang, t } from '@app/lang'
import { Claude } from './Claude.tsx'
import { Notices } from './Notices.tsx'

/** Вибір мови підписано обома: хто перемкнув випадково, той знайде дорогу назад. */
export const LangChoice = () => <Choice label="Мова / Language" hideLabel value={lang()} options={LANGS} onPick={l => app.speakIn(l)} />

export function Settings() {
  const { view, demo, ui } = useApp(), look = useTheme(), me = view.world.me
  const { at, back } = ui.over?.k === 'settings' ? ui.over : {}
  // З довідника приходять по одне: перегортаємо до нього. Чого тут ще немає (Claude до входу), те починається з «Пристроїв».
  useEffect(() => {
    const part = at && [at, 'devices'].map(id => document.querySelector<HTMLElement>(`dialog [data-part=${id}] > h3`)).find(Boolean)
    if (part) { part.parentElement!.dataset.here = ''; part.scrollIntoView(); part.focus({ preventScroll: true }) }
  }, [at])
  return (
    <Dialog title={t('Налаштування', 'Settings')} wide onClose={() => app.shutOver()} foot={back && <Act main onClick={() => app.over({ k: 'help', ...back })}>{t('Назад до довідника', 'Back to the handbook')}</Act>}>
      <Part title="Мова / Language"><LangChoice /></Part>
      {ui.news && !ui.lesson && <Part title={newsWords()}><p className="hint">{t('Записи лишаться на місці.', 'Everything you wrote stays in place.')}</p><div className="acts"><Act main onClick={() => app.takeNews()}>{t('Оновити', 'Update')}</Act></div></Part>}
      {ui.lesson && <Part title={t('Пробне плавання', 'Sea trial')}><p className="hint">{t('Зараз видно навчальну воду. Твої справи лежать недоторкані.', 'This is the training water. Your own tasks are untouched.')}</p><div className="acts"><Act main onClick={() => app.leaveLesson()}>{t('Вийти з навчання', 'Leave the lesson')}</Act></div></Part>}
      {demo && !ui.lesson && <Part title={t('Приклад', 'Example')}><p className="hint">{t('Зараз видно вигадані справи. Твої дані лежать недоторкані.', 'These are made-up tasks. Your own data is untouched.')}</p><div className="acts"><Act main onClick={() => app.demo(false)}>{t('Вийти з прикладу', 'Leave the example')}</Act></div></Part>}
      <Part id="look" title={t('Вигляд', 'Look')}>
        <Choice label={t('Тема', 'Theme')} value={look.wish} options={[['night', t('Синька, ніч', 'Blueprint, night')], ['day', t('Калька, день', 'Tracing paper, day')], ['auto', t('Як у системі', 'Match system')]]} onPick={setTheme} />
        <Choice label={t('Рух', 'Motion')} value={look.motion} options={[['auto', t('Як у системі', 'Match system')], ['full', t('Повний', 'Full')], ['calm', t('Спокійний', 'Calm')]]} onPick={setMotion} />
        {!calm() && <Choice label={t('Море на тлі', 'Sea in the background')} value={look.sea} options={[['alive', t('Живе', 'Alive')], ['still', t('Нерухоме', 'Still')]]} onPick={setSea} />}
        <label className="tick"><input type="checkbox" checked={look.sound} onChange={e => setSound(e.target.checked)} /><span>{t('Звук', 'Sound')}</span></label>
      </Part>
      <Hours view={view} me={me} started={workedOn(view, view.day) > 0} />
      <Limits view={view} />
      <Notices view={view} demo={demo} />
      <Part id="master" title={t('Майстер', 'Shipwright')}>
        <label className="tick"><input type="checkbox" checked={!me.mute} onChange={e => app.act([{ table: 'me', id: 'me', set: { mute: !e.target.checked } }])} /><span>{t('Хай радить, коли є що сказати (до двох разів на день)', `Give advice when there's something to say (up to twice a day)`)}</span></label>
      </Part>
      {!demo && <Devices />}
      {!demo && <Copy />}
      <Part id="about" title={t('Про програму', 'About')}>
        <p className="hint">{t(`Плавник ${__APP_VERSION__}${__FILE_BUILD__ ? ', файл для перегляду. Тут немає встановлення й синхронізації, решта справжня.' : ''}`, `Driftwood ${__APP_VERSION__}${__FILE_BUILD__ ? ', preview file. No installing or syncing here, everything else is real.' : ''}`)}</p>
        <div className="acts"><Act onClick={() => app.over({ k: 'help' })}>{t('Як користуватись', 'How it works')}</Act>{!demo && <Act onClick={() => app.demo(true)}>{t('Подивитись на прикладі', 'See an example')}</Act>}</div>
      </Part>
    </Dialog>
  )
}

/* ---------- час ---------- */

type Shift = { free: number; outside: number }
type Row = { name: string; now: Shift; set: (v: Shift) => void; /** Число рахує програма, або може рахувати. */ auto?: { on: boolean; min: number; pick: () => void } }
const EVERY = [0, 1, 2, 3, 4, 5, 6]
const ON: Shift = { free: 60, outside: 600 }, OFF: Shift = { free: 300, outside: 0 }
type Cycle = 'two' | 'day' | 'week'
const CYCLES: Record<Cycle, Shift[]> = { two: [ON, ON, OFF, OFF], day: [{ free: 0, outside: 600 }, OFF, OFF, OFF], week: [...Array<Shift>(5).fill(ON), OFF, OFF, ...Array<Shift>(7).fill(OFF)] }
const cycles = (): [Cycle, string][] => [['two', t('Два через два', 'Two on, two off')], ['day', t('Доба через три', 'A day on, three off')], ['week', t('Тиждень через тиждень', 'A week on, a week off')]]

function Hours({ view, me, started }: { view: View; me: Me; started: boolean }) {
  const work = view.limits.freeWork, free = me.free ?? [work, work, work, work, work, 0, 0], out = me.outside ?? [0, 0, 0, 0, 0, 0, 0], n = me.shifts?.days.length ?? 0, auto = me.auto ?? []
  // Цикл показуємо від сьогодні: тоді не треба питати, котрий це день.
  const turn = me.shifts && n ? ((daysBetween(me.shifts.from, view.day) % n) + n) % n : 0, days = me.shifts ? me.shifts.days.map((_, i) => me.shifts!.days[(turn + i) % n]!) : null
  const put = (list: Shift[] | null) => app.act(setHours(view, { shifts: list && { from: view.day, days: list } }))
  const byApp = (list: number[]) => app.act(setHours(view, { auto: list.length ? list : null }))
  const rows: Row[] = days
    ? days.map((d, i) => ({ name: i === 0 ? t('Сьогодні', 'Today') : i === 1 ? t('Завтра', 'Tomorrow') : `${shortDay(weekday(addDays(view.day, i)))}${t(',', '')} ${Number(addDays(view.day, i).slice(8))}`, now: d, set: v => put(days.map((x, k) => (k === i ? v : x))) }))
    : free.map((f, i) => ({
      name: shortDay(i), now: { free: f, outside: out[i] ?? 0 }, ...(auto.length > 0 && { auto: { on: auto.includes(i), min: guessOf(view, i).min, pick: () => byApp([...auto, i].sort()) } }),
      // Своє число головніше за пораховане, тож вибраний день програма більше не рахує.
      set: v => app.act(setHours(view, { free: free.map((x, k) => (k === i ? v.free : x)), outside: out.map((x, k) => (k === i ? v.outside : x)), ...(auto.includes(i) && v.outside === (out[i] ?? 0) && { auto: rest(auto, i) }) })),
    }))
  // Що стояло, коли налаштування відкрили, лишається у списках, хоч би що вибрали потім.
  const [was] = useState(() => rows.map(r => r.now))
  const pick = (r: typeof rows[number], key: keyof Shift) => <HourPick value={r.now[key]} own={[...was, ...rows.map(x => x.now)].map(x => x[key])} label={`${r.name}, ${key === 'free' ? t('час на справи', 'time for tasks') : t('пари, робота', 'classes, job')}`} auto={key === 'free' ? r.auto : undefined} zero={key === 'free' ? t('вихідний', 'day off') : t('немає', 'none')} onPick={m => r.set({ ...r.now, [key]: m })} />
  return (
    <Part id="hours" title={t('Мій час', 'My time')}>
      <Choice<string> label={t('Графік', 'Schedule')} value={days ? 'shift' : 'week'} options={[['week', t('Щотижня однаковий', 'Same every week')], ['shift', t('Зміни', 'Shifts')]]} onPick={v => { if (v === 'week') put(null); else if (!days) put(CYCLES.two) }} />
      {days && <Choice label={t('Готовий цикл', 'Ready-made cycle')} value={cycles().find(([k]) => days.some((_, by) => same(CYCLES[k], days, by)))?.[0] ?? null} options={cycles()} onPick={k => put(CYCLES[k])} />}
      {!days && <Choice<string> label={t('Скільки часу є на справи?', 'How much time is there for tasks?')} value={auto.length ? 'auto' : 'mine'} options={[['mine', t('Кажу я', 'I say')], ['auto', t('Рахує програма', 'The app counts')]]} onPick={v => byApp(v === 'auto' ? (auto.length ? auto : EVERY) : [])} />}
      <p className="hint">{!days && auto.length ? t('Програма дивиться, як минули схожі дні, скільки лишилось до вечора й скільки забирають пари чи робота. Її числа мають «≈». Вибереш своє число, вона його не чіпатиме.', 'The app looks at how similar days went, how much is left until evening, and what classes or your job take. Its numbers are marked “≈”. Pick your own number, and the app leaves it alone.')
        : t('Те, що лишається після пар, роботи, дороги, їжі й дому. План бере 70 %, решта лишається на несподіване.', `What's left after classes, work, travel, meals and home. The plan takes 70%, and the rest is left for surprises.`)}{started ? t(' Сьогодні вже почато, тож довшим метр стане із завтра.', ' Today is already under way, so a longer ruler starts tomorrow.') : ''}</p>
      <table className="hours"><thead><tr><th scope="col">{t('День', 'Day')}</th><th scope="col">{t('Час на справи', 'Time for tasks')}</th><th scope="col">{t('Пари, робота', 'Classes, job')}</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><th scope="row">{r.name}</th><td>{pick(r, 'free')}</td><td>{pick(r, 'outside')}</td></tr>)}</tbody></table>
      <p className="hint">{t('«Пари, робота» це зайняті години, яких немає серед справ. Вони тут, щоб разом виходило не більше десяти годин на день.', `“Classes, job” are busy hours that aren't among your tasks. They're here so the whole day never goes past ten hours.`)}</p>
      {days && <>
        <p className="hint">{t('Після останнього рядка все починається спочатку.', 'After the last row it all starts over.')}</p>
        <div className="acts"><Act onClick={() => put([...days.slice(1), days[0]!])}>{t('Зсунути на день', 'Shift by a day')}</Act>{n < 28 && <Act onClick={() => put([...days, OFF])}>{t('Додати день', 'Add a day')}</Act>}{n > 2 && <Act onClick={() => put(days.slice(0, -1))}>{t('Прибрати останній', 'Remove the last')}</Act>}</div>
      </>}
      <Ends view={view} me={me} />
    </Part>
  )
}
/** Година з поля. Порожнє поле нічого не міняє: на iPhone воно буває порожнім, поки вибирають. */
const Time = ({ label, value, onSet }: { label: string; value: number; onSet: (min: number) => void }) =>
  <label className="line-field"><span>{label}</span><input type="time" value={hhmm(value)} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); if (e.target.value) onSet(h! * 60 + m!) }} /></label>

/** Коли кінчається день: програма помічає сама або людина каже. І, якщо хочеться, як поволі лягати раніше. */
function Ends({ view, me }: { view: View; me: Me }) {
  const usual = usualEnd(view), known = nights(view).size, tonight = aimedEnd(view), set = (s: Partial<Me>) => app.act([{ table: 'me', id: 'me', set: s }])
  const late = Math.max(me.endsAt === null ? 0 : endMin(me.endsAt), usual)
  return <>
    <Choice<string> label={t('Коли кінчається твій день?', 'When does your day end?')} value={me.endsAt === null ? 'auto' : 'mine'} options={[['mine', t('Скажу годину', `I'll set a time`)], ['auto', t('Помічає програма', 'The app notices')]]} onPick={v => { if (v === 'auto') app.act(setEnd(view, null)); else if (me.endsAt === null) app.act(setEnd(view, usual % 1440)) }} />
    {me.endsAt !== null && <Time label={t('Зазвичай закінчую о', 'I usually finish at')} value={me.endsAt} onSet={min => app.act(setEnd(view, min))} />}
    {(me.endsAt === null || me.aimEnd === null) && <p className="hint">{me.endsAt !== null ? t(`До цієї години програма рахує щодня й сама її не міняє. ${known > 2 ? `За останніми вечорами вона порахувала б до ${hhmm(usual)}.` : ''}`, `The app counts until this time every day and won't change it by itself. ${known > 2 ? `Going by your recent evenings, it would count until ${hhmm(usual)}.` : ''}`)
      : known > 2 ? t(`Зараз рахує до ${hhmm(usual)}: так видно з твоїх останніх вечорів. Можна лягати й під ранок, день триває, доки ти не ляжеш.`, `Right now it counts until ${hhmm(usual)}, going by your recent evenings. Staying up till morning is fine too: the day lasts until you go to sleep.`)
        : t(`Поки що рахує до ${hhmm(usual)}. За кілька вечорів побачить, коли ти лягаєш насправді, і підправить.`, `For now it counts until ${hhmm(usual)}. After a few evenings it will see when you really go to bed and adjust.`)}</p>}
    <label className="tick"><input type="checkbox" checked={me.aimEnd !== null} onChange={e => set({ aimEnd: e.target.checked ? Math.max(1320, Math.min(late - 120, 1440)) % 1440 : null })} /><span>{t('Хочу лягати раніше', 'I want to go to bed earlier')}<small>{t('без ривка, щовечора на пів години', 'gently, half an hour at a time')}</small></span></label>
    {tonight !== null && <>
      <Time label={t('Зрештою закінчувати о', 'Finish in the end at')} value={me.aimEnd!} onSet={aimEnd => set({ aimEnd })} />
      <p className="hint">{t(`Сьогодні день до ${hhmm(tonight)}. Щовечора це на пів години раніше, ніж виходило останніми ночами. Пізня ніч нічого не зриває: відлік просто йде звідти.`, `Today runs until ${hhmm(tonight)}. Each evening that's half an hour earlier than your recent nights. A late night doesn't break anything: the count just goes on from there.`)}</p>
      <p className="hint">{t('Найбільше допомагають підйом щодня о тій самій порі й денне світло одразу зранку.', 'What helps most is getting up at the same time every day and daylight first thing in the morning.')}</p>
      <label className="tick"><input type="checkbox" checked={!!me.notices.bed} onChange={e => set({ notices: { ...me.notices, bed: e.target.checked } })} /><span>{t('Сповістити за пів години до кінця дня', 'Notify me half an hour before the day ends')}</span></label>
    </>}
  </>
}
const rest = (auto: number[], i: number): number[] | null => { const left = auto.filter(d => d !== i); return left.length ? left : null }
const same = (a: Shift[], b: Shift[], by: number) => a.length === b.length && a.every((x, i) => x.free === b[(i + by) % b.length]!.free && x.outside === b[(i + by) % b.length]!.outside)

/* ---------- межа ---------- */

const how = (): Record<Strict, [string, string]> => ({
  soft: [t('Лише сказати', 'Just say so'), t('Метр скаже, що день уже повний, але таймер пустить.', 'The ruler says the day is full, but the timer still starts.')],
  normal: [t('Зупинити, з виходом', 'Stop, with a way out'), t('Коли відміряне зроблено, таймер не піде. Двічі на тиждень можна взяти понад метр, тоді наступний робочий день коротший.', `Once the measured work is done, the timer won't start. Twice a week you can go past the ruler, and then the next working day gets shorter.`)],
  hard: [t('Зупинити зовсім', 'Stop for good'), t('Коли відміряне зроблено, на сьогодні все. Без винятків.', `Once the measured work is done, that's it for today. No exceptions.`)],
})
function Limits({ view }: { view: View }) {
  const L = view.limits, now = (Object.keys(STRICT) as Strict[]).find(k => STRICT[k].blockAt === L.blockAt && STRICT[k].pushesPer7 === L.pushesPer7) ?? 'normal', [late, setLate] = useState(false), HOW = how()
  return (
    <Part id="limit" title={t('Коли метр скінчився', 'When the ruler runs out')}>
      <Choice<Strict> label={t('Що робити', 'What to do')} hideLabel value={now} options={(Object.keys(HOW) as Strict[]).map(k => [k, HOW[k][0]] as const)} onPick={k => { const c = setStrict(view, k); setLate(k !== now && !c.length); app.act(c) }} />
      <p className="hint" role="status">{late ? t('Послабити можна до початку роботи. Сьогодні вже почато, тож спробуй завтра зранку.', 'You can loosen this before work starts. Today is already under way, so try tomorrow morning.') : HOW[now][1]}</p>
      <label className="tick"><input type="checkbox" checked={L.weekAll < LIMITS.weekAll} onChange={e => app.act(setCare(view, e.target.checked))} /><span>{t('Удома багато догляду: малеча, хтось хворіє, ремонт', 'A lot of care at home: little ones, someone ill, renovation')}</span></label>
      {L.weekAll < LIMITS.weekAll && <p className="hint">{t(`Стеля роботи на тиждень тепер ${dur(L.weekAll)} замість ${dur(LIMITS.weekAll)}: догляд теж забирає сили.`, `The weekly work ceiling is now ${dur(L.weekAll)} instead of ${dur(LIMITS.weekAll)}: care takes energy too.`)}</p>}
    </Part>
  )
}

/* ---------- пристрої ---------- */

const device = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : t('Компʼютер', 'Computer') }

function Devices() {
  const live = app.db.live, sync = live?.sync
  if (!sync) return <Part id="devices" title={t('Пристрої', 'Devices')}><p className="hint">{t('У цьому файлі синхронізації немає. Вона зʼявиться, коли програму буде опубліковано за адресою.', `There's no syncing in this file. It will appear once the app is published at an address.`)}</p></Part>
  return <Sync account={sync.account} engine={sync.engine} />
}

function Sync({ account, engine }: NonNullable<NonNullable<typeof app.db.live>['sync']>) {
  const status = useSyncExternalStore(f => engine.subscribe(f), () => engine.status())
  const [, bump] = useState(0), again = () => bump(n => n + 1)
  const [mode, setMode] = useState<null | 'join' | 'link' | 'recover'>(null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [form, setForm] = useState({ code: '', name: '', device: device(), words: '' })
  const [code, setCode] = useState<{ code: string; text: string } | null>(null), [list, setList] = useState<DeviceInfo[] | null>(null)
  const [people, setPeople] = useState<{ people: PersonInfo[]; invites: InviteInfo[] } | null>(null), [note, setNote] = useState(''), [sure, setSure] = useState('')
  const info = account.info(), secret = account.unsavedWords()
  const [stop, setStop] = useState<string | null>(null)
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); setStop(null); try { await f(); again() } catch (e) { setErr(words(e)); setStop(e instanceof AccountError ? e.code : null) } finally { setBusy(false) } }
  const backup = <Act onClick={saveCopy}>{t('Зберегти копію', 'Save a backup')}</Act>
  const field = (k: keyof typeof form, label: string, extra: object = {}) => <label className="line-field"><span>{label}</span><input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} {...extra} /></label>
  const trouble = err && <p className="trouble" role="alert">{err}</p>

  if (secret) return <Part title={t('Дванадцять слів', 'Twelve words')}><p>{t('Запиши їх на папері. Ними можна повернутись, якщо загубиш усі пристрої. Більше ніхто їх не знає, навіть сервер.', 'Write them down on paper. They let you back in if you lose every device. Nobody else knows them, not even the server.')}</p><ol className="words">{secret.map((w, i) => <li key={i}>{w}</li>)}</ol><div className="acts"><Act main onClick={() => run(() => account.confirmWordsSaved())}>{t('Слова записано', `I've written them down`)}</Act></div></Part>

  if (!info || status.phase === 'signed-out') return (
    <Part id="devices" title={t('Пристрої', 'Devices')}>
      <p className="hint">{status.phase === 'signed-out' ? t('Цей пристрій відключено. Дані на місці, можна увійти знову.', 'This device was disconnected. Your data is still here, and you can sign in again.') : t('Усе лежить лише на цьому пристрої. Щоб мати те саме на інших, потрібне запрошення або код.', 'Everything is stored on this device only. To have the same on others, you need an invite or a code.')}</p>
      {!mode && <div className="acts"><Act onClick={() => setMode('link')}>{t('Маю код з іншого пристрою', 'I have a code from another device')}</Act><Act onClick={() => setMode('join')}>{t('Маю запрошення чи код власника', 'I have an invite or owner code')}</Act><Act onClick={() => setMode('recover')}>{t('Маю 12 слів', 'I have 12 words')}</Act></div>}
      {mode && <form onSubmit={e => { e.preventDefault(); void run(async () => {
        if (mode === 'join') await account.join({ code: form.code, name: form.name, deviceName: form.device })
        else if (mode === 'link') await account.link({ code: form.code, deviceName: form.device })
        else await account.recover({ words: form.words, deviceName: form.device })
        setMode(null)
      }) }}>
        {mode === 'recover' ? <label className="line-field"><span>{t('Дванадцять слів через пробіл', 'Twelve words separated by spaces')}</span><textarea rows={3} value={form.words} autoCapitalize="none" onChange={e => setForm({ ...form, words: e.target.value })} /></label> : field('code', mode === 'join' ? t('Код запрошення або власника', 'Invite or owner code') : t('Код, 8 знаків', 'Code, 8 characters'), { className: 'code-in' })}
        {mode === 'join' && field('name', t('Як тебе називати', 'What to call you'))}
        {field('device', t('Назва цього пристрою', 'Name of this device'))}
        {trouble}
        {stop === 'other-person' && <div className="acts">{backup}<Act disabled={busy} onClick={() => run(async () => {
          await account.eraseHere()
          // Код з іншого пристрою одноразовий, і перша спроба його вже витратила.
          if (mode === 'link') { setForm({ ...form, code: '' }); setErr(t('Стерто. Тепер візьми на іншому пристрої новий код: попередній уже використано.', 'Erased. Now get a new code on the other device: the previous one has been used.')) }
        })}>{t('Стерти дані тут', 'Erase the data here')}</Act></div>}
        <div className="acts"><Act main type="submit" disabled={busy}>{busy ? t('Хвилинку', 'One moment') : t('Увійти', 'Sign in')}</Act><Act onClick={() => { setMode(null); setErr('') }}>{t('Назад', 'Back')}</Act></div>
      </form>}
      {/iPhone|iPad/.test(device()) && !matchMedia('(display-mode: standalone)').matches && <p className="hint">{t('На iPhone та iPad спершу додай програму на початковий екран і вводь код уже там: у браузера й у програми різна памʼять.', `On iPhone and iPad, add the app to your Home Screen first and enter the code there: the browser and the app don't share storage.`)}</p>}
    </Part>
  )

  const line = { local: '', idle: status.unsent ? t(`Ще ${count(status.unsent, ['запис', 'записи', 'записів'], ['entry', 'entries'])} у дорозі`, `${count(status.unsent, ['запис', 'записи', 'записів'], ['entry', 'entries'])} still on the way`) : t('Усе на місці', `Everything's in place`), syncing: t('Звіряю', 'Syncing'), offline: t('Без мережі. Збережено тут, надішлю, коли буде мережа', `Offline. Saved here, will send once you're back online`), waiting: (status.code && status.message && serverSays(status.code, status.message)) ?? t('Сервер просить зачекати', 'The server asks to wait'), 'signed-out': '', blocked: t('Доступ призупинено власником', 'Access paused by the owner'), outdated: t('Онови програму: закрий її й відкрий знову', 'Update the app: close it and open it again') }[status.phase]
  return <>
    <Part id="devices" title={t('Пристрої', 'Devices')}>
      <p>{info.name}, {info.deviceName}. {line}.</p>
      {code && <div className="code-box"><p>{code.text}</p><b>{formatCode(code.code)}</b></div>}
      {trouble}
      {stop === 'unsent' && <div className="acts">{backup}<Act disabled={busy} onClick={() => run(async () => { await account.signOut({ wipe: true, lose: true }); location.reload() })}>{t('Стерти все одно', 'Erase anyway')}</Act></div>}
      <div className="acts">
        <Act disabled={busy} onClick={() => run(async () => { const c = await account.createLinkCode(); setCode({ code: c.code, text: t('Введи на новому пристрої. Діє десять хвилин.', 'Enter it on the new device. It works for ten minutes.') }) })}>{t('Додати пристрій', 'Add a device')}</Act>
        <Act disabled={busy} onClick={() => run(async () => setList(list ? null : await account.devices()))}>{t('Пристрої', 'Devices')}</Act>
        {info.role === 'owner' && <Act disabled={busy} onClick={() => run(async () => setPeople(people ? null : { people: await account.people(), invites: await account.invites() }))}>{t('Запросити', 'Invite')}</Act>}
        <Act onClick={() => setSure(sure === 'out' ? '' : 'out')}>{t('Вийти', 'Sign out')}</Act>
      </div>
      {list && <ul className="rows">{list.map(d => <li key={d.id}><span>{d.name}{d.current ? t(', цей', ', this one') : ''}</span>{!d.current && (sure === d.id
        ? <button type="button" className="x" onClick={() => run(async () => { await account.revokeDevice(d.id, true); setSure(''); setList(await account.devices()) })}>{t('Так, стерти на ньому', 'Yes, erase it there')}</button>
        : <button type="button" className="x" onClick={() => setSure(d.id)}>{t('Відключити й стерти', 'Disconnect and erase')}</button>)}</li>)}</ul>}
      {people && <><form className="add-line" onSubmit={e => { e.preventDefault(); void run(async () => { const c = await account.createInvite(note); setCode({ code: c.code, text: t(`Запрошення${note ? ` ${note}` : ''}. Діє сім днів, для однієї людини.`, `Invite code${note ? ` for ${note}` : ''}. It works for seven days, for one person.`) }); setNote(''); setPeople({ people: await account.people(), invites: await account.invites() }) }) }}><input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder={t('Для кого, щоб не забути', `Who it's for, so you remember`)} aria-label={t('Для кого запрошення', 'Who the invite is for')} /><button type="submit" className="x">{t('Створити код', 'Create code')}</button></form>
        <ul className="rows">{people.people.map(p => <li key={p.id}><span>{p.name}{p.role === 'owner' ? t(', власник', ', owner') : ''}{p.blocked ? t(', призупинено', ', paused') : ''}</span>{p.role !== 'owner' && <button type="button" className="x" onClick={() => run(async () => { await account.setBlocked(p.id, !p.blocked); setPeople({ ...people, people: await account.people() }) })}>{p.blocked ? t('Повернути доступ', 'Restore access') : t('Призупинити', 'Pause')}</button>}</li>)}
          {people.invites.filter(i => !i.usedBy).map(i => <li key={i.id}><span>{t('Запрошення ', 'Invite: ')}{i.note || t('без нотатки', 'no note')}</span><button type="button" className="x" onClick={() => run(async () => { await account.cancelInvite(i.id); setPeople({ ...people, invites: await account.invites() }) })}>{t('Скасувати', 'Cancel')}</button></li>)}</ul></>}
      {sure === 'out' && <div className="ask"><p>{t('Вийти на цьому пристрої?', 'Sign out on this device?')}</p><div className="acts"><Act onClick={() => run(() => account.signOut({ wipe: false }))} note={t('дані лишаться тут', 'the data stays here')}>{t('Вийти', 'Sign out')}</Act><Act onClick={() => run(async () => { await account.signOut({ wipe: true }); location.reload() })} note={t('на сервері й інших пристроях лишиться', 'it stays on the server and other devices')}>{t('Вийти й стерти тут', 'Sign out and erase here')}</Act><Act onClick={() => setSure('del')}>{t('Стерти весь запис', 'Erase the whole account')}</Act></div></div>}
      {sure === 'del' && <div className="ask"><p>{t('На сервері зітреться все, повернути не можна. На цьому пристрої дані лишаться.', 'Everything on the server will be erased for good. The data on this device stays.')}</p><div className="acts"><Act onClick={() => run(() => account.deleteAccount())}>{t('Так, стерти на сервері', 'Yes, erase on the server')}</Act><Act onClick={() => setSure('')}>{t('Не треба', 'Never mind')}</Act></div></div>}
    </Part>
    <Claude account={account} />
  </>
}

/* ---------- копія ---------- */

export function save(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Файл не підійшов: дані ті самі, а людина знає, чому. */
function bad(e: unknown): void {
  app.bar({ k: 'note', title: e instanceof BackupError && e.code === 'newer-version' ? t('Копію зроблено новішою програмою. Спершу онови цю.', 'This backup was made by a newer version. Update the app first.') : e instanceof BackupError && e.code === 'damaged' ? t('Файл копії пошкоджено, дані не змінено.', `The backup file is damaged. Your data wasn't changed.`) : t('Це не копія Плавника, дані не змінено.', `This isn't a Driftwood backup. Your data wasn't changed.`) })
  app.set({ over: null })
}

export function ImportButton({ className = 'act', note }: { className?: string; note?: string }) {
  const file = useRef<HTMLInputElement>(null)
  const read = async (f: File | undefined) => {
    const live = app.db.live
    if (!f || !live) return
    try {
      const r = await importBackup(live.store.store, await f.text())
      app.over(null)
      const back = r.added + r.changed, entries = (n: number) => count(n, ['запис', 'записи', 'записів'], ['entry', 'entries'])
      const said = back ? t(`З копії повернуто ${entries(back)}`, `Restored ${entries(back)} from the backup`) : t('Усе з цієї копії вже є', 'Everything in this backup is already here')
      if (!r.kept) app.slip(said)
      else app.bar({ k: 'note', title: back ? said : t('З копії нічого не повернуто', 'Nothing was restored from the backup'), text: t(`Змінене або прибране після копії лишилося таким, як тут: ${entries(r.kept)}. Щоб узяти їх із файла, натисни «Повернути, як у файлі» в налаштуваннях.`, `Changed or removed since the backup, so left as it is here: ${entries(r.kept)}. To take them from the file, press “Make it match a file” in Settings.`) })
    } catch (e) { bad(e) }
    if (file.current) file.current.value = ''
  }
  return <><button type="button" className={className} onClick={() => file.current?.click()}>{note ? <><span>{t('Повернути з файла', 'Restore from a file')}</span><small>{note}</small></> : t('Повернути з файла', 'Restore from a file')}</button><input ref={file} type="file" accept=".json,application/json" hidden aria-label={t('Файл копії', 'Backup file')} onChange={e => void read(e.target.files?.[0])} /></>
}

/** Те саме, але із заміною: спершу звіряємось із сервером, далі людина бачить, що зміниться. */
function BackButton() {
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false)
  const read = async (f: File | undefined) => {
    const live = app.db.live
    if (!f || !live) return
    setBusy(true)
    try {
      const copy = await openBackup(await f.text()), engine = live.sync?.account.info() ? live.sync.engine : null
      if (engine) await Promise.race([engine.sync(), new Promise(r => setTimeout(r, 6000))])
      app.dropSlip() // «Повернути» з попередньої дії поруч із цим діалогом означало б інше
      app.over({ k: 'back', at: copy.at, file: copy.world, stale: !!engine && engine.status().phase !== 'idle' })
    } catch (e) { bad(e) } finally { setBusy(false) }
    if (file.current) file.current.value = ''
  }
  return <><Act disabled={busy} onClick={() => file.current?.click()} note={t('замінить те, що є', 'replaces what is here')}>{t('Повернути, як у файлі', 'Make it match a file')}</Act><input ref={file} type="file" accept=".json,application/json" hidden aria-label={t('Файл, як у якому повернути', 'File to match')} onChange={e => void read(e.target.files?.[0])} /></>
}

export function saveCopy(): boolean {
  const live = app.own.live, { day } = app.view
  if (live) save(t(`Плавник ${day}.json`, `Driftwood ${day}.json`), exportBackup(live.store.store), 'application/json')
  return !!live
}

function Copy() {
  const { view, volatile } = useApp(), [last, setLast] = useState(local.get('backup'))
  useEffect(() => { if (last) local.set('backup', last) }, [last])
  const way = app.before(), back = way && clockOf(way.at, view.now.zone)
  return (
    <Part id="copy" title={t('Копія', 'Backup')}>
      <p className="hint">{volatile ? t('У приватному вікні браузер нічого не зберігає. Забери копію, перш ніж закрити.', 'In a private window the browser keeps nothing. Save a backup before you close it.') : t('У файлі всі твої справи, їх зможе прочитати кожен, хто його відкриє.', 'The file holds all your tasks, and anyone who opens it can read them.')}{last ? t(` Остання копія: ${last}.`, ` Last backup: ${last}.`) : ''}</p>
      <div className="acts">
        <Act onClick={() => { if (saveCopy()) setLast(view.day) }}>{t('Зберегти копію', 'Save a backup')}</Act>
        <ImportButton note={t('додасть, чого бракує', 'adds what is missing')} />
        <BackButton />
        <Act onClick={() => save(t(`Мої справи ${view.day}.md`, `My tasks ${view.day}.md`), worldToText(view.world), 'text/markdown')}>{t('Прочитати текстом', 'Read as text')}</Act>
      </div>
      {way && back && <div className="ask">
        <p>{t(`${cap(onDay(back.day, view.day))} ${atTime(back.min)} дані стали такими, як у файлі.`, `Your data was made to match a file ${onDay(back.day, view.day)} ${atTime(back.min)}.`)}</p>
        <div className="acts"><Act onClick={() => app.goBack()} note={t('крім зміненого відтоді', 'except what you changed since')}>{t('Повернути, як було до того', 'Undo that')}</Act></div>
      </div>}
    </Part>
  )
}
