// node test/dotyky.mjs   скільки дотиків коштує щоденна дія в кожному макеті, телефон 390×844. Рахуються лише справжні дотики по видимих кнопках
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let pw; try { pw = require('playwright') } catch { pw = require('/opt/node22/lib/node_modules/playwright') }
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const C = {
  plavnyk: { add: ['input'], take: ['.free', '.sug button'], close: ['.sheet .nail'], enough: ['.enough'], tired: ['.head .low', '.low-box >> text=Досить на сьогодні'], goal: ['.strip'] },
  osadka: { add: ['.down', 'input'], take: ['.room', '.li.idea'], close: ['.crate .knot'], enough: ['text=Кинути якір'], tired: ['text=Мало сил', '.veil >> text=Кинути якір'], goal: ['.gauge button:last-of-type'] },
  kaiuta: { add: ['.compass >> text=Ехолот', 'input'], take: ['text=Ще одна з ехолота', '.echo button', 'text=На стіл'], close: ['.card .punch'], enough: ['text=Погасити лампу'], tired: ['text=Мало сил', '.veil >> text=Погасити лампу'], goal: ['.compass >> text=Карта'] } }
const NAME = { add: 'записати думку', take: 'узяти справу на сьогодні', close: 'закрити справу', enough: 'закінчити день', tired: '«Мало сил» і на сьогодні все', goal: 'побачити ціль' }
const OK = { add: "S.state.tasks.some((t) => t.title === 'Проба дотиків')", take: 'S.today().length === 5', close: "S.today().filter((t) => t.state === 'done').length === 1", enough: 'S.today().every((t) => !t.today || t.state !== "plan")', tired: 'S.today().every((t) => t.state !== "plan")', goal: 'true' }
const T = {}; let bad = 0
for (const [c, acts] of Object.entries(C)) for (const [k, steps] of Object.entries(acts)) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await p.goto(new URL(`../concepts/${c}/index.html?clean`, import.meta.url).href); await p.waitForTimeout(700); await p.evaluate(() => mockGo('day')); await p.waitForTimeout(500)
  let n = 0; try {
    for (const s of steps) { await p.locator(s + ' >> visible=true').first().tap({ timeout: 4000 }); n++; await p.waitForTimeout(900) }
    if (k === 'add') { await p.keyboard.type('Проба дотиків'); await p.keyboard.press('Enter') }
    await p.waitForTimeout(1500); if (!(await p.evaluate(OK[k]))) throw new Error('стан не змінився')
  } catch (e) { bad++; n = 'НІ: ' + e.message.split('\n')[0] }
  ;(T[NAME[k]] ??= {})[c] = n; await p.close()
}
console.table(T); await b.close(); process.exit(bad ? 1 : 0)
