// node shots.mjs <концепція> [стани через кому] [телефон,планшет,комп] [--q=...]   скриншоти в concepts/<назва>/shots/
import fs from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let pw; try { pw = require('playwright') } catch { pw = require('/opt/node22/lib/node_modules/playwright') }
const [name, st, sz] = process.argv.slice(2).filter((a) => !a.startsWith('--')), q = process.argv.find((a) => a.startsWith('--q='))?.slice(4) ?? '', out = process.argv.find((a) => a.startsWith('--out='))?.slice(6), scale = +(process.argv.find((a) => a.startsWith('--scale='))?.slice(8) ?? 2)
const dir = out ?? new URL(`./concepts/${name}/shots`, import.meta.url).pathname; fs.mkdirSync(dir, { recursive: true })
const SIZE = { phone: [390, 844], tablet: [820, 1180], desk: [1440, 900] }
const states = (st && st !== 'all' ? st : 'day').split(','), sizes = (sz ?? 'phone,tablet,desk').split(',')
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const jobs = sizes.flatMap((s) => states.map((id) => [s, id]))
await Promise.all(Array.from({ length: 3 }, async () => { for (let j; (j = jobs.shift()); ) await shoot(...j) }))
async function shoot(s, id) {
  const p = await b.newPage({ viewport: { width: SIZE[s][0], height: SIZE[s][1] }, deviceScaleFactor: scale, hasTouch: s !== 'desk' })
  p.on('pageerror', (e) => console.log(`ПОМИЛКА ${s}/${id}:`, e.message)); p.on('console', (m) => m.type() === 'error' && console.log(`консоль ${s}/${id}:`, m.text()))
  await p.goto(new URL(`./concepts/${name}/index.html?clean${q}#${id}`, import.meta.url).href); await p.waitForTimeout({ launch: 5200, evening: 2800, done: 2400, stuck: 1500 }[id] ?? 1100)
  await p.evaluate(() => document.activeElement?.blur()); await p.screenshot({ path: `${dir}/${s}-${id}${q.includes('day') ? '-day' : ''}.png` }); await p.close()
}
await b.close()
