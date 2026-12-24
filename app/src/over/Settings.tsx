/** Налаштування: вигляд, час, Майстер, пристрої, копія. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { addDays, daysBetween, setCare, setHours, setStrict, weekday, workedOn, LIMITS, STRICT, type Me, type Strict, type View } from '@app/rules'
import { AccountError, BackupError, NetworkError, RecoveryWordsError, ServerError, exportBackup, formatCode, importBackup, type DeviceInfo, type InviteInfo, type PersonInfo } from '@app/sync'
import { worldToText } from '@app/sync/world'
import { app, local, useApp } from '../data/app.ts'
import { count, DAYS_SHORT, dur } from '../text.ts'
import { Act, Choice, Dialog } from '../ui/bits.tsx'
import { setMotion, setSound, setTheme, useTheme } from '../ui/theme.ts'

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="part"><h3>{title}</h3>{children}</section>

export function Settings() {
  const { view, demo } = useApp(), look = useTheme(), me = view.world.me
  return (
    <Dialog title="Налаштування" wide onClose={() => (Object.keys(view.world.cards).length || me.free ? app.over(null) : app.over({ k: 'start' }))}>
      {demo && <Part title="Приклад"><p className="hint">Зараз видно вигадані справи. Твої дані лежать недоторкані.</p><div className="acts"><Act main onClick={() => app.demo(false)}>Вийти з прикладу</Act></div></Part>}
      <Part title="Вигляд">
        <Choice label="Тема" value={look.wish} options={[['night', 'Синька, ніч'], ['day', 'Калька, день'], ['auto', 'Як у системі']]} onPick={setTheme} />
        <Choice label="Рух" value={look.motion} options={[['auto', 'Як у системі'], ['full', 'Повний'], ['calm', 'Спокійний']]} onPick={setMotion} />
        <label className="tick"><input type="checkbox" checked={look.sound} onChange={e => setSound(e.target.checked)} /><span>Звук</span></label>
      </Part>
      <Hours view={view} me={me} started={workedOn(view, view.day) > 0} />
      <Limits view={view} />
      <Part title="Майстер">
        <label className="tick"><input type="checkbox" checked={!me.mute} onChange={e => app.act([{ table: 'me', id: 'me', set: { mute: !e.target.checked } }])} /><span>Хай радить, коли є що сказати (до двох разів на день)</span></label>
      </Part>
      {!demo && <Devices />}
      {!demo && <Copy />}
      <Part title="Про програму">
        <p className="hint">Плавник {__APP_VERSION__}{__FILE_BUILD__ ? ', файл для перегляду. Тут немає встановлення й синхронізації, решта справжня.' : ''}</p>
        <div className="acts"><Act onClick={() => app.over({ k: 'help' })}>Як користуватись</Act>{!demo && <Act onClick={() => app.demo(true)}>Подивитись на прикладі</Act>}</div>
      </Part>
    </Dialog>
  )
}

/* ---------- час ---------- */

const STEPS = [0, 60, 120, 180, 240, 300, 360, 420, 480, 600, 720]
type Shift = { free: number; outside: number }
const ON: Shift = { free: 60, outside: 600 }, OFF: Shift = { free: 300, outside: 0 }
const CYCLES: [string, Shift[]][] = [['Два через два', [ON, ON, OFF, OFF]], ['Доба через три', [{ free: 0, outside: 600 }, OFF, OFF, OFF]], ['Тиждень через тиждень', [...Array(5).fill(ON), OFF, OFF, ...Array(7).fill(OFF)]]]

