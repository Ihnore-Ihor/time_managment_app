import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addDays, capacityOf, dayBroke, dayRec, dayState, daysBetween, forecastOf, isLive, kindOf, leftOf, loadOf, placementId, pressing, proposeDay, returnsOf, rhythm, weekHours,
  type Card, type Day, type Id, type Option,
} from '@app/rules'
import { app, isToday, placeOf, shownDay, useApp, type Bar as BarState } from '../data/app.ts'
import { about, cap, capReason, count, date, DAYS_SHORT, dueWord, dur, lower, master, nextDays, onDay, tillDay, toDay, where, whyOf } from '../text.ts'
import { ActionBar } from '@app/cards'
import { Act, cx, Master } from '../ui/bits.tsx'
import { SPRING, anim, calm } from '../ui/motion.ts'
import { sound } from '../ui/sound.ts'

const LIVES: Partial<Record<BarState['k'], number>> = { measure: 9000, note: 9000 }

/** Смужка дій: одне речення й кілька рівних кнопок, до великого пальця. Нічого не блокує. */
export function Bar({ inert }: { inert: boolean }) {
  const { ui } = useApp(), bar = inert ? null : ui.bar
  const key = bar ? `${bar.k}:${'id' in bar ? bar.id : ''}:${bar.k === 'over' && bar.open}` : ''

  useEffect(() => {
    if (!ui.bar) return
    const ms = ui.bar.k === 'done' ? (ui.bar.asked ? 6000 : 14000) : ui.bar.k === 'over' && !ui.bar.open ? 9000 : LIVES[ui.bar.k]
    if (!ms) return
    let left = ms
    const mine = ui.bar, el = document.querySelector('.tc-bar')!
    // Підказка зникає сама, але не з-під руки чи фокуса.
    const t = setInterval(() => {
      if (el.matches(':hover') || el.contains(document.activeElement)) return
      left -= 500
      if (left <= 0 && app.ui.bar === mine) app.bar(null)
    }, 500)
    return () => clearInterval(t)
  }, [ui.bar])

  return <ActionBar topic={key} cardId={bar && 'id' in bar ? bar.id : null} onClose={shut}>{bar && <Body bar={bar} />}</ActionBar>
}

const T = ({ children, warn }: { children: ReactNode; warn?: boolean }) => <p className={cx('bar-t', warn && 'warn')}>{children}</p>
const S = ({ children }: { children: ReactNode }) => <p className="bar-s">{children}</p>
const Acts = ({ children, col }: { children: ReactNode; col?: boolean }) => <div className={cx('acts', col && 'col')}>{children}</div>
const shut = () => app.bar(null)

function Body({ bar }: { bar: BarState }) {
  const s = useApp(), { view } = s
  const card = 'id' in bar && bar.id ? view.world.cards[bar.id] : undefined
  switch (bar.k) {
    case 'card': return card ? <CardBar card={card} /> : null
    case 'size': return card ? <Size id={card.id} title={card.title} /> : null
    case 'over': return card ? <Over bar={bar} card={card} /> : null
    case 'cut': return card ? <CutBar card={card} put={bar.place} /> : null
    case 'first': return card ? <First card={card} put={bar.place} /> : null
    case 'when': return card ? <When card={card} ask={bar.ask} /> : null
    case 'done': return card ? <Done bar={bar} card={card} /> : null
    case 'suggest': return <Suggest />
    case 'why': return <Why />
    case 'days': return <Days />
    case 'say': return <Say bar={bar} />
    case 'risk': return <Risk ids={bar.cardIds} />
    case 'shut': return card ? <>
      <T>Метр на сьогодні скінчився</T><S>Відміряне вже зроблено. «{card.title}» дочекається.</S>
      <Acts col>{bar.options.map(o => <OptionAct key={o.kind} o={o} card={card} day={view.day} main={o.kind === 'later'} />)}<Act onClick={() => app.endDay()}>Досить на сьогодні</Act></Acts>
    </> : null
    case 'borrow': return <>
      <T>Який день віддати за сьогоднішній?</T><S>Сьогодні можна більше, натомість вибраний день стане вихідним.</S>
      <Acts>{bar.payDays.slice(0, 4).map(d => <Act key={d} onClick={() => app.borrowDay(d)} note={date(d)}>{cap(onDay(d, view.day).replace(/^у /, ''))}</Act>)}<Act onClick={shut}>Не позичати</Act></Acts>
    </>
    case 'measure': {
      if (!card || !card.estimateMin) return null
      const f = forecastOf(view, card)
      return <>
        <Master>{bar.move ? master(bar.move, view.day) : f.unsure ? `Думалось ${dur(card.estimateMin)}. Я ще тебе не знаю, тож кладу із запасом: ${dur(f.min)}.` : `Думалось ${dur(card.estimateMin)}. Зазвичай у тебе таке забирає від ${dur(f.low)} до ${dur(f.high)}, кладу ${dur(f.min)}.`}</Master>
        <Acts><Act onClick={shut}>Гаразд</Act><Act onClick={() => app.box(card.id)}>Рівно {dur(card.estimateMin)} і стоп</Act></Acts>
      </>
    }
    case 'ask': return card ? <>
      <T>«{card.title}» повернулась утретє</T><S>Щось її тримає. Подивитись, що саме, це пʼять секунд.</S>
      <Acts><Act main onClick={() => app.over({ k: 'stuck', id: card.id })}>Подивитись</Act><Act onClick={() => { app.notStuck(card.id); shut() }}>Не зараз</Act></Acts>
    </> : null
    case 'note': return <><Master>{bar.title}</Master>{bar.text && <S>{bar.text}</S>}<Acts><Act onClick={shut}>Гаразд</Act></Acts></>
  }
}

