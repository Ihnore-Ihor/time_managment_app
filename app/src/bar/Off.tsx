/** «Не за планом»: вилізли нові кроки, не вистачило часу або те й інше. Один екран на всі три випадки й дві відповіді. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { isOpen, leftOf, nextStep, offPlan, paceState, placementId, restDay, restGuess, restTo, spentOn, STEP, stepsMin, timedToday, type Card, type NewStep } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { after, count, dur, onDay, toDay } from '../text.ts'
import { Act } from '../ui/bits.tsx'
import { anim } from '../ui/motion.ts'
import { Strip } from '../ui/Pace.tsx'
import { sound } from '../ui/sound.ts'
import { t } from '@app/lang'

const shut = () => app.bar(null)

/** «Купити прокладку 20 хв»: час наприкінці рядка стає часом кроку. */
export function parseMin(line: string): { title: string; min: number | null } {
  const m = line.match(/^(.*?)[\s,]+(?:(\d+)\s*(?:год[а-яіїє.]*|h(?:ours?|rs?)?\.?))?\s*(?:(\d+)\s*(?:хв[а-яіїє.]*|min(?:ute)?s?\.?))?\s*$/i)
  const min = m ? Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  return m && min > 0 && m[1]!.trim() ? { title: m[1]!.trim(), min } : { title: line.trim(), min: null }
}

/** Що більше лишилось, то рідший крок: точніше на око однаково не буває. */
const SCALE = [5, 10, 15, 20, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720, 960, 1200, 1500, 1800, 2400, 3000, 3600, 4800, 6000]

