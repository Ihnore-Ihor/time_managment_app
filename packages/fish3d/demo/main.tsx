// Проба світу: все працює без сервера. Дані вигадані, лежать у пам'яті сторінки.
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BoatIcon, Sea, preloadVolume, type Beat, type Goal, type Hit, type Look, type SeaData, type Station } from '../src/index.ts'
import { MANY, SEA, finished } from './data.ts'

const PLACES: [Station, string][] = [['yard', 'Верф'], ['harbour', 'Гавань'], ['pier', 'Причал'], ['deep', 'Вода'], ['bone', 'Кістка в горлі']]
const LOOKS: [Look | undefined, string][] = [[undefined, 'Як у стилі'], ['volume', "Об'єм"], ['pixel', 'Пікселі'], ['flat', 'Плаский']]
const q = new URLSearchParams(location.search)

function App() {
  const [data, setData] = useState<SeaData>(() => (q.has('many') ? MANY : q.has('closed') ? { ...SEA, closed: true } : q.has('ready') ? { ...SEA, goal: { ...finished(SEA.goal!), launched: false } } : SEA))
  const [place, setPlace] = useState<Station>((q.get('s') as Station) ?? 'yard')
  const [sel, setSel] = useState<string | null>(q.get('sel'))
  const [look, setLook] = useState<Look | undefined>((q.get('look') as Look) ?? undefined)
  const [day, setDay] = useState(q.has('day'))
  const [calm, setCalm] = useState<boolean | undefined>(q.has('calm') ? true : undefined)
  const [menu, setMenu] = useState(false)
  const [real, setReal] = useState<[Look, string]>(['volume', 'asked'])
  const [say, setSay] = useState('')
  useEffect(() => { document.documentElement.dataset.theme = day ? 'day' : 'night' }, [day])
  useEffect(() => { void preloadVolume() }, [])
  const onLook = useCallback((l: Look, why: string) => setReal([l, why]), [])
  const onBeat = useCallback((b: Beat) => { (window as unknown as { beats: string[] }).beats.push(b) }, [])

  const go = (s: Station) => { setPlace(s); setSel(null); setSay('') }
  const goal = data.goal!, section = goal.sections.find((s) => s.id === sel), all = goal.sections.every((s) => s.planks.every((p) => p.state === 'done'))
  const setGoal = (g: Goal) => setData((d) => ({ ...d, goal: g }))
  const move = (from: string[], to: 'plan' | 'done', only?: string) => setGoal({ ...goal, sections: goal.sections.map((s) => { if (only && s.id !== only) return s; let hit = false; return { ...s, planks: s.planks.map((p) => { if (hit || !from.includes(p.state)) return p; hit = true; return { ...p, state: to } }) } }) })
  const next = section && (section.planks.find((p) => p.state === 'plan') ?? section.planks.find((p) => p.state === 'idea'))
  const cause = data.stuck?.causes.find((c) => c.id === sel), thought = data.thoughts?.find((t) => t.id === sel), boat = data.harbour?.find((h) => h.id === sel)

  let title = '', text = '', acts: { t: string; main?: boolean; f(): void }[] = []
  if (place === 'yard') {
    if (goal.launched) { title = goal.name; text = 'Човен на воді. Кістка на вітрилі означає, що ціль завершено.'; acts = [{ t: 'Подивитись у Гавані', f: () => { setData((d) => ({ ...d, harbour: [...(d.harbour ?? []), { ...goal, id: goal.id + '-h' }] })); go('harbour') } }, { t: 'Почати знову', f: () => setData(SEA) }] }
    else if (all) { title = goal.name; text = 'Усі дошки на місці.'; acts = [{ t: 'Спустити на воду', main: true, f: () => { setSel(null); setGoal({ ...goal, launched: true }) } }, { t: 'Почати знову', f: () => setData(SEA) }] }
    else if (section) { title = section.name; text = next ? `${next.name}. ${next.state === 'plan' ? 'Уже на аркуші' : 'Поки що думка'}.` : 'Цей відсік обшито.'; acts = next ? [{ t: 'Прибити дошку', main: true, f: () => move(['plan', 'idea'], 'done', section.id) }, ...(section.planks.some((p) => p.state === 'idea') ? [{ t: 'Узяти на аркуш', f: () => move(['idea'], 'plan', section.id) }] : [])] : [] }
    else { title = goal.name; text = 'Торкнись відсіку, щоб побачити його справи.'; acts = [{ t: 'Добудувати все', f: () => setGoal({ ...finished(goal), launched: false }) }] }
  } else if (place === 'harbour') { title = boat?.name ?? 'Гавань'; text = boat ? `Завершено. Напрямків: ${boat.sections.length}.` : 'Тут стоять завершені цілі.' }
  else if (place === 'pier') { title = data.closed ? 'Тиша до ранку' : 'Причал'; text = data.closed ? 'Завтра почнеш із першої справи на аркуші.' : 'Човен осідає від узятих на сьогодні годин. Смуга на борту є межею.'; acts = data.closed ? [{ t: 'Уже ранок', f: () => setData((d) => ({ ...d, closed: false })) }] : [{ t: 'Досить на сьогодні', main: true, f: () => setData((d) => ({ ...d, closed: true })) }, { t: 'Легше', f: () => setData((d) => ({ ...d, load: Math.max(0, (d.load ?? 0) - 0.25) })) }, { t: 'Важче', f: () => setData((d) => ({ ...d, load: Math.min(1.25, (d.load ?? 0) + 0.25) })) }] }
  else if (place === 'deep') { title = thought?.name ?? 'Вода'; text = thought ? (thought.age! > 0.7 ? 'Лежить давно, майже на дні.' : thought.age! > 0.35 ? 'Обростає мохом.' : 'Щойно приплила.') : 'Що старіша думка, то глибше вона лежить.'; acts = thought ? [{ t: 'Відпустити', f: () => { setData((d) => ({ ...d, thoughts: d.thoughts!.filter((t) => t.id !== thought.id) })); setSel(null) } }] : [] }
  else { title = data.stuck!.name; const n = data.stuck!.pulled; text = n ? `Причина знайдена: ${data.stuck!.causes.find((c) => c.id === n)?.name.toLowerCase()}.` : cause ? cause.name + '.' : 'Її переносили тричі. Яка кісточка заважає?'; acts = n ? [{ t: 'Ще раз', f: () => setData((d) => ({ ...d, stuck: { ...d.stuck!, pulled: undefined } })) }] : cause ? [{ t: 'Витягти', main: true, f: () => { setData((d) => ({ ...d, stuck: { ...d.stuck!, pulled: cause.id } })); setSel(null) } }] : [] }

  const [box, setBox] = useState({ top: 64, bottom: 150 }), bar = useRef<HTMLDivElement>(null)
  const wide = typeof innerWidth !== 'undefined' && innerWidth > 900
  useEffect(() => { const f = () => setBox((o) => { const b = bar.current!.offsetHeight, n = { top: 64, bottom: innerWidth > 900 ? 0 : b }; return n.top === o.top && Math.abs(n.bottom - o.bottom) < 2 ? o : n }); f(); const r = new ResizeObserver(f); r.observe(bar.current!); return () => r.disconnect() }, [])
  const why = useMemo(() => (real[1] === 'no-webgl' ? 'Браузер не дає 3D, тому вигляд плаский.' : real[1] === 'calm' ? 'Спокійний рух: вигляд плаский, усе працює так само.' : real[1] === 'lost' || real[1] === 'error' ? '3D зупинилося, показую плаский вигляд.' : ''), [real])

  return <Sea className="stage" data={data} station={place} selected={sel} look={look} time={day ? 'day' : 'night'} calm={calm} inset={box} onSelect={(h: Hit | null) => { setSel(h?.id ?? null) }} onBeat={onBeat} onLook={onLook}>
    <nav aria-label="Місця"><ul>{PLACES.map(([id, t]) => <li key={id}><button type="button" aria-current={place === id || undefined} onClick={() => go(id)}>{t}</button></li>)}</ul></nav>
    <div className="bar" ref={bar} data-wide={wide || undefined}>
      <div className="head"><BoatIcon goal={goal} section={section?.id} size={30} /><div><h1>{title}</h1><p aria-live="polite">{say || text}{why && <> <em>{why}</em></>}</p></div>
        <button type="button" className="gear" aria-expanded={menu} onClick={() => setMenu(!menu)}>Вигляд</button></div>
      {menu ? <div className="menu">
        <div role="group" aria-label="Чим малювати">{LOOKS.map(([l, t]) => <button key={t} type="button" aria-pressed={look === l} onClick={() => setLook(l)}>{t}</button>)}</div>
        <div role="group" aria-label="Світло й рух"><button type="button" aria-pressed={!day} onClick={() => setDay(false)}>Ніч</button><button type="button" aria-pressed={day} onClick={() => setDay(true)}>День</button><button type="button" aria-pressed={!!calm} onClick={() => setCalm(calm ? undefined : true)}>Спокійний рух</button></div>
      </div> : acts.length > 0 && <div className="acts">{acts.map((a) => <button key={a.t} type="button" className={a.main ? 'main' : undefined} onClick={() => { a.f(); setSay('') }}>{a.t}</button>)}</div>}
    </div>
  </Sea>
}
;(window as unknown as { beats: string[] }).beats = []
const root = createRoot(document.getElementById('app')!)
root.render(<StrictMode><App /></StrictMode>)
;(window as unknown as { unmount(): void }).unmount = () => root.unmount()