/* ---------- вибрана справа ---------- */

function CardBar({ card }: { card: Card }) {
  const s = useApp(), { view, ui } = s, day = shownDay(s), today = isToday(s), [more, setMore] = useState(false)
  const at = placeOf(view, card), on = view.world.placements[placementId(card.id, day)]?.offAt === null
  const facts = [where(view.world, card), card.due ? lower(tillDay(card.due, view.day)) : '', card.repeat ? repeatWord(card.repeat.everyDays) : ''].filter(Boolean).join(', ')
  if (at === 'done') return <>
    <T>{card.title}</T>
    <S>{[facts, card.estimateMin ? `думалось ${dur(card.estimateMin)}` : '', card.actualMin ? `вийшло ${dur(card.actualMin)}` : ''].filter(Boolean).join(', ')}</S>
    <Acts><Act onClick={() => app.openAgain(card.id)}>Ще не зроблено</Act><Act onClick={() => app.over({ k: 'card', id: card.id })}>Докладніше</Act></Acts>
  </>
  const f = forecastOf(view, card), back = returnsOf(view, card) >= view.limits.returnsToAsk, r = rhythm(view, card.id)
  const usual = card.estimateMin ? `Зазвичай ${dur(f.min)}` : `Ще не міряно, кладу ${dur(f.min)}`
  const away = !isLive(card, view.day)
  if (card.state === 'released') return <><T>{card.title}</T><S>Відпущена. Повернути можна будь-коли.</S><Acts><Act main onClick={() => app.restore(card.id)}>Повернути у воду</Act></Acts></>
  return <>
    <T>{card.title}</T>
    <S>{[facts, card.timebox ? `рівно ${dur(f.min)} і стоп` : usual, r ? `за сім днів ${r.done} з ${r.enough}` : ''].filter(Boolean).map((x, i) => (i ? lower(x) : cap(x))).join('. ').replace(/\. (?=[а-яіїєґ])/g, ', ')}.</S>
    {card.firstStep && <S><b>Перший крок:</b> {lower(card.firstStep)}</S>}
    {back && <button type="button" className="throat" onClick={() => app.over({ k: 'stuck', id: card.id })}>Поверталась тричі. Чому?</button>}
    <Acts>
      {on && today ? <>
        <Act main onClick={() => app.startCard(card.id)}>Почати</Act><Act onClick={() => app.finishCard(card.id)}>Зроблено</Act><Act onClick={() => app.toWater(card.id)}>У воду</Act>
      </> : on ? <><Act onClick={() => app.toWater(card.id)}>У воду</Act><Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'day' })}>Інший день</Act></>
        : <><Act main onClick={() => app.putOn(card.id)}>{away ? 'Узяти зараз' : cap(toDay(day, view.day))}</Act><Act onClick={() => app.bar({ k: 'cut', id: card.id, place: true })}>Розпиляти</Act><Act onClick={() => app.letGo(card.id)}>Відпустити</Act></>}
      {!more && <Act onClick={() => setMore(true)}>Ще</Act>}
    </Acts>
    {more && <Acts>
      <Act onClick={() => app.over({ k: 'card', id: card.id })}>Докладніше</Act>
      {on && <Act onClick={() => app.bar({ k: 'cut', id: card.id, place: false })}>Розпиляти</Act>}
      {(!on || today) && <Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'day' })}>На інший день</Act>}
      <Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'wait' })}>Чекаю на когось</Act>
      {!on && <Act onClick={() => app.startCard(card.id)}>Почати зараз</Act>}
      {!(on && today) && <Act onClick={() => app.finishCard(card.id)}>Уже зроблено</Act>}
      {on && ui.mode && <><Act onClick={() => app.nudge(card.id, -1)}>Вище</Act><Act onClick={() => app.nudge(card.id, 1)}>Нижче</Act></>}
      {on && <Act onClick={() => app.letGo(card.id)}>Відпустити</Act>}
    </Acts>}
  </>
}
const repeatWord = (n: number) => (n === 1 ? 'щодня' : n === 7 ? 'щотижня' : `кожні ${count(n, 'день', 'дні', 'днів')}`)

