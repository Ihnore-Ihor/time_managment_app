// Скільки важить кожна частина: окремо легка (без 3D) і довантажувана. react не рахуємо, він є в програмі.
import { build } from 'esbuild'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('..', import.meta.url)), kb = (n) => (n / 1024).toFixed(1) + ' КБ'
const r = await build({ entryPoints: [root + 'src/index.ts'], bundle: true, minify: true, splitting: true, format: 'esm', jsx: 'automatic', target: 'es2022', external: ['react', 'react-dom', 'react/*', 'react-dom/*'], outdir: root + '.out/size', write: false, metafile: true, define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.css': 'empty' } })
const entry = r.outputFiles.find((f) => f.path.endsWith('/index.js')), eager = new Set([entry.path])
for (const [p, o] of Object.entries(r.metafile.outputs)) if (o.entryPoint?.endsWith('src/index.ts')) for (const i of o.imports) if (i.kind === 'import-statement' && !i.external) eager.add(root.replace(/\/$/, '') + '/' + i.path.replace(/^.*\.out/, '.out'))
const sum = (list) => list.reduce((a, f) => { const b = Buffer.from(f.contents); return [a[0] + b.length, a[1] + gzipSync(b, { level: 9 }).length, a[2] + brotliCompressSync(b).length] }, [0, 0, 0])
const show = (n, l) => { const [a, b, c] = sum(l); console.log(`${n}: ${kb(a)}, gzip ${kb(b)}, brotli ${kb(c)}`) }
show('Легка частина (плаский вигляд, підписи, значок)', r.outputFiles.filter((f) => eager.has(f.path)))
show("Об'ємна частина (three, r3f, моделі), окремо", r.outputFiles.filter((f) => !eager.has(f.path)))
const by = {}
for (const o of Object.values(r.metafile.outputs)) for (const [p, i] of Object.entries(o.inputs)) { const k = /models\.ts/.test(p) ? 'моделі' : /node_modules\/three\//.test(p) ? 'three' : /node_modules/.test(p) ? 'r3f та його залежності' : 'свій код'; by[k] = (by[k] ?? 0) + i.bytesInOutput }
console.log(Object.entries(by).map(([k, v]) => `${k} ${kb(v)}`).join(', ') + ' (без стискання)')