function Hours({ view, me, started }: { view: View; me: Me; started: boolean }) {
  const free = me.free ?? [345, 345, 345, 345, 345, 0, 0], out = me.outside ?? [0, 0, 0, 0, 0, 0, 0], n = me.shifts?.days.length ?? 0
  // Цикл показуємо від сьогодні: тоді не треба питати, котрий це день.
  const turn = me.shifts && n ? ((daysBetween(me.shifts.from, view.day) % n) + n) % n : 0, days = me.shifts ? me.shifts.days.map((_, i) => me.shifts!.days[(turn + i) % n]!) : null
  const put = (list: Shift[] | null) => app.act(setHours(view, { shifts: list && { from: view.day, days: list } }))
  const rows: { name: string; now: Shift; set: (v: Shift) => void }[] = days
    ? days.map((d, i) => ({ name: i === 0 ? 'Сьогодні' : i === 1 ? 'Завтра' : `${DAYS_SHORT[weekday(addDays(view.day, i))]}, ${Number(addDays(view.day, i).slice(8))}`, now: d, set: v => put(days.map((x, k) => (k === i ? v : x))) }))
    : free.map((f, i) => ({ name: DAYS_SHORT[i]!, now: { free: f, outside: out[i] ?? 0 }, set: v => app.act(setHours(view, { free: free.map((x, k) => (k === i ? v.free : x)), outside: out.map((x, k) => (k === i ? v.outside : x)) })) }))
  const pick = (r: typeof rows[number], key: keyof Shift) => <select value={r.now[key]} aria-label={`${r.name}, ${key === 'free' ? 'вільний час' : 'інша робота'}`} onChange={e => r.set({ ...r.now, [key]: Number(e.target.value) })}>{[...new Set([...STEPS, r.now[key]])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{m ? dur(m) : key === 'free' ? 'вихідний' : 'немає'}</option>)}</select>
  const ends = me.endsAt === null ? '' : `${String(Math.floor(me.endsAt / 60)).padStart(2, '0')}:${String(me.endsAt % 60).padStart(2, '0')}`
  return (
    <Part title="Мій час">
      <p className="hint">Метр дня бере 70 % вільного часу. Разом з іншою роботою виходить не більше десяти годин на день.{started ? ' Сьогодні вже почато, тож довшим метр стане із завтра.' : ''}</p>
      <Choice<string> label="Графік" value={days ? 'shift' : 'week'} options={[['week', 'Щотижня однаковий'], ['shift', 'Зміни']]} onPick={v => { if (v === 'week') put(null); else if (!days) put(CYCLES[0]![1]) }} />
      {days && <Choice label="Готовий цикл" value={CYCLES.find(c => days.some((_, t) => same(c[1], days, t)))?.[0] ?? null} options={CYCLES.map(c => [c[0], c[0]] as const)} onPick={k => put(CYCLES.find(c => c[0] === k)![1])} />}
      <table className="hours"><thead><tr><th scope="col">День</th><th scope="col">Вільний час</th><th scope="col">Інша робота</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}><th scope="row">{r.name}</th><td>{pick(r, 'free')}</td><td>{pick(r, 'outside')}</td></tr>)}</tbody></table>
      {days && <>
        <p className="hint">Після останнього рядка все починається спочатку.</p>
        <div className="acts"><Act onClick={() => put([...days.slice(1), days[0]!])}>Зсунути на день</Act>{n < 28 && <Act onClick={() => put([...days, OFF])}>Додати день</Act>}{n > 2 && <Act onClick={() => put(days.slice(0, -1))}>Прибрати останній</Act>}</div>
      </>}
      <label className="line-field"><span>О котрій зазвичай закінчуєш (необовʼязково)</span><input type="time" value={ends} onChange={e => { const [h, m] = e.target.value.split(':').map(Number); app.act([{ table: 'me', id: 'me', set: { endsAt: e.target.value ? h! * 60 + m! : null } }]) }} /></label>
    </Part>
  )
}
const same = (a: Shift[], b: Shift[], t: number) => a.length === b.length && a.every((x, i) => x.free === b[(i + t) % b.length]!.free && x.outside === b[(i + t) % b.length]!.outside)

/* ---------- межа ---------- */

