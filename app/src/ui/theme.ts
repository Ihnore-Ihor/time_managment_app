/** Тема, рух і звук: налаштування цього пристрою. */
import { useSyncExternalStore } from 'react'
import { local } from '../data/app.ts'
import { sound } from './sound.ts'

export type ThemeWish = 'night' | 'day' | 'auto'
export type MotionWish = 'auto' | 'calm' | 'full'
/** Чи ворушиться тло саме: хвилі, водорості, світло, човен. */
export type SeaWish = 'alive' | 'still'
export interface Look { theme: 'night' | 'day'; wish: ThemeWish; motion: MotionWish; sound: boolean; sea: SeaWish }

const light = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null
const subs = new Set<() => void>()
let look: Look = read()

function read(): Look {
  const wish = (local.get('theme') as ThemeWish | null) ?? 'night'
  return { wish, theme: wish === 'auto' ? (light?.matches ? 'day' : 'night') : wish, motion: (local.get('motion') as MotionWish | null) ?? 'auto', sound: local.get('sound') === '1', sea: local.get('sea') === 'still' ? 'still' : 'alive' }
}
export function applyLook(): void {
  look = read()
  const root = document.documentElement
  root.dataset.theme = look.theme
  if (look.motion === 'auto') delete root.dataset.motion; else root.dataset.motion = look.motion
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', look.theme === 'day' ? '#2c5257' : '#0c1a20')
  subs.forEach(f => f())
}
export const setTheme = (v: ThemeWish) => { local.set('theme', v); applyLook() }
export const setMotion = (v: MotionWish) => { local.set('motion', v === 'auto' ? null : v); applyLook() }
export const setSea = (v: SeaWish) => { local.set('sea', v === 'still' ? v : null); applyLook() }
export const setSound = (v: boolean) => { local.set('sound', v ? '1' : null); applyLook(); if (v) setTimeout(() => sound.play('count', { step: 2 }), 60) }
light?.addEventListener('change', applyLook)
export const useTheme = (): Look => useSyncExternalStore(f => { subs.add(f); return () => void subs.delete(f) }, () => look)
