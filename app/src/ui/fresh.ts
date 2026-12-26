/** Встановлення й оновлення: service worker відкриває програму без мережі, нова версія чекає згоди людини. */
import { app } from '../data/app.ts'

export function keepFresh(): void {
  if (__FILE_BUILD__ || import.meta.env.DEV || !('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload() })
  const look = async () => {
    const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    // Доки рядок чекав, могла вийти ще новіша версія, а інше вікно могло вже оновитись: дивимось у мить натискання.
    const renew = () => void app.own.flush().then(() => { if (!reg.waiting) location.reload(); else { reloading = true; reg.waiting.postMessage('go') } })
    if (reg.waiting && navigator.serviceWorker.controller) app.tellNews(renew)
    reg.addEventListener('updatefound', () => {
      const w = reg.installing
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) app.tellNews(renew) })
    })
    setInterval(() => void reg.update().catch(() => {}), 60 * 60_000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void reg.update().catch(() => {}) })
  }
  const go = () => void look().catch(e => console.warn('Без роботи офлайн:', e))
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true })
}
