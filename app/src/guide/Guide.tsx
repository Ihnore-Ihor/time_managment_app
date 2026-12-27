/** «Як користуватись»: завжди за кнопкою «?». Запитання за розділами, пошук і пробне плавання для того, хто хоче спробувати руками. */
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { t } from '@app/lang'
import { app, passed, useApp } from '../data/app.ts'
import { NO_CHOICE } from '../data/heard.ts'
import { CHAPTERS } from '../lesson/chapters.ts'
import { count, lower } from '../text.ts'
import { Act, Dialog } from '../ui/bits.tsx'
import { sections, type Entry, type Go, type Section, type Spot } from './entries.ts'
import { find } from './find.ts'

/** Назви з екрана стоять у тексті в лапках, а тут виглядають клавішами: їх легко впізнати серед слів. */
const rich = (text: string): ReactNode[] => text.split(/«([^»]+)»|“([^”]+)”/).map((s, i) => (i % 3 ? s && <b key={i} className="key">{s}</b> : <Fragment key={i}>{s}</Fragment>))

const goName = (go: Go): string => {
  switch (go.k) {
    case 'settings': return t('Відкрити налаштування', 'Open Settings')
    case 'write': return t('До рядка думки', 'Go to the thought line')
    case 'sea': return t('До води', 'To the water')
    case 'day': return t('До аркуша', 'To the sheet')
    case 'yard': return t('До верфі', 'To the shipyard')
    case 'days': return t('До інших днів', 'See other days')
    case 'why': return t('Подивитись причини', 'See the reasons')
    case 'review': return t('Відкрити огляд', 'Open the review')
    case 'goal': return t('Закласти ціль', 'Set a goal')
  }
}
/** Просто з відповіді туди, де це роблять. text: приклад, який ляже в рядок думки. */
function follow(go: Go, spot: Spot, text?: string): void {
  if (go.k === 'settings') { app.over({ k: 'settings', at: go.at, back: spot }); return }
  if (app.ui.lesson) app.leaveLesson()
  // Рядок думки має отримати фокус просто в дотику, інакше телефон не покаже клавіатуру. Тому вікно зникає одразу.
  flushSync(() => { app.set({ day: null }); app.over(null); app.go(go.k === 'write' || go.k === 'sea' ? (app.ui.mode === 'desk' ? 'day' : 'sea') : go.k === 'yard' || go.k === 'goal' ? 'yard' : 'day') })
  if (text) app.ring({ t: 'draft', draft: { text, dir: null } })
  if (go.k === 'write') app.ring({ t: 'focus-input' })
  else if (go.k === 'days' || go.k === 'why') app.bar({ k: go.k })
  else if (go.k === 'review') app.over({ k: 'review' })
  else if (go.k === 'goal') app.over({ k: 'goal', id: null })
}

/** Приклади для рядка думки. Що програма зрозуміє, рахує вона сама, тож підпис не розійдеться з ділом. */
const Lines = ({ list, onPick }: { list: string[]; onPick?: (text: string) => void }) => (
  <div className="say"><p>{t('Можна написати так:', 'You can write it like this:')}</p>
    <ul>{list.map(x => {
      const body = <><span>{x}</span><small>{app.hear(x, NO_CHOICE).filter(h => h.on).map((h, i) => (i ? lower(h.label) : h.label)).join(', ')}</small></>
      return <li key={x}>{onPick ? <button type="button" onClick={() => onPick(x)}>{body}</button> : <div>{body}</div>}</li>
    })}</ul>
  </div>
)

