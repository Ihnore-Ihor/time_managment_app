import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  addDays, anchorOf, canSetOutside, canSetToday, capacityOf, canWaitOn, chained, clockOf, dayBroke, dayRec, dayState, daysBetween, estimated, eventDay, forecastOf, freeOn, freeToday, guessOf, isAuto, isGuess, isLive, payDayOf, isLong, isOpen, kindOf, leftOf, loadOf, metToday, monthSpan, morningItems, noticePrefs, opened, outsideOf, paceState, placementId, pressing, proposeDay, returnsOf, rhythm, seasonOf, seasonSpan, sizeOn, spentOn, tomorrowBell, unsaidFree, usualFree, waits, weekHours, weekday,
  type Ask, type Card, type Day, type Id, type Option, type Pick, type Rest, type Span,
} from '@app/rules'
import { app, isToday, placeOf, shownDay, useApp, type Bar as BarState } from '../data/app.ts'
import { about, after, askWords, atTime, cap, capReason, count, date, dueWord, dur, eventWhen, guess, lower, master, nextDays, onDay, paceWords, plainDay, repeatWords, shortDay, spanWords, tillDay, toDay, whenWords, where, whichDay, whyOf } from '../text.ts'
import { ActionBar } from '@app/cards'
import { Act, cx, Master } from '../ui/bits.tsx'
import { SPRING, anim, calm } from '../ui/motion.ts'
import { LinkLine, linkRows, Links, OpenedList, Tie } from './Links.tsx'
import { PaceEdit, Strip } from '../ui/Pace.tsx'
import { HourPick } from '../ui/Hours.tsx'
import { Sizes, sizeOf } from '../ui/Sizes.tsx'
import { sound } from '../ui/sound.ts'
import { t } from '@app/lang'
import { itemLine, noticeText } from '@app/lang/notice'

const LIVES: Partial<Record<BarState['k'], number>> = { measure: 9000, note: 9000, part: 9000 }

/** Смужка дій: одне речення й кілька рівних кнопок, до великого пальця. Нічого не блокує. */
export function Bar({ inert }: { inert: boolean }) {
  const { ui } = useApp(), bar = inert ? null : ui.bar
  const key = bar ? `${bar.k}:${'id' in bar ? bar.id : ''}:${bar.k === 'over' && bar.open}${bar.k === 'tie' ? bar.side : ''}` : ''

  useEffect(() => {
    if (!ui.bar || ui.lesson) return // у навчанні ніхто не квапить
    const ms = ui.bar.k === 'done' ? (ui.bar.asked && !opened(app.view, ui.bar.id).now.length ? 6000 : 14000) : ui.bar.k === 'over' && !ui.bar.open ? 9000 : LIVES[ui.bar.k]
    if (!ms) return
    let left = ms
    const mine = ui.bar, el = document.querySelector('.tc-bar')!
    // Підказка зникає сама, але не з-під руки чи фокуса.
    const tick = setInterval(() => {
      if (el.matches(':hover') || el.contains(document.activeElement)) return
      left -= 500
      if (left <= 0 && app.ui.bar === mine) app.bar(null)
    }, 500)
    return () => clearInterval(tick)
  }, [ui.bar, ui.lesson])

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
    case 'size': return card ? <Size key={card.id} card={card} stay={bar.then === 'stay'} /> : null
    case 'over': return card ? <Over bar={bar} card={card} /> : null
    case 'cut': return card ? <CutBar card={card} put={bar.place} /> : null
    case 'first': return card ? <First card={card} put={bar.place} /> : null
    case 'when': return card ? <When card={card} ask={bar.ask} /> : null
    case 'date': return card ? <DateBar card={card} what={bar.for} /> : null
    case 'vague': return card ? <Vague card={card} /> : null
    case 'span': return card ? <SpanBar card={card} from={bar.from} /> : null
    case 'after': return card ? <After card={card} /> : null
    case 'scout': return card ? <Scout card={card} /> : null
    case 'links': return card ? <Links card={card} /> : null
    case 'tie': return card ? <Tie key={card.id + bar.side} card={card} side={bar.side} /> : null
    case 'haze': return card ? <Haze card={card} ask={bar.ask} /> : null
    case 'done': return card ? <Done bar={bar} card={card} /> : null
    case 'pace': return card ? <PaceBar card={card} /> : null
    case 'left': return card ? <LeftBar card={card} today={bar.today} /> : null
    case 'part': return card ? <PartBar card={card} /> : null
    case 'suggest': return <Suggest />
    case 'why': return <Why />
    case 'days': return <Days />
    case 'say': return <Say bar={bar} />
    case 'risk': return <Risk ids={bar.cardIds} away={bar.away} />
    case 'shut': return card ? <>
      <T>{t('Метр на сьогодні скінчився', `Today's ruler has run out`)}</T><S>{t(`Відміряне вже зроблено. «${card.title}» дочекається.`, `The measured work is done. “${card.title}” can wait.`)}</S>
      <Acts col>{bar.options.map(o => <OptionAct key={o.kind} o={o} card={card} day={view.day} main={o.kind === 'later'} />)}<Act onClick={() => app.endDay()}>{t('Досить на сьогодні', 'Enough for today')}</Act></Acts>
    </> : null
    case 'borrow': return <>
      <T>{t('Який день віддати за сьогоднішній?', 'Which day will you trade for today?')}</T><S>{t('Сьогодні можна більше, натомість вибраний день стане вихідним.', 'You can do more today, and the day you pick becomes a day off.')}</S>
      <Acts>{bar.payDays.slice(0, 4).map(d => <Act key={d} onClick={() => app.borrowDay(d)} note={date(d)}>{whichDay(d, view.day)}</Act>)}<Act onClick={shut}>{t('Не позичати', `Don't borrow`)}</Act></Acts>
    </>
    case 'measure': {
      if (!card || !card.estimateMin) return null
      const f = forecastOf(view, card)
      return <>
        <Master>{bar.move ? master(bar.move, view.day) : f.unsure ? t(`Думалось ${guess(card)}. Я ще тебе не знаю, тож кладу із запасом: ${dur(f.min)}.`, `You guessed ${guess(card)}. I don't know you yet, so I'm leaving a margin: ${dur(f.min)}.`) : t(`Думалось ${guess(card)}. Зазвичай у тебе таке забирає від ${dur(f.low)} до ${dur(f.high)}, кладу ${dur(f.min)}.`, `You guessed ${guess(card)}. This kind of thing usually takes you ${dur(f.low)} to ${dur(f.high)}, so I'm laying down ${dur(f.min)}.`)}</Master>
        <Acts><Act onClick={shut}>{t('Гаразд', 'OK')}</Act><Act onClick={() => app.box(card.id)}>{t(`Рівно ${dur(card.estimateMin)} і стоп`, `Exactly ${dur(card.estimateMin)}, then stop`)}</Act></Acts>
      </>
    }
    case 'ask': return card ? <>
      <T>{t(`«${card.title}» повернулась утретє`, `“${card.title}” came back a third time`)}</T><S>{t('Щось її тримає. Подивитись, що саме, це пʼять секунд.', `Something's holding it. Finding out what takes five seconds.`)}</S>
      <Acts><Act main onClick={() => app.over({ k: 'stuck', id: card.id })}>{t('Подивитись', 'Take a look')}</Act><Act onClick={() => { app.notStuck(card.id); shut() }}>{t('Не зараз', 'Not now')}</Act></Acts>
    </> : null
    case 'notice': return card ? <Ring card={card} kind={bar.kind} /> : null
    case 'bell': return card ? <Bell card={card} /> : null
    case 'today': return <Today eve={bar.eve} />
    case 'note': return <><Master>{bar.title}</Master>{bar.text && <S>{bar.text}</S>}<Acts><Act onClick={shut}>{t('Гаразд', 'OK')}</Act></Acts></>
  }
}

