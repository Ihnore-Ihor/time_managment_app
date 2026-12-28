/** Дрібні кроки всередині справи: позначити, прибрати, дописати. Одне й те саме всюди, де про них ідеться. */
import { useState } from 'react'
import type { Card } from '@app/rules'
import { app } from '../data/app.ts'
import { t } from '@app/lang'

export function Steps({ card }: { card: Card }) {
  const [more, setMore] = useState(''), set = (checks: Card['checks']) => app.edit(card.id, { checks }), word = t('Ще крок', 'One more step')
  const add = () => { const title = more.trim(); if (title) { set([...card.checks, { id: crypto.randomUUID().slice(0, 8), title, done: false }]); setMore('') } }
  return <>
    {card.checks.length > 0 && <ul className="checks">{card.checks.map(c => <li key={c.id}><label><input type="checkbox" checked={c.done} onChange={e => set(card.checks.map(x => (x.id === c.id ? { ...x, done: e.target.checked } : x)))} /><span>{c.title}</span></label><button type="button" className="x" aria-label={t(`Прибрати «${c.title}»`, `Remove “${c.title}”`)} onClick={() => set(card.checks.filter(x => x.id !== c.id))}>{t('Прибрати', 'Remove')}</button></li>)}</ul>}
    <form className="add-line" onSubmit={e => { e.preventDefault(); add() }}><input type="text" value={more} onChange={e => setMore(e.target.value)} placeholder={word} aria-label={word} enterKeyHint="done" />{more.trim() && <button type="submit" className="x">{t('Додати', 'Add')}</button>}</form>
  </>
}
