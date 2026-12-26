// node scripts/shots.mjs назва:ШxВ:запит ...   або без аргументів: усі місця на трьох розмірах
import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export function pw() { const r = createRequire(import.meta.url); try { return r('playwright') } catch { return r(execSync('npm root -g').toString().trim() + '/playwright') } }
export const GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
const root = fileURLToPath(new URL('..', import.meta.url))
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const SIZES = { phone: '390x844', tablet: '820x1180', desk: '1440x900' }
  const jobs = process.argv.length > 2 ? process.argv.slice(2) : Object.entries(SIZES).flatMap(([n, s]) => ['yard&sel=s3', 'harbour', 'pier', 'deep', 'bone'].map((q) => `${n}-${q.split('&')[0]}:${s}:s=${q}`))
  mkdirSync(root + '.out/shots', { recursive: true })
  const b = await pw().chromium.launch({ args: GL }), run = async () => { let j; while ((j = jobs.shift())) {
    const [name, size, q = '', wait = '0'] = j.split(':'), [width, height] = size.split('x').map(Number)
    const p = await b.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
    p.on('pageerror', (e) => console.log(name, 'ERR', e.message)); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text()) && console.log(name, m.text().slice(0, 300)))
    await p.goto(`file://${root}.out/demo.html?${q}`)
    await p.waitForSelector('.sea[data-ready]', { timeout: 60000 }).catch(() => console.log(name, 'не готово'))
    await p.waitForFunction(() => document.fonts.status === 'loaded'); await p.waitForTimeout(500 + +wait)
    await p.screenshot({ path: `${root}.out/shots/${name}.png` }); await p.close(); console.log(name)
  } }
  await Promise.all(Array.from({ length: 4 }, run)); await b.close()
}