/* ---------- вибрана справа ---------- */

function CardBar({ card }: { card: Card }) {
  const s = useApp(), { view, ui } = s, day = shownDay(s), today = isToday(s), [more, setMore] = useState(false)
  const at = placeOf(view, card), on = view.world.placements[placementId(card.id, day)]?.offAt === null
  const today0 = clockOf(view.now.at, view.now.zone).day
  const late = card.when?.id ? card.when.from ? spanWords(card.when.from, card.when.to!, view.day) : '' : whenWords(view.world, card, view.day), open = card.when && waits(card.when) ? anchorOf(view.world, card.when, view.day, card) : null, linked = linkRows(view, card).length > 0
  const facts = [card.at ? eventWhen(card.at, today0) : '', where(view.world, card), late, card.due ? lower(tillDay(card.due, view.day)) : '', card.repeat ? repeatWords(card.repeat) : '', card.pace ? card.pace.min || card.pace.days ? paceWords(card.pace) : t('потроху', 'little by little') : '', card.bell ? t(`нагадаю ${eventWhen(card.bell, today0)}`, `reminder ${eventWhen(card.bell, today0)}`) : ''].filter(Boolean).join(', ')
  if (at === 'done') return <>
    <T>{card.title}</T>
    <S>{[facts, card.estimateMin ? t(`думалось ${guess(card)}`, `guessed ${guess(card)}`) : '', card.actualMin ? t(`вийшло ${dur(card.actualMin)}`, `took ${dur(card.actualMin)}`) : ''].filter(Boolean).join(', ')}</S>
    <Acts><Act onClick={() => app.openAgain(card.id)}>{t('Ще не зроблено', 'Not done yet')}</Act><Act onClick={() => app.over({ k: 'card', id: card.id })}>{t('Докладніше', 'Details')}</Act></Acts>
  </>
  const f = forecastOf(view, card), back = returnsOf(view, card) >= view.limits.returnsToAsk, r = rhythm(view, card.id)
  const spent = view.spent.get(card.id) ?? 0, ps = card.pace && paceState(view, card), size = card.at ? null : sizeOn(view, card, day), part = today && app.isPart(card.id), met = part && metToday(view, card)
  // Почату справу міряємо тим, що лишилось: сказане на початку тут уже нічого не пояснює.
  const begun = spent >= 1 && !card.at && !card.timebox, going = [t(`зроблено ${dur(spent)}`, `${dur(spent)} done`), isOpen(card) ? '' : t(`ще приблизно ${dur(leftOf(view, card))}`, `about ${dur(leftOf(view, card))} to go`)].filter(Boolean).join(', ')
  // Велика справа зі строком не завтра: тут «потроху» корисніше за «розпиляти».
  const slow = !card.pace && !card.at && !card.repeat && !card.timebox && !!card.due && card.due > addDays(day, 1) && leftOf(view, card) >= 120
  const usual = begun ? going : isOpen(card) ? '' : card.pace ? t(`усього десь ${dur(leftOf(view, card))}`, `about ${dur(leftOf(view, card))} in all`) : isLong(view.world, card.at) ? '' : card.at && card.estimateMin ? dur(f.min) : card.estimateMin ? t(`Зазвичай ${dur(f.min)}`, `Usually ${dur(f.min)}`) : t(`Ще не міряно, кладу ${dur(f.min)}`, `Not measured yet, assuming ${dur(f.min)}`)
  const away = !isLive(view.world, card, view.day), unknown = away && !!open && !open.day && !open.over && !open.gone && card.when!.what !== '' && !chained(view.world, card)
  if (card.state === 'released') return <><T>{card.title}</T><S>{t('Відпущена. Повернути можна будь-коли.', 'Let go. You can bring it back any time.')}</S><Acts><Act main onClick={() => app.restore(card.id)}>{t('Повернути у воду', 'Return to the water')}</Act></Acts></>
  const water = <Act onClick={() => app.toWater(card.id)}>{t('У воду', 'To the water')}</Act>, partly = <Act onClick={() => app.notWhole(card.id)}>{t('Не до кінця', 'Partly done')}</Act>
  const whole = <Act onClick={() => app.finishCard(card.id)}>{card.pace || part ? t('Уже все', `It's all done`) : t('Уже зроблено', 'Already done')}</Act>, little = <Act onClick={() => app.pace(card.id)}>{t('Потроху', 'Little by little')}</Act>
  return <>
    <T>{card.title}</T>
    <S>{[facts, card.timebox && !card.pace ? t(`рівно ${dur(f.min)} і стоп`, `exactly ${dur(f.min)}, then stop`) : usual, r ? card.repeat?.times ? t(`цього тижня ${r.done} з ${r.enough}`, `${r.done} of ${r.enough} this week`) : t(`за сім днів ${r.done} з ${r.enough}`, `${r.done} of ${r.enough} in seven days`) : ''].filter(Boolean).map((x, i) => (i ? lower(x) : cap(x))).join('. ').replace(/\. (?=[a-zа-яіїєґ])/g, ', ')}.</S>
    {card.firstStep && <S><b>{t('Перший крок:', 'First step:')}</b> {after(card.firstStep)}</S>}
    <LinkLine card={card} />
    {ps && ps.shortMin > 0 && card.pace!.min && <button type="button" className="throat" onClick={() => app.pace(card.id)}>{t(`До строку не вистачить ${dur(ps.shortMin)}. Поділити інакше?`, `${dur(ps.shortMin)} short by the deadline. Split it differently?`)}</button>}
    {back && !card.pace && <button type="button" className="throat" onClick={() => app.over({ k: 'stuck', id: card.id })}>{t('Поверталась тричі. Чому?', 'Came back three times. Why?')}</button>}
    <Acts>
      {on && today ? <>
        <Act main onClick={() => app.startCard(card.id)}>{met ? t('Ще трохи', 'A bit more') : t('Почати', 'Start')}</Act>
        {met ? <><Act onClick={() => app.bar({ k: 'left', id: card.id, today: false })}>{t('Скільки ще?', 'How much left?')}</Act>{whole}</>
          : part ? <><Act onClick={() => app.enough(card.id)}>{t('Решту потім', 'The rest later')}</Act>{water}</>
            : <><Act onClick={() => app.finishCard(card.id)}>{t('Зроблено', 'Done')}</Act>{begun ? partly : water}</>}
      </> : on ? <><Act onClick={() => app.toWater(card.id)}>{t('У воду', 'To the water')}</Act><Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'day' })}>{t('Інший день', 'Another day')}</Act></>
        : <><Act main note={size !== null && dur(size)} onClick={() => app.putOn(card.id)}>{away ? t('Узяти зараз', 'Take it now') : cap(toDay(day, view.day))}</Act>{unknown ? <Act onClick={() => app.bar({ k: 'date', id: card.id, for: 'tell' })}>{t('Уже відомо коли', 'Date is known')}</Act> : slow ? little : card.pace ? <Act onClick={() => app.pace(card.id)}>{t('Скільки на день', 'How much a day')}</Act> : <Act onClick={() => app.bar({ k: 'cut', id: card.id, place: true })}>{t('Розпиляти', 'Cut up')}</Act>}<Act onClick={() => app.letGo(card.id)}>{t('Відпустити', 'Let go')}</Act></>}
      {!more && <Act onClick={() => setMore(true)}>{t('Ще', 'More')}</Act>}
    </Acts>
    {more && <Acts>
      <Act onClick={() => app.over({ k: 'card', id: card.id })}>{t('Докладніше', 'Details')}</Act>
      {!begun && !card.pace && !isLong(view.world, card.at) && <Act onClick={() => app.bar({ k: 'size', id: card.id, then: 'stay', at: null, day })}>{t('Скільки забере', 'How long')}</Act>}
      {on && today && (part && !met ? whole : !part && !begun && !card.at ? partly : null)}
      {on && today && !part && begun && water}
      {begun && !met && <Act onClick={() => app.bar({ k: 'left', id: card.id, today: false })}>{t('Скільки ще?', 'How much left?')}</Act>}
      {card.pace && on ? <Act onClick={() => app.pace(card.id)}>{t('Скільки на день', 'How much a day')}</Act> : !card.at && !card.repeat && !card.pace && (on || !slow) && (card.estimateMin === null || leftOf(view, card) >= 60) && little}
      {(on || unknown || slow || card.pace) && <Act onClick={() => app.bar({ k: 'cut', id: card.id, place: false })}>{t('Розпиляти', 'Cut up')}</Act>}
      {(!on || today) && <Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'day' })}>{t('На інший день', 'For another day')}</Act>}
      {!card.at && !card.repeat && !card.pace && <Act onClick={() => app.bar({ k: 'vague', id: card.id })}>{t('Дня ще не знаю', `Don't know the day`)}</Act>}
      {!linked && <Act onClick={() => app.bar({ k: 'links', id: card.id })}>{t('Звʼязати', 'Link')}</Act>}
      <Act onClick={() => app.bar({ k: 'bell', id: card.id })}>{t('Нагадати', 'Remind me')}</Act>
      <Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'wait' })}>{t('Чекаю', 'Waiting')}</Act>
      {!on && <Act onClick={() => app.startCard(card.id)}>{t('Почати зараз', 'Start now')}</Act>}
      {!(on && today) && whole}
      {on && ui.mode && <><Act onClick={() => app.nudge(card.id, -1)}>{t('Вище', 'Up')}</Act><Act onClick={() => app.nudge(card.id, 1)}>{t('Нижче', 'Down')}</Act></>}
      {on && <Act onClick={() => app.letGo(card.id)}>{t('Відпустити', 'Let go')}</Act>}
    </Acts>}
  </>
}

