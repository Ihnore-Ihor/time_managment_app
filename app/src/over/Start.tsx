/** Перше знайомство. Три короткі запитання, кожне можна проминути. */
import { useState } from 'react'
import { LIMITS } from '@app/rules'
import { SIGN } from '@promysel/fish3d'
import { app, homeGoal, passed, useApp } from '../data/app.ts'
import { dur } from '../text.ts'
import { Act } from '../ui/bits.tsx'
import { LANGS } from '../ui/lang.ts'
import { ImportButton } from './Settings.tsx'
import { lang, t } from '@app/lang'

const HOURS = [60, 120, 240, 360, 480]
const outs = (): [number, string][] => [[0, t('Нічого', 'None')], [240, t('Пів дня', 'Half a day')], [480, t('Повний день', 'A full day')], [600, t('Довше', 'Longer')]]
type Rest = 'both' | 'sun' | 'none'
const REST: Record<Rest, number[]> = { both: [5, 6], sun: [6], none: [] }
const rests = (): [Rest, string][] => [['both', t('Субота й неділя', 'Saturday and Sunday')], ['sun', t('Лише неділя', 'Sunday only')], ['none', t('Щотижня інакше', 'Varies')]]

export const Sign = () => <svg className="sign" viewBox="0 0 96 48" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={signPath()} /></svg>
const signPath = (): string => [SIGN.skull, SIGN.eye, SIGN.jaw, SIGN.spine, ...SIGN.ribs, SIGN.tail].join('')

export function Start() {
  const { demo } = useApp(), [step, setStep] = useState(0), [free, setFree] = useState<number | null>(LIMITS.freeWork), [out, setOut] = useState(0), [rest, setRest] = useState<Rest>('both'), [text, setText] = useState('')
  const finish = (withText: boolean) => {
    const off = REST[rest], days = (v: number) => Array.from({ length: 7 }, (_, i) => (off.includes(i) ? 0 : v))
    // «Не знаю» і «щотижня інакше» є відповідями: тоді рахує програма.
    const auto = free === null ? [0, 1, 2, 3, 4, 5, 6].filter(i => !off.includes(i)) : rest === 'none' ? [5, 6] : null
    app.act([{ table: 'me', id: 'me', set: { free: days(free ?? LIMITS.freeWork), outside: days(out), auto } }, ...homeGoal(app.view)])
    app.over(null)
    if (withText && text.trim()) app.capture(text)
    else if (!passed().length) app.slip(t('Не знаєш, з чого почати? Спробуй у навчальній воді.', 'Not sure where to start? Try it in training water.'), false, { label: t('Спробувати', 'Try it'), run: () => app.learn(null) })
  }
  if (demo) return null
  return (
    <div className={`start step${step}`} role="dialog" aria-modal="true" aria-label={t('Знайомство', 'Welcome')}>
      {step === 0 && <div className="start-in"><Sign /><h2>{t('Плавник', 'Driftwood')}</h2>
        <p>{t('Маленька корабельня для твоїх справ. Кинь у воду все, що в голові, частину поклади на сьогодні, а зі зробленого виросте човен.', 'A little shipyard for your tasks. Toss everything on your mind into the water, set some aside for today, and what you finish grows into a boat.')}</p>
        <div className="acts"><Act main autoFocus onClick={() => setStep(1)}>{t('Почати', 'Start')}</Act><Act onClick={() => app.learn(null)}>{t('Пробне плавання', 'Sea trial')}</Act></div>
        <div className="quiet-row"><button type="button" className="txt" onClick={() => app.demo(true)}>{t('Подивитись на прикладі', 'See an example')}</button><button type="button" className="txt" onClick={() => app.over({ k: 'settings' })}>{__FILE_BUILD__ ? t('Налаштування', 'Settings') : t('Маю код або запрошення', 'I have a code or an invite')}</button><ImportButton className="txt" />{LANGS.filter(([l]) => l !== lang()).map(([l, name]) => <button key={l} type="button" className="txt" lang={l} onClick={() => app.speakIn(l)}>{name}</button>)}</div></div>}
      {step === 1 && <div className="start-in"><h2>{t('Скільки часу на справи в будень?', 'How much time for tasks on a weekday?')}</h2>
        <p>{free === null ? t('Тоді порахує програма: спершу приблизно, а далі з того, як минають твої дні.', 'Then the app will work it out: roughly at first, and later from how your days go.') : t('Те, що лишається після пар, роботи, дороги й дому. Програма візьме 70 %, решту лишить на несподіване.', `What's left after classes, work, travel and home. The app plans 70% of it and leaves the rest for surprises.`)}</p>
        <div className="chips big-chips">{HOURS.map(m => <button key={m} type="button" className="chip" aria-pressed={free === m} onClick={() => setFree(m)}>{dur(m)}</button>)}<button type="button" className="chip" aria-pressed={free === null} onClick={() => setFree(null)}>{t('Не знаю', `I don't know`)}</button></div>
        <h3>{t('Скільки забирають пари чи робота?', 'How much do classes or a job take?')}</h3>
        <div className="chips big-chips">{outs().map(([m, n]) => <button key={m} type="button" className="chip" aria-pressed={out === m} onClick={() => setOut(m)}>{n}</button>)}</div>
        <h3>{t('Коли відпочиваєш?', 'When do you rest?')}</h3>
        <div className="chips big-chips">{rests().map(([k, n]) => <button key={k} type="button" className="chip" aria-pressed={rest === k} onClick={() => setRest(k)}>{n}</button>)}</div>
        <div className="acts"><Act main onClick={() => setStep(2)}>{t('Далі', 'Next')}</Act><Act onClick={() => setStep(0)}>{t('Назад', 'Back')}</Act></div></div>}
      {step === 2 && <form className="start-in" onSubmit={e => { e.preventDefault(); finish(true) }}><h2>{t('Що зараз у голові?', `What's on your mind?`)}</h2>
        <p>{t('По одному на рядок, без порядку. Час наприкінці програма зрозуміє сама.', 'One per line, in any order. The app understands a time at the end.')}</p>
        <textarea autoFocus rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={t(`Подзвонити мамі завтра о 18:00\nНаписати вступ 1 год\nКвитки додому до пʼятниці`, `Call mom tomorrow at 6 pm\nWrite the intro 1 h\nTickets home by Friday`)} aria-label={t('Думки, по одній на рядок', 'Thoughts, one per line')} />
        <div className="acts"><Act main type="submit">{text.trim() ? t('У воду', 'Into the water') : t('До аркуша', 'To the sheet')}</Act><Act onClick={() => setStep(1)}>{t('Назад', 'Back')}</Act></div></form>}
    </div>
  )
}