/* ---------- скільки забере ---------- */

const SIZES = [15, 30, 60, 120, 240, 480]
export function Sizes({ value, onPick, unknown = true }: { value?: number | null; onPick: (m: number | null) => void; unknown?: boolean }) {
  return <div className="sizes">
    {SIZES.map(m => <button key={m} type="button" aria-pressed={value === m} style={{ '--w': Math.sqrt(Math.min(m, 240) / 240) }} onClick={() => { sound.play('count', { step: SIZES.indexOf(m) }); onPick(m) }}>{m === 480 ? 'Більше' : dur(m)}</button>)}
    {unknown && <button type="button" className="unknown" onClick={() => onPick(null)}>Не знаю</button>}
  </div>
}
const Size = ({ id, title }: { id: Id; title: string }) => <><T>Скільки забере «{title}»?</T><Sizes onPick={m => app.measureCard(id, m)} /></>

/* ---------- не влазить ---------- */

function OptionAct({ o, card, day, main }: { o: Option; card: Card; day: Day; main?: boolean }) {
  const { view } = useApp(), go = () => app.choose(o)
  switch (o.kind) {
    case 'swap': return <Act main={main} onClick={go} note={`звільнить ${dur(o.freesMin)}`}>Зняти {o.cardIds.map(id => `«${view.world.cards[id]?.title}»`).join(' і ')}</Act>
    case 'bite': return <Act main={main} onClick={go} note="решта лишиться у воді">Шматок на {dur(o.portionMin)}</Act>
    case 'cut': return <Act main={main} onClick={go} note={`${lower(cap(toDay(day, view.day))).replace(/^на /, '')} лише перша частина`}>Розпиляти</Act>
    case 'push': return <Act main={main} onClick={go} note={`завтра метр коротший на ${dur(o.tomorrowLessMin)}`}>Усе одно взяти</Act>
    case 'later': return <Act main={main} onClick={go} note={card.due && daysBetween(o.day, card.due) >= 0 && daysBetween(o.day, card.due) < 7 ? dueWord(card.due, view.day) : 'там є місце'}>{cap(toDay(o.day, view.day))}</Act>
    case 'borrow': return <Act main={main} onClick={go} note="інший день стане вихідним">Позичити день</Act>
    case 'fire': return <Act main={main} onClick={go} note="завтра лише половина метра">Горить, мушу зараз</Act>
  }
}