/* ---------- не на один день ---------- */

/** Скільки на день і як воно розійдеться. Уже діє, доки людина пробує: «Гаразд» лише закриває. */
function PaceBar({ card }: { card: Card }) {
  const { view } = useApp(), on = view.world.placements[placementId(card.id, view.day)]?.offAt === null, size = on || metToday(view, card) ? 0 : paceState(view, card)?.days.find(d => d.day === view.day)?.min ?? 0
  if (!card.pace) return null
  const blind = !!card.due && !card.estimateMin && !card.left
  return <>
    <T>{t(`«${card.title}» потроху`, `“${card.title}”, little by little`)}</T>
    <PaceEdit card={card} />
    <Acts>
      {size > 0 && <Act main onClick={() => app.putOn(card.id, { day: view.day })}>{t(`На сьогодні ${dur(size)}`, `${dur(size)} for today`)}</Act>}
      <Act main={size <= 0} onClick={shut}>{t('Гаразд', 'OK')}</Act>
      {blind && <Act onClick={() => app.bar({ k: 'size', id: card.id, then: 'pace', at: null, day: view.day })}>{t('Знаю, скільки всього', 'I know the total')}</Act>}
      <Act onClick={() => { app.setPace(card.id, null); app.bar({ k: 'card', id: card.id }) }}>{t('Знову цілою', 'Make it whole')}</Act>
    </Acts>
  </>
}

/** «Скільки ще?» Відповідь на око: рахувати відсотки людині нема чого. */
function LeftBar({ card, today }: { card: Card; today: boolean }) {
  const { view } = useApp(), spent = view.spent.get(card.id) ?? 0, say = (x: Rest | number) => () => app.tellLeft(card.id, x, today)
  return <>
    <T>{t(`Скільки ще забере «${card.title}»?`, `How much more will “${card.title}” take?`)}</T>
    {spent >= 1 && <S>{t(`Уже зроблено ${dur(spent)}.`, `${dur(spent)} done so far.`)}</S>}
    <Acts><Act onClick={say('almost')}>{t('Майже готово', 'Almost done')}</Act><Act onClick={say('half')}>{t('Десь половина', 'About half')}</Act><Act onClick={say('begun')}>{t('Лише почато', 'Just begun')}</Act></Acts>
    <S>{t('Або ще стільки:', 'Or this much more:')}</S>
    <Sizes unknown={false} rough={false} onPick={m => typeof m === 'number' && say(m)()} />
    <Acts><Act onClick={() => (today ? app.enough(card.id, false) : shut())}>{t('Не знаю', 'Not sure')}</Act><Act onClick={() => app.finishCard(card.id)}>{t('Уже все', `It's all done`)}</Act></Acts>
  </>
}

/** Сьогоднішнє зроблено, справа триває. Скільки ще й коли, без жодного «залишилось багато». */
function PartBar({ card }: { card: Card }) {
  const { view } = useApp(), worked = spentOn(view, card.id, view.day), s = paceState(view, card), next = s?.days.find(d => d.day > view.day && d.min > 0)
  return <>
    <T>{t(`${card.title}: на сьогодні все`, `${card.title}: done for today`)}</T>
    <S>{[t(`Сьогодні ${dur(worked)}`, `${dur(worked)} today`), next ? t(`далі ${onDay(next.day, view.day)}, ${dur(next.min)}`, `next ${onDay(next.day, view.day)}, ${dur(next.min)}`) : card.pace ? '' : t(`решта, десь ${dur(leftOf(view, card))}, почекає`, `the rest, about ${dur(leftOf(view, card))}, can wait`)].filter(Boolean).join(', ')}.</S>
    {s && <Strip state={s} />}
    <Acts><Act onClick={shut}>{t('Гаразд', 'OK')}</Act>{!isOpen(card) && <Act onClick={() => app.bar({ k: 'left', id: card.id, today: false })}>{t('Скільки ще?', 'How much left?')}</Act>}<Act onClick={() => app.finishCard(card.id)}>{t('Уже все', `It's all done`)}</Act></Acts>
  </>
}

/** «1 год» для того, що й так іде частками, «шматок на 1 год» для великої справи, яку взяли не цілою. */
export const pieceOf = (card: Card, p: Pick): string => (p.portionMin === null || card.pace ? dur(p.portionMin ?? p.costMin) : t(`шматок на ${dur(p.portionMin)}`, `a ${dur(p.portionMin)} piece`))

/* ---------- нагадування ---------- */