const HOW: Record<Strict, [string, string]> = {
  soft: ['Лише сказати', 'Метр скаже, що день уже повний, але таймер пустить.'],
  normal: ['Зупинити, з виходом', 'Коли відміряне зроблено, таймер не піде. Двічі на тиждень можна взяти понад метр, завтрашній тоді коротший.'],
  hard: ['Зупинити зовсім', 'Коли відміряне зроблено, на сьогодні все. Без винятків.'],
}
function Limits({ view }: { view: View }) {
  const L = view.limits, now = (Object.keys(STRICT) as Strict[]).find(k => STRICT[k].blockAt === L.blockAt && STRICT[k].pushesPer7 === L.pushesPer7) ?? 'normal', [late, setLate] = useState(false)
  return (
    <Part title="Коли метр скінчився">
      <Choice<Strict> label="Що робити" hideLabel value={now} options={(Object.keys(HOW) as Strict[]).map(k => [k, HOW[k][0]] as const)} onPick={k => { const c = setStrict(view, k); setLate(k !== now && !c.length); app.act(c) }} />
      <p className="hint" role="status">{late ? 'Послабити можна до початку роботи. Сьогодні вже почато, тож спробуй завтра зранку.' : HOW[now][1]}</p>
      <label className="tick"><input type="checkbox" checked={L.weekAll < LIMITS.weekAll} onChange={e => app.act(setCare(view, e.target.checked))} /><span>Удома багато догляду: малеча, хтось хворіє, ремонт</span></label>
      {L.weekAll < LIMITS.weekAll && <p className="hint">Стеля роботи на тиждень тепер {dur(L.weekAll)} замість {dur(LIMITS.weekAll)}: догляд теж забирає сили.</p>}
    </Part>
  )
}

/* ---------- пристрої ---------- */

function words(e: unknown): string {
  if (e instanceof ServerError) return e.message
  if (e instanceof NetworkError) return 'Немає звʼязку із сервером. Спробуй ще раз, коли буде мережа.'
  if (e instanceof RecoveryWordsError) return 'Якесь слово не так. Має бути дванадцять слів зі списку, у тому самому порядку.'
  if (e instanceof AccountError) return e.code === 'bad-code-shape' ? 'Код записано не повністю.' : e.code === 'other-person' ? 'На цьому пристрої лежать дані іншої людини. Спершу збережи копію й вийди зі стиранням.' : 'Спершу вийди на цьому пристрої.'
  return 'Не вийшло. Спробуй ще раз.'
}
const device = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : 'Компʼютер' }

