import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string

/** Кладе в збірку sw.js із переліком усіх файлів: саме так програма відкривається без мережі. */
function serviceWorker(): Plugin {
  return {
    name: 'plavnyk-sw', apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter(f => f !== 'index.html' && !f.endsWith('.map'))
      const statics = ['manifest.webmanifest', 'manifest.en.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/icon.svg']
      const hash = createHash('sha256')
      for (const f of files.sort()) { const b = bundle[f]!; hash.update(f).update(b.type === 'chunk' ? b.code : b.source) }
      const html = bundle['index.html']
      if (html && html.type === 'asset') hash.update(html.source)
      // Без цього нові значки чи маніфест не дійшли б до встановлених програм: номер версії лишився б старий.
      for (const f of statics) hash.update(f).update(readFileSync(new URL(`./public/${f}`, import.meta.url)))
      const source = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8')
        .replace('__VERSION__', `${version}-${hash.digest('hex').slice(0, 10)}`)
        .replace('__FILES__', JSON.stringify(['./', ...files, ...statics]))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

/** Режим file збирає один HTML, який відкривається подвійним натисканням: без встановлення й синхронізації. */
export default defineConfig(({ mode }) => {
  const file = mode === 'file'
  return {
    base: './',
    define: { __FILE_BUILD__: JSON.stringify(file), __APP_VERSION__: JSON.stringify(version) },
    plugins: [react(), ...(file ? [viteSingleFile({ removeViteModuleLoader: true })] : [serviceWorker()])],
    publicDir: file ? false : 'public',
    build: {
      target: 'es2022', outDir: file ? 'dist-file' : 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000,
      assetsInlineLimit: file ? 1e8 : 0, modulePreload: { polyfill: false },
    },
    server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
    preview: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
    resolve: { dedupe: ['react', 'react-dom', 'three'] },
    test: { environment: 'node', include: ['test/**/*.test.ts'] },
  }
})