/** Прийшла година. Усі відповіді рівні, жодна не докоряє. */
function Ring({ card, kind }: { card: Card; kind: 'event' | 'bell' }) {
  const { view } = useApp(), text = noticeText(view, { kind, cardId: card.id, items: [], signal: null }), next = (tomorrowBell(view, card.id)[0]?.set as Partial<Card> | undefined)?.bell, a = (how: Parameters<typeof app.answerBell>[1]) => () => app.answerBell(card.id, how)
  return <>
    <T>{text.title}</T><S>{text.body}.</S>
    <Acts>
      {kind === 'bell' && card.at && !card.bell ? <><Act main onClick={a('ok')}>{t('Зрозуміло', 'Got it')}</Act><Act onClick={a(60)}>{t('За годину', 'In an hour')}</Act>{next && <Act onClick={a('tomorrow')}>{cap(onDay(next.day, clockOf(view.now.at, view.now.zone).day))}</Act>}</>
        : kind === 'event' ? <><Act main onClick={a('ok')}>{t('Зрозуміло', 'Got it')}</Act><Act onClick={a('start')}>{t('Почати', 'Start')}</Act><Act onClick={a(10)}>{t('Ще раз за 10 хв', 'Again in 10 min')}</Act></>
        : <><Act main onClick={a('start')}>{t('Почати', 'Start')}</Act><Act onClick={a(10)}>{t('За 10 хв', 'In 10 min')}</Act><Act onClick={a(60)}>{t('За годину', 'In an hour')}</Act>{next && <Act onClick={a('tomorrow')}>{cap(onDay(next.day, clockOf(view.now.at, view.now.zone).day))}</Act>}<Act onClick={a('ok')}>{t('Зрозуміло', 'Got it')}</Act></>}
    </Acts>
  </>
}
/** Коли нагадати про справу, якщо година не має значення сама. */
function Bell({ card }: { card: Card }) {
  const { view } = useApp(), now = clockOf(view.now.at, view.now.zone), p = noticePrefs(view.world), eve = Math.min(18 * 60, p.quietFrom - 60)
  const next = (tomorrowBell(view, card.id)[0]?.set as Partial<Card> | undefined)?.bell // у пʼятницю це вже понеділок
  return <>
    <T>{t(`Коли нагадати про «${card.title}»?`, `When should I remind you about “${card.title}”?`)}</T>
    <Acts>
      <Act onClick={() => app.answerBell(card.id, 60)}>{t('За годину', 'In an hour')}</Act>
      {now.min < eve - 60 && <Act onClick={() => { app.bellAt(card.id, { day: now.day, min: eve }); shut() }} note={atTime(eve)}>{t('Увечері', 'This evening')}</Act>}
      {next && <Act onClick={() => app.answerBell(card.id, 'tomorrow')} note={atTime(next.min)}>{cap(onDay(next.day, now.day))}</Act>}
      <Act onClick={() => app.over({ k: 'card', id: card.id })}>{t('Інша година', 'Another time')}</Act>
      {card.bell && <Act onClick={() => { app.bellAt(card.id, null); shut() }}>{t('Не нагадувати', `Don't remind`)}</Act>}
      <Act onClick={shut}>{t('Не зараз', 'Not now')}</Act>
    </Acts>
  </>
}
/** Те, що було в ранковому сповіщенні, тепер із дотиком до кожної справи. */
function Today({ eve }: { eve?: true }) {
  const { view } = useApp(), items = morningItems(view).filter(i => !eve || i.why === 'eve' && !i.own)
  return <>
    <T>{t('На сьогодні', 'For today')}</T>
    <div className="sug">{items.map(i => <button key={i.key} type="button" onClick={() => (i.why === 'ask' ? app.askCard(i.cardId!) : i.cardId ? app.bar({ k: 'card', id: i.cardId }) : app.over({ k: 'goal', id: i.goalId }))}><span>{itemLine(view, i)}</span></button>)}</div>
    <Acts><Act onClick={shut}>{t('Зрозуміло', 'Got it')}</Act></Acts>
  </>
}

/* ---------- скільки забере ---------- */

function Size({ card, stay }: { card: Card; stay: boolean }) {
  const { view } = useApp()
  return <>
    <T>{t(`Скільки забере «${card.title}»?`, `How long will “${card.title}” take?`)}</T>
    <Sizes value={stay || card.estimateMin ? sizeOf(card) : undefined} blind={forecastOf(view, { ...card, ...estimated(null) }).min} onPick={x => app.measureCard(card.id, x)} />
  </>
}

/* ---------- не влазить ---------- */

function OptionAct({ o, card, day, main }: { o: Option; card: Card; day: Day; main?: boolean }) {
  const { view } = useApp(), go = () => app.choose(o), pay = payDayOf(view, day)
  switch (o.kind) {
    case 'swap': return <Act main={main} onClick={go} note={t(`звільнить ${dur(o.freesMin)}`, `frees ${dur(o.freesMin)}`)}>{t(`Зняти ${o.cardIds.map(id => `«${view.world.cards[id]?.title}»`).join(' і ')}`, `Take off ${o.cardIds.map(id => `“${view.world.cards[id]?.title}”`).join(' and ')}`)}</Act>
    case 'bite': return <Act main={main} onClick={go} note={t('решта лишиться у воді', 'the rest stays in the water')}>{t(`Шматок на ${dur(o.portionMin)}`, `A ${dur(o.portionMin)} piece`)}</Act>
    case 'pace': return <Act main={main} onClick={go} note={t(`решта на ${count(Math.max(1, o.days - 1), ['день', 'дні', 'днів'], ['day', 'days'])}`, `the rest over ${count(Math.max(1, o.days - 1), ['день', 'дні', 'днів'], ['day', 'days'])}`)}>{t(`Потроху, ${dur(o.portionMin)}`, `Little by little, ${dur(o.portionMin)}`)}</Act>
    case 'cut': return <Act main={main} onClick={go} note={t(`${onDay(day, view.day)} лише перша частина`, `only the first part ${onDay(day, view.day)}`)}>{t('Розпиляти', 'Cut up')}</Act>
    case 'more': return <Act main={main} onClick={go} note={t(`близько ${dur(o.freeMin)} на справи`, `about ${dur(o.freeMin)} for tasks`)}>{cap(t(`${onDay(day, view.day)} часу більше`, `there's more time ${onDay(day, view.day)}`))}</Act>
    case 'push': return <Act main={main} onClick={go} note={o.lessMin < 5 || !o.payDay ? undefined : t(`${onDay(o.payDay, view.day)} метр коротший на ${dur(o.lessMin)}`, `the ruler is ${dur(o.lessMin)} shorter ${onDay(o.payDay, view.day)}`)}>{t('Усе одно взяти', 'Take it anyway')}</Act>
    case 'later': return <Act main={main} onClick={go} note={o.portionMin ? t(`шматок на ${dur(o.portionMin)}`, `a ${dur(o.portionMin)} piece`) : card.due && daysBetween(o.day, card.due) >= 0 && daysBetween(o.day, card.due) < 7 ? dueWord(card.due, view.day) : t('там є місце', `there's room`)}>{cap(toDay(o.day, view.day))}</Act>
    case 'borrow': return <Act main={main} onClick={go} note={t('інший день стане вихідним', 'another day becomes a day off')}>{t('Позичити день', 'Borrow a day')}</Act>
    case 'fire': return <Act main={main} onClick={go} note={pay ? t(`${onDay(pay, view.day)} лише половина метра`, `only half a ruler ${onDay(pay, view.day)}`) : undefined}>{t('Горить, мушу зараз', `It's urgent, must do it now`)}</Act>
  }
}

