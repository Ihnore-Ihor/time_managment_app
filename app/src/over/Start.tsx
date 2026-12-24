/** Перше знайомство. Три короткі запитання, кожне можна проминути. */
import { useState } from 'react'
import { SIGN } from '@promysel/fish3d'
import { app, useApp } from '../data/app.ts'
import { Act } from '../ui/bits.tsx'
import { ImportButton } from './Settings.tsx'

const HOURS: [number, string][] = [[60, '1 год'], [120, '2 год'], [240, '4 год'], [360, '6 год'], [480, '8 год']]
const OUT: [number, string][] = [[0, 'Ні'], [240, 'Пів дня'], [480, 'Повний день'], [600, 'Довше']]
const REST: [string, string, number[]][] = [['both', 'Субота й неділя', [5, 6]], ['sun', 'Лише неділя', [6]], ['none', 'Щотижня інакше', []]]

export const Sign = () => <svg className="sign" viewBox="0 0 96 48" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={signPath()} /></svg>
const signPath = (): string => Object.values(SIGN as Record<string, unknown>).flat().filter((x): x is string => typeof x === 'string').join('')

export function Start() {
  const { demo } = useApp(), [step, setStep] = useState(0), [free, setFree] = useState(360), [out, setOut] = useState(0), [rest, setRest] = useState('both'), [text, setText] = useState('')
  const finish = (withText: boolean) => {
    const off = REST.find(r => r[0] === rest)![2], days = (v: number) => Array.from({ length: 7 }, (_, i) => (off.includes(i) ? 0 : v))
    app.act([{ table: 'me', id: 'me', set: { free: days(free), outside: days(out) } }])
    app.over(null)
    if (withText && text.trim()) { const n = app.capture(text).length; if (n) app.over({ k: 'sort' }) }
  }
  if (demo) return null
  return (
    <div className={`start step${step}`} role="dialog" aria-modal="true" aria-label="Знайомство">
      {step === 0 && <div className="start-in"><Sign /><h2>Плавник</h2>
        <p>Маленька корабельня для твоїх справ. Кинь у воду все, що в голові, частину поклади на сьогодні, а зі зробленого виросте човен.</p>
        <div className="acts"><Act main autoFocus onClick={() => setStep(1)}>Почати</Act><Act onClick={() => app.demo(true)}>Подивитись на прикладі</Act></div>
        <div className="quiet-row"><button type="button" className="txt" onClick={() => app.over({ k: 'settings' })}>{__FILE_BUILD__ ? 'Налаштування' : 'Уже є на іншому пристрої'}</button><ImportButton className="txt" /></div></div>}
      {step === 1 && <div className="start-in"><h2>Скільки вільного часу в будень?</h2>
        <p>Після всього обовʼязкового. З нього програма візьме 70 %, решту лишить на несподіване.</p>
        <div className="chips big-chips">{HOURS.map(([m, n]) => <button key={m} type="button" className="chip" aria-pressed={free === m} onClick={() => setFree(m)}>{n}</button>)}</div>
        <h3>Чи є робота або навчання, яких тут не буде?</h3>
        <div className="chips big-chips">{OUT.map(([m, n]) => <button key={m} type="button" className="chip" aria-pressed={out === m} onClick={() => setOut(m)}>{n}</button>)}</div>
        <h3>Коли відпочиваєш?</h3>
        <div className="chips big-chips">{REST.map(([k, n]) => <button key={k} type="button" className="chip" aria-pressed={rest === k} onClick={() => setRest(k)}>{n}</button>)}</div>
        <div className="acts"><Act main onClick={() => setStep(2)}>Далі</Act><Act onClick={() => setStep(0)}>Назад</Act></div></div>}
      {step === 2 && <form className="start-in" onSubmit={e => { e.preventDefault(); finish(true) }}><h2>Що зараз у голові?</h2>
        <p>По одному на рядок, без порядку. Час наприкінці програма зрозуміє сама.</p>
        <textarea autoFocus rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={'Подзвонити мамі 15 хв\nНаписати вступ 1 год\nКвитки додому до пʼятниці'} aria-label="Думки, по одній на рядок" />
        <div className="acts"><Act main type="submit">{text.trim() ? 'У воду' : 'До аркуша'}</Act><Act onClick={() => setStep(1)}>Назад</Act></div></form>}
    </div>
  )
}