function Over({ bar, card }: { bar: Extract<BarState, { k: 'over' }>; card: Card }) {
  const { view } = useApp(), st = dayState(view, bar.day), need = loadOf(view, bar.day, { card, portionMin: null }).loadMin - st.capacity.min
  // Найлегша відмова перша: перенести мусить бути простіше, ніж перебрати.
  const rank: Record<Option['kind'], number> = { later: 0, swap: 1, bite: 2, cut: 3, push: 4, borrow: 5, fire: 6 }
  const options = [...bar.options].sort((a, b) => rank[a.kind] - rank[b.kind])
  if (card.due && daysBetween(view.day, card.due) <= 1) options.sort((a, b) => Number(a.kind === 'later') - Number(b.kind === 'later'))
  const shown = bar.more ? options : options.slice(0, 3)
  const f = forecastOf(view, card), box = !card.timebox && card.estimateMin && card.estimateMin < f.min && st.loadMin + card.estimateMin <= st.capacity.min + 5 ? card.estimateMin : null
  const line = bar.why === 'rest' ? `Вихідний, до ${dur(st.capacity.min)} без питань` : `Не влазить ${dur(Math.max(5, need))}`
  if (!bar.open) return <button type="button" className="line-out" onClick={() => app.bar({ ...bar, open: true })}><b>{line}</b><small>Справа лишилась у воді. Що можна зробити?</small></button>
  return <>
    <T warn>{line}</T>
    <S>Те, що нижче риски, ще не план.</S>
    <Acts col>
      {box && <Act onClick={() => app.box(card.id)} note="відміряний час замість міри Майстра">Рівно {dur(box)} і стоп</Act>}
      {shown.map((o, i) => <OptionAct key={o.kind} o={o} card={card} day={bar.day} main={i === 0 && o.kind === 'later'} />)}
      <Act onClick={shut} note="хай плаває">Не брати</Act>
      {!bar.more && options.length > 3 && <Act onClick={() => app.bar({ ...bar, more: true })}>Ще варіанти</Act>}
    </Acts>
  </>
}

/* ---------- розпиляти ---------- */

function CutBar({ card, put }: { card: Card; put: boolean }) {
  const [parts, setParts] = useState(['', '', '']), rows = useRef<HTMLDivElement>(null)
  const names = parts.map(p => p.trim()).filter(Boolean)
  const set = (i: number, v: string) => setParts(p => { const n = [...p]; n[i] = v; if (i === n.length - 1 && v && n.length < 6) n.push(''); return n })
  const go = () => { if (names.length) app.cutCard(card.id, parts.filter(p => p.trim()).map(parseMin), put) }
  useEffect(() => { rows.current?.querySelector('input')?.focus({ preventScroll: true }) }, [])
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); go() }}>
    <T>Розпиляти «{card.title}»</T>
    <S>Перша частина має бути такою, щоб почати вже сьогодні.</S>
    <div className="cut-rows" ref={rows}>{parts.map((v, i) => <label key={i}><small>{i === 0 ? 'спершу' : 'потім'}</small>
      <input type="text" value={v} onChange={e => set(i, e.target.value)} placeholder={['Наприклад: зібрати матеріали 30 хв', 'Зробити начорно', 'Перевірити й віддати'][i] ?? ''} enterKeyHint={i < parts.length - 1 ? 'next' : 'done'}
        onKeyDown={e => { if (e.key === 'Enter' && v.trim() && !e.metaKey && !e.ctrlKey) { const next = rows.current?.querySelectorAll('input')[i + 1]; if (next && !next.value) { e.preventDefault(); next.focus() } } }} /></label>)}</div>
    <Acts><Act main type="submit" disabled={names.length < 1}>{names.length === 1 ? 'Записати крок' : 'Розпиляти'}</Act><Act onClick={shut}>Лишити цілою</Act></Acts>
  </form>
}
function parseMin(line: string): { title: string; min: number | null } {
  const m = line.match(/^(.*?)[\s,]+(?:(\d+)\s*год[а-яіїє.]*)?\s*(?:(\d+)\s*хв[а-яіїє.]*)?\s*$/i)
  const min = m ? Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  return m && min > 0 && m[1]!.trim() ? { title: m[1]!.trim(), min } : { title: line.trim(), min: null }
}