function Over({ bar, card }: { bar: Extract<BarState, { k: 'over' }>; card: Card }) {
  const { view } = useApp(), st = dayState(view, bar.day), need = loadOf(view, bar.day, { card, portionMin: sizeOn(view, card, bar.day) }).loadMin - st.capacity.min
  // Найлегша відмова перша: перенести мусить бути простіше, ніж перебрати.
  const rank: Record<Option['kind'], number> = { later: 0, pace: 1, more: 1.5, swap: 2, bite: 3, cut: 4, push: 5, borrow: 6, fire: 7 }
  // Справа, більша за день, на жоден день цілою й не ляже: тоді «потроху» перше.
  if (leftOf(view, card) > st.capacity.min) rank.pace = -1
  const options = [...bar.options].sort((a, b) => rank[a.kind] - rank[b.kind])
  if (card.due && daysBetween(view.day, card.due) <= 1) options.sort((a, b) => Number(a.kind === 'later') - Number(b.kind === 'later'))
  const shown = bar.more ? options : options.slice(0, 3)
  const f = forecastOf(view, card), box = !card.timebox && card.estimateMin && card.estimateMin < f.min && st.loadMin + card.estimateMin <= st.capacity.min + 5 ? card.estimateMin : null
  const line = bar.why === 'rest' ? t(`Вихідний, до ${dur(st.capacity.min)} без питань`, `Day off, up to ${dur(st.capacity.min)} is fine`) : t(`Не влазить ${dur(Math.max(5, need))}`, `Doesn't fit, ${dur(Math.max(5, need))} over`)
  if (!bar.open) return <button type="button" className="line-out" onClick={() => app.bar({ ...bar, open: true })}><b>{line}</b><small>{t('Справа лишилась у воді. Що можна зробити?', 'The task stayed in the water. What can be done?')}</small></button>
  return <>
    <T warn>{line}</T>
    <S>{t('Те, що нижче риски, ще не план.', `Anything below the line isn't a plan yet.`)}</S>
    <Acts col>
      {box && <Act onClick={() => app.box(card.id)} note={t('відміряний час замість міри Майстра', `a set time instead of the Shipwright's measure`)}>{t(`Рівно ${dur(box)} і стоп`, `Exactly ${dur(box)}, then stop`)}</Act>}
      {shown.map((o, i) => <OptionAct key={o.kind} o={o} card={card} day={bar.day} main={i === 0 && (o.kind === 'later' || o.kind === 'pace')} />)}
      <Act onClick={shut} note={t('хай плаває', 'let it float')}>{t('Не брати', 'Leave it')}</Act>
      {!bar.more && options.length > 3 && <Act onClick={() => app.bar({ ...bar, more: true })}>{t('Ще варіанти', 'More options')}</Act>}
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
    <T>{t(`Розпиляти «${card.title}»`, `Cut up “${card.title}”`)}</T>
    <S>{t('Перша частина має бути такою, щоб почати вже сьогодні.', 'Make the first part small enough to start today.')}</S>
    <div className="cut-rows" ref={rows}>{parts.map((v, i) => <label key={i}><small>{i === 0 ? t('спершу', 'first') : t('потім', 'then')}</small>
      <input type="text" value={v} onChange={e => set(i, e.target.value)} placeholder={[t('Наприклад: зібрати матеріали 30 хв', 'Gather materials 30 min'), t('Зробити начорно', 'Make a rough draft'), t('Перевірити й віддати', 'Check and hand it in')][i] ?? ''} enterKeyHint={i < parts.length - 1 ? 'next' : 'done'}
        onKeyDown={e => { if (e.key === 'Enter' && v.trim() && !e.metaKey && !e.ctrlKey) { const next = rows.current?.querySelectorAll('input')[i + 1]; if (next && !next.value) { e.preventDefault(); next.focus() } } }} /></label>)}</div>
    <Acts><Act main type="submit" disabled={names.length < 1}>{names.length === 1 ? t('Записати крок', 'Save the step') : t('Розпиляти', 'Cut up')}</Act><Act onClick={shut}>{t('Лишити цілою', 'Keep it whole')}</Act></Acts>
  </form>
}
function parseMin(line: string): { title: string; min: number | null } {
  const m = line.match(/^(.*?)[\s,]+(?:(\d+)\s*(?:год[а-яіїє.]*|h(?:ours?|rs?)?\.?))?\s*(?:(\d+)\s*(?:хв[а-яіїє.]*|min(?:ute)?s?\.?))?\s*$/i)
  const min = m ? Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  return m && min > 0 && m[1]!.trim() ? { title: m[1]!.trim(), min } : { title: line.trim(), min: null }
}

function First({ card, put }: { card: Card; put: boolean }) {
  const [v, setV] = useState(card.firstStep), ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); if (v.trim()) app.edit(card.id, { firstStep: v.trim() }, t('Перший крок записано', 'First step saved')); if (put) app.putOn(card.id, { sure: true }); else shut() }}>
    <T>{t('Який перший рух?', `What's the first move?`)}</T><S>{t('Такий малий, щоб почати його за дві хвилини.', 'Small enough to start within two minutes.')}</S>
    <div className="cut-rows"><label><input ref={ref} type="text" value={v} onChange={e => setV(e.target.value)} placeholder={t('Наприклад: відкрити папку з даними', 'For example: open the data folder')} enterKeyHint="done" aria-label={t('Перший крок', 'First step')} /></label></div>
    <Acts><Act main type="submit">{put ? t('Записати й покласти', 'Save and plan it') : t('Записати', 'Save')}</Act><Act onClick={shut}>{t('Не зараз', 'Not now')}</Act></Acts>
  </form>
}

/* ---------- на який день, до якого чекати ---------- */

const WAITS = [15, 30, 60, 120]
function When({ card, ask }: { card: Card; ask: 'day' | 'wait' }) {
  // Прання крутиться, тісто сходить, хтось обіцяв передзвонити: справа йде без людини, а дня це не займає.
  const { view } = useApp(), days = nextDays(addDays(view.day, 1), 7), soon = ask === 'wait' && !card.at && view.world.placements[placementId(card.id, view.day)]?.offAt === null
  return <>
    <T>{ask === 'day' ? t(`На який день покласти «${card.title}»?`, `Which day should “${card.title}” go on?`) : soon ? t(`Коли покликати до «${card.title}»?`, `When should I call you back to “${card.title}”?`) : t(`Коли спитати про «${card.title}»?`, `When should I ask about “${card.title}”?`)}</T>
    {ask === 'wait' && <S>{soon ? t('Чекання часу в тебе не забирає: таймер стане, а я озвуся.', `Waiting doesn't use up your time: the timer stops, and I'll call.`) : t('До того дня вона не старітиме й не проситиметься.', `Until then it won't age or ask for attention.`)}</S>}
    {soon && <div className="sizes four">{WAITS.map(m => <button key={m} type="button" onClick={() => app.comeBack(card.id, m)}>{dur(m)}</button>)}</div>}
    <div className="days-row">{days.map(d => <DayChip key={d} day={d} onClick={() => (ask === 'day' ? app.putOn(card.id, { day: d, sure: true }) : app.wait(card.id, d))} />)}</div>
    <Acts>{ask === 'wait' ? <><Act onClick={() => app.wait(card.id, addDays(view.day, 14))}>{t('За два тижні', 'In two weeks')}</Act><Act onClick={() => app.waitOn(card.id, { what: '' })}>{t('Не знаю, коли', 'No idea when')}</Act></>
      : <><Act onClick={() => app.bar({ k: 'date', id: card.id, for: 'put' })}>{t('Інша дата', 'Another date')}</Act><Act onClick={() => app.bar({ k: 'vague', id: card.id })}>{t('Не знаю точно', 'Not sure')}</Act></>}<Act onClick={shut}>{t('Не зараз', 'Not now')}</Act></Acts>
  </>
}

/* ---------- дня ще немає ---------- */

/** Точна дата, далі за тиждень. Дня досить: година тут не потрібна. */
function DateBar({ card, what }: { card: Card; what: 'put' | 'tell' }) {
  const { view } = useApp(), first = what === 'put' ? addDays(view.day, 1) : view.day, [day, setDay] = useState('')
  const other = card.when ? anchorOf(view.world, card.when, view.day).title : ''
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); if (day < first) return; if (what === 'put') app.putOn(card.id, { day, sure: true }); else app.tellDay(card.id, day) }}>
    <T>{what === 'put' ? t(`На яке число покласти «${card.title}»?`, `Which date should “${card.title}” go on?`) : t(`${cap(other)}: коли?`, `${cap(other)}: when?`)}</T>
    {what === 'tell' && <S>{t('Вистачить дня. Годину можна додати потім.', 'The day is enough. You can add the time later.')}</S>}
    <div className="cut-rows"><label><input type="date" min={first} value={day} onChange={e => setDay(e.target.value)} aria-label={t('День', 'Day')} /></label></div>
    <Acts><Act main type="submit" disabled={day < first}>{t('Записати', 'Save')}</Act><Act onClick={() => (what === 'put' ? app.bar({ k: 'vague', id: card.id }) : shut())}>{what === 'put' ? t('Не знаю точно', 'Not sure') : t('Ще не знаю', `Don't know yet`)}</Act></Acts>
  </form>
}

