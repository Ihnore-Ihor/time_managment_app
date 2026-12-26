// Малює PNG-значки з власного знака. Запуск: npm run icons
import { createRequire } from 'node:module'
import { writeFileSync } from 'node:fs'
import { SIGN } from '../../design/shared/sign.js'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const d = [SIGN.skull, SIGN.eye, SIGN.jaw, SIGN.spine, ...SIGN.ribs, SIGN.tail].join('')
const svg = (size, pad) => {
  const k = (512 - pad * 2) / 96, h = 48 * k
  const lines = Array.from({ length: 7 }, (_, i) => `<path d="M${64 * (i + 1)} 0V512M0 ${64 * (i + 1)}H512" stroke="#2c5662" stroke-width="3"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><path fill="#173440" d="M0 0h512v512H0z"/>${lines}<g transform="translate(${pad} ${(512 - h) / 2 + 6}) scale(${k})"><path fill="#0c1a20" fill-rule="evenodd" transform="translate(1.6 2.2)" d="${d}"/><path fill="#f3e7c9" fill-rule="evenodd" d="${d}"/></g></svg>`
}
const browser = await chromium.launch(), page = await browser.newPage()
for (const [name, size, pad] of [['icon-192', 192, 34], ['icon-512', 512, 34], ['maskable-512', 512, 84], ['apple-touch-icon', 180, 44]]) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>*{margin:0;display:block}</style>${svg(size, pad)}`)
  writeFileSync(new URL(`../public/icons/${name}.png`, import.meta.url), await page.screenshot())
}
await browser.close()
