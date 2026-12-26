/** Встановлення й оновлення: service worker відкриває програму без мережі, нова версія чекає згоди людини. */
import { app } from '../data/app.ts'
import { t } from '@app/lang'

export function keepFresh(): void {
  if (__FILE_BUILD__ || import.meta.env.DEV || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return
  let asked = false, reloading = false
  const offer = (w: ServiceWorker) => {
    if (asked) return
    asked = true
    app.slip(t('Є новіша програма', 'A newer version is ready'), false, { label: t('Оновити', 'Update'), run: () => { reloading = true; void app.db.flush().then(() => w.postMessage('go')) } })
    setTimeout(() => { asked = false }, 60 * 60_000)
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload() })
  const look = async () => {
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting)
    reg.addEventListener('updatefound', () => {
      const w = reg.installing
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w) })
    })
    setInterval(() => void reg.update().catch(() => {}), 60 * 60_000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void reg.update().catch(() => {}) })
  }
  const go = () => void look().catch(e => console.warn('Без роботи офлайн:', e))
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true })
}