function First({ card, put }: { card: Card; put: boolean }) {
  const [v, setV] = useState(card.firstStep), ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); if (v.trim()) app.edit(card.id, { firstStep: v.trim() }, 'Перший крок записано'); if (put) app.putOn(card.id, { sure: true }); else shut() }}>
    <T>Який перший рух?</T><S>Такий малий, щоб почати його за дві хвилини.</S>
    <div className="cut-rows"><label><input ref={ref} type="text" value={v} onChange={e => setV(e.target.value)} placeholder="Наприклад: відкрити папку з даними" enterKeyHint="done" aria-label="Перший крок" /></label></div>
    <Acts><Act main type="submit">{put ? 'Записати й покласти' : 'Записати'}</Act><Act onClick={shut}>Не зараз</Act></Acts>
  </form>
}

/* ---------- на який день, до якого чекати ---------- */

function When({ card, ask }: { card: Card; ask: 'day' | 'wait' }) {
  const { view } = useApp(), days = nextDays(addDays(view.day, 1), 7)
  return <>
    <T>{ask === 'day' ? `На який день покласти «${card.title}»?` : `Коли спитати про «${card.title}»?`}</T>
    {ask === 'wait' && <S>До того дня вона не старітиме й не проситиметься.</S>}
    <div className="days-row">{days.map(d => <DayChip key={d} day={d} onClick={() => (ask === 'day' ? app.putOn(card.id, { day: d, sure: true }) : app.wait(card.id, d))} />)}</div>
    <Acts>{ask === 'wait' && <Act onClick={() => app.wait(card.id, addDays(view.day, 14))}>За два тижні</Act>}<Act onClick={() => app.rest(card.id, null)} note="доки не покличеш">Хай спить</Act><Act onClick={shut}>Не зараз</Act></Acts>
  </>
}

function DayChip({ day, onClick, on }: { day: Day; onClick: () => void; on?: boolean }) {
  const { view } = useApp(), st = dayState(view, day), part = Math.min(1, st.loadMin / Math.max(30, st.capacity.min))
  const rest = st.capacity.kind !== 'work'
  return <button type="button" className={cx('day-chip', rest && 'rest', st.loadMin > st.capacity.min + 5 && 'over')} aria-current={on ? 'date' : undefined} onClick={onClick}>
    <b>{DAYS_SHORT[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7]}</b><span>{Number(day.slice(8))}</span><span className="sr">, {onDay(day, view.day)}, {rest ? 'вихідний' : `вільно ${dur(st.freeMin)}`}</span><i aria-hidden="true" style={{ '--p': part }} />
  </button>
}

function Days() {
  const s = useApp(), { view } = s, day = shownDay(s), rec = dayRec(view.world, view.day), st = dayState(view)
  const broke = st.cards.filter(c => !c.done).length > 1 ? dayBroke(view) : null
  return <>
    <T>Дні наперед</T>
    <div className="days-row">{nextDays(view.day, 8).map(d => <DayChip key={d} day={d} on={d === day} onClick={() => app.set({ day: d === view.day ? null : d, bar: null, sel: null, place: 'day' })} />)}</div>
    <Acts>
      <Act onClick={() => app.over({ k: 'review' })}>Огляд тижня</Act>
      {broke && broke.back.length > 0 && <Act onClick={() => app.broke()} note="лишити те, що ще влізе">День пішов не так</Act>}
      {rec.low && <Act onClick={() => app.strong()}>Сили повернулись</Act>}
      <Act onClick={shut}>Згорнути</Act>
    </Acts>
  </>
}

/* ---------- чому стільки ---------- */

function Why() {
  const s = useApp(), { view } = s, day = shownDay(s), c = capacityOf(view, day), st = dayState(view, day), w = weekHours(view), today = day === view.day
  const now = dayRec(view.world, day).free ?? view.world.me.free?.[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7] ?? 345
  const worked = Math.round(st.workedMin)
  return <>
    <T>{today ? 'Сьогоднішній метр' : 'Метр цього дня'}: {dur(c.min)}</T>
    <ul className="parts">{c.parts.map((p, i) => <li key={i}>{capReason(p.why, p.min)}</li>)}
      {st.cards.some(x => x.heavyMin > 0) && <li>Третя важка справа займає в півтора раза більше місця</li>}
      {worked > 0 && <li>Уже зроблено {dur(worked)}</li>}
      {c.homeMin > 0 && <li>І окремо {dur(c.homeMin)} для дому: побут метра не займає</li>}
      {w.level === 'red' && <li>За сім днів разом вийшло {dur(w.min)}. Понад 55 годин на тиждень зроблене вже не додається, а помилок більшає</li>}</ul>
    {today && <><S>Скільки вільного часу сьогодні насправді?</S>
      <div className="sizes free-row">{[60, 120, 180, 240, 360, 480].map(m => <button key={m} type="button" aria-pressed={m === now} disabled={m > now && worked > 0} onClick={() => app.setFreeToday(m)}>{dur(m)}</button>)}</div>
      {worked > 0 && <S>Після початку роботи метр можна лише вкоротити.</S>}</>}
    <Acts><Act onClick={() => app.over({ k: 'settings' })}>Звичні години</Act><Act onClick={shut}>Зрозуміло</Act></Acts>
  </>
}

