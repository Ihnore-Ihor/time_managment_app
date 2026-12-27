// Малює всі значки з власного знака й ставить їм нові адреси. Запуск: npm run icons
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { SIGN, SIGN_SMALL } from '../../design/shared/sign.js'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright')
const at = path => new URL(`../${path}`, import.meta.url)
const BACK = '#173440', BONE = '#f3e7c9'
const d = [SIGN.skull, SIGN.eye, SIGN.jaw, SIGN.spine, ...SIGN.ribs, SIGN.tail].join('')
// Середина самої кістки в її 96×48: контур займає 2–95 і 1–47.
const MID = [48.5, 24]
const svg = (size, pad) => {
  const k = (512 - pad * 2) / 96
  const lines = Array.from({ length: 7 }, (_, i) => `<path d="M${64 * (i + 1)} 0V512M0 ${64 * (i + 1)}H512" stroke="#2c5662" stroke-width="3"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512" style="display:block"><path fill="${BACK}" d="M0 0h512v512H0z"/>${lines}<g transform="translate(${256 - MID[0] * k} ${256 - MID[1] * k}) scale(${k})"><path fill="#0c1a20" fill-rule="evenodd" transform="translate(1.6 2.2)" d="${d}"/><path fill="${BONE}" fill-rule="evenodd" d="${d}"/></g></svg>`
}

const made = {}
const put = (name, data) => { writeFileSync(at(`public/icons/${name}`), data); made[name] = createHash('sha256').update(data).digest('hex').slice(0, 8) }
// Вкладка браузера: спрощений малюнок (1–24 і 4–20 на своїй сітці), навколо рівні поля.
put('icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-.5 -1 26 26"><path fill="${BACK}" d="M-1-1h27v26H-1z"/><path fill="${BONE}" fill-rule="evenodd" d="${SIGN_SMALL}"/></svg>\n`)
const browser = await chromium.launch(), page = await browser.newPage()
// maskable: система може обрізати до круга, тож кістка не виходить за коло в 80% ширини.
for (const [name, size, pad] of [['icon-192.png', 192, 34], ['icon-512.png', 512, 34], ['maskable-512.png', 512, 68], ['apple-touch-icon.png', 180, 44]]) {
  await page.setViewportSize({ width: size, height: size })
  // Стилі лише в атрибутах: правило на кшталт *{display:block} показує на малюнку текст самого <style>.
  await page.setContent(`<!doctype html><body style="margin:0">${svg(size, pad)}</body>`)
  put(name, await page.screenshot())
}
await browser.close()

// Safari й Chrome беруть значок із пам'яті, доки не зміниться його адреса.
for (const path of ['index.html', 'public/manifest.webmanifest', 'public/manifest.en.webmanifest'])
  writeFileSync(at(path), readFileSync(at(path), 'utf8').replace(/(icons\/([\w-]+\.(?:png|svg)))(\?v=\w+)?/g, (_, src, name) => `${src}?v=${made[name]}`))
