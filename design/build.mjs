// node build.mjs [назва]   збирає src/ концепції в один index.html, який відкривається без сервера.
import fs from 'node:fs'
import path from 'node:path'
import { build } from 'esbuild'
const here = path.dirname(new URL(import.meta.url).pathname)
const names = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(`${here}/concepts`)
const RANGE = { latin: 'U+0020-02FF,U+2000-22FF', cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+2116', 'cyrillic-ext': 'U+0460-048F,U+0492-052F' }
function fontCss(list) {
  return list.flatMap(({ file, family, weight }) => Object.keys(RANGE).map((s) => {
    const f = `${here}/shared/fonts/${file}-${s}.woff2`
    if (s === 'cyrillic-ext' || !fs.existsSync(f)) return ''
    return `@font-face{font-family:'${family}';font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(f).toString('base64')}) format('woff2');unicode-range:${RANGE[s]}}`
  })).join('\n')
}
for (const n of names) {
  const src = `${here}/concepts/${n}/src`
  if (!fs.existsSync(`${src}/meta.json`)) continue
  const meta = JSON.parse(fs.readFileSync(`${src}/meta.json`, 'utf8'))
  const js = await build({ entryPoints: [`${src}/app.js`], bundle: true, minify: true, format: 'iife', write: false, target: 'es2022', logLevel: 'error', legalComments: 'none' })
  const css = fs.readFileSync(`${src}/style.css`, 'utf8')
  const code = js.outputFiles[0].text.replace(/<\/script/g, '<\\/script')
  const html = `<!doctype html>
<html lang="uk" data-theme="night"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${meta.title}</title><meta name="theme-color" content="${meta.color}"><link rel="icon" href="data:image/svg+xml,${encodeURIComponent(fs.existsSync(`${src}/icon.svg`) ? fs.readFileSync(`${src}/icon.svg`, 'utf8') : '<svg xmlns="http://www.w3.org/2000/svg"/>')}">
<style>${fontCss(meta.fonts)}
${css}</style></head><body><div id="app"></div><div id="live" role="status" aria-live="polite" class="sr"></div><script>${code}</script></body></html>
`
  fs.writeFileSync(`${here}/concepts/${n}/index.html`, html)
  console.log(n, (html.length / 1024).toFixed(0) + ' КБ')
}
