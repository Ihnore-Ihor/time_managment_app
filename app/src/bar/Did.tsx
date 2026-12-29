/**
 * «Уже зроблено» про справу, якої на аркуші немає: з води, з іншого дня або ще не записану. Одне запитання на все:
 * усе чи частину, і скільки пішло. Дозволу тут не питаємо, бо межа дня стосується планів, а не того, що вже сталося.
 */
import { useEffect, useRef, useState } from 'react'
import { capacityOf, clockOf, didGuess, isOpen, leftOf, loadOf, restDay, spentOn, type Card, type DidSay, type Min, type View } from '@app/rules'
import { app, useApp } from '../data/app.ts'
import { dayName, dur, onDay } from '../text.ts'
import { Act, Choice } from '../ui/bits.tsx'
import { anim } from '../ui/motion.ts'
import { Amount } from './Off.tsx'
import { t } from '@app/lang'

/** view: світ, у якому справа вже є, хоч записати її ще не встигли. start: скільки пішло, якщо це вже сказано. */
export function DidForm({ card, view, start = null, part = false, onSave }: { card: Card; view: View; start?: Min | null; part?: boolean; onSave: (say: DidSay) => void }) {
  const [whole, setWhole] = useState(!part), [min, setMin] = useState(start), [rest, setRest] = useState<Min | null>(null), row = useRef<HTMLDivElement>(null), was = useRef(whole)
  const g = didGuess(view, card), left = leftOf(view, card), spent = Math.round(view.spent.get(card.id) ?? 0), open = isOpen(card)
  // Поки одного з чисел не чіпали, воно йде за другим: разом вони дають те, що ще лишалось.
  const took = min ?? (whole ? g.all : rest !== null && rest < left ? Math.max(5, left - rest) : g.part)
  const more = rest ?? (min === null ? g.rest : min < left ? Math.max(5, left - min) : 15)
  useEffect(() => {
    if (was.current && !whole) void anim(row.current, [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 180 })
    was.current = whole
  }, [whole])
  const late = clockOf(view.now.at, view.now.zone).day !== view.day, day = restDay(view, card.id)
  const full = loadOf(view).loadMin - (view.world.placements[`${card.id}@${view.day}`]?.offAt === null ? spentOn(view, card.id, view.day) : 0) + took > capacityOf(view).min + 5
  const line = [
    spent >= 1 ? t(`Уже записано ${dur(spent)}.`, `${dur(spent)} already saved.`) : '',
    late ? t(`Сьогодні ще ${dayName(view.day)}, туди й запишу.`, `It's still ${dayName(view.day)} here, so it goes there.`) : '',
    full ? t('Повний аркуш зробленому не завада.', `A full sheet doesn't stop finished work.`) : '',
  ].filter(Boolean).join(' ')
  return <>
    {line && <p className="bar-s">{line}</p>}
    <Choice label={t('Скільки зроблено', 'How much is done')} hideLabel value={whole ? 'all' : 'part'} options={[['all', t('Усе', 'All of it')], ['part', t('Частину', 'Part of it')]]} onPick={v => setWhole(v === 'all')} />
    <div className="amounts">
      <Amount label={spent >= 1 ? t('Пішло ще', 'Took another') : t('Пішло', 'Took')} name={t('Скільки часу пішло', 'How long it took')} value={took} onPick={setMin} />
      {!whole && !open && <div ref={row}><Amount label={t('Лишилось', 'Left')} name={t('Скільки лишилось', 'How much is left')} value={more} onPick={setRest} /></div>}
    </div>
    <div className="acts"><Act main first note={whole ? undefined : day ? t(`решта стоїть ${onDay(day, view.day)}`, `the rest is set ${onDay(day, view.day)}`) : t('решта почекає у воді', 'the rest waits in the water')} onClick={() => onSave({ min: took, rest: whole ? null : more, same: whole && min === null })}>{t('Записати', 'Save')}</Act></div>
  </>
}

export function DidBar({ card, part }: { card: Card; part?: boolean }) {
  const { view } = useApp()
  return <div className="bar-col off">
    <p className="bar-t">{t(`${card.title}: що вже зроблено?`, `${card.title}: what's done already?`)}</p>
    <DidForm card={card} view={view} part={part} onSave={say => app.did(card.id, say)} />
    <button type="button" className="txt" onClick={() => app.bar(null)}>{t('Не зараз', 'Not now')}</button>
  </div>
}
