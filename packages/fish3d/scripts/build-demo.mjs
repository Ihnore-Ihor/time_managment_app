// Дві збірки проби:
//   .out/demo.html   один файл без сервера (усе всередині)
//   .out/split/      окремі шматки, як у програмі: 3D довантажується сам, є service worker
import { build } from 'esbuild'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url)), out = root + '.out/', fonts = root + '../../design/shared/fonts/'
const common = { entryPoints: [root + 'demo/main.tsx'], bundle: true, minify: true, jsx: 'automatic', target: 'es2022', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning' }
export const css = readFileSync(root + 'src/fish3d.css', 'utf8') + readFileSync(root + 'demo/demo.css', 'utf8')
const face = (family, weight, file, range) => `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${readFileSync(fonts + file).toString('base64')}) format("woff2");unicode-range:${range}}`
const CYR = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116', LAT = 'U+0000-00FF,U+2000-206F'
const faces = [['Podkova', 700, 'podkova-700'], ['Fira Sans Condensed', 400, 'fira-cond-400'], ['Fira Sans Condensed', 600, 'fira-cond-600']].flatMap(([f, w, n]) => [face(f, w, n + '-cyrillic.woff2', CYR), face(f, w, n + '-latin.woff2', LAT)]).join('')
const page = (script, extra = '') => `<!doctype html>
<html lang="uk">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0C1A20">
<title>Проба: світ корабельні</title>
<style>${faces}${css}</style>
<div id="app"></div>
${extra}${script}
</html>
`
mkdirSync(out, { recursive: true })
const one = await build({ ...common, format: 'iife', write: false })
writeFileSync(out + 'demo.html', page(`<script>${one.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`))
rmSync(out + 'split', { recursive: true, force: true })
await build({ ...common, format: 'esm', splitting: true, outdir: out + 'split', chunkNames: 'c-[hash]' })
const files = readdirSync(out + 'split')
writeFileSync(out + 'split/index.html', page('<script type="module" src="main.js"></script>', '<script>navigator.serviceWorker&&navigator.serviceWorker.register("sw.js")</script>\n'))
writeFileSync(out + 'split/sw.js', `const V='sea-1',F=${JSON.stringify(['./', ...files])}
addEventListener('install',e=>{skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(F)))})
addEventListener('activate',e=>e.waitUntil(clients.claim()))
addEventListener('fetch',e=>e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request))))
`)
