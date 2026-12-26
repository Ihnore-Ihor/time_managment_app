/** Фактури паперу, дерева й синьки. Малюються один раз на старті, жодного файла не вантажать. */
import { rng } from './motion.ts'

function paint(w: number, h: number, seed: string, draw: (g: CanvasRenderingContext2D, r: () => number) => void): string {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')
  if (!g) return 'none'
  draw(g, rng(seed))
  return `url(${c.toDataURL()})`
}

export function paintTextures(): void {
  const wood = paint(420, 180, 'wood', (g, r) => {
    g.fillStyle = '#a9835a'; g.fillRect(0, 0, 420, 180)
    for (let y = 0; y < 180; y += 2) {
      g.fillStyle = `rgba(${r() > 0.5 ? '58,36,20' : '222,178,124'},${0.05 + r() * 0.13})`
      let x = 0
      g.beginPath(); g.moveTo(0, y)
      while (x < 420) { x += 20 + r() * 40; g.lineTo(x, y + Math.sin(x * 0.02 + y * 0.07) * 3 + r() * 1.4) }
      g.lineTo(420, y + 2); g.lineTo(0, y + 1.6); g.fill()
    }
    for (const [x, y] of [[92, 48], [310, 128]] as const) for (let k = 9; k > 0; k--) {
      g.fillStyle = k % 2 ? 'rgba(66,40,22,.2)' : 'rgba(176,134,92,.5)'
      g.beginPath(); g.ellipse(x, y, k * 2.8, k * 1.1, 0.05, 0, 7); g.fill()
    }
  })
  const fibre = paint(260, 260, 'fibre', (g, r) => {
    for (let i = 0; i < 420; i++) {
      g.strokeStyle = `rgba(${r() > 0.5 ? '60,48,30' : '255,255,255'},${0.03 + r() * 0.05})`
      const x = r() * 260, y = r() * 260
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 26, y + (r() - 0.5) * 12); g.stroke()
    }
  })
  const blot = paint(520, 520, 'blot', (g, r) => {
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(${r() > 0.45 ? '255,255,255' : '0,0,0'},${0.018 + r() * 0.03})`
      const x = r() * 520, y = r() * 520
      g.beginPath()
      for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28, q = 40 + r() * 100; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.7) }
      g.fill()
    }
  })
  const s = document.documentElement.style
  s.setProperty('--wood-tex', wood); s.setProperty('--fibre', fibre); s.setProperty('--blot', blot)
}