/** Що саме невідомо. Кожна відповідь законна, жодна не вимагає вигадати дату. */
function Vague({ card }: { card: Card }) {
  const go = (k: 'after' | 'scout') => () => app.bar({ k, id: card.id })
  return <>
    <T>{t(`Коли «${card.title}»? Що вже знаєш?`, `When is “${card.title}”? What do you know so far?`)}</T>
    <Acts col>
      <Act onClick={() => app.bar({ k: 'span', id: card.id, from: null })} note={t('місяць чи пора року', 'a month or a season')}>{t('Приблизно', 'Roughly')}</Act>
      <Act onClick={go('after')} note={t('екзамен, відповідь, гроші', 'an exam, a reply, payday')}>{t('Після чогось', 'After something')}</Act>
      <Act onClick={() => app.soon(card.id)} note={t('питатиму зрідка', `I'll ask now and then`)}>{t('Не дай загубити', `Don't let me lose it`)}</Act>
      <Act onClick={() => app.someday(card.id)} note={t('питати не буду', `I won't ask`)}>{t('Колись', 'Someday')}</Act>
      <Act onClick={go('scout')} note={t('малий крок на 15 хв', 'a small 15 min step')}>{t('Спершу зʼясувати', 'Find out first')}</Act>
      <Act onClick={shut} note={t('хай буде, як є', 'leave it as it is')}>{t('Не зараз', 'Not now')}</Act>
    </Acts>
  </>
}

/** Девʼять найближчих проміжків, рівно три ряди. Те, що вже майже минуло, не пропонуємо. */
export function spansFrom(today: Day, from: Day | null): Span[] {
  const base = from && from > today ? from : today, month = (n: number) => monthSpan(base, n), left = (s: Span) => daysBetween(base, s.to)
  const mon = addDays(base, -weekday(base)), week = (n: number): Span => ({ from: addDays(mon, n * 7), to: addDays(mon, n * 7 + 6) })
  const near = [...(weekday(base) < 3 ? [week(0)] : []), week(1), ...(left(month(0)) > 9 ? [month(0)] : [])], months = Array.from({ length: 5 - near.length }, (_, i) => month(i + 1))
  const seasons = [1, 2, 3].map(n => seasonSpan(base, (seasonOf(base) + n) % 4)), y = Number(base.slice(0, 4)) + 1
  return [...near, ...months, ...seasons, { from: `${y}-01-01`, to: `${y}-12-31` }]
}
function SpanBar({ card, from }: { card: Card; from: Day | null }) {
  const { view } = useApp()
  return <>
    <T>{t(`Коли приблизно «${card.title}»?`, `Roughly when is “${card.title}”?`)}</T>
    <S>{t('Це не строк. До того часу вона спатиме, а я спитаю вчасно.', `It isn't a deadline. Until then it sleeps, and I'll ask in time.`)}</S>
    <div className="sizes spans">{spansFrom(view.day, from).map(s => <button key={s.from + s.to} type="button" onClick={() => app.around(card.id, s)}>{cap(spanWords(s.from, s.to, view.day))}</button>)}</div>
    <Acts><Act onClick={() => app.bar({ k: 'when', id: card.id, ask: 'day' })}>{t('Знаю день', 'I know the day')}</Act><Act onClick={shut}>{t('Не зараз', 'Not now')}</Act></Acts>
  </>
}

/** На що чекає: справа чи ціль зі списку або власні слова. */
function After({ card }: { card: Card }) {
  const { view } = useApp(), [v, setV] = useState(''), ref = useRef<HTMLInputElement>(null), q = v.trim().toLowerCase()
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  const day = (c: Card) => (c.at ? eventDay(view.world, c.at) : c.due)
  const all = [...Object.values(view.world.cards).filter(c => (q || day(c)) && !c.repeat && canWaitOn(view, card.id, c.id)).sort((a, b) => ((day(a) ?? '9') < (day(b) ?? '9') ? -1 : 1)).map(c => ({ id: c.id, title: c.title, day: day(c) })),
    ...Object.values(view.world.goals).filter(g => g.kind === 'goal' && canWaitOn(view, card.id, g.id)).map(g => ({ id: g.id, title: g.title, day: g.due }))]
  const list = all.filter(x => !q || x.title.toLowerCase().includes(q)).slice(0, 3), same = q && all.find(x => x.title.toLowerCase() === q)
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); if (v.trim()) app.waitOn(card.id, same ? { id: same.id } : { what: v.trim() }) }}>
    <T>{t(`Після чого «${card.title}»?`, `What does “${card.title}” come after?`)}</T>
    <div className="cut-rows"><label><input ref={ref} type="text" value={v} onChange={e => setV(e.target.value)} placeholder={t('Наприклад: останній екзамен', 'For example: the last exam')} enterKeyHint="done" aria-label={t('Після чого', 'After what')} /></label></div>
    {list.length > 0 && <div className="sug">{list.map(x => <button key={x.id} type="button" onClick={() => app.waitOn(card.id, { id: x.id })}><span>{x.title}</span>{x.day && <small>{onDay(x.day, view.day)}</small>}</button>)}</div>}
    <Acts><Act main type="submit" disabled={!q}>{t('Записати', 'Save')}</Act><Act onClick={() => app.waitOn(card.id, { what: '' })}>{t('Чекаю на відповідь', 'Waiting for a reply')}</Act><Act onClick={shut}>{t('Не зараз', 'Not now')}</Act></Acts>
  </form>
}

/** Замість вигаданої дати: коротка справа, з якої стане видно, коли. */
function Scout({ card }: { card: Card }) {
  const [v, setV] = useState(card.firstStep), ref = useRef<HTMLInputElement>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  return <form className="bar-col" onSubmit={e => { e.preventDefault(); if (v.trim()) app.scout(card.id, v) }}>
    <T>{t('Що зʼясувати спершу?', 'What to find out first?')}</T><S>{t(`Малий крок на 15 хвилин. Коли зробиш його, спитаю, як тепер із «${card.title}».`, `A small 15-minute step. Once it's done, I'll ask what to do with “${card.title}”.`)}</S>
    <div className="cut-rows"><label><input ref={ref} type="text" value={v} onChange={e => setV(e.target.value)} placeholder={t('Наприклад: спитати друзів, коли їм зручно', 'For example: ask friends which dates work')} enterKeyHint="done" aria-label={t('Перший крок', 'First step')} /></label></div>
    <Acts><Act main type="submit" disabled={!v.trim()}>{t('Записати крок', 'Save the step')}</Act><Act onClick={shut}>{t('Не зараз', 'Not now')}</Act></Acts>
  </form>
}

