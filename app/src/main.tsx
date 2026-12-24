import { createRoot } from 'react-dom/client'
import '@promysel/fish3d/fish3d.css'
import '@app/cards/cards.css'
import './styles.css'
import { App } from './App.tsx'
import { app } from './data/app.ts'
import { paintTextures } from './ui/textures.ts'
import { applyLook } from './ui/theme.ts'
import { keepFresh } from './ui/fresh.ts'

applyLook()
paintTextures()
const root = createRoot(document.getElementById('root')!)
app.open().then(() => root.render(<App />), (e: unknown) => {
  console.error(e)
  document.getElementById('root')!.innerHTML = '<div class="broken"><h1>Не вийшло відкрити</h1><p>Дані на місці. Закрий програму й відкрий ще раз. Якщо не допоможе, відкрий її в іншому браузері.</p></div>'
})
keepFresh()
if (import.meta.env.DEV || location.search.includes('dev')) Object.assign(window, { plavnyk: app })
