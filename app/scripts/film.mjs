/**
 * Відео живого тла зі справжньої збірки: node app/scripts/film.mjs тека назва:режим:тема:місце:човен:секунд[:крок] ...
 * Режим phone, tablet або desk; тема night чи day; місце day, sea чи yard; човен: goal, base, harbour або evening.
 * Годинник сторінки підмінено, кожен кадр малюється у свою тридцяту секунди, тому відео рівне й тоді, коли малює
 * процесор. Швидкості на пристрої воно не показує. Крок 15 лишає по два кадри на секунду, для перегляду очима.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { launch, person, serve, visit } from '../e2e/kit.mjs'

const [out, ...jobs] = process.argv.slice(2), site = await serve(), b = await launch()
const run = async () => { let j; while ((j = jobs.shift())) {
  const [name, mode, theme, place, boat, secs, step = '1'] = j.split(':'), dir = `${out}/${name}`, began = Date.now()
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  const { page: p, ctx } = await person(b, mode, { calm: false, theme, ctx: { deviceScaleFactor: mode === 'phone' ? 2 : 1 } })
  p.setDefaultTimeout(60_000)
  await p.clock.install(); await visit(p, site.url, '#demo')
  const pass = ms => p.clock.runFor(ms), sea = () => p.$('.sea[data-ready]')
  for (let i = 0; i < 300 && !(await sea()); i++) { await pass(50); await new Promise(ok => setTimeout(ok, 40)) }
  await p.evaluate(([place, boat]) => {
    const a = window.plavnyk, find = k => Object.values(a.view.world.goals).find(g => g.kind === k)?.id
    if (boat === 'evening') a.endDay(); else a.set({ boat: boat === 'harbour' ? boat : find(boat) })
    if (boat !== 'evening') a.go(place)
  }, [place, boat])
  await pass(3000); await new Promise(ok => setTimeout(ok, 1500))
  const n = Math.round((+secs * 30) / +step)
  for (let i = 0; i < n; i++) {
    await pass((1000 / 30) * +step)
    // Стилі йдуть за справжнім часом, тож ставимо їх на свою мить руками.
    await p.evaluate(t => document.getAnimations().forEach(a => { if (a.effect?.getComputedTiming().iterations === Infinity) { a.pause(); a.currentTime = t } }), 4000 + (i * +step * 1000) / 30)
    await p.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.png` })
  }
  console.log(name, `${n} кадрів, ${Math.round((Date.now() - began) / 1000)} с`, p.errors); await ctx.close()
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(30 / +step), '-i', `${dir}/%04d.png`, '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${out}/${name}.mp4`], { stdio: 'inherit' })
} }
await Promise.all(Array.from({ length: 3 }, run)); await b.close(); await site.stop()