/** Одне запитання програми. Не більше чотирьох відповідей, і «ще не знаю» серед них завжди. */
function Haze({ card, ask }: { card: Card; ask: Ask }) {
  const { view } = useApp(), [title, text] = askWords(view.world, ask, view.day), id = card.id
  const pick = <Act main onClick={() => app.bar({ k: 'when', id, ask: 'day' })}>{t('Вибрати день', 'Pick a day')}</Act>, step = <Act onClick={() => app.bar({ k: 'scout', id })}>{t('Перший крок', 'First step')}</Act>
  const vague = <Act onClick={() => app.bar({ k: 'vague', id })}>{t('Не знаю точно', 'Not sure')}</Act>, float = <Act onClick={() => app.restore(id)}>{t('Хай плаває', 'Let it float')}</Act>
  const no = (word: string) => <Act onClick={() => app.notYet(id)}>{word}</Act>
  const acts = (): ReactNode => {
    switch (ask.why) {
      case 'clash': return <>{card.at || card.due ? <Act main onClick={() => app.over({ k: 'card', id })}>{t('Змінити дату', 'Change the date')}</Act> : pick}<Act onClick={() => app.bar({ k: 'vague', id })}>{t('Інший час', 'Another time')}</Act><Act onClick={() => app.leaveIt(id)}>{t('Лишити, як є', 'Leave as is')}</Act></>
      case 'gone': return <><Act main onClick={() => app.restore(id)}>{t('Більше не чекати', 'Stop waiting')}</Act><Act onClick={() => app.bar({ k: 'vague', id })}>{t('Інший час', 'Another time')}</Act><Act onClick={() => app.letGo(id)}>{t('Відпустити й цю', 'Let this go too')}</Act></>
      case 'match': return <><Act main onClick={() => app.linkTo(id, ask.otherId!)}>{t('Так, це воно', `Yes, that's it`)}</Act>{no(t('Ні, інше', 'No, something else'))}</>
      case 'known': return <><Act main onClick={() => app.bar({ k: 'span', id, from: ask.day })}>{t('Приблизно', 'Roughly')}</Act><Act onClick={() => app.bar({ k: 'date', id, for: 'put' })}>{t('Знаю день', 'I know the day')}</Act>{step}{no(t('Спитай потім', 'Ask me after'))}</>
      case 'over': return <>{pick}{vague}{float}{no(t('За тиждень', 'In a week'))}</>
      case 'begins': return <>{pick}{step}{no(t('Ще ні', 'Not yet'))}</>
      case 'ends': return <>{pick}<Act onClick={() => app.bar({ k: 'span', id, from: null })}>{t('Зрушити', 'Move it')}</Act>{no(t('Хай плаває', 'Let it float'))}<Act onClick={() => app.letGo(id)}>{t('Відпустити', 'Let go')}</Act></>
      case 'ahead': return <>{step}<Act onClick={() => app.bar({ k: 'date', id, for: 'put' })}>{t('Знаю день', 'I know the day')}</Act>{no(t('Спитай потім', 'Ask me later'))}</>
      case 'still': if (chained(view.world, card)) return <><Act main onClick={() => app.untie(ask.otherId!, id)}>{t('Більше не чекати', 'Stop waiting')}</Act>{view.world.cards[ask.otherId!]?.state === 'sleeping' && <Act onClick={() => app.restore(ask.otherId!)}>{t('Повернути ту, що перед нею', 'Bring the first one back')}</Act>}{no(t('Хай чекає', 'Let it wait'))}</>
        return card.when?.what === '' && !card.when.id ? <><Act main onClick={() => app.bar({ k: 'when', id, ask: 'day' })}>{t('Є, вибрати день', 'Yes, pick a day')}</Act>{float}{no(t('Ще немає', 'Not yet'))}</>
        : <><Act main onClick={() => app.bar({ k: 'date', id, for: 'tell' })}>{t('Так, є дата', `Yes, there's a date`)}</Act>{ask.times > 1 ? float : null}{no(t('Ще не відомо', 'Not yet'))}</>
      case 'soon': return <>{pick}{step}{no(t('Ще побуде', 'Let it be'))}{ask.times > 1 ? <Act onClick={() => app.letGo(id)}>{t('Відпустити', 'Let go')}</Act> : null}</>
      case 'plain': return <>{pick}{vague}{no(t('Хай плаває', 'Let it float'))}<Act onClick={() => app.someday(id)}>{t('Колись', 'Someday')}</Act></>
    }
  }
  return <><T>{title}</T>{text && <S>{text}</S>}<Acts>{acts()}</Acts></>
}

function DayChip({ day, onClick, on }: { day: Day; onClick: () => void; on?: boolean }) {
  const { view } = useApp(), st = dayState(view, day), part = Math.min(1, st.loadMin / Math.max(30, st.capacity.min))
  const rest = st.capacity.kind !== 'work'
  return <button type="button" className={cx('day-chip', rest && 'rest', st.loadMin > st.capacity.min + 5 && 'over')} aria-current={on ? 'date' : undefined} onClick={onClick}>
    <b>{shortDay(weekday(day))}</b><span>{Number(day.slice(8))}</span><span className="sr">, {plainDay(day, view.day)}, {rest ? t('вихідний', 'day off') : t(`вільно ${dur(st.freeMin)}`, `${dur(st.freeMin)} free`)}</span><i aria-hidden="true" style={{ '--p': part }} />
  </button>
}

function Days() {
  const s = useApp(), { view } = s, day = shownDay(s), rec = dayRec(view.world, view.day), st = dayState(view)
  const broke = st.cards.filter(c => !c.done).length > 1 ? dayBroke(view) : null
  return <>
    <T>{t('Дні наперед', 'Days ahead')}</T>
    <div className="days-row">{nextDays(view.day, 8).map(d => <DayChip key={d} day={d} on={d === day} onClick={() => app.set({ day: d === view.day ? null : d, bar: null, sel: null, place: 'day' })} />)}</div>
    <Acts>
      <Act onClick={() => app.over({ k: 'review' })}>{t('Огляд тижня', 'Week review')}</Act>
      {broke && broke.back.length > 0 && <Act onClick={() => app.broke()} note={t('лишити те, що ще влізе', 'keep what still fits')}>{t('День пішов не так', 'The day went sideways')}</Act>}
      {rec.low && <Act onClick={() => app.strong()}>{t('Сили повернулись', `Energy's back`)}</Act>}
      <Act onClick={shut}>{t('Згорнути', 'Close')}</Act>
    </Acts>
  </>
}

/* ---------- чому стільки ---------- */

function Why() {
  const s = useApp(), { view } = s, day = shownDay(s), c = capacityOf(view, day), st = dayState(view, day), w = weekHours(view), today = day === view.day
  // Хворобу, поїздку чи відпрацьований відпочинок години не скасовують, тож там і не питаємо.
  const { kind, outside } = dayRec(view.world, day), ask = day >= view.day && (kind === null || kind === 'work'), when = onDay(day, view.day)
  const auto = isAuto(view, day), past = guessOf(view, weekday(day)), busy = outsideOf(view, day)
  const worked = Math.round(st.workedMin), trip = view.world.cards[view.away.get(day) ?? '']
  return <>
    <T>{today ? t('Сьогоднішній метр', `Today's ruler`) : t('Метр цього дня', `This day's ruler`)}: {dur(c.min)}</T>
    <ul className="parts">{c.parts.map((p, i) => <li key={i}>{p.why === 'off' && trip ? t(`Ці дні забирає «${trip.title}». До ${dur(p.min)} можна без питань`, `“${trip.title}” takes these days. Up to ${dur(p.min)} is fine, no questions asked`) : capReason(p.why, p.min, freeOn(view, day), freeOn(view, day) > usualFree(view, day), p.from, view.day)}</li>)}
      {c.parts[0]!.why === 'guess' && <li>{past.days ? t(`Програма рахує це з того, як минули схожі дні. Поки їх ${past.days}`, `The app works this out from how similar days went, ${past.days} so far`) : t('Поки що це початкове число. Програма підправить його, коли побачить кілька твоїх днів', `For now it's just a starting number. The app will adjust it after seeing a few of your days`)}</li>}
      {st.cards.some(x => x.heavyMin > 0) && <li>{t('Третя важка справа займає в півтора раза більше місця', 'A third heavy task takes up one and a half times the space')}</li>}
      {worked > 0 && <li>{t(`Уже зроблено ${dur(worked)}`, `${dur(worked)} already done`)}</li>}
      {c.homeMin > 0 && <li>{t(`І окремо ${dur(c.homeMin)} для дому: побут метра не займає`, `Plus a separate ${dur(c.homeMin)} for home: chores don't use up the ruler`)}</li>}
      {w.level === 'red' && <li>{t(`За сім днів разом вийшло ${dur(w.min)}. Понад 55 годин на тиждень зроблене вже не додається, а помилок більшає`, `That's ${dur(w.min)} in seven days. Past 55 hours a week the work stops adding up, and mistakes start to`)}</li>}</ul>
    {ask && <><label className="free-now"><span>{t(`Скільки часу на справи ${when}?`, `How much time for tasks ${when}?`)}</span>
      <HourPick value={freeToday(view, day)} own={[usualFree(view, day)]} zero={t('вихідний', 'day off')} auto={auto ? { on: isGuess(view, day), min: unsaidFree(view, day), can: canSetToday(view, unsaidFree(view, day), day), pick: () => app.setFree(null, day) } : undefined} can={m => canSetToday(view, m, day)} onPick={m => app.setFree(m, day)} /></label>
      {(busy > 0 || outside !== null) && <label className="free-now"><span>{t(`Скільки ${when} забирають пари чи робота?`, `How much do classes or your job take ${when}?`)}</span>
        <HourPick value={busy} zero={t('нічого', 'none')} can={m => canSetOutside(view, m, day)} onPick={m => app.setOutside(m, day)} /></label>}
      {today && worked > 0 && <S>{auto && view.limits.pushesPer7 > 0 ? t('Додати можна не більше, ніж лишилось до кінця дня.', `You can add no more than what's left of the day.`) : t('Після початку роботи метр можна лише вкоротити.', 'Once work has started, the ruler can only get shorter.')}</S>}</>}
    <Acts><Act onClick={() => app.over({ k: 'settings', at: 'hours' })}>{t('Звичні години', 'Usual hours')}</Act><Act onClick={shut}>{t('Зрозуміло', 'Got it')}</Act></Acts>
  </>
}