/** Час одним числом. Програма вже поставила своє: чіпати його треба, лише коли воно не схоже на правду. */
export function Amount({ label, name, value, onPick }: { label: string; name: string; value: number; onPick: (m: number) => void }) {
  const ref = useRef<HTMLElement>(null), was = useRef(value), less = [...SCALE].reverse().find(m => m < value), more = SCALE.find(m => m > value)
  useEffect(() => {
    if (was.current === value) return
    const up = value > was.current ? 6 : -6
    was.current = value
    void anim(ref.current, [{ transform: `translateY(${up}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 160 })
  }, [value])
  const to = (m: number | undefined) => () => { if (m) { sound.play('pick'); onPick(m) } }
  return <div className="amount" role="group" aria-label={name}>
    <span>{label}</span>
    <button type="button" aria-label={t('Менше', 'Less')} disabled={!less} onClick={to(less)}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 12.500 20 11.500" /></svg></button>
    <output><b ref={ref}>{dur(value)}</b></output>
    <button type="button" aria-label={t('Більше', 'More time')} disabled={!more} onClick={to(more)}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 12.500 20 11.500M11.500 4 12.500 20" /></svg></button>
  </div>
}

/** today: справа на сьогоднішньому аркуші, тож є що вирішити про решту. Без цього лише записуємо, скільки ще. */
export function OffBar({ card, today }: { card: Card; today: boolean }) {
  const { view } = useApp(), [rest, setRest] = useState(() => restGuess(view, card)), [steps, setSteps] = useState<NewStep[]>([]), [line, setLine] = useState('')
  const [old] = useState(() => card.checks.filter(c => !c.done).map(c => c.id)), list = useRef<HTMLUListElement>(null), input = useRef<HTMLInputElement>(null)
  // Рядок, який ще не додали, теж рахується: загубити щойно написане не можна.
  const typed = line.trim() ? [parseMin(line)] : [], say = { steps: [...steps, ...typed], rest: rest + stepsMin(typed) }
  const [go, later] = useMemo(() => (today ? [offPlan(view, card.id, say, 'go', () => 'x'), offPlan(view, card.id, say, 'later', () => 'x')] : [null, null]), [view, card.id, today, say.rest, say.steps.length]) // eslint-disable-line
  const add = () => {
    if (!typed.length) return
    sound.play('count', { step: steps.length })
    setSteps([...steps, ...typed]); setRest(say.rest); setLine(''); input.current?.focus({ preventScroll: true })
  }
  const drop = (i: number) => { sound.play('pick'); setRest(Math.max(5, rest - (steps[i]!.min ?? STEP))); setSteps(steps.filter((_, k) => k !== i)) }
  useEffect(() => {
    const last = list.current?.lastElementChild
    if (!steps.length || !last) return
    last.scrollIntoView({ block: 'nearest' })
    void anim(last, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 180 })
  }, [steps.length])
  const timed = timedToday(view, card.id), did = later?.did ?? 0, open = isOpen(card)
  const tight = !!go && (go.bite !== null || go.overMin > 0), wait = tight && !!later?.rest
  return <form className="bar-col off" onSubmit={e => { e.preventDefault(); add() }}>
    <p className="bar-t">{t(`${card.title}: що ще лишилось?`, `${card.title}: what's left?`)}</p>
    {today && <p className="bar-s">{timed ? did > 0 ? t(`Сьогодні зроблено ${dur(did)}.`, `${dur(did)} done today.`) : t('Щойно почато.', 'Just started.') : did > 0 ? t(`Таймера не було, тож рахую, що сьогодні зроблено десь ${dur(did)}.`, `The timer wasn't on, so I count about ${dur(did)} done today.`) : t('Сьогодні за неї ще не бралися.', `Not started today.`)}</p>}
    {old.length + steps.length > 0 && <ul className="checks left-steps" ref={list}>
      {old.flatMap(id => card.checks.find(c => c.id === id) ?? []).map(c => <li key={c.id}><label><input type="checkbox" checked={c.done} onChange={e => app.edit(card.id, { checks: card.checks.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)) })} /><span>{c.title}</span></label></li>)}
      {steps.map((s, i) => <li key={`new${i}`} className="new"><span>{s.title}</span><small>+{dur(s.min ?? STEP)}</small><button type="button" className="x" aria-label={t(`Прибрати «${s.title}»`, `Remove “${s.title}”`)} onClick={() => drop(i)}>{t('Прибрати', 'Remove')}</button></li>)}
    </ul>}
    <div className="new-step">
      <input ref={input} type="text" value={line} onChange={e => setLine(e.target.value)} placeholder={steps.length ? t('Ще один крок', 'One more step') : t('Вилізло щось нове? Допиши крок', 'Something new came up? Add a step')} aria-label={t('Новий крок', 'New step')} enterKeyHint="done" />
      {typed.length > 0 && <button type="submit" className="x">{t('Додати', 'Add')}</button>}
    </div>
    {!open && <Amount label={t('Ще десь', 'Still about')} name={t('Скільки ще забере', 'How much more it will take')} value={say.rest} onPick={m => setRest(Math.max(5, m - stepsMin(typed)))} />}
    {go && later ? <div className="acts">
      <Act main={!wait} note={go.bite ? t(`сьогодні влізе ще ${dur(go.bite)}`, `${dur(go.bite)} more fits today`) : go.overMin > 0 ? t(`понад метр на ${dur(go.overMin)}`, `${dur(go.overMin)} past the ruler`) : t('сьогодні ще влізе', 'it still fits today')} onClick={() => app.offPlan(card.id, say, 'go')}>{timed ? t('Роблю далі', 'Keep going') : t('Роблю зараз', 'Do it now')}</Act>
      <Act main={wait} note={!later.rest ? card.due ? t('до строку вільного дня немає', 'no free day before the deadline') : t('почекає у воді', 'it waits in the water') : later.rest.whole ? t('там є місце', `there's room`) : card.pace ? t(`${dur(later.rest.min)}, далі як завжди`, `${dur(later.rest.min)}, then as usual`) : t(`шматок на ${dur(later.rest.min)}`, `a ${dur(later.rest.min)} piece`)} onClick={() => app.offPlan(card.id, say, 'later')}>{later.rest ? t(`Решту ${toDay(later.rest.day, view.day)}`, `The rest ${toDay(later.rest.day, view.day)}`) : t('Решту потім', 'The rest later')}</Act>
    </div> : <div className="acts"><Act main onClick={() => app.offPlan(card.id, say, 'note')}>{t('Записати', 'Save')}</Act></div>}
    <button type="button" className="txt" onClick={() => app.offBack()}>{t('Не зараз', 'Not now')}</button>
  </form>
}

/** Сьогоднішнє зроблено, справа триває. Видно, коли далі й з чого почати, без жодного «залишилось багато». */
export function PartBar({ card }: { card: Card }) {
  const { view } = useApp(), worked = spentOn(view, card.id, view.day), s = paceState(view, card), next = s?.days.find(d => d.day > view.day && d.min > 0)
  const day = card.pace ? null : restDay(view, card.id), to = card.pace || day ? null : restTo(view, card.id), step = nextStep(card), more = card.checks.filter(c => !c.done).length - 1, left = dur(leftOf(view, card))
  const piece = day && view.world.placements[placementId(card.id, day)]!.portionMin
  return <>
    <p className="bar-t">{t(`${card.title}: на сьогодні все`, `${card.title}: done for today`)}</p>
    <p className="bar-s">{[worked >= 1 ? t(`Сьогодні ${dur(worked)}`, `${dur(worked)} today`) : '', next ? t(`далі ${onDay(next.day, view.day)}, ${dur(next.min)}`, `next ${onDay(next.day, view.day)}, ${dur(next.min)}`) : card.pace ? '' : piece ? t(`${onDay(day!, view.day)} шматок на ${dur(piece)}, усього лишилось десь ${left}`, `a ${dur(piece)} piece ${onDay(day!, view.day)}, about ${left} left in all`) : day ? t(`решта ${onDay(day, view.day)}, десь ${left}`, `the rest ${onDay(day, view.day)}, about ${left}`) : t(`решта, десь ${left}, почекає`, `the rest, about ${left}, can wait`)].filter(Boolean).join(', ')}.</p>
    {step && <p className="bar-s"><b>{t('Почнеш із:', 'Start with:')}</b> {after(step)}{more > 0 && t(`, і ще ${count(more, ['крок', 'кроки', 'кроків'], ['step', 'steps'])}`, `, plus ${count(more, ['крок', 'кроки', 'кроків'], ['step', 'steps'])}`)}</p>}
    {s && <Strip state={s} />}
    <div className="acts">
      {to && <Act main note={to.rest.whole ? t('там є місце', `there's room`) : t(`шматок на ${dur(to.rest.min)}`, `a ${dur(to.rest.min)} piece`)} onClick={() => app.putRest(card.id)}>{t(`Решту ${toDay(to.rest.day, view.day)}`, `The rest ${toDay(to.rest.day, view.day)}`)}</Act>}
      <Act onClick={shut}>{t('Гаразд', 'OK')}</Act>
      {day ? <Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'day' })}>{t('Інший день', 'Another day')}</Act>
        : <>{!isOpen(card) && <Act onClick={() => app.bar({ k: 'left', id: card.id, today: false })}>{t('Скільки ще?', 'How much left?')}</Act>}{!to && <Act onClick={() => app.finishCard(card.id)}>{t('Уже все', `It's all done`)}</Act>}</>}
    </div>
  </>
}