/* ---------- що ще ляже ---------- */

function Suggest() {
  const s = useApp(), { view } = s, day = shownDay(s), st = dayState(view, day), today = day === view.day
  const picks = proposeDay(view, 4, [], day), rest = kindOf(view, day) !== 'work', hot = rest ? pressing(view, day) : []
  return <>
    <T>{rest ? 'Вихідний. Що забажаєш' : `Що ляже в ${dur(Math.max(15, st.freeMin))}`}</T>
    {picks.length > 0 ? <div className="sug">{picks.map(p => { const c = view.world.cards[p.cardId]!; return <button key={p.cardId} type="button" onClick={() => app.acceptPicks([p], day)}><span>{c.title}</span><small>{[p.portionMin !== null ? `шматок на ${dur(p.portionMin)}` : dur(p.costMin), where(view.world, c), whyOf(view.world, c, p.why)].filter(Boolean).join(', ')}</small></button> })}</div>
      : hot.length > 0 ? <Hot cards={hot} day={day} />
        : <S>{rest ? 'Вибери у воді й поклади сюди.' : 'Нічого не проситься. Порожнє місце теж добре.'}</S>}
    <Acts><Act onClick={() => app.go('sea')}>Уся вода</Act><Act onClick={shut}>Лишити вільним</Act></Acts>
  </>
}

/** Справи, яким строк не дає дочекатися буднів. Вихідний це не скасовує, але сказати треба. */
export function Hot({ cards, day }: { cards: Card[]; day: Day }) {
  const { view } = useApp()
  return <div className="sug">{cards.slice(0, 4).map(c => <button key={c.id} type="button" onClick={() => app.putOn(c.id, { day })}><span>{c.title}</span><small>{[dur(leftOf(view, c)), dueWord(c.due!, view.day), where(view.world, c)].filter(Boolean).join(', ')}</small></button>)}</div>
}

/* ---------- закрито ---------- */

/** Число добігає до справжнього за третину секунди. Дотик будь-де одразу показує кінець. */
function countUp(el: HTMLElement, to: number, delay: number, end: () => void): () => void {
  let raf = 0, stopped = false
  const t0 = performance.now() + delay, len = 340
  const stop = () => { if (stopped) return; stopped = true; cancelAnimationFrame(raf); el.textContent = dur(to); removeEventListener('pointerdown', stop, true) }
  const step = (t: number) => {
    const q = Math.min(1, Math.max(0, (t - t0) / len))
    if (q >= 1) { stop(); end(); return }
    el.textContent = dur(Math.max(1, to * (1 - (1 - q) ** 3)))
    raf = requestAnimationFrame(step)
  }
  addEventListener('pointerdown', stop, true)
  raf = requestAnimationFrame(step)
  return stop
}