/* ---------- що ще ляже ---------- */

function Suggest() {
  const s = useApp(), { view } = s, day = shownDay(s), st = dayState(view, day), today = day === view.day
  const picks = proposeDay(view, 4, [], day), rest = kindOf(view, day) !== 'work', hot = rest ? pressing(view, day) : []
  return <>
    <T>{rest ? t('Вихідний. Що забажаєш', 'Day off. Whatever you like') : t(`Що ляже в ${dur(Math.max(15, st.freeMin))}`, `What fits in ${dur(Math.max(15, st.freeMin))}`)}</T>
    {picks.length > 0 ? <div className="sug">{picks.map(p => { const c = view.world.cards[p.cardId]!; return <button key={p.cardId} type="button" onClick={() => app.acceptPicks([p], day)}><span>{c.title}</span><small>{[pieceOf(c, p), where(view.world, c), whyOf(view.world, c, p.why)].filter(Boolean).join(', ')}</small></button> })}</div>
      : hot.length > 0 ? <Hot cards={hot} day={day} />
        : <S>{rest ? t('Вибери у воді й поклади сюди.', 'Pick something in the water and put it here.') : t('Нічого не проситься. Порожнє місце теж добре.', `Nothing's asking. Empty space is good too.`)}</S>}
    <Acts><Act onClick={() => app.go('sea')}>{t('Уся вода', 'See all tasks')}</Act><Act onClick={shut}>{t('Лишити вільним', 'Leave it free')}</Act></Acts>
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
  const step = (now: number) => {
    const q = Math.min(1, Math.max(0, (now - t0) / len))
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
      const tick = setTimeout(() => sound.play('count', { step: from + i }), delay)
      off.push(() => clearTimeout(tick))
      if (last && r.actualMin) off.push(countUp(li.querySelector('b')!, r.actualMin, delay, () => void anim(chain.current, [{ transform: 'none' }, { transform: 'translateY(3px)' }, { transform: 'none' }], { duration: 140 })))
    })
    return () => off.forEach(f => f())
  }, [r])
  const said = r.playerWon ? t(`Вийшло ${dur(r.actualMin!)}. Твоя міра була точніша за мою.`, `It took ${dur(r.actualMin!)}. Your measure beat mine.`)
    : r.verdict === 'close' ? t('Відміряно рівно.', 'Measured just right.') : r.verdict === 'faster' ? t('Швидше за міру. Наступну таку покладу коротшою.', `Quicker than measured. I'll cut the next one shorter.`) : r.verdict === 'longer' ? t('Довше за міру. Наступну таку покладу довшою.', `Longer than measured. I'll cut the next one longer.`) : ''
  const parent = r.parentId ? view.world.cards[r.parentId] : null, next = opened(view, card.id)
  return <>
    <T>{card.title}</T>
    {parent && <S>{t(`Останній шматок. «${parent.title}» зроблено цілком.`, `That was the last piece. “${parent.title}” is completely done.`)}</S>}
    <ol className="chain" ref={chain}>
      {card.estimateMin && <li><small>{t('думалось', 'you guessed')}</small><b>{guess(card)}</b></li>}
      {!card.timebox && !card.at && <li><small>{t('міра Майстра', `Shipwright's`)}</small><b>{dur(r.shownMin)}</b></li>}
      {r.actualMin !== null && <li className="fact"><small>{t('вийшло', 'it took')}</small><b>{dur(r.actualMin)}</b></li>}
    </ol>
    {r.actualMin !== null ? said && !view.world.me.mute && <S>{said}</S>
      : <Acts><Act onClick={() => app.sayActual({ said: 'less' })}>{t('Швидше', 'Quicker')}</Act><Act onClick={() => app.sayActual({ said: 'about' })}>{t('Так і вийшло', 'About right')}</Act><Act onClick={() => app.sayActual({ said: 'more' })}>{t('Довше', 'Longer')}</Act><Act onClick={() => app.sayActual({ said: 'much' })}>{t('Значно довше', 'Much longer')}</Act></Acts>}
    {(next.now.length > 0 || next.soon.length > 0) && <OpenedList {...next} />}
  </>
}

/* ---------- Майстер ---------- */

function Say({ bar }: { bar: Extract<BarState, { k: 'say' }> }) {
  const { view } = useApp(), m = bar.move, no = () => app.answer(m, false)
  const yes = (run: () => void) => () => { app.answer(m, true); run() }
  const text = <Master>{master(m, view.day)}</Master>
  switch (m.kind) {
    case 'deadline': case 'tight': return <>{text}<Acts><Act main onClick={yes(() => app.showRisk(m))}>{t('Показати справи', 'Show the tasks')}</Act><Act onClick={no}>{t('Не зараз', 'Not now')}</Act></Acts></>
    case 'monster': return <>{text}<Acts><Act main onClick={yes(() => app.bar({ k: 'cut', id: m.subject!, place: false }))}>{t('Розпиляти', 'Cut up')}</Act><Act onClick={no}>{t('Лишити цілою', 'Keep it whole')}</Act></Acts></>
    case 'again': return <>{text}<Acts><Act main onClick={yes(() => app.over({ k: 'stuck', id: m.subject! }))}>{t('Подивитись', 'Take a look')}</Act><Act onClick={no}>{t('Не зараз', 'Not now')}</Act></Acts></>
    case 'bare': return <>{text}<Acts><Act main onClick={yes(() => app.oneFrom(m.subject!))}>{t('Одну на завтра', 'One for tomorrow')}</Act><Act onClick={no}>{t('Хай чекає', 'Let it wait')}</Act></Acts></>
    default: return <>{text}<Acts><Act onClick={no}>{t('Гаразд', 'OK')}</Act></Acts></>
  }
}

/** Справи зі строком, який не сходиться з часом. */
function Risk({ ids, away }: { ids: Id[]; away?: boolean }) {
  const { view } = useApp(), cards = ids.flatMap(id => view.world.cards[id] ?? []).filter(c => c.state !== 'done' && c.state !== 'released')
  return <>
    <T>{away ? t('Строк припав на ці дні. Зробити раніше чи зрушити?', 'A deadline falls on those days. Do it earlier or move it?') : t('Що зменшити або зрушити?', 'What could shrink or move?')}</T>
    <div className="sug">{cards.slice(0, 6).map(c => <button key={c.id} type="button" onClick={() => app.bar({ k: 'card', id: c.id })}><span>{c.title}</span><small>{[about(leftOf(view, c)), c.due ? tillDay(c.due, view.day) : '', where(view.world, c)].filter(Boolean).join(', ')}</small></button>)}</div>
    <Acts><Act onClick={shut}>{t('Згорнути', 'Close')}</Act></Acts>
  </>
}

