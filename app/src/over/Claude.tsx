/** Підключення Claude: адреса й код для дозволу, хто вже підключений, як забрати доступ. */
import { useEffect, useState } from 'react'
import { dayAt } from '@app/rules'
import { formatCode, type Account, type AgentInfo } from '@app/sync'
import type { WorldSchema } from '@app/sync/world'
import { app } from '../data/app.ts'
import { date } from '../text.ts'
import { Act, Part } from '../ui/bits.tsx'
import { words } from '../ui/server.ts'
import { lang, t } from '@app/lang'

const LIVES = 10 * 60_000

export function Claude({ account }: { account: Account<WorldSchema> }) {
  const [list, setList] = useState<AgentInfo[]>([]), [how, setHow] = useState(false), [code, setCode] = useState<string | null>(null)
  const [err, setErr] = useState(''), [copied, setCopied] = useState(false), [sure, setSure] = useState('')
  const run = (f: () => Promise<unknown>) => { setErr(''); f().catch(e => setErr(words(e))) }
  const address = `${location.origin}/mcp`

  // Без мережі список просто не з'явиться: решті налаштувань він не потрібен.
  useEffect(() => { account.agents().then(setList, () => {}) }, [account])
  // Дозвіл дають на іншій сторінці. Поки видно код, питаємо, чи його вже введено.
  useEffect(() => {
    if (!code) return
    const known = new Set(list.map(a => a.id)), until = Date.now() + LIVES
    const timer = setInterval(async () => {
      if (Date.now() > until) { setCode(null); return }
      const now = document.hidden ? null : await account.agents().catch(() => null)
      if (now?.some(a => !known.has(a.id))) { setList(now); setCode(null); setHow(false); app.slip(t('Claude підключено', 'Claude is connected')) }
    }, 4000)
    return () => clearInterval(timer)
  }, [code])

  const since = (a: AgentInfo) => date(dayAt(a.created, app.now().zone, 0))
  return (
    <Part id="claude" title="Claude">
      <p className="hint">{t('Сплануй щось у розмові з Claude, і він сам занесе це сюди. Він бачить справи й цілі, додає їх, переносить і позначає зробленими. Видалити чи взяти понад метр не може.', `Plan something in a chat with Claude, and it will put it here itself. It sees your tasks and goals, adds and moves them, and marks them done. It can't delete anything or go past the ruler.`)}</p>
      {list.length > 0 && <ul className="rows">{list.map(a => <li key={a.id}>
        <span>{a.host === 'localhost' ? t(`Claude на компʼютері, підключено ${since(a)}`, `Claude on a computer, connected ${since(a)}`) : t(`Claude, підключено ${since(a)}`, `Claude, connected ${since(a)}`)}</span>
        {sure === a.id
          ? <button type="button" className="x" onClick={() => run(async () => { await account.disconnectAgent(a.id); setSure(''); setList(await account.agents()) })}>{t('Так, відключити', 'Yes, disconnect')}</button>
          : <button type="button" className="x" onClick={() => setSure(a.id)}>{t('Відключити', 'Disconnect')}</button>}
      </li>)}</ul>}
      {how && <ol className="steps">
        <li>{t('Відкрий ', 'Open ')}<a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">{t('конектори в Claude', 'connectors in Claude')}</a>{t(', натисни «Add custom connector» і встав адресу. Найзручніше це зробити на компʼютері, а працюватиме й на телефоні.', `, choose “Add custom connector” and paste this address. It's easiest on a computer, and then works on your phone too.`)}
          <span className="add-line"><input type="text" readOnly value={address} aria-label={t('Адреса для Claude', 'Address for Claude')} onFocus={e => e.target.select()} /><button type="button" className="x" onClick={() => run(async () => { await navigator.clipboard.writeText(address); setCopied(true) })}>{copied ? t('Скопійовано', 'Copied') : t('Скопіювати', 'Copy')}</button></span></li>
        <li>{t('Claude відкриє сторінку Плавника. Натисни тут «Показати код» і введи його там.', 'Claude will open a Driftwood page. Choose “Show code” here and enter it there.')}</li>
        <li>{t('У розмові з Claude натисни «+», далі «Connectors» і ввімкни Плавник.', 'In a chat with Claude, choose “+”, then “Connectors”, and turn Driftwood on.')}</li>
      </ol>}
      {code && <div className="code-box"><p>{t('Введи на сторінці, яку відкрив Claude. Діє десять хвилин.', 'Enter it on the page Claude opened. It works for ten minutes.')}</p><b>{formatCode(code)}</b></div>}
      {err && <p className="trouble" role="alert">{err}</p>}
      <div className="acts">
        <Act onClick={() => setHow(!how)}>{how ? t('Сховати кроки', 'Hide the steps') : t('Як підключити', 'How to connect')}</Act>
        <Act onClick={() => run(async () => setCode((await account.createAgentCode(lang())).code))}>{code ? t('Новий код', 'New code') : t('Показати код', 'Show code')}</Act>
      </div>
    </Part>
  )
}