function Answer({ e, spot, fresh }: { e: Entry; spot: Spot; /** Ще нічого не почато: вести нікуди, крім налаштувань. */ fresh: boolean }) {
  const ch = CHAPTERS.findIndex(c => c.id === e.ch), go = e.go && (!fresh || e.go.k === 'settings') ? e.go : null
  return (
    <>
      {e.steps && <ol className="steps">{e.steps.map(x => <li key={x}>{rich(x)}</li>)}</ol>}
      {e.terms && <dl className="keys">{e.terms.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {e.list && <ul className="dots">{e.list.map(x => <li key={x}>{rich(x)}</li>)}</ul>}
      {e.say?.map(x => <p key={x}>{rich(x)}</p>)}
      {e.lines && <Lines list={e.lines} onPick={fresh ? undefined : x => follow({ k: 'write' }, spot, x)} />}
      {(go || ch >= 0) && <div className="acts">
        {go && <Act onClick={() => follow(go, spot)}>{goName(go)}</Act>}
        {ch >= 0 && <Act note={t('у навчальній воді', 'in training water')} onClick={() => { app.set({ over: { k: 'help', ...spot } }); app.learn(ch) }}>{t('Спробувати руками', 'Try it by hand')}</Act>}
      </div>}
    </>
  )
}

/** Запитання, під якими розгортається відповідь. Відкрита завжди одна: довгого полотна не буває. */
function Asks({ list, open, onOpen, spot, fresh }: { list: { at: string; e: Entry; from?: string }[]; open: string | null; onOpen: (at: string | null) => void; spot: (at: string) => Spot; fresh: boolean }) {
  const id = useId(), was = useRef<{ el: HTMLElement; top: number } | null>(null), ul = useRef<HTMLUListElement>(null)
  const body = () => ul.current?.closest<HTMLElement>('.paper-body')
  /** Відкрита відповідь видна вся, а коли не вміщається, то від самого запитання. */
  const show = () => {
    const li = ul.current?.querySelector<HTMLElement>('li[data-open]'), page = body()
    if (!li || !page) return
    const a = li.getBoundingClientRect(), b = page.getBoundingClientRect()
    if (a.top < b.top || a.bottom > b.bottom) page.scrollTop += Math.min(a.top - b.top, Math.max(a.bottom - b.bottom, 0) || Infinity)
  }
  // Вище могла згорнутись інша відповідь: натиснуте запитання лишається під пальцем, а його відповідь стає видною.
  useLayoutEffect(() => {
    const page = body()
    if (page && was.current) page.scrollTop += was.current.el.getBoundingClientRect().top - was.current.top
    was.current = null; show()
  }, [open])
  // Довідник відкрили одразу на відповіді: до появи вікна міряти ще нема чого.
  useEffect(() => { const f = requestAnimationFrame(show); return () => cancelAnimationFrame(f) }, [])
  return (
    <ul className="asks" ref={ul}>{list.map(({ at, e, from }) => {
      const on = open === at
      return (
        <li key={at} data-at={at} data-open={on || undefined}>
          <h3><button type="button" aria-expanded={on} aria-controls={on ? `${id}${e.id}` : undefined} onClick={x => { was.current = { el: x.currentTarget, top: x.currentTarget.getBoundingClientRect().top }; onOpen(on ? null : at) }}><span>{e.q}{from && <small>{from}</small>}</span></button></h3>
          {on && <div className="answer" id={`${id}${e.id}`}><Answer e={e} spot={spot(at)} fresh={fresh} /></div>}
        </li>
      )
    })}</ul>
  )
}

function Trial({ been, spot }: { been: string[]; spot: Spot }) {
  const chapters = count(CHAPTERS.length, ['короткий розділ', 'короткі розділи', 'коротких розділів'], ['short chapter', 'short chapters'])
  return (
    <section className="trial"><h3>{t('Пробне плавання', 'Sea trial')}</h3>
      <p className="hint">{t(`${chapters}, де все робиш руками. Навчальна вода твоїх справ не торкається.`, `${chapters} where you do everything by hand. Training water never touches your tasks.`)}</p>
      <ol className="topics">{CHAPTERS.map((c, i) => (
        <li key={c.id} data-been={been.includes(c.id) || undefined}>
          <div><h4>{c.name()}</h4><p>{c.about()}</p></div>
          <button type="button" className="x" aria-label={t(`Спробувати: ${c.name()}`, `Try it: ${c.name()}`)} onClick={() => { app.set({ over: { k: 'help', ...spot } }); app.learn(i) }}>{t('Спробувати', 'Try it')}</button>
        </li>
      ))}</ol>
    </section>
  )
}

export function Guide() {
  const { ui, demo, view } = useApp(), start: Spot = ui.over?.k === 'help' ? ui.over : {}
  const [been] = useState(passed), [text, setText] = useState(start.find ?? ''), [at, setAt] = useState<string | null>(start.at ?? null)
  const top = useRef<HTMLDivElement>(null), came = useRef<string | null>(null), field = useRef<HTMLInputElement>(null)
  const all = sections(), hunt = text.trim() !== '', found = hunt ? find(text) : [], secId = hunt ? null : at?.split('/')[0] ?? null, sec = all.find(s => s.id === secId) ?? null
  const fresh = !demo && !Object.keys(view.world.cards).length && view.world.me.free === null
  const spot = (x: string): Spot => ({ at: x, ...(hunt && { find: text }) })
  const home = () => { came.current = sec?.id ?? null; setAt(null); setText('') }
  // Нова сторінка починається згори, а «назад» повертає до рядка, з якого пішли.
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return }
    const body = top.current?.closest('.paper-body')
    if (body) body.scrollTop = 0
    if (sec) top.current?.closest('dialog')?.querySelector<HTMLElement>('h2')?.focus()
    else if (came.current) top.current?.querySelector<HTMLElement>(`[data-sec=${came.current}]`)?.focus()
  }, [sec?.id])

  const toc = (list: Section[]) => <ul className="toc">{list.map(s => <li key={s.id}><button type="button" data-sec={s.id} onClick={() => { setText(''); setAt(s.id) }}><b>{s.name}</b><small>{s.about}</small></button></li>)}</ul>
  return (
    <Dialog
      title={sec ? sec.name : t('Як користуватись', 'How it works')} wide scroll className="guide" onClose={() => app.shutOver()} onEsc={sec || hunt ? home : undefined}
      foot={sec ? <Act main onClick={home}>{t('Усі розділи', 'All topics')}</Act> : <Act main onClick={() => { app.set({ over: { k: 'help' } }); app.learn(null) }}>{been.length ? t('Пройти все плавання знову', 'Take the whole trial again') : t('Пробне плавання, три хвилини', 'Sea trial, three minutes')}</Act>}
    >
      <div ref={top}>
        {sec ? <>
          <Asks key={sec.id} list={sec.list.map(e => ({ at: `${sec.id}/${e.id}`, e }))} open={at} onOpen={x => setAt(x ?? sec.id)} spot={spot} fresh={fresh} />
          {sec.id === 'start' && <Trial been={been} spot={{ at: 'start' }} />}
        </> : <>
          <form role="search" className="seek" onSubmit={e => { e.preventDefault(); if (found[0]) { setAt(found[0].at); field.current?.blur() } }}>
            <input ref={field} type="text" enterKeyHint="search" autoComplete="off" value={text} onChange={e => { setText(e.target.value); setAt(null) }} placeholder={t('Що хочеш зробити?', 'What do you want to do?')} aria-label={t('Шукати в довіднику', 'Search the handbook')} />
            {hunt && <button type="button" className="x" onClick={() => { setText(''); setAt(null); field.current?.focus() }}>{t('Стерти', 'Clear')}</button>}
          </form>
          <p className="sr" role="status">{hunt ? (found.length ? t(`Знайдено відповідей: ${found.length}`, `Answers found: ${found.length}`) : t('Нічого не знайдено', 'Nothing found')) : ''}</p>
          {found.length > 0 && <Asks list={found.map(({ at, e }) => ({ at, e, from: all.find(s => s.id === at.split('/')[0])!.name }))} open={at} onOpen={setAt} spot={spot} fresh={fresh} />}
          {hunt && !found.length && <p className="lead">{t('Такого тут немає. Спробуй інше слово або вибери розділ.', 'Nothing like that here. Try another word or pick a topic.')}</p>}
          {!found.length && toc(all)}
        </>}
      </div>
    </Dialog>
  )
}
