// Кольори світу. Програма може перекрити кожен через CSS-змінну --sea-<назва-через-дефіс>
// на полотні або вище; дві вбудовані теми є типовими значеннями.
export interface Palette {
  skyTop: string; skyLow: string; fog: string; shallow: string; deep: string
  lamp: string; moon: string; moonPower: number; ambientUp: string; ambientDown: string; ambient: number
  fogDensity: number; night: number
  mats: Record<string, string>
  pixels: string[]
}

export const NIGHT: Palette = {
  skyTop: '#08131a', skyLow: '#1f434f', fog: '#2a4f59', shallow: '#1c5560', deep: '#06141b',
  lamp: '#ffc070', moon: '#cfe0d6', moonPower: 0.8, ambientUp: '#5b8c98', ambientDown: '#1b2d34', ambient: 0.9,
  fogDensity: 0.05, night: 1,
  mats: {
    wood: '#7d6349', woodDark: '#4c3d32', woodLight: '#a88a62', paint: '#2f666a', rope: '#ae966c', cloth: '#cdbf9d', iron: '#3d4c50', rust: '#93452f',
    thatch: '#94835a', rock: '#3f575a', rockDark: '#2a3f45', moss: '#556f4f', bone: '#e2d4b2', white: '#d3ccb6', cat: '#12191c', clay: '#a5613f',
    lamp: '#ffcf87', window: '#26363a', beacon: '#46585c', weed: '#35594b', jelly: '#a9c9c4', paper: '#ddd6c1', idea: '#74a9b4', seam: '#2c2420',
  },
  // Мала палітра піксельного вигляду
  pixels: ['#05090d', '#0b161d', '#10232c', '#17323c', '#20444e', '#2e5b63', '#43777b', '#6a9a97', '#9dbfb3', '#d5e0cc', '#f3ecd2', '#d9c79b', '#b39a6c', '#8a7049',
    '#624c37', '#43342b', '#2a2322', '#3a5540', '#5c7a4f', '#8b9c62', '#ffd98c', '#f2a541', '#c96f2d', '#8c3f2a', '#54262a', '#33505c', '#7d8f8a', '#1c2a24', '#39423f', '#53564a', '#74705a'],
}

export const DAY: Palette = {
  ...NIGHT,
  skyTop: '#8fb0ac', skyLow: '#d9d5b9', fog: '#cfd2bb', shallow: '#4d8480', deep: '#16343c',
  lamp: '#ffc070', moon: '#ffedc4', moonPower: 1.35, ambientUp: '#b9cbc2', ambientDown: '#6d7a6c', ambient: 1.05,
  fogDensity: 0.022, night: 0,
  pixels: [...NIGHT.pixels.slice(3), '#b9cbb8', '#e6dfc0', '#7fa8a0'],
}

const VARS: (keyof Palette)[] = ['skyTop', 'skyLow', 'fog', 'shallow', 'deep', 'lamp', 'moon', 'ambientUp', 'ambientDown']
const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())

/** Читає перекриті кольори з CSS-змінних елемента. */
export function readPalette(el: Element | null, base: Palette): Palette {
  if (!el || typeof getComputedStyle === 'undefined') return base
  const cs = getComputedStyle(el)
  const get = (n: string) => cs.getPropertyValue(`--sea-${n}`).trim()
  const out: Palette = { ...base, mats: { ...base.mats } }
  for (const k of VARS) { const v = get(kebab(k)); if (v) (out as unknown as Record<string, string>)[k] = v }
  for (const k of Object.keys(out.mats)) { const v = get('mat-' + kebab(k)); if (v) out.mats[k] = v }
  return out
}
