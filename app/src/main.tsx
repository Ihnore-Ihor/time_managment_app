import { createRoot } from 'react-dom/client'
import '@promysel/fish3d/fish3d.css'
import '@app/cards/cards.css'
import './styles.css'
import { App } from './App.tsx'
import { app } from './data/app.ts'
import { startNotices } from './data/notify.ts'
import { paintTextures } from './ui/textures.ts'
import { t } from '@app/lang'
import { openLang } from './ui/lang.ts'
import { applyLook } from './ui/theme.ts'
import { keepFresh } from './ui/fresh.ts'

openLang(true) // без сховища ще невідомо, чи людина тут уперше; app.open() уточнить
applyLook()
paintTextures()
const root = createRoot(document.getElementById('root')!)
app.open().then(() => { root.render(<App />); startNotices() }, (e: unknown) => {
  console.error(e)
  document.getElementById('root')!.innerHTML = `<div class="broken"><h1>${t('Не вийшло відкрити', `It didn't open`)}</h1><p>${t('Дані на місці. Закрий програму й відкрий ще раз. Якщо не допоможе, відкрий її в іншому браузері.', `Your data is still there. Close the app and open it again. If that doesn't help, open it in another browser.`)}</p></div>`
})
keepFresh()
if (import.meta.env.DEV || location.search.includes('dev')) Object.assign(window, { plavnyk: app })
