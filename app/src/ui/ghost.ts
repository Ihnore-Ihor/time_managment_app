/** Те, що тримає палець під час перетягування: над водою пікселі, над аркушем папір. */
import { calm, clamp } from './motion.ts'
import { ditherMasks } from './textures.ts'

let el: HTMLElement | null = null
let level = -1

const root = () => document.getElementById('app')!
export const ghost = {
  open(title: string, time: string, r: DOMRect, paper: boolean): void {
    ghost.close()
    el = document.createElement('div')
    el.className = 'ghost'
    el.setAttribute('aria-hidden', 'true')
    el.style.width = `${Math.min(r.width, 330)}px`
    const pix = document.createElement('div'), pap = document.createElement('div'), b = document.createElement('b')
    pix.className = 'g-pix'; pap.className = 'g-pap'
    const name = () => { const s = document.createElement('span'); s.textContent = title; return s }
    b.textContent = time
    pix.append(name()); pap.append(name(), b)
    el.append(pix, pap)
    document.body.append(el)
    level = -1
    ghost.mix(paper ? 8 : 0)
    root().classList.add('dragging')
  },
  /** 0: самі пікселі, 8: самий папір. */
  mix(k: number): void {
    const v = clamp(Math.round(k), 0, 8)
    if (!el || v === level) return
    level = v
    const [pix, pap] = el.children as unknown as [HTMLElement, HTMLElement], m = ditherMasks()[v]!
    pap.style.maskImage = m[0]; pix.style.maskImage = m[1]
  },
  move(x: number, y: number, vx = 0): void {
    if (el) el.style.transform = `translate(${x - el.offsetWidth / 2}px, ${y - 40}px) rotate(${calm() ? 0 : clamp(vx * 0.7, -9, 9)}deg)`
  },
  close(): void { el?.remove(); el = null; root()?.classList.remove('dragging', 'target') },
  aim(on: boolean): void { root().classList.toggle('target', on) },
  overWater(x: number, y: number): boolean {
    const r = document.querySelector('.water')?.getBoundingClientRect()
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  },
  overSheet(x: number, y: number): boolean {
    const r = document.querySelector('.sheet .scroll')?.getBoundingClientRect()
    return !!r && x >= r.left - 30 && x <= r.right + 30 && y >= r.top - 60 && y <= r.bottom && !ghost.overWater(x, y)
  },
}