function Done({ bar, card }: { bar: Extract<BarState, { k: 'done' }>; card: Card }) {
  const { view } = useApp(), r = bar.result, chain = useRef<HTMLOListElement>(null)
  // Ланки стають одна за одною, кожна з малим перельотом; остання дораховує хвилини й здригає весь ряд.
  const shown = useRef(0)
  useEffect(() => {
    const all = [...(chain.current?.children ?? [])] as HTMLElement[], from = shown.current, off: (() => void)[] = []
    shown.current = all.length
    if (calm()) return
    all.slice(from).forEach((li, i) => {
      const delay = (from ? 0 : 260) + i * 150, last = li.classList.contains('fact')
      void anim(li, [{ opacity: 0, transform: 'translateY(18px) scale(.7) rotate(-4deg)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay, easing: SPRING, fill: 'backwards' })
      const t = setTimeout(() => sound.play('count', { step: from + i }), delay)
      off.push(() => clearTimeout(t))
      if (last && r.actualMin) off.push(countUp(li.querySelector('b')!, r.actualMin, delay, () => void anim(chain.current, [{ transform: 'none' }, { transform: 'translateY(3px)' }, { transform: 'none' }], { duration: 140 })))
    })
    return () => off.forEach(f => f())
  }, [r])
  const said = r.playerWon ? `Вийшло ${dur(r.actualMin!)}. Твоя міра була точніша за мою.`
    : r.verdict === 'close' ? 'Відміряно рівно.' : r.verdict === 'faster' ? 'Швидше за міру. Наступну таку покладу коротшою.' : r.verdict === 'longer' ? 'Довше за міру. Наступну таку покладу довшою.' : ''
  const parent = r.parentId ? view.world.cards[r.parentId] : null
  return <>
    <T>{card.title}</T>
    {parent && <S>Останній шматок. «{parent.title}» зроблено цілком.</S>}
    <ol className="chain" ref={chain}>
      {card.estimateMin && <li><small>думалось</small><b>{dur(card.estimateMin)}</b></li>}
      {!card.timebox && <li><small>міра Майстра</small><b>{dur(r.shownMin)}</b></li>}
      {r.actualMin !== null && <li className="fact"><small>вийшло</small><b>{dur(r.actualMin)}</b></li>}
    </ol>
    {r.actualMin !== null ? said && !view.world.me.mute && <S>{said}</S>
      : <Acts><Act onClick={() => app.sayActual({ said: 'less' })}>Швидше</Act><Act onClick={() => app.sayActual({ said: 'about' })}>Так і вийшло</Act><Act onClick={() => app.sayActual({ said: 'more' })}>Довше</Act><Act onClick={() => app.sayActual({ said: 'much' })}>Значно довше</Act></Acts>}
  </>
}

/* ---------- Майстер ---------- */

function Say({ bar }: { bar: Extract<BarState, { k: 'say' }> }) {
  const { view } = useApp(), m = bar.move, no = () => app.answer(m, false)
  const yes = (run: () => void) => () => { app.answer(m, true); run() }
  const text = <Master>{master(m, view.day)}</Master>
  switch (m.kind) {
    case 'deadline': case 'tight': return <>{text}<Acts><Act main onClick={yes(() => app.showRisk(m))}>Показати справи</Act><Act onClick={no}>Не зараз</Act></Acts></>
    case 'monster': return <>{text}<Acts><Act main onClick={yes(() => app.bar({ k: 'cut', id: m.subject!, place: false }))}>Розпиляти</Act><Act onClick={no}>Лишити цілою</Act></Acts></>
    case 'again': return <>{text}<Acts><Act main onClick={yes(() => app.over({ k: 'stuck', id: m.subject! }))}>Подивитись</Act><Act onClick={no}>Не зараз</Act></Acts></>
    case 'bare': return <>{text}<Acts><Act main onClick={yes(() => app.oneFrom(m.subject!))}>Одну на завтра</Act><Act onClick={no}>Хай чекає</Act></Acts></>
    default: return <>{text}<Acts><Act onClick={no}>Гаразд</Act></Acts></>
  }
}

/** Справи зі строком, який не сходиться з часом. */
function Risk({ ids }: { ids: Id[] }) {
  const { view } = useApp(), cards = ids.flatMap(id => view.world.cards[id] ?? []).filter(c => c.state !== 'done' && c.state !== 'released')
  return <>
    <T>Що зменшити або зрушити?</T>
    <div className="sug">{cards.slice(0, 6).map(c => <button key={c.id} type="button" onClick={() => app.bar({ k: 'card', id: c.id })}><span>{c.title}</span><small>{[about(leftOf(view, c)), c.due ? tillDay(c.due, view.day) : '', where(view.world, c)].filter(Boolean).join(', ')}</small></button>)}</div>
    <Acts><Act onClick={shut}>Згорнути</Act></Acts>
  </>
}

