import { h, $, wait, clamp, anim, flip, EASE, SPRING, calm, draggable, say, sound, mockPanel, MOCK_CSS, rng } from '../../../shared/ui.js'
import { createStore, seed, fmt, CAUSES, plural } from '../../../shared/core.js'
import { createRoom, YAW } from './room.js'

document.head.append(h('style', { html: MOCK_CSS }))
const S = createStore(), root = $('#app'), ui = { at: 'table', open: null, pending: null, mode: 'phone' }, fill = (el, ...k) => el.replaceChildren(...k.flat(9).filter((x) => x != null && x !== false))
const isDay = () => document.documentElement.dataset.theme === 'day'
const gl = h('canvas.gl', { 'aria-hidden': 'true' }), compass = h('nav.compass', { 'aria-label': 'Куди дивитись' }), table = h('main.table', { 'aria-label': 'Стіл: сьогодні' }), chart = h('section.chart', { 'aria-label': 'Карта: цілі' }), sonar = h('section.sonar', { 'aria-label': 'Ехолот: усі справи' }), bar = h('div.bar', { role: 'region', 'aria-label': 'Голос по радіо' }), veil = h('div.veil')
root.append(gl, chart, sonar, table, compass, bar, veil)
const room = createRoom(gl), M = {}
function measure() {
  const W = innerWidth, H = innerHeight, mode = W >= 1060 ? 'desk' : W >= 700 ? 'tablet' : 'phone'; ui.mode = root.dataset.mode = mode
  const box = mode === 'phone' ? { x: 12, y: 62, w: W - 24, h: H - 82, fov: 62 } : mode === 'tablet' ? { x: 60, y: 90, w: W - 120, h: H - 160, fov: 58 } : { x: (W - 1000) / 2, y: 92, w: 1000, h: H - 150, fov: 50 }
  Object.assign(M, { W, H, box }); for (const el of [chart, sonar]) Object.assign(el.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' }); room.size(W, H, { chart: box, sonar: box })
}
const VIEW = { table: () => (ui.mode === 'phone' ? { yaw: YAW.table, pitch: -0.27, fov: 66, z: 0.75, x: 0.36 } : ui.mode === 'tablet' ? { yaw: 0, pitch: -0.27, fov: 60, z: 0.6, x: 0.2 } : { yaw: 0, pitch: -0.25, fov: 47, z: 0.2, x: 0.1 }), chart: () => ({ yaw: YAW.chart, pitch: 0, fov: M.box.fov, z: 0, x: 0 }), sonar: () => ({ yaw: YAW.sonar, pitch: 0, fov: M.box.fov, z: 0, x: 0 }), bunk: () => ({ yaw: YAW.bunk, pitch: -0.24, fov: ui.mode === 'phone' ? 66 : 52, z: -0.7, x: 0 }), charm: () => ({ yaw: 0, pitch: 0.2, fov: ui.mode === 'phone' ? 34 : 24, z: 0, x: 0.2 }) }
function look(at, now) { ui.at = at; ui.open = null; root.dataset.at = at; setBar(null); [[table, 'table'], [chart, 'chart'], [sonar, 'sonar']].forEach(([e, k]) => { e.inert = k !== at }); room.look(VIEW[at](), now); marks() }

// ---------- компас: назви стоять на своїх сторонах і їдуть разом із поглядом ----------
const SIDES = [['chart', 'Карта'], ['table', 'Стіл'], ['sonar', 'Ехолот']]
compass.append(h('i', { 'aria-hidden': 'true' }), ...SIDES.map(([k, n]) => h('button', { type: 'button', 'data-k': k, onclick: () => look(k) }, n)))
function marks(yaw = room.yaw) { const step = ui.mode === 'phone' ? 122 : 190; compass.querySelectorAll('button').forEach((b) => { let d = YAW[b.dataset.k] - yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; b.style.transform = `translateX(${(-d / (Math.PI / 2)) * step}px) translateX(-50%)`; b.style.opacity = Math.abs(d) > 2.6 ? 0 : 1; b.toggleAttribute('aria-current', b.dataset.k === ui.at) }); const near = (k) => Math.abs(YAW[k] - yaw) < 0.03; chart.classList.toggle('on', near('chart')); sonar.classList.toggle('on', near('sonar')) }
room.onframe = (st) => marks(st.yaw)
let sw = null // провести пальцем по кімнаті: погляд іде за пальцем
gl.addEventListener('pointerdown', (e) => { sw = { x: e.clientX, y0: room.yaw }; gl.setPointerCapture(e.pointerId) }); gl.addEventListener('pointermove', (e) => { if (!sw) return; const d = (e.clientX - sw.x) / M.W; sw.x = e.clientX; room.nudge(d * 1.5) }); gl.addEventListener('pointerup', () => { if (!sw) return; const moved = room.yaw - sw.y0, i = SIDES.findIndex(([k]) => k === ui.at); sw = null; look(Math.abs(moved) > 0.22 && SIDES[i + (moved > 0 ? -1 : 1)] ? SIDES[i + (moved > 0 ? -1 : 1)][0] : ui.at === 'bunk' ? 'table' : ui.at) })
addEventListener('keydown', (e) => { if (/INPUT/.test(e.target.tagName)) return; const i = SIDES.findIndex(([k]) => k === ui.at); if (e.key === 'ArrowLeft' && i > 0) look(SIDES[i - 1][0]); if (e.key === 'ArrowRight' && i >= 0 && i < 2) look(SIDES[i + 1][0]); if (e.key === 'Escape') { if (ui.open) openCard(null); else if (veil.childElementCount) uncover(); else if (!ui.pending) setBar(null) } })

// ---------- стіл: рука карток ----------
const cap = () => S.state.cap, pips = (m) => h('span.pips', { 'aria-hidden': 'true' }, Array.from({ length: Math.min(8, Math.max(1, Math.round(m / 30))) }, () => h('i')))
function cardFace(t, big) { const g = S.goal(t.goal), f = S.forecast(t); return [h('span.rank', {}, fmt(f)), h('b', {}, t.title), big && t.step && h('span.step', {}, `Перший рух: ${t.step.toLowerCase()}`), h('span.foot', {}, g ? (big ? `${g.name}, ${g.parts[t.part].toLowerCase()}` : g.name) : 'Вільна справа'), pips(f)] }
function cardEl(t) {
  const r = rng(t.id), el = h('article.card', { 'data-key': t.id, 'data-id': t.id, class: `card${ui.pending === t.id ? ' pending' : ''}`, style: { '--a': ((r() - 0.5) * 5).toFixed(1) + 'deg', '--y': Math.round((r() - 0.5) * 10) + 'px' } }, h('button.face', { type: 'button', onclick: () => openCard(t.id) }, cardFace(t)), h('button.punch', { type: 'button', 'aria-label': `Готово: ${t.title}`, onclick: () => !ui.pending && close(t.id) }))
  dragIt(el, t, true); return el
}
function renderTable() {
  const today = S.today(), live = today.filter((t) => t.state === 'plan'), done = today.filter((t) => t.state === 'done'), left = cap() - S.load()
  const words = left < 0 ? `Терези впали: зайві ${fmt(-left)}` : left === 0 ? 'Терези рівно' : live.length + done.length ? `На терезах ще місце: ${fmt(left)}` : `Стіл порожній, місця на ${fmt(cap())}`
  const sug = !live.length && !done.length ? S.suggest() : []
  fill(table, h('header', {}, h('h1', {}, S.state.date), h('p', { class: left < 0 ? 'warn' : '' }, words)), h('div.hand', { class: `hand n${live.length}` }, live.map(cardEl), sug.map((t) => h('button.card.ghosty', { type: 'button', onclick: () => put(t.id) }, h('span.face', {}, cardFace(t)))), live.length < 6 && left >= 15 && !ui.pending && live.length + done.length > 0 && h('button.slot', { type: 'button', onclick: () => look('sonar') }, 'Ще одна з ехолота')),
    h('footer', {}, h('button', { type: 'button', onclick: tired }, 'Мало сил'), done.length > 0 && h('button.log', { type: 'button', onclick: journal }, `Журнал: ${done.length}`), h('button', { type: 'button', onclick: sleep }, 'Погасити лампу')))
  room.setLoad(today.flatMap((t) => Array(Math.max(1, Math.round(S.forecast(t) / 30))).fill(t.state)), S.load() / cap())
}
function openCard(id) { // розкрита картка: велика, дії поруч
  ui.open = id; if (!id) { veil.className = 'veil'; veil.replaceChildren(); return }
  const t = S.task(id), from = $(`[data-id="${id}"]`, root)?.getBoundingClientRect(), shut = () => openCard(null), big = h('div.bigcard', {}, cardFace(t, true)), idea = t.state === 'idea'
  cover('open', big, h('div.acts', {}, idea ? act('На стіл', () => { shut(); put(id) }, { main: true }) : act('Почати', () => { shut(); focus(id) }, { main: true }), act('Розрізати', () => { shut(); cut(id) }), idea ? act('Відпустити', () => { shut(); S.release(id); renderSonar() }) : act('Назад у море', () => { shut(); back(id) }), t.back >= 3 && act('Чому не йде?', () => { shut(); stuck(id) })), h('button.txt', { type: 'button', onclick: shut }, 'Закрити'))
  const b = big.getBoundingClientRect(); if (from && !calm()) big.animate([{ transform: `translate(${from.left + from.width / 2 - b.left - b.width / 2}px, ${from.top + from.height / 2 - b.top - b.height / 2}px) scale(${from.width / b.width}, ${from.height / b.height})` }, { transform: 'none' }], { duration: 300, easing: SPRING })
}

// ---------- карта: ціль є маршрутом, напрямок островом ----------
function renderChart() {
  const w = M.box.w - 28, wide = ui.mode !== 'phone', goals = S.state.goals
  fill(chart, h('h2', {}, 'Карта'), h('div.routes', {}, goals.map((g) => {
    const n = g.parts.length, H = wide ? 190 : 176, r = rng(g.id + '3'), pt = (i) => [(i + 0.5) * (w / n), (wide ? 62 : 48) + (i % 2 ? 20 : -2) + (r() - 0.5) * 8], P = g.parts.map((_, i) => pt(i)), st = g.parts.map((_, i) => { const l = S.partTasks(g.id, i), d = l.filter((t) => t.state === 'done').length; return { l, d, all: d > 0 && d === l.length, now: l.some((t) => t.state === 'plan') } }), cur = Math.max(0, st.findIndex((s) => !s.all))
    const blob = (x, y, s) => { const R = wide ? 25 : 17; return `<path class="${s.all ? 'full' : s.d ? 'half' : 'none'}" d="M${Array.from({ length: 9 }, (_, k) => { const a = (k / 9) * 6.283, q = R * (0.75 + r() * 0.4); return `${(x + Math.cos(a) * q * 1.15).toFixed(0)} ${(y + Math.sin(a) * q * 0.8).toFixed(0)}` }).join('L')}Z"/>` }
    const line = (a, b) => P.slice(a, b + 1).map((p) => p.map((v) => v.toFixed(0)).join(' ')).join('L')
    const svg = `<svg viewBox="0 0 ${w} ${H - 44}" width="${w}" height="${H - 44}" aria-hidden="true"><path class="way" d="M${line(0, n - 1)}"/>${cur ? `<path class="gone" d="M${line(0, cur)}"/>` : ''}${P.map(([x, y], i) => blob(x, y, st[i])).join('')}<path class="ship" d="M${P[cur][0] - 9} ${P[cur][1] - (wide ? 34 : 26)}h18l-4 7h-10zM${P[cur][0] - 1} ${P[cur][1] - (wide ? 50 : 42)}v14l9 0z"/></svg>`
    return h('section', { style: { height: H + 'px' } }, h('h3', {}, g.name, h('small', {}, g.done)), h('div.sea', { html: svg }), P.map(([x, y], i) => h('button', { type: 'button', class: `isle${st[i].now ? ' now' : ''}`, style: { left: x + 'px', top: y + (wide ? 34 : 30) + 'px', width: w / n + 'px' }, onclick: () => isle(g, i) }, h('span', {}, g.parts[i]))))
  }), h('section.port', {}, h('h3', {}, 'Порт', h('small', {}, 'тіло, дім і гроші')), h('div.row', {}, S.state.base.parts.map((p, i) => h('button', { type: 'button', onclick: () => isle(S.state.base, i) }, p))))))
}
function isle(g, i) { const l = S.partTasks(g.id, i); setBar([h('p.bar-t', {}, `${g.name}: ${g.parts[i].toLowerCase()}`), l.length ? h('div.lis', {}, l.map((t) => h('button', { type: 'button', class: `li ${t.state}`, onclick: () => t.state !== 'done' && openCard(t.id) }, h('span', {}, t.title), h('small', {}, { done: 'зроблено', plan: 'на столі', idea: fmt(S.forecast(t)) }[t.state])))) : h('p.bar-s', {}, 'Тут ще нічого не заплановано.'), h('div.acts', {}, act('Згорнути', () => setBar(null)))]) }

// ---------- ехолот: піксельний екран, відстань від центру є віком ----------
const px = h('canvas.scope', { 'aria-hidden': 'true' }), input = h('input', { type: 'text', placeholder: 'Спіймати думку', 'aria-label': 'Нова думка', autocomplete: 'off', enterkeyhint: 'done', onkeydown: (e) => { const v = input.value.trim(); if (e.key === 'Enter' && v) { S.add(v[0].toUpperCase() + v.slice(1)); input.value = ''; renderSonar(); sound.play(880, { type: 'square', ms: 60, vol: 0.05 }); say('Думка на екрані') } } }), list = h('div.list')
sonar.append(h('div.scr', {}, h('div.dial', {}, input, px), list))
function blip(t) { const a = rng(t.id + 'b')() * 6.283, d = t.wait ? 0.5 : clamp(0.14 + Math.sqrt(t.age / 60) * 0.86, 0.1, 0.95); return [0.5 + Math.cos(a) * d * 0.47, 0.5 + Math.sin(a) * d * 0.47] }
function drawScope(hot) {
  const pool = S.pool(), N = 96, g = px.getContext('2d'); px.width = px.height = N; g.fillStyle = '#0b1d18'; g.fillRect(0, 0, N, N); const ring = (R, c) => { g.fillStyle = c; for (let i = 0; i < R * 9; i++) { const a = (i / (R * 9)) * 6.283; g.fillRect(Math.round(47.5 + Math.cos(a) * R), Math.round(47.5 + Math.sin(a) * R), 1, 1) } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = x - 47.5, dy = y - 47.5, R = Math.hypot(dx, dy); if (R < 46) { const a = (Math.atan2(dy, dx) + 6.283) % 6.283, s = clamp((a - 4.4) / 0.9); g.fillStyle = s > 0 && s < 1 && (x + y * 3) % 4 < s * 3 ? '#1c5a41' : '#0f2a22'; g.fillRect(x, y, 1, 1) } } ring(46, '#3f9468'); ring(31, '#24573f'); ring(16, '#24573f'); g.fillStyle = '#24573f'; g.fillRect(47, 2, 1, 92); g.fillRect(2, 47, 92, 1)
  for (const t of pool) { const [x, y] = blip(t), s = t.est >= 120 ? 5 : t.est >= 45 ? 4 : 3, X = Math.round(x * N - s / 2), Y = Math.round(y * N - s / 2); g.fillStyle = t.id === hot ? '#fff6c8' : t.age >= 30 ? '#4d8f6c' : t.age >= 14 ? '#69c18e' : '#a5ffc4'; g.fillRect(X, Y, s, s); if (t.id === hot) { g.fillRect(X - 3, Y - 3, 3, 1); g.fillRect(X - 3, Y - 3, 1, 3); g.fillRect(X + s, Y + s + 2, 3, 1); g.fillRect(X + s + 2, Y + s, 1, 3) } }
}
function renderSonar() {
  drawScope(); const pool = S.pool(), groups = [['Поруч', (t) => t.age < 14], ['Далеко', (t) => t.age >= 14 && t.age < 30], ['Майже не чути', (t) => t.age >= 30]]; const y = list.scrollTop
  fill(list, groups.map(([n, f]) => { const l = pool.filter(f); return l.length && [h('h3', {}, n), l.map((t) => { const el = h('div.echo', { 'data-id': t.id, 'data-key': 'e' + t.id }, h('button', { type: 'button', onclick: () => openCard(t.id), onpointerenter: () => ui.hot !== t.id && scope(t.id), onfocus: () => scope(t.id) }, h('b', {}, t.title), h('small', {}, S.goal(t.goal)?.name ?? '', ' ', fmt(S.forecast(t))))); dragIt(el, t, false); return el })] })); list.scrollTop = y
}
function scope(id) { ui.hot = id; drawScope(id) }

// ---------- голос по радіо й дії ----------
function setBar(c) { if (!c) { bar.classList.remove('open'); bar.inert = true; return } bar.inert = false; bar.replaceChildren(h('div.bar-in', {}, c)); bar.classList.add('open') }
const act = (label, fn, o = {}) => h('button.act', { type: 'button', class: `act ${o.main ? 'main' : ''}`, onclick: fn }, h('span', {}, label), o.note && h('small', {}, o.note))
const voice = (text) => h('div.voice', {}, h('span', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 40 40" width="40" height="40"><path fill="currentColor" d="M4 12h32v24H4zM28 2h3v12h-3z"/><path fill="none" stroke="var(--slab)" stroke-width="2.500" d="M9 18h13M9 23h13M9 28h13"/><path fill="var(--red)" d="M27 18h6v6h-6z"/></svg>' }), h('p', {}, text))
async function put(id, at, asked) {
  const t = S.task(id); if (ui.at !== 'table') { look('table'); await wait(calm() ? 0 : 420) } if (t.fresh && !asked) return weigh(id)
  const f = S.fits(t); if (f.hard) return setBar([voice(`«${t.title}» важить ${fmt(S.forecast(t))}. Сьогодні терези такого не втримають.`), h('div.acts', {}, act('Розрізати', () => cut(id), { main: true }), act('Лишити в морі', () => setBar(null)))])
  if (f.over > 0) ui.pending = id; flip(table, () => { S.plan(id, at); renderTable() }); renderSonar(); renderChart(); const el = $(`.card[data-id="${id}"]`, table); if (el && !calm()) el.animate([{ transform: 'translateY(-150px) rotate(9deg) scale(1.12)', opacity: 0 }, { transform: 'translateY(var(--y)) rotate(var(--a))', opacity: 1 }], { duration: 320, easing: SPRING }); sound.play(150, { ms: 90, noise: 0.12 })
  if (ui.pending) overload(id, S.load() - cap()); else { setBar(null); say($('header p', table).textContent) }
}
function overload(id, by) { const undo = () => { ui.pending = null; S.unplan(id, false); renderTable(); renderSonar(); setBar(null) }, sw2 = S.swapFor(by).find((t) => t.id !== id); setBar([voice(`Терези впали. Зайві ${fmt(by)}.`), h('div.acts.grid', {}, sw2 && act(`Прибрати «${sw2.title}»`, () => { ui.pending = null; back(sw2.id); setBar(null) }, { note: `мінус ${fmt(S.forecast(sw2))}` }), act('Розрізати нову', () => { ui.pending = null; S.unplan(id, false); renderTable(); cut(id) }, { note: 'сьогодні лише половинка' }), act('Хай лежить', () => { ui.pending = null; renderTable(); setBar([voice(`Прийняв. Завтра гирка легша на ${fmt(by)}.`), h('div.acts', {}, act('Гаразд', () => setBar(null), { main: true }))]) }, { note: `завтра на ${fmt(by)} менше` }), act('Не брати', undo))]); say(`Зайві ${fmt(by)}`) }
function back(id) { const el = $(`.card[data-id="${id}"]`, table), fin = () => { flip(table, () => { S.unplan(id); renderTable() }); renderSonar(); renderChart() }; if (!el || calm()) return fin(); el.animate([{}, { transform: `translateX(${M.W}px) rotate(20deg)`, opacity: 0.4 }], { duration: 260, easing: 'cubic-bezier(.4,0,.8,.6)' }).finished.then(fin) }
function weigh(id) { const t = S.task(id), pick = (m) => { t.est = m; const f = S.forecast(t); setBar([voice(m <= 15 ? 'Прийняв, дрібне.' : `Чую ${fmt(m)}. Минулого разу «Подарунок братові» теж був на пів години, а забрав 55 хв.`), h('div.acts', {}, act(fmt(f), () => put(id, null, true), { main: true, note: 'як радить голос' }), m > 15 && act(fmt(m), () => { t.type = 'talk'; t.est = m / 1.1; put(id, null, true) }, { note: 'як кажу я' }))]) }; setBar([h('p.bar-t', {}, `Скільки забере «${t.title}»?`), h('div.sizes', {}, [15, 30, 60, 120, 240].map((m) => h('button', { type: 'button', onclick: () => pick(m) }, fmt(m))))]) }
function cut(id) { const t = S.task(id), ins = ['Дізнатись, що саме потрібно', 'Зробити першу частину', 'Перевірити й віддати'].map((v) => h('input', { type: 'text', value: v })); setBar([h('p.bar-t', {}, `Розрізати «${t.title}»`), h('div.cuts', {}, ins.map((n, i) => h('label', {}, h('small', {}, i ? 'потім' : 'сьогодні'), n))), h('div.acts', {}, act('Розрізати', () => { const was = t.state, p = S.cut(id, ins.map((x) => x.value.trim()).filter(Boolean)); setBar(null); if (was === 'plan') { renderTable(); renderSonar() } else put(p[0].id, null, true) }, { main: true }), act('Лишити цілою', () => setBar(null)))]) }
function stuck(id) { const t = S.task(id); setBar([voice(`«${t.title}» тричі поверталась у море. Що заважає?`), h('div.lis', {}, CAUSES.map((c) => h('button.li.idea', { type: 'button', onclick: () => { t.back = 0; if (c.id === 'big') cut(id); else if (c.id === 'gone') { S.release(id); setBar(null); renderSonar() } else if (c.id === 'no') { t.est = 15; put(id, null, true) } else setBar(null) } }, h('span', {}, c.name), h('small', {}, c.act))))]) }

// ---------- закриття: компостер пробиває картку, вона йде в журнал, вага лишається ----------
async function close(id) {
  const t = S.task(id), el = $(`.card[data-id="${id}"]`, table), f = S.forecast(t); if (!el || el.dataset.busy) return; el.dataset.busy = 1; setBar(null)
  const n = clamp(Math.round(f / 30), 1, 5); for (let i = 0; i < n; i++) { el.append(h('i.hole', { 'aria-hidden': 'true', style: { left: 14 + i * 17 + '%' } })); sound.play(240 * 1.12 ** i, { type: 'square', ms: 50, vol: 0.08, noise: 0.25 }); if (!calm()) { el.animate([{ transform: 'translateY(var(--y)) rotate(var(--a)) scale(.95)' }, { transform: 'translateY(var(--y)) rotate(var(--a))' }], { duration: 90 }); await wait(84) } }
  const r = el.getBoundingClientRect(), L = { x: M.W / 2, y: M.H - 40 }; if (!calm()) await el.animate([{ transform: 'translateY(-26px) rotate(0deg) scale(1.05)' }, { transform: `translate(${L.x - r.left - r.width / 2}px, ${L.y - r.top - r.height / 2}px) scale(.24) rotate(-14deg)`, opacity: 0.6 }], { duration: 380, easing: 'cubic-bezier(.5,0,.5,1)' }).finished
  S.close(id); flip(table, renderTable); renderChart(); say(`Готово: ${t.title}`)
  const pickd = (m, w) => { t.actual = Math.max(5, Math.round((f * m) / 5) * 5); renderTable(); setBar([h('p.bar-t', {}, t.title), h('p.eq', {}, `Казав ${fmt(t.est)}. Голос ${fmt(f)}. Вийшло ${fmt(t.actual)}.`), h('p.bar-s', {}, w), h('div.acts', {}, act('Далі', () => setBar(null), { main: true }))]) }
  setBar([h('p.bar-t', {}, `Скільки забрало «${t.title}»?`), h('div.acts', {}, act(`Десь ${fmt(f)}`, () => pickd(1, 'Голос угадав.')), act('Довше', () => pickd(1.4, 'Наступну таку голос зважить важчою.')), act('Швидше', () => pickd(0.65, 'Голос помилився й запам’ятав.')))])
}
function journal() { setBar([h('p.bar-t', {}, 'Судновий журнал'), h('div.lis', {}, S.today().filter((t) => t.state === 'done').map((t) => h('div.li.done', {}, h('span', {}, t.title), h('small', {}, fmt(t.actual))))), h('p.bar-s', {}, 'Їхня вага лишається на терезах до ранку.'), h('div.acts', {}, act('Згорнути', () => setBar(null)))]) }

// ---------- перетягування ----------
let ghost = null
function dragIt(el, t, mine) {
  draggable(el, { start: ({ x, y }) => { setBar(null); ghost = h('div.ghost', {}, h('div.card', {}, h('span.face', {}, cardFace(t)))); root.append(ghost); el.style.opacity = 0.2; root.classList.add('dragging'); if (!mine && ui.at !== 'table') { ui.at = 'table'; root.dataset.at = 'table'; table.inert = false; room.look(VIEW.table()) } go(x, y) }, move: ({ x, y }) => go(x, y),
    end: ({ x, y, cancel }) => { ghost.remove(); ghost = null; el.style.opacity = ''; root.classList.remove('dragging'); if (cancel) return mine ? 0 : look('sonar'); if (mine && x > M.W - (ui.mode === 'phone' ? 46 : 120)) return back(t.id); const o = [...table.querySelectorAll('.hand .card:not(.ghosty)')].filter((e) => e.dataset.id !== t.id); let i = o.findIndex((e) => { const q = e.getBoundingClientRect(); return y < q.bottom && x < q.left + q.width / 2 }); if (i < 0) i = o.length; const doneN = S.today().filter((q) => q.state === 'done').length; if (mine) { S.unplan(t.id, false); flip(table, () => { S.plan(t.id, i + doneN); renderTable() }) } else put(t.id, i + doneN) } })
}
function go(x, y) { ghost.style.transform = `translate(${x - ghost.offsetWidth / 2}px, ${y - ghost.offsetHeight * 0.7}px) rotate(3deg)` }

// ---------- поверх кімнати ----------
function cover(cls, ...kids) { veil.className = `veil ${cls}`; fill(veil, kids); anim(veil, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 }); $('button', veil)?.focus({ preventScroll: true }) }
function uncover() { veil.className = 'veil'; veil.replaceChildren(); ui.open = null; root.classList.remove('dark'); room.light(1) }
function focus(id) { const t = S.task(id); room.light(0.5); room.look({ ...VIEW.table(), fov: VIEW.table().fov * 0.72, pitch: VIEW.table().pitch - 0.06 }); cover('focus', h('div.bigcard', {}, cardFace(t, true), h('p.clock', {}, 'Щойно почато')), h('div.acts', {}, act('Готово', () => { uncover(); look('table'); close(id) }, { main: true }), act('Відкласти', () => { uncover(); look('table') }))) }
function tired() { const t = S.easy()[0]; setBar(null); room.light(0.35); cover('tired', h('h2', {}, 'Мало сил'), h('p', {}, 'Лампу прикручено. На столі лише одна картка, і ту можна не брати.'), h('button.bigcard.small', { type: 'button', onclick: () => { uncover(); if (t.state !== 'plan') S.plan(t.id, 0); renderTable(); focus(t.id) } }, cardFace(t)), h('div.acts', {}, act('Погасити лампу', () => { uncover(); sleep() }), act('Назад до столу', uncover))) }
function sleep() { setBar(null); const done = S.today().filter((t) => t.state === 'done'); S.state.tasks.forEach((t) => { if (t.state === 'plan') t.state = 'idea'; if (t.state === 'done') t.today = false }); look('bunk'); renderTable(); renderSonar(); root.classList.add('dark'); room.light(0.1); cover('rest', h('h2', {}, 'Лампу погашено'), done.length ? h('ul', {}, done.map((t) => h('li', {}, t.title))) : h('p', {}, 'У журналі порожньо, і так буває.'), h('p', {}, 'Голос замовк до ранку.'), h('button.txt', { type: 'button', onclick: () => { uncover(); look('table') } }, 'Засвітити знову')) }
async function finish(id) { const g = S.goal(id); S.state.tasks.filter((t) => t.goal === id).forEach((t) => { t.state = 'done'; t.today = false; t.actual ??= t.est }); look('charm'); root.classList.add('dark'); table.inert = true; await wait(calm() ? 0 : 500); S.state.harbour.push({ id, name: g.name }); room.setCharms(S.state.harbour.length); sound.play(520, { ms: 500, vol: 0.1 }); cover('gone', h('h2', {}, `«${g.name}» дійшла`), h('p', {}, `${g.done[0].toUpperCase()}${g.done.slice(1)}. На вікні новий оберіг.`), h('div.acts', {}, act('До столу', () => { S.state.goals = S.state.goals.filter((x) => x !== g); S.state.tasks = S.state.tasks.filter((t) => t.goal !== id); uncover(); all(); look('table') }, { main: true }))) }

// ---------- запуск ----------
function all() { renderTable(); renderChart(); renderSonar(); room.setCharms(S.state.harbour.length) }
function clean(next) { uncover(); setBar(null); ui.pending = null; S.reset(next ?? seed()); measure(); all(); look('table', true) }
addEventListener('resize', () => { measure(); all(); look(ui.at, true) }); addEventListener('themechange', () => { room.theme(isDay()); all() })
const by = (s) => S.state.tasks.find((t) => t.title.startsWith(s))
room.theme(false); clean()
mockPanel([
  { id: 'day', name: 'Стіл: чотири картки', run: () => clean() },
  { id: 'done', name: 'Справу закрито', run: () => { clean(); S.close(by('Зарядка').id); renderTable(); close(by('Полагодити імпорт').id) } },
  { id: 'open', name: 'Розкрита картка', run: () => { clean(); openCard(by('Написати вступ').id) } },
  { id: 'over', name: 'Перевантаження', run: () => { clean(); put(by('Перевірити дослід').id, null, true) } },
  { id: 'measure', name: 'Голос по радіо', run: () => { clean(); weigh(by('Подарунок').id); bar.querySelectorAll('.sizes button')[1].click() } },
  { id: 'focus', name: 'Одна справа (таймер)', run: () => { clean(); focus(by('Написати вступ').id) } },
  { id: 'low', name: 'Мало сил', run: () => { clean(); tired() } },
  { id: 'evening', name: 'Лампу погашено', run: () => { clean(); ['Зарядка', 'Полагодити імпорт', 'Написати вступ'].forEach((s) => S.close(by(s).id)); sleep() } },
  { id: 'empty', name: 'Порожній стіл', run: () => { const s = seed(); s.tasks = s.tasks.filter((t) => t.state !== 'plan'); clean(s) } },
  { id: 'sea', name: 'Ехолот: усі справи', run: () => { clean(); look('sonar', true) } },
  { id: 'goal', name: 'Карта: цілі', run: () => { clean(); look('chart', true) } },
  { id: 'isle', name: 'Один острів', run: () => { clean(); look('chart', true); isle(S.goal('dyplom'), 2) } },
  { id: 'launch', name: 'Ціль завершено', run: () => { clean(); finish('hra') } },
], { about: 'Ця панель не є частиною програми. Вона веде станами макета.' })
Object.assign(window, { S, ui, room, by })