function Devices() {
  const live = app.db.live, sync = live?.sync
  if (!sync) return <Part title="Пристрої"><p className="hint">У цьому файлі синхронізації немає. Вона зʼявиться, коли програму буде опубліковано за адресою.</p></Part>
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
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await f(); again() } catch (e) { setErr(words(e)) } finally { setBusy(false) } }
  const field = (k: keyof typeof form, label: string, extra: object = {}) => <label className="line-field"><span>{label}</span><input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={form[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} {...extra} /></label>
  const trouble = err && <p className="trouble" role="alert">{err}</p>

  if (secret) return <Part title="Дванадцять слів"><p>Запиши їх на папері. Ними можна повернутись, якщо загубиш усі пристрої. Більше ніхто їх не знає, навіть сервер.</p><ol className="words">{secret.map((w, i) => <li key={i}>{w}</li>)}</ol><div className="acts"><Act main onClick={() => run(() => account.confirmWordsSaved())}>Слова записано</Act></div></Part>

  if (!info || status.phase === 'signed-out') return (
    <Part title="Пристрої">
      <p className="hint">{status.phase === 'signed-out' ? 'Цей пристрій відключено. Дані на місці, можна увійти знову.' : 'Усе лежить лише на цьому пристрої. Щоб мати те саме на інших, потрібне запрошення або код.'}</p>
      {!mode && <div className="acts"><Act onClick={() => setMode('link')}>Маю код з іншого пристрою</Act><Act onClick={() => setMode('join')}>Маю запрошення чи код власника</Act><Act onClick={() => setMode('recover')}>Маю 12 слів</Act></div>}
      {mode && <form onSubmit={e => { e.preventDefault(); void run(async () => {
        if (mode === 'join') await account.join({ code: form.code, name: form.name, deviceName: form.device })
        else if (mode === 'link') await account.link({ code: form.code, deviceName: form.device })
        else await account.recover({ words: form.words, deviceName: form.device })
        setMode(null)
      }) }}>
        {mode === 'recover' ? <label className="line-field"><span>Дванадцять слів через пробіл</span><textarea rows={3} value={form.words} autoCapitalize="none" onChange={e => setForm({ ...form, words: e.target.value })} /></label> : field('code', mode === 'join' ? 'Код запрошення або власника' : 'Код, 8 знаків', { className: 'code-in' })}
        {mode === 'join' && field('name', 'Як тебе називати')}
        {field('device', 'Назва цього пристрою')}
        {trouble}
        <div className="acts"><Act main type="submit" disabled={busy}>{busy ? 'Хвилинку' : 'Увійти'}</Act><Act onClick={() => { setMode(null); setErr('') }}>Назад</Act></div>
      </form>}
      {/iPhone|iPad/.test(device()) && !matchMedia('(display-mode: standalone)').matches && <p className="hint">На iPhone та iPad спершу додай програму на початковий екран і вводь код уже там: у браузера й у програми різна памʼять.</p>}
    </Part>
  )

  const line = { local: '', idle: status.unsent ? `Ще ${count(status.unsent, 'запис', 'записи', 'записів')} у дорозі` : 'Усе на місці', syncing: 'Звіряю', offline: 'Без мережі. Збережено тут, надішлю, коли буде мережа', waiting: status.message ?? 'Сервер просить зачекати', 'signed-out': '', blocked: 'Доступ призупинено власником', outdated: 'Онови програму: закрий її й відкрий знову' }[status.phase]
  return (
    <Part title="Пристрої">
      <p>{info.name}, {info.deviceName}. {line}.</p>
      {code && <div className="code-box"><p>{code.text}</p><b>{formatCode(code.code)}</b></div>}
      {trouble}
      <div className="acts">
        <Act disabled={busy} onClick={() => run(async () => { const c = await account.createLinkCode(); setCode({ code: c.code, text: 'Введи на новому пристрої. Діє десять хвилин.' }) })}>Додати пристрій</Act>
        <Act disabled={busy} onClick={() => run(async () => setList(list ? null : await account.devices()))}>Пристрої</Act>
        {info.role === 'owner' && <Act disabled={busy} onClick={() => run(async () => setPeople(people ? null : { people: await account.people(), invites: await account.invites() }))}>Запросити</Act>}
        <Act onClick={() => setSure(sure === 'out' ? '' : 'out')}>Вийти</Act>
      </div>
      {list && <ul className="rows">{list.map(d => <li key={d.id}><span>{d.name}{d.current ? ', цей' : ''}</span>{!d.current && (sure === d.id
        ? <button type="button" className="x" onClick={() => run(async () => { await account.revokeDevice(d.id, true); setSure(''); setList(await account.devices()) })}>Так, стерти на ньому</button>
        : <button type="button" className="x" onClick={() => setSure(d.id)}>Відключити й стерти</button>)}</li>)}</ul>}
      {people && <><form className="add-line" onSubmit={e => { e.preventDefault(); void run(async () => { const c = await account.createInvite(note); setCode({ code: c.code, text: `Запрошення${note ? ` ${note}` : ''}. Діє сім днів, для однієї людини.` }); setNote(''); setPeople({ people: await account.people(), invites: await account.invites() }) }) }}><input type="text" value={note} onChange={e => setNote(e.target.value)} placeholder="Для кого, щоб не забути" aria-label="Для кого запрошення" /><button type="submit" className="x">Створити код</button></form>
        <ul className="rows">{people.people.map(p => <li key={p.id}><span>{p.name}{p.role === 'owner' ? ', власник' : ''}{p.blocked ? ', призупинено' : ''}</span>{p.role !== 'owner' && <button type="button" className="x" onClick={() => run(async () => { await account.setBlocked(p.id, !p.blocked); setPeople({ ...people, people: await account.people() }) })}>{p.blocked ? 'Повернути доступ' : 'Призупинити'}</button>}</li>)}
          {people.invites.filter(i => !i.usedBy).map(i => <li key={i.id}><span>Запрошення {i.note || 'без нотатки'}</span><button type="button" className="x" onClick={() => run(async () => { await account.cancelInvite(i.id); setPeople({ ...people, invites: await account.invites() }) })}>Скасувати</button></li>)}</ul></>}
      {sure === 'out' && <div className="ask"><p>Вийти на цьому пристрої?</p><div className="acts"><Act onClick={() => run(() => account.signOut({ wipe: false }))} note="дані лишаться тут">Вийти</Act><Act onClick={() => run(async () => { await account.signOut({ wipe: true }); location.reload() })} note="на сервері й інших пристроях лишиться">Вийти й стерти тут</Act><Act onClick={() => setSure('del')}>Стерти весь запис</Act></div></div>}
      {sure === 'del' && <div className="ask"><p>На сервері зітреться все, повернути не можна. На цьому пристрої дані лишаться.</p><div className="acts"><Act onClick={() => run(() => account.deleteAccount())}>Так, стерти на сервері</Act><Act onClick={() => setSure('')}>Не треба</Act></div></div>}
    </Part>
  )
}

