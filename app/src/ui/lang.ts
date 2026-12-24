/** Мова програми: вибір належить пристрою, як тема, і діє без мережі. */
import { guessLang, isEn, lang, onLang, setLang, t, type Lang } from '@app/lang'
import { useSyncExternalStore } from 'react'

const KEY = 'plavnyk:lang'
/** Назви мов їхніми ж мовами: так їх упізнає і той, хто іншої не знає. */
export const LANGS: readonly (readonly [Lang, string])[] = [['uk', 'Українська'], ['en', 'English']]

const saved = (): Lang | null => { try { const l = localStorage.getItem(KEY); return l === 'uk' || l === 'en' ? l : null } catch { return null } }

/** Сторінка теж говорить цією мовою: назва вкладки, читач екрана, підказки браузера. */
function page(): void {
  const root = document.documentElement, attr = (q: string, name: string, v: string) => document.querySelector(q)?.setAttribute(name, v)
  root.lang = lang()
  document.title = t('Плавник', 'Driftwood')
  attr('meta[name=description]', 'content', t('Маленька корабельня для твоїх справ: думки, день із чесною межею, цілі, що ростуть.', 'A little shipyard for your tasks: thoughts, a day with an honest limit, goals that grow.'))
  attr('meta[name=apple-mobile-web-app-title]', 'content', document.title)
  attr('link[rel=manifest]', 'href', isEn() ? './manifest.en.webmanifest' : './manifest.webmanifest')
}

/** Перед першим малюванням. fresh: на пристрої ще немає жодних даних, тож питаємо мову браузера; давнім людям лишаємо українську. */
export function openLang(fresh: boolean): void {
  setLang(saved() ?? (fresh ? guessLang(navigator.languages ?? [navigator.language]) : 'uk'))
  page()
}
export function chooseLang(l: Lang): void {
  try { localStorage.setItem(KEY, l) } catch { /* приватне вікно */ }
  setLang(l)
  page()
}
export const useLang = (): Lang => useSyncExternalStore(onLang, lang)