/* ---------- копія ---------- */

export function save(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function ImportButton({ className = 'act' }: { className?: string }) {
  const file = useRef<HTMLInputElement>(null)
  const read = async (f: File | undefined) => {
    const live = app.db.live
    if (!f || !live) return
    try {
      const r = await importBackup(live.store.store, await f.text())
      app.over(null)
      app.slip(r.added + r.changed ? `З копії повернуто ${count(r.added + r.changed, 'запис', 'записи', 'записів')}` : 'Усе з цієї копії вже є')
    } catch (e) {
      app.bar({ k: 'note', title: e instanceof BackupError && e.code === 'newer-version' ? 'Копію зроблено новішою програмою. Спершу онови цю.' : e instanceof BackupError && e.code === 'damaged' ? 'Файл копії пошкоджено, дані не змінено.' : 'Це не копія Плавника, дані не змінено.' })
      app.set({ over: null })
    }
    if (file.current) file.current.value = ''
  }
  return <><button type="button" className={className} onClick={() => file.current?.click()}>Повернути з файла</button><input ref={file} type="file" accept=".json,application/json" hidden aria-label="Файл копії" onChange={e => void read(e.target.files?.[0])} /></>
}

function Copy() {
  const { view, volatile } = useApp(), [last, setLast] = useState(local.get('backup'))
  useEffect(() => { if (last) local.set('backup', last) }, [last])
  return (
    <Part title="Копія">
      <p className="hint">{volatile ? 'У приватному вікні браузер нічого не зберігає. Забери копію, перш ніж закрити.' : 'У файлі всі твої справи, їх зможе прочитати кожен, хто його відкриє.'}{last ? ` Остання копія: ${last}.` : ''}</p>
      <div className="acts">
        <Act onClick={() => { const live = app.db.live; if (!live) return; save(`Плавник ${view.day}.json`, exportBackup(live.store.store), 'application/json'); setLast(view.day) }}>Зберегти копію</Act>
        <ImportButton />
        <Act onClick={() => save(`Мої справи ${view.day}.md`, worldToText(view.world), 'text/markdown')}>Прочитати текстом</Act>
      </div>
    </Part>
  )
}

/* ---------- як користуватись ---------- */

export function Help() {
  const keys: [string, string][] = [['N', 'нова думка'], ['1, 2, 3', 'вода, аркуш, верф'], ['Enter', 'вибрати справу'], ['Ctrl або ⌘ + Enter', 'закрити справу або взяти на сьогодні'], ['Alt + ↑ ↓', 'пересунути на аркуші'], ['Ctrl або ⌘ + Z', 'повернути'], ['Esc', 'крок назад']]
  return (
    <Dialog title="Як користуватись" wide scroll onClose={() => app.over(null)} foot={<Act main onClick={() => app.over(null)}>Зрозуміло</Act>}>
      <ul className="help">
        <li><b>Вода</b> тримає все, що в голові. Кинь думку одним рядком, розбереш потім.</li>
        <li><b>Аркуш</b> є сьогоднішнім днем. Висота картки дорівнює її часу, метр ліворуч показує, скільки дня відміряно.</li>
        <li><b>Верф</b> показує цілі. Кожна зроблена справа стає дошкою в човні.</li>
        <li><b>Не влазить?</b> Перенеси, обміняй, розпиляй або візьми шматок. Усе одно взяти теж можна, але завтра метр буде коротший.</li>
        <li><b>Мало сил</b> лишає одну легку справу. <b>Досить на сьогодні</b> закриває день, скільки б там не лишилось.</li>
        <li>Перетягувати не обовʼязково: торкнись справи, і знизу зʼявляться дії.</li>
      </ul>
      <h3>Клавіатура</h3>
      <dl className="keys">{keys.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </Dialog>
  )
}
