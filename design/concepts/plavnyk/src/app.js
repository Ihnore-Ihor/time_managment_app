import { h, $, wait, clamp, anim, flip, EASE, SPRING, calm, draggable, say, sound, mockPanel, MOCK_CSS, rng } from '../../../shared/ui.js'
import { createStore, seed, fmt, CAUSES } from '../../../shared/core.js'
import { createScene } from './scene.js'
import { createSea, MASKS } from './pixel.js'
import { bone } from '../../../shared/bone.js'

document.head.append(h('style', { html: MOCK_CSS }))
const store = createStore(), S = store, root = $('#app')
const ui = { place: 'day', sel: null, pending: null, bar: null, boat: 'dyplom', sec: -1, focus: null, stuck: null, evening: false, tired: false, launched: null, mode: 'phone', drag: null }
const isDay = () => document.documentElement.dataset.theme === 'day'

// ---------- фактури ----------
function texture(w, hh, paint) { const c = document.createElement('canvas'); c.width = w; c.height = hh; paint(c.getContext('2d'), rng('tx' + w + hh)); return `url(${c.toDataURL()})` }
const WOOD = texture(420, 180, (g, r) => {
  g.fillStyle = '#a9835a'; g.fillRect(0, 0, 420, 180)
  for (let y = 0; y < 180; y += 2) { g.fillStyle = `rgba(${r() > 0.5 ? '58,36,20' : '222,178,124'},${0.05 + r() * 0.13})`; let x = 0; g.beginPath(); g.moveTo(0, y); while (x < 420) { x += 20 + r() * 40; g.lineTo(x, y + Math.sin(x * 0.02 + y * 0.07) * 3 + r() * 1.4) } g.lineTo(420, y + 2); g.lineTo(0, y + 1.6); g.fill() }
  for (const [x, y] of [[92, 48], [310, 128]]) for (let k = 9; k > 0; k--) { g.fillStyle = k % 2 ? 'rgba(66,40,22,.2)' : 'rgba(176,134,92,.5)'; g.beginPath(); g.ellipse(x, y, k * 2.8, k * 1.1, 0.05, 0, 7); g.fill() }
})
const FIBRE = texture(260, 260, (g, r) => { for (let i = 0; i < 420; i++) { g.strokeStyle = `rgba(${r() > 0.5 ? '60,48,30' : '255,255,255'},${0.03 + r() * 0.05})`; g.beginPath(); const x = r() * 260, y = r() * 260; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 26, y + (r() - 0.5) * 12); g.stroke() } })
const BLOT = texture(520, 520, (g, r) => { for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(${r() > 0.45 ? '255,255,255' : '0,0,0'},${0.018 + r() * 0.03})`; const x = r() * 520, y = r() * 520; g.beginPath(); for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28, q = 40 + r() * 100; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.7) } g.fill() } })
// маска, за якою папір розсипається: що нижче риски, то менше його лишається
const MELT = texture(480, 240, (g, r) => { for (let y = 0; y < 30; y++) for (let x = 0; x < 60; x++) if (r() < 0.12 + (y / 30) ** 0.7 * 0.8) g.fillRect(x * 8, y * 8, 8, 8) })
for (const [k, v] of [['--melt', MELT], ['--wood', WOOD], ['--fibre', FIBRE], ['--blot', BLOT]]) document.documentElement.style.setProperty(k, v)

// ---------- дрібні малюнки ----------
const HULL = (n = 5) => { const f = (t) => (t < 0.55 ? Math.sin((t / 0.55) * Math.PI / 2) ** 0.72 : 1 - 0.32 * ((t - 0.55) / 0.45) ** 2); return f }
function hullGlyph(parts, on = -1, fill = null, w = 18, hh = 30) {
  const f = HULL(), n = parts, W = 20, H = 34, x = (t, s) => 10 + s * 9 * f(t), rows = []
  for (let i = 0; i < n; i++) { // відсік 0 біля корми (внизу), останній біля носа (вгорі)
    const a = 1 - (i + 1) / n, b = 1 - i / n, m = (a + b) / 2, y = (t) => 1 + t * (H - 2), g = 0.012
    const d = `M${x(a + g, -1)} ${y(a + g)}L${x(a + g, 1)} ${y(a + g)}L${x(m, 1)} ${y(m)}L${x(b - g, 1)} ${y(b - g)}L${x(b - g, -1)} ${y(b - g)}L${x(m, -1)} ${y(m)}Z`
    rows.push(`<path d="${d}" class="${i === on ? 'on' : ''}" style="--f:${fill ? fill[i] : 0}"/>`)
  }
  return h('span.hull', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 ${W} ${H}" width="${w}" height="${hh}">${rows.join('')}</svg>` })
}
const RULE_ICON = '<svg viewBox="0 0 40 28" width="34" height="24" aria-hidden="true"><path fill="var(--brass)" d="M1 20 12 3 16 5.500 5 22.500Z"/><path fill="var(--brass-lo)" d="M12 3 25 21 21.500 23.500 10 7Z"/><path fill="var(--brass)" d="M21 21 33 4 37 6.500 25 23.500Z"/><path fill="var(--ink)" d="M8.300 12.200l2 1.300-.6.900-2-1.300zM6 15.600l1.200.8-.6.900-1.200-.8zM28.300 13.200l2 1.300-.6.900-2-1.300zM26 16.600l1.200.8-.6.900-1.200-.8zM15.500 11.500l1.700-1.200.6.900-1.700 1.200z"/></svg>'
const EVENING_ART = `<svg class="eve-art" viewBox="0 0 200 74" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="bevel"><path d="M4 60H60L66 56H128L134 60H196"/><path d="M72 56V32L92 18 112 32V56M66 35 92 15 118 35M100 24V13H106V28"/><path d="M84 56V42H96V56"/><path d="M150 60 145 52H178L172 60M160 52V24L174 46H160"/><path d="M8 67H40M52 67H96M112 67H140M152 67H190"/></g><path class="win" d="M101 38H109V46H101Z"/></svg>`

// ---------- каркас ----------
const gl = h('canvas.gl', { 'aria-hidden': 'true' }), lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lines.setAttribute('class', 'lines')
const yard = h('section.yard', { 'aria-label': 'Верф: цілі' }, gl, lines, h('div.yard-ui'))
const sheet = h('section.sheet', { 'aria-label': 'Сьогодні' }), sea = h('section.sea', { 'aria-label': 'Вода: усі справи' }), bar = h('div.bar', { role: 'region', 'aria-label': 'Дії' })
const over = h('div.over')
root.append(yard, sheet, sea, bar, over)
const scene = createScene(gl)
const pix = h('canvas.pix', { 'aria-hidden': 'true' }), seaBody = h('div.sea-body'), water = createSea(pix)
const input = h('input.add', { type: 'text', placeholder: 'Кинь у воду, що в голові', 'aria-label': 'Нова думка', enterkeyhint: 'done', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter' && input.value.trim()) addThought(input.value.trim()) }, onfocus: () => root.classList.add('typing'), onblur: () => root.classList.remove('typing') })
const seaHead = h('div.sea-head', {}, input, h('button.sea-open', { type: 'button', onclick: () => go(ui.place === 'sea' ? 'day' : 'sea') }))
sea.append(pix, seaBody, seaHead)

// ---------- розміри ----------
const M = { W: 0, H: 0, yard: 132, sea: 92, peek: 62, sx: 0, dw: 0, ppm: 2 }
function measure() {
  M.W = innerWidth; M.H = innerHeight
  ui.mode = M.W >= 1060 ? 'desk' : M.W >= 700 ? 'tablet' : 'phone'
  root.dataset.mode = ui.mode
  M.yard = ui.mode === 'phone' ? 128 : Math.round(M.H * 0.27); M.sea = ui.mode === 'phone' ? 84 : 112; M.peek = 62
  M.sx = Math.round(clamp(M.W * 0.235, 268, 350)); M.dw = Math.round(clamp(M.W * 0.385, 430, 580))
  for (const [k, v] of Object.entries({ yard: M.yard, sea: M.sea, peek: M.peek, sx: M.sx, dw: M.dw })) root.style.setProperty(`--${k}`, v + 'px')
  scene.size(M.W, M.H); water.size(ui.mode === 'desk' ? M.sx : M.W, ui.mode === 'desk' ? M.H : M.H - M.peek, 3)
}
function yardRect() {
  if (ui.evening || ui.launched) return [0, 0, M.W, M.H]
  const sec = ui.sec >= 0
  if (ui.mode === 'desk') { const x = ui.place === 'yard' ? M.sx : M.sx + M.dw; return [x, 0, M.W - x - (sec && ui.place === 'yard' ? 380 : 0), ui.place === 'yard' ? M.H - 90 : sec ? M.H * 0.5 : M.H] }
  if (ui.place === 'yard') return sec ? [0, 40, M.W, M.H * 0.42] : [0, ui.mode === 'phone' ? 40 : 60, M.W, M.H - M.peek - (ui.mode === 'phone' ? 150 : 210)]
  return [0, 0, M.W, M.yard]
}

// ---------- човни з даних ----------
const planks = (g, p) => S.partTasks(g, p).map((t) => t.state)
function spec() {
  const st = S.state
  return { boats: st.goals.map((g) => ({ id: g.id, slip: g.slip, seed: g.id, sail: ui.launched === g.id ? 1 : 0, sections: g.parts.map((_, i) => ({ planks: planks(g.id, i) })) })), harbour: st.harbour.map((b, i) => ({ id: b.id, seed: b.id, sail: 1, sections: Array.from({ length: b.parts }, (_, k) => ({ planks: Array(4 + ((k + i) % 2)).fill('done') })) })) }
}
function aim(ms) {
  const g = S.goal(ui.boat), rect = yardRect()
  if (ui.evening) return scene.look({ rect, where: 'evening', slip: 0, sec: -1 }, ms ?? 1100)
  if (ui.launched) return
  if (ui.boat === 'harbour' || ui.boat === 'baza') return scene.look({ rect, where: ui.boat === 'baza' ? 'base' : 'harbour', slip: 0, sec: -1 }, ms)
  scene.look({ rect, where: 'boat', slip: g.slip, id: g.id, sec: ui.sec }, ms)
}

// ---------- аркуш дня ----------
const HALF = 30 // справа на 15 хв займає пів рядка
function boxes(list) {
  let y = 0, half = null; const out = []
  for (const t of list) {
    const f = S.forecast(t)
    if (f <= 15) { if (half) { out.push({ t, y: half.y, h: HALF, x: 1 }); half = null } else { half = { y }; out.push({ t, y, h: HALF, x: 0 }); y += HALF } } else { half = null; out.push({ t, y, h: f, x: null }); y += f }
  }
  return { out, end: y }
}
const cap = () => S.state.cap - (S.state.debt ?? 0)

function cardEl(b) {
  const { t } = b, done = t.state === 'done', cp = cap(), start = b.y, end = b.y + b.h, over = !done && end > cp, dream = !done && start >= cp - 1
  const g = S.goal(t.goal), small = b.h * M.ppm < (ui.mode === 'phone' ? 62 : 72), el = h('article.card', { 'data-key': t.id, 'data-id': t.id, style: { transform: `translateY(${Math.round(b.y * M.ppm)}px)`, height: Math.round(b.h * M.ppm - 5) + 'px', left: b.x === 1 ? '50.5%' : 0, width: b.x == null ? '100%' : '49.5%', '--seed': (rng(t.id)() - 0.5).toFixed(2) } })
  for (const [c, on] of Object.entries({ done, over, dream, small, half: b.x != null, sel: ui.sel === t.id, pending: ui.pending === t.id, run: ui.focus === t.id })) el.classList.toggle(c, !!on)
  const time = done ? (t.measured ? fmt(t.actual) : '') : fmt(S.forecast(t))
  const face = h('div.face', {},
    done ? h('span.nails', { 'aria-hidden': 'true' }, h('i'), h('i')) : h('button.nail', { type: 'button', 'aria-label': `Готово: ${t.title}`, onclick: (e) => { e.stopPropagation(); ui.pending ? 0 : close(t.id) } }),
    h('button.body', { type: 'button', 'aria-pressed': String(ui.sel === t.id), onclick: () => select(t.id) }, h('span.t', {}, t.title), !small && (g || t.stack) && h('span.w', {}, g && hullGlyph(g.parts.length, t.part), h('span', {}, g ? `${g.name}, ${g.parts[t.part].toLowerCase()}` : t.stack))),
    h('span.time', {}, time))
  el.append(face)
  if (over && !dream) el.append(h('span.melt', { 'aria-hidden': 'true', style: { top: Math.max(0, (cp - start) * M.ppm - 14) + 'px' } }))
  if (dream) el.append(h('span.melt.all', { 'aria-hidden': 'true' }))
  if (t.back >= 3 && !done) el.append(h('button.throat', { type: 'button', onclick: () => openStuck(t.id) }, 'Поверталась тричі. Чому?'))
  if (!done) dragCard(el, t)
  return el
}

function renderSheet() {
  const today = S.today(), { out, end } = boxes(today), cp = cap(), field = $('.field', sheet)
  const l = S.load(), left = cp - l, words = ui.pending || left < 0 ? `Понад метр на ${fmt(Math.max(5, -left))}` : left === 0 ? 'Аркуш повний' : today.length ? `Вільно ${fmt(left)}` : `Чистий аркуш, ${fmt(cp)}`
  const headH = 64, avail = (ui.mode === 'desk' ? M.H - 40 : M.H - M.yard - M.sea) - headH - 14, eve = ui.mode === 'phone' ? 82 : 108
  M.ppm = clamp((avail - eve) / S.state.cap, 1.62, 2.55)
  const body = h('div.sheet-in', {},
    h('header.head', {}, h('h1', {}, h('button.back', { type: 'button', onclick: () => go('day') }, S.state.date)), h('p.left', { class: `left s-${S.stage()}` }, words), h('button.low', { type: 'button', onclick: () => setTired(true) }, 'Мало сил')),
    h('div.scroll', {}, h('div.plan', { style: { height: Math.round(Math.max(cp + eve / M.ppm, end + 8) * M.ppm) + 'px' } },
      h('div.rule', { 'aria-hidden': 'true' }, Array.from({ length: S.state.cap / 60 }, (_, i) => h('span', { class: (i + 1) * 60 > cp ? 'link folded' : 'link', style: { height: 60 * M.ppm - 2 + 'px' } }, h('b', {}, String(i + 1))))),
      h('div.field', {}, out.map(cardEl), free(today, end, cp)),
      h('div.evening', { style: { top: Math.round(cp * M.ppm) + 'px', height: eve + 'px' }, html: EVENING_ART }, h('button.enough', { type: 'button', onclick: endDay }, 'Досить на сьогодні')))))
  const y = $('.scroll', sheet)?.scrollTop ?? 0
  sheet.replaceChildren(body); $('.scroll', sheet).scrollTop = y
  root.dataset.stage = l > cp ? 'over' : S.stage()
}
function free(today, end, cp) {
  if (cp - end < 30 || ui.pending) return null
  if (!today.length) return h('div.free.first', { style: { transform: `translateY(${Math.round(end * M.ppm)}px)`, height: Math.round((cp - end) * M.ppm - 6) + 'px' } }, h('p', {}, 'Ось що влізе сьогодні'), S.suggest().map((t) => h('button', { type: 'button', onclick: () => place(t.id) }, h('b', {}, t.title), h('small', {}, `${S.where(t)}. ${fmt(S.forecast(t))}`))), h('button.txt', { type: 'button', onclick: () => go('sea') }, 'Уся вода'))
  const el = h('button.free', { type: 'button', style: { transform: `translateY(${Math.round(end * M.ppm)}px)`, height: Math.round((cp - end) * M.ppm - 6) + 'px' }, onclick: () => openSuggest() }, h('span', {}, 'Покласти ще щось'))
  return el
}

// ---------- вода ----------
const ageWord = (t) => (t.fresh ? 'щойно' : t.wait ? 'чекає' : t.age >= 30 ? 'лежить на дні' : t.age >= 14 ? 'обросло мохом' : '')
const ruler = document.createElement('canvas').getContext('2d')
function wrapped(text, width) { ruler.font = '600 23px Handjet'; ruler.letterSpacing = '0.23px'; let n = 1, x = 0; for (const word of text.split(' ')) { const a = ruler.measureText(word + ' ').width; if (x && x + a > width + 5) { n++; x = 0 } x += a } return n }
function seaItems() {
  const w = (ui.mode === 'desk' ? M.sx : M.W) - 28, pool = S.pool(), rows = []; let y = ui.mode === 'desk' ? 118 : 104, zone = ''
  for (const t of pool) {
    const z = t.age >= 30 ? 'Дно' : t.age >= 14 ? 'Глибше' : 'Під поверхнею'
    if (z !== zone) { rows.push({ zone: z, y }); y += 40; zone = z }
    let ww = Math.round(clamp(0.42 + S.forecast(t) / 330, 0.5, 1) * w), lines = wrapped(t.title, ww - 44); while (lines > 2 && ww < w) lines = wrapped(t.title, (ww += 12) - 44)
    const hh = 27 + 21 * Math.min(lines, 3) - (lines > 1 ? 6 : 0)
    rows.push({ t, y, h: hh, w: ww, x: 14 + Math.round(((parseInt(t.id.slice(1)) * 0.618) % 1) * (w - ww)) }); y += hh + (ageWord(t) || S.goal(t.goal) ? 34 : 18)
  }
  return { rows, total: y + 90 }
}
let seaRows = { rows: [], total: 0 }
function renderSea() {
  seaRows = seaItems()
  const active = ui.mode === 'desk' || ui.place === 'sea', y = seaBody.scrollTop
  seaBody.replaceChildren(h('div.sea-in', { style: { height: seaRows.total + 'px' } }, seaRows.rows.map((r) => r.zone ? h('h2.zone', { style: { top: r.y + 'px' } }, r.zone)
    : (() => { const { t } = r, g = S.goal(t.goal); const el = h('div.log', { 'data-key': 's' + t.id, 'data-id': t.id, class: `log${ui.sel === t.id ? ' sel' : ''}`, style: { top: r.y + 'px', left: r.x + 'px', width: r.w + 'px' } }, h('button', { type: 'button', style: { height: r.h + 'px' }, tabindex: active ? null : '-1', onclick: () => select(t.id) }, h('span', {}, t.title)), (g || ageWord(t)) && h('p', {}, [g && `${g.name}, ${g.parts[t.part].toLowerCase()}`, ageWord(t)].filter(Boolean).join('. '))); dragLog(el, t, r); return el })())))
  seaBody.scrollTop = y; seaBody.inert = !active
  $('.sea-open', seaHead).textContent = ui.place === 'sea' ? 'До аркуша' : 'Усі справи'
  drawSea()
}
function drawSea() {
  const strip = ui.mode !== 'desk' && ui.place !== 'sea'
  const items = strip ? (S.pool().slice(0, ui.mode === 'phone' ? 2 : 4).map((t, i) => ({ x: 24 + i * (ui.mode === 'phone' ? 200 : 210), y: 60 + (i % 2) * 6, w: 120 + (i % 3) * 30, h: 36, age: t.age, seed: t.id }))) : seaRows.rows.filter((r) => r.t && r.t.id !== ui.drag).map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h, age: r.t.age, seed: r.t.id, big: r.t.est >= 240 }))
  water.draw({ day: isDay(), scroll: strip ? 0 : seaBody.scrollTop, total: strip ? 400 : seaRows.total, items, strip, surface: ui.mode === 'desk' ? 70 : 12 })
}
seaBody.addEventListener('scroll', drawSea, { passive: true })

function addThought(title) {
  const lines = title.split(/\n|;/).map((s) => s.trim()).filter(Boolean)
  lines.reverse().forEach((s) => store.add(s[0].toUpperCase() + s.slice(1))); input.value = ''
  sound.play(150, { ms: 180, noise: 0.05 }); renderSea(); water.splash(input.getBoundingClientRect().width / 2, ui.mode === 'desk' ? 74 : 16); say('Думку кинуто у воду')
}

// ---------- верф ----------
const doneFill = (g) => g.parts.map((_, i) => { const p = planks(g.id, i); return p.length ? p.filter((s) => s === 'done').length / Math.max(3, p.length) : 0 })
function renderYard() {
  const st = S.state, box = $('.yard-ui', yard), active = ui.place === 'yard' || ui.mode === 'desk', g = S.goal(ui.boat), real = g && ui.boat !== 'baza'
  if (ui.evening || ui.launched) { box.replaceChildren(); lines.innerHTML = ''; return }
  if (!active) { box.replaceChildren(h('button.strip', { type: 'button', onclick: () => go('yard') }, h('span', {}, 'Верф'), h('small', {}, S.goal(ui.boat)?.name ?? ''))); lines.innerHTML = ''; return }
  const tabs = h('nav.tabs', { 'aria-label': 'Човни' }, [...st.goals, st.base].map((b) => h('button', { type: 'button', 'aria-current': ui.boat === b.id ? 'true' : null, onclick: () => { ui.boat = b.id; ui.sec = -1; refreshYard() } }, b.id === 'baza' ? h('span.pier', { 'aria-hidden': 'true' }) : hullGlyph(b.parts.length, -1, doneFill(b), 24, 40), h('span', {}, b.name))), h('button', { type: 'button', 'aria-current': ui.boat === 'harbour' ? 'true' : null, onclick: () => { ui.boat = 'harbour'; ui.sec = -1; refreshYard() } }, h('span.sailmark', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 34 40" width="34" height="40"><path fill="currentColor" d="M6 5 28 3 30 23 5 25Z"/><path fill="#6b5340" d="M16 1h2.500v28H16zM3 29h28l-4 8H7z"/></svg>' }), h('span', {}, 'Гавань')))
  const head = ui.boat === 'harbour' ? h('header.boat-head', {}, h('h2', {}, 'Гавань'), h('p', {}, 'Тут стоять цілі, які вже на воді.')) : h('header.boat-head', {}, h('h2', {}, g.name), h('p', {}, real ? `Готово, коли ${g.done}.` : 'Те, що тримає все інше. Дошки оновлюються щотижня.'))
  const secs = g && ui.sec < 0 ? h('div.secs', {}, g.parts.map((name, i) => { const p = S.partTasks(g.id, i), d = p.filter((t) => t.state === 'done').length, n = p.filter((t) => t.state === 'plan').length; return h('button.sec', { type: 'button', 'data-i': i, onclick: () => { ui.sec = i; if (ui.mode !== 'desk') ui.place = 'yard'; refreshYard() } }, h('span', {}, name), h('small', {}, d && !p.some((t) => t.state !== 'done') ? 'обшито' : n ? 'сьогодні в роботі' : d ? 'почато' : p.length ? 'задумано' : 'порожньо')) }).reverse()) : null
  const panel = g && ui.sec >= 0 ? sectionPanel(g) : null
  const ended = ui.boat === 'harbour' ? h('ul.ended', {}, st.harbour.map((b) => h('li', {}, h('b', {}, b.name), h('span', {}, b.ended)))) : null
  box.replaceChildren(...[head, secs, ended, panel, !panel && tabs].filter(Boolean)); drawLines()
}
function sectionPanel(g) {
  const p = S.partTasks(g.id, ui.sec), group = (st, name, cls) => { const l = p.filter((t) => t.state === st); return l.length ? [h('h3', {}, name), l.map((t) => h('button', { type: 'button', class: `row ${cls}`, onclick: () => select(t.id) }, h('span', {}, t.title), st !== 'done' && h('small', {}, fmt(S.forecast(t)))))] : null }
  return h('div.panel', {}, h('header', {}, h('h2', {}, g.parts[ui.sec]), h('button.x', { type: 'button', onclick: () => { ui.sec = -1; refreshYard() } }, 'Увесь човен')), group('plan', 'На аркуші', 'paper'), group('idea', 'У воді', 'pixel'), group('done', 'Зроблено', 'wood'), !p.length && h('p.none', {}, 'Тут ще немає жодної справи.'))
}
function refreshYard(ms) { renderYard(); root.dataset.place = ui.place; aim(ms) }
function drawLines() {
  if (ui.sec >= 0 || !$('.secs', yard)) { lines.innerHTML = ''; return }
  let out = ''
  for (const b of yard.querySelectorAll('.sec')) { const i = +b.dataset.i, p = ui.boat === 'baza' ? null : scene.sectionAt(ui.boat, i); if (!p) continue; const r = b.getBoundingClientRect(), y = r.top + r.height / 2; out += `<path d="M${p[0].toFixed(0)} ${p[1].toFixed(0)}L${(r.left - 14).toFixed(0)} ${y.toFixed(0)}H${r.left.toFixed(0)}"/><path class="dot" d="M${p[0] - 3} ${p[1] - 3}h6v6h-6z"/>` }
  lines.innerHTML = out
}
scene.onframe = drawLines

// ---------- навігація ----------
function go(place) {
  if (ui.mode === 'desk' && place === 'sea') { input.focus(); place = 'day' }
  ui.place = place; ui.sel = null; ui.sec = -1; root.dataset.place = place; setBar(null); renderSea(); renderYard(); aim(); renderSheet()
}

// ---------- смужка дій ----------
function setBar(content, kind = '') {
  ui.bar = content; bar.className = `bar ${kind}`; const was = bar.childElementCount
  if (!content) { bar.classList.remove('open'); bar.inert = true; return }
  bar.inert = false; bar.replaceChildren(h('div.bar-in', {}, content)); bar.classList.add('open')
  if (was) anim($('.bar-in', bar), [{ opacity: 0.4 }, { opacity: 1 }], { duration: 140 })
}
const btn = (label, fn, o = {}) => h('button.act', { type: 'button', class: `act ${o.cls ?? ''}`, onclick: fn }, h('span', {}, label), o.note && h('small', {}, o.note))
function select(id) {
  const t = S.task(id); if (!t || ui.pending) return
  if (ui.sel === id) { ui.sel = null; setBar(null) } else {
    ui.sel = id
    const drop = () => { ui.sel = null; setBar(null) }
    if (t.state === 'plan') setBar([h('p.bar-t', {}, t.title), t.step && h('p.bar-s', {}, `Перший крок: ${t.step.toLowerCase()}`), h('div.acts', {}, btn('Почати', () => { drop(); startFocus(id) }, { cls: 'main' }), btn('Розпиляти', () => openCut(id)), btn('У воду', () => { drop(); toWater(id) }))])
    else if (t.state === 'idea') setBar([h('p.bar-t', {}, t.title), h('p.bar-s', {}, `${S.where(t)}. Зазвичай ${fmt(S.forecast(t))}.`), t.back >= 3 && h('button.throat', { type: 'button', onclick: () => openStuck(id) }, 'Поверталась тричі. Чому?'), h('div.acts', {}, btn('На сьогодні', () => { drop(); place(id) }, { cls: 'main' }), btn('Розпиляти', () => openCut(id)), btn('Відпустити', () => { drop(); release(id) }))])
    else setBar([h('p.bar-t', {}, t.title), h('p.bar-s', {}, `${S.where(t)}. Думалось ${fmt(t.est)}, вийшло ${fmt(t.actual)}.`), h('div.acts', {}, btn('Добре', drop, { cls: 'main' }))])
  }
  document.querySelectorAll('.card, .log').forEach((e) => { const on = e.dataset.id === ui.sel; e.classList.toggle('sel', on); $('.body', e)?.setAttribute('aria-pressed', String(on)) })
}
const master = (text) => h('div.master', {}, h('span', { html: RULE_ICON }), h('p', {}, text))

// покласти на аркуш: спершу міра, потім місце
async function place(id, at, opt = {}) {
  const t = S.task(id)
  if (ui.place !== 'day') { go('day'); if (!calm()) await wait(160) }
  if ((t.fresh || t.type === 'any') && !opt.asked) return askSize(id, at)
  const f = S.fits(t)
  if (f.hard) { sound.play(90, { ms: 160 }); setBar([master(`«${t.title}» зазвичай забирає ${fmt(S.forecast(t))}. Сьогодні стільки вже не влізе.`), h('div.acts', {}, btn('Розпиляти', () => openCut(id), { cls: 'main' }), btn('Хай плаває', () => setBar(null)))]); say('Сьогодні стільки не влізе'); return }
  if (f.over > 0) ui.pending = id
  flip(sheet, () => { S.plan(id, at); renderSheet() }); renderSea(); syncScene(); landed(id)
  if (ui.pending) askOver(id, S.load() - cap()); else { setBar(null); say(`Покладено на сьогодні. ${$('.left', sheet).textContent}`) }
}
function landed(id) { const el = $(`.card[data-id="${id}"]`, sheet); if (!el) return; sound.play(170, { ms: 80, noise: 0.08 }); const b = el.style.transform; el.animate([{ transform: `${b} translateY(-14px) rotate(${rng(id)() > 0.5 ? 1.2 : -1.2}deg) scale(1.03)` }, { transform: `${b} rotate(0deg)` }], { duration: calm() ? 0 : 280, easing: SPRING }); $('.scroll', sheet).scrollTo({ top: Math.max(0, el.offsetTop), behavior: 'instant' }) }
function askSize(id, at) {
  const t = S.task(id), pick = (m) => { t.est = m; t.fresh = false; answer(m) }
  const answer = (m) => { const like = { name: 'Подарунок братові', a: 30, b: 55 }, his = Math.max(15, Math.round((m * 1.4) / 15) * 15); if (m > 240) return openCut(id)
    setBar([master(m <= 15 ? 'Стільки й запишемо.' : `Схоже на «${like.name}»: думалось ${fmt(like.a)}, вийшло ${fmt(like.b)}. Відміряй ще раз.`), h('div.acts', {}, btn(fmt(his), () => { t.type = 'any'; place(id, at, { asked: true }) }, { cls: 'main', note: 'міра Майстра' }), m > 15 && btn(fmt(m), () => { t.type = 'talk'; t.est = m / 1.1; place(id, at, { asked: true }) }, { note: 'моя міра' }))]) }
  setBar([h('p.bar-t', {}, `Скільки забере «${t.title}»?`), h('div.sizes', {}, [15, 30, 60, 120, 240].map((m) => h('button', { type: 'button', style: { '--w': Math.sqrt(m / 240) }, onclick: () => pick(m) }, fmt(m))), h('button', { type: 'button', style: { '--w': 1 }, onclick: () => pick(480) }, 'Більше'))])
}
function askOver(id, by) {
  const undo = () => { ui.pending = null; flip(sheet, () => { S.unplan(id, false); renderSheet() }); renderSea(); syncScene(); setBar(null) }
  const sw = S.swapFor(by).filter((t) => t.id !== id)[0]
  setBar([h('p.bar-t.warn', {}, `Не влазить ${fmt(by)}`), h('p.bar-s', {}, 'Те, що нижче риски, ще не план.'), h('div.acts.col', {}, sw && btn(`Зняти «${sw.title}»`, () => { ui.pending = null; toWater(sw.id); setBar(null) }, { note: `звільнить ${fmt(S.forecast(sw))}` }), btn('Розпиляти нову', () => { ui.pending = null; S.unplan(id, false); renderSheet(); openCut(id) }, { note: 'сьогодні лише перша частина' }), btn('Усе одно взяти', () => { ui.pending = null; S.state.debt2 = by; renderSheet(); setBar([master(`Завтрашній метр коротший на ${fmt(by)}.`), h('div.acts', {}, btn('Гаразд', () => setBar(null), { cls: 'main' }))]) }, { note: `завтра метр коротший на ${fmt(by)}` }), btn('Не брати', undo))], 'tall')
  { const el = $('.scroll', sheet), pad = Math.max(0, bar.offsetHeight - (ui.mode === 'desk' ? 0 : M.sea)); el.style.paddingBottom = pad + 14 + 'px'; const c = $(`.card[data-id="${id}"]`, sheet); el.scrollTop = Math.max(0, new DOMMatrix(c.style.transform).m42 + c.offsetHeight - (el.clientHeight - pad) + 14) }
  say(`Не влазить ${fmt(by)}. Вибери, що зробити.`)
}
function toWater(id) {
  const el = $(`.card[data-id="${id}"]`, sheet)
  const finish = () => { flip(sheet, () => { S.unplan(id); renderSheet() }); renderSea(); syncScene(); water.splash(120, 16) }
  if (el && !calm()) { dissolve(el, false, 200); el.animate([{}, { transform: `${el.style.transform} translateY(60px)`, opacity: 0.2 }], { duration: 220, easing: EASE }).finished.then(finish) } else finish()
}
function release(id) { const el = $(`.log[data-id="${id}"]`, sea), r = el?.getBoundingClientRect(), t = S.task(id); S.release(id); flip(seaBody, renderSea); if (r) water.splash(r.left - sea.getBoundingClientRect().left + r.width / 2, r.top - sea.getBoundingClientRect().top, 22, false); setBar([h('p.bar-s', {}, `«${t.title}» пішла за течією. Повернути можна ще 30 днів.`), h('div.acts', {}, btn('Повернути', () => { S.state.tasks.push(t); renderSea(); setBar(null) }), btn('Добре', () => setBar(null), { cls: 'main' }))]) }

// перехід «пікселі ↔ папір» розсипом
function dissolve(el, inn, ms = 240) { if (calm()) return Promise.resolve(); return new Promise((res) => { let k = 0; const step = () => { const i = inn ? k : 8 - k; el.style.webkitMaskImage = el.style.maskImage = MASKS[i][0]; if (++k > 8) { if (inn) el.style.maskImage = el.style.webkitMaskImage = ''; res() } else setTimeout(step, ms / 9) }; step() }) }

// ---------- закриття: цвяхи, ланцюжок, дошка летить у човен ----------
let streak = 0, streakT = 0
async function close(id, actual) {
  const t = S.task(id), el = $(`.card[data-id="${id}"]`, sheet), f = S.forecast(t); if (!el || el.classList.contains('hammer')) return
  ui.sel = null; setBar(null); el.classList.add('hammer'); streak = performance.now() - streakT < 3.6e6 ? streak + 1 : 1; streakT = performance.now()
  const n = streak >= 5 ? 1 : clamp(Math.round(f / 30), 1, 5), base = el.style.transform, face = $('.face', el), strip = h('span.strikes', { 'aria-hidden': 'true' }); el.append(strip)
  for (let i = 0; i < n && !calm(); i++) { strip.append(h('i')); sound.play(210 * 1.12 ** i, { type: 'square', ms: 70, vol: 0.09, noise: 0.16 }); el.animate([{ transform: `${base} translateY(${2 + i * 0.5}px)` }, { transform: base }], { duration: 90, easing: EASE }); await wait(88) }
  const from = face.getBoundingClientRect(); S.close(id, actual); S.task(id).measured = actual != null
  renderSheet(); const now = $(`.card[data-id="${id}"]`, sheet); now.animate([{ transform: `${now.style.transform} translateY(-5px) rotateX(16deg)`, filter: 'brightness(1.35)' }, { transform: now.style.transform, filter: 'brightness(1)' }], { duration: 260, easing: SPRING })
  say(`Готово: ${t.title}`)
  if (S.goal(t.goal) && t.goal !== 'baza') await fly(t, from)
  syncScene()
  chain(t, f)
}
async function fly(t, from) {
  const p = S.partTasks(t.goal, t.part), j = p.indexOf(t); const g = S.goal(t.goal)
  if (ui.boat !== t.goal || ui.sec >= 0) { ui.boat = t.goal; ui.sec = -1; renderYard(); aim(260); await wait(calm() ? 0 : 200) }
  const at = scene.slotAt(t.goal, t.part, j); if (!at || calm()) return
  const c = h('div.flying', { style: { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: Math.min(from.height, 64) + 'px' } }); document.body.append(c)
  const dx = at[0] - from.left - from.width / 2, dy = at[1] - from.top - 30
  await c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx * 0.55}px, ${dy * 0.8 - 30}px) scale(.42) rotate(-9deg)`, opacity: 1, offset: 0.6 }, { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(4deg)`, opacity: 0.9 }], { duration: 330, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }).finished
  c.remove(); scene.onhit = () => sound.play(120, { ms: 140, vol: 0.2, noise: 0.2 }); await scene.drop(t.goal, t.part, j, 260)
}
function chain(t, f) {
  const row = h('ol.chain', {}, h('li', {}, h('small', {}, 'думалось'), fmt(t.est)), h('li', {}, h('small', {}, 'міра Майстра'), fmt(f)), t.measured && h('li.fact', {}, h('small', {}, 'вийшло'), fmt(t.actual)))
  const say2 = t.measured ? (Math.abs(t.actual - f) / f <= 0.25 ? 'Майстер відміряв рівно.' : t.actual < f ? 'Вийшло швидше. Майстер помилився й запам’ятав.' : 'Довше, ніж міряли. Наступну таку візьмемо довшою.') : null
  const mark = (m) => { t.actual = Math.max(5, Math.round((f * m) / 5) * 5); t.measured = true; renderSheet(); chain(t, f) }
  setBar([h('p.bar-t', {}, t.title), row, say2 ? h('p.bar-s', {}, say2) : h('div.acts', {}, btn('Так і вийшло', () => mark(1)), btn('Довше', () => mark(1.4)), btn('Швидше', () => mark(0.65)))], 'chainbar')
  if (!calm()) [...row.children].forEach((li, i) => { li.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 200, delay: i * 170, easing: SPRING, fill: 'backwards' }); setTimeout(() => sound.play(260 * 1.19 ** i, { ms: 90, vol: 0.07 }), i * 170) })
  clearTimeout(chain.t); if (t.measured) chain.t = setTimeout(() => bar.classList.contains('chainbar') && setBar(null), 4200)
}
const syncScene = () => { scene.set(spec()); renderYard() }

// ---------- розпиляти ----------
function openCut(id) {
  const t = S.task(id), pre = t.title.includes('слайди') ? ['Виписати п’ять тез', 'Зробити чорнові слайди', 'Проговорити вголос'] : ['Дізнатись, що саме потрібно', 'Зробити першу частину', 'Перевірити й віддати']
  const inputs = pre.map((v, i) => h('input', { type: 'text', value: v, 'aria-label': `Частина ${i + 1}` }))
  const rowsEl = h('div.cut-rows', {}, inputs.map((n, i) => h('label', {}, h('small', {}, i ? 'потім' : 'сьогодні'), n)))
  setBar([h('p.bar-t', {}, `Розпиляти «${t.title}»`), h('p.bar-s', {}, 'Перша частина має бути такою, щоб почати вже сьогодні.'), rowsEl, h('div.acts', {}, btn('Розпиляти', () => { const v = inputs.map((x) => x.value.trim()).filter(Boolean); ui.sel = null; const was = t.state; const parts = S.cut(id, v); sound.play(320, { type: 'sawtooth', ms: 160, vol: 0.05, noise: 0.1 }); if (was !== 'plan') { setBar(null); renderSea(); place(parts[0].id, null, { asked: true }) } else { flip(sheet, renderSheet); renderSea(); syncScene(); setBar(null) } }, { cls: 'main' }), btn('Лишити цілою', () => { ui.sel = null; setBar(null) }))], 'tall')
}
function openSuggest() {
  const l = S.suggest()
  setBar([h('p.bar-t', {}, `Що ляже в ${fmt(Math.max(15, S.left()))}`), h('div.sug', {}, l.map((t) => h('button', { type: 'button', onclick: () => place(t.id) }, h('span', {}, t.title), h('small', {}, `${S.where(t)}. ${fmt(S.forecast(t))}`)))), h('div.acts', {}, btn('Уся вода', () => go('sea')), btn('Лишити вільним', () => setBar(null)))], 'tall')
}

// ---------- перетягування ----------
let ghost = null
function makeGhost(t, r, paper) {
  ghost = h('div.ghost', { style: { width: Math.min(r.width, 330) + 'px' } }, h('div.g-pix', {}, h('span', {}, t.title)), h('div.g-pap', {}, h('span', {}, t.title), h('b', {}, fmt(S.forecast(t))))); document.body.append(ghost); mix(paper ? 8 : 0)
}
function mix(k) { k = clamp(Math.round(k), 0, 8); if (!ghost || ghost.k === k) return; ghost.k = k; const a = $('.g-pap', ghost), b = $('.g-pix', ghost); a.style.maskImage = a.style.webkitMaskImage = MASKS[k][0]; b.style.maskImage = b.style.webkitMaskImage = MASKS[k][1] }
function moveGhost(x, y, tilt = 0) { ghost.style.transform = `translate(${x - ghost.offsetWidth / 2}px, ${y - 40}px) rotate(${calm() ? 0 : clamp(tilt, -9, 9)}deg)` }
const inSheet = (x, y) => { const r = ($('.field', sheet) ?? sheet).getBoundingClientRect(); return ui.mode === 'desk' ? x > r.left - 50 && x < r.right + 30 : y < sheet.getBoundingClientRect().bottom - (ui.place === 'day' ? 0 : 0) && y > r.top - 60 }
function seaDepth(x, y) { if (ui.mode === 'desk') return clamp((x - (M.sx - 50)) / 90) * 8; return clamp((M.H - M.sea + 40 - y) / 90) * 8 }
function indexAt(y) { const r = $('.field', sheet).getBoundingClientRect(), m = (y - r.top) / M.ppm, b = boxes(S.today().filter((t) => t.id !== ui.drag)).out; let i = b.findIndex((q) => m < q.y + q.h / 2); return i < 0 ? b.length : i }
function dragLog(el, t, r) {
  draggable(el, {
    start: ({ x, y }) => { ui.sel = null; setBar(null); ui.drag = t.id; makeGhost(t, el.getBoundingClientRect(), false); el.style.opacity = 0; drawSea(); water.splash(r.x + r.w / 2, r.y - seaBody.scrollTop, 10); if (ui.mode !== 'desk') { ui.place = 'day'; root.dataset.place = 'day'; aim() } moveGhost(x, y); root.classList.add('dragging') },
    move: ({ x, y, vx }) => { moveGhost(x, y, vx * 0.7); mix(seaDepth(x, y)); root.classList.toggle('target', inSheet(x, y)) },
    end: ({ x, y, cancel }) => { const ok = !cancel && inSheet(x, y), at = ok ? indexAt(y) : 0; ghost.remove(); ghost = null; ui.drag = null; root.classList.remove('dragging', 'target'); el.style.opacity = ''; if (ok) place(t.id, at); else { water.splash(x, 20); renderSea() } },
  })
}
function dragCard(el, t) {
  let r0
  draggable(el, {
    start: ({ x, y }) => { if (ui.pending) return; ui.sel = null; setBar(null); ui.drag = t.id; r0 = el.getBoundingClientRect(); makeGhost(t, r0, true); el.classList.add('lifted'); moveGhost(x, y); root.classList.add('dragging') },
    move: ({ x, y, vx }) => { if (!ghost) return; moveGhost(x, y, vx * 0.7); mix(inSheet(x, y) ? 8 : seaDepth(x, y)) },
    end: ({ x, y, cancel }) => { if (!ghost) return; const sea2 = !cancel && (ui.mode === 'desk' ? x < M.sx : y > M.H - M.sea), at = indexAt(y); ghost.remove(); ghost = null; ui.drag = null; root.classList.remove('dragging'); el.classList.remove('lifted'); if (sea2) return toWater(t.id); if (!cancel) { flip(sheet, () => { S.plan(t.id, at); renderSheet() }); landed(t.id) } },
  })
}

// ---------- одна справа (таймер) ----------
function startFocus(id, mins = 0) {
  ui.focus = id; const t = S.task(id), f = S.forecast(t), began = Date.now() - mins * 60000
  const wood = h('div.grow', { 'aria-hidden': 'true' }), clock = h('p.clock', {}, '')
  const tick = () => { const m = (Date.now() - began) / 60000; clock.textContent = m < 1 ? 'Щойно почато' : `Іде ${fmt(Math.max(5, m))}`; wood.style.clipPath = `inset(0 ${100 - clamp(m / f) * 100}% 0 0)` }
  const box = h('div.focus', {}, h('div.big', {}, wood, h('div.big-in', {}, h('p.fw', {}, S.where(t)), h('h2', {}, t.title), t.step && h('p.step', {}, t.step), clock, h('p.usual', {}, `Зазвичай ${fmt(f)}`))), h('div.acts', {}, btn('Готово', () => { const m = Math.max(5, Math.round((Date.now() - began) / 60000)); stop(); close(id, m > 6 ? m : undefined) }, { cls: 'main' }), btn('Відкласти', () => stop())))
  const iv = setInterval(tick, 5000), stop = () => { clearInterval(iv); ui.focus = null; root.classList.remove('focusing'); over.replaceChildren(); renderSheet() }
  tick(); over.replaceChildren(box); root.classList.add('focusing'); $('.act', box).focus({ preventScroll: true })
  anim($('.big', box), [{ opacity: 0, transform: 'scale(.95)' }, { opacity: 1, transform: 'none' }], { duration: 240 })
}

// ---------- кістка в горлі ----------
function openStuck(id) {
  const t = S.task(id); ui.sel = null; setBar(null); ui.stuck = id
  const vert = M.H > M.W * 1.1, side = [-1, 1, -1, 1, -1], L = vert ? 640 : 1040, half = vert ? 150 : 235, head = vert ? 176 : 250
  const xs = vert ? [196, 246, 312, 362, 428] : [292, 345, 470, 523, 648], len = vert ? [104, 104, 98, 98, 88] : [185, 185, 175, 175, 150]
  const ribs = CAUSES.map((_, i) => ({ x: xs[i], side: vert ? side[i] : side[i], len: len[i] }))
  const vb = vert ? `${-half - 40} -12 ${half * 2 + 80} ${L + 24}` : `-20 ${-half - 20} ${L + 40} ${half * 2 + 40}`
  const box = h('div.stuck', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Кістка в горлі' }, h('header', {}, h('h2', {}, 'Кістка в горлі'), h('p', {}, `«${t.title}» поверталась тричі. Що тримає?`)),
    h('div', { class: `bone ${vert ? 'v' : 'hz'}` }, h('div.art', { 'aria-hidden': 'true', html: `<svg viewBox="${vb}">${bone({ vertical: vert, L, half, ribs, head })}</svg>` }), CAUSES.map((c, i) => h('button', { type: 'button', class: `cause c${i}`, onclick: () => pick(c, i) }, h('b', {}, c.name), h('small', {}, c.act)))),
    h('div.acts', {}, btn('Не зараз', () => shut())))
  const shut = () => { over.replaceChildren(); ui.stuck = null; root.classList.remove('stucking') }
  async function pick(c, i) {
    const rib = $(`[data-rib="${i}"]`, box); sound.play(420, { type: 'square', ms: 60, noise: 0.2 })
    if (!calm()) await rib.animate([{ transform: 'none' }, { transform: vert ? `translate(${ribs[i].side * 26}px, -8px) rotate(${ribs[i].side * 5}deg)` : `translate(14px, ${ribs[i].side * 34}px) rotate(${ribs[i].side * 4}deg)`, opacity: 1, offset: 0.45 }, { transform: vert ? `translate(${ribs[i].side * 150}px, 40px) rotate(${ribs[i].side * 30}deg)` : `translate(50px, ${ribs[i].side * 230}px) rotate(${ribs[i].side * 26}deg)`, opacity: 0 }], { duration: 420, easing: EASE, transformOrigin: 'center' }).finished
    t.back = 0; shut()
    if (c.id === 'big') openCut(id)
    else if (c.id === 'gone') release(id)
    else if (c.id === 'wait') { t.wait = true; renderSea(); setBar([h('p.bar-s', {}, `«${t.title}» чекає й не обростає. Спитаю за тиждень.`), h('div.acts', {}, btn('Добре', () => setBar(null), { cls: 'main' }))]) }
    else if (c.id === 'no') { t.est = 15; t.title = `Десять хвилин: ${t.title.toLowerCase()}`; place(id, null, { asked: true }) }
    else { const inp = h('input', { type: 'text', value: '', placeholder: 'Наприклад: відкрити папку з даними' }); setBar([h('p.bar-t', {}, 'Який перший рух?'), h('div.cut-rows', {}, h('label', {}, inp)), h('div.acts', {}, btn('Записати й покласти', () => { t.step = inp.value.trim() || 'Відкрити папку з даними'; t.est = 30; place(id, null, { asked: true }) }, { cls: 'main' }))]); inp.focus() }
  }
  over.replaceChildren(box); root.classList.add('stucking'); $('.cause', box).focus({ preventScroll: true })
  if (!calm()) { $('.art', box).animate([{ opacity: 0, transform: vert ? 'translateY(-24px)' : 'translateX(-30px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE }); box.querySelectorAll('.cause').forEach((e, i) => e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 90 + i * 40, fill: 'backwards' })) }
}

// ---------- мало сил, вечір, спуск ----------
function setTired(on) {
  ui.tired = on; root.classList.toggle('tired', on); setBar(null); if (!on) return over.replaceChildren()
  const t = S.easy()[0] ?? S.pool()[0]
  over.replaceChildren(h('div.low-box', {}, h('h2', {}, 'Мало сил'), h('p', {}, 'Одна легка справа або нічого. Обидві відповіді добрі.'), h('div.two', {}, h('button.one', { type: 'button', onclick: () => { setTired(false); if (t.state !== 'plan') S.plan(t.id, 0); renderSheet(); renderSea(); startFocus(t.id) } }, h('b', {}, t.title), h('small', {}, fmt(S.forecast(t)))), h('button.none', { type: 'button', onclick: () => { setTired(false); endDay() } }, h('b', {}, 'Досить на сьогодні'), h('small', {}, 'решта почекає у воді'))), h('button.txt', { type: 'button', onclick: () => setTired(false) }, 'Назад до аркуша')))
}
function endDay() {
  ui.sel = null; setBar(null); const done = S.today().filter((t) => t.state === 'done')
  document.querySelectorAll('.card:not(.done)').forEach((e) => dissolve(e, false, 260))
  setTimeout(() => {
    ui.evening = true; root.classList.add('evening-on'); S.today().filter((t) => t.state === 'plan').forEach((t) => S.unplan(t.id, false)); renderYard(); aim(); scene.dim(0.12, 1400); sound.play(110, { type: 'sine', ms: 900, vol: 0.08 })
    over.replaceChildren(h('div.eve', {}, h('h2', {}, 'На сьогодні все'), done.length ? h('ul', {}, done.map((t) => h('li', {}, t.title))) : h('p', {}, 'День без дощок теж день.'), h('p', {}, 'Решта знов у воді. Завтра буде чистий аркуш.'), h('button.txt', { type: 'button', onclick: undoEvening }, 'Розгорнути аркуш знову')))
    anim($('.eve', over), [{ opacity: 0 }, { opacity: 1 }], { duration: 600, delay: calm() ? 0 : 700, fill: 'backwards' })
  }, calm() ? 0 : 280)
}
function undoEvening() { ui.evening = false; root.classList.remove('evening-on'); over.replaceChildren(); scene.dim(1, 300); refreshAll() }
async function launch(id) {
  const g = S.goal(id); S.state.tasks.filter((t) => t.goal === id).forEach((t) => { t.state = 'done'; t.actual ??= t.est; t.today = false })
  g.parts.forEach((_, i) => { while (S.partTasks(id, i).length < 3) S.state.tasks.push({ id: `x${i}${Math.random()}`, goal: id, part: i, title: '', est: 30, type: 'any', state: 'done', actual: 30 }) })
  ui.boat = id; ui.launched = id; root.classList.add('launching'); renderSheet(); renderYard(); scene.view.rect = [0, 0, M.W, M.H]; const s = spec(); scene.set(s)
  over.replaceChildren(h('button.skip', { type: 'button', 'aria-label': 'Пропустити', onclick: () => {} }))
  await scene.launch(id); sound.play(330, { ms: 500, vol: 0.1 })
  over.replaceChildren(h('div.launch', {}, h('h2', {}, `«${g.name}» на воді`), h('p', {}, `${g.done[0].toUpperCase()}${g.done.slice(1)}.`), h('div.acts', {}, btn('У гавань', () => { ui.launched = null; root.classList.remove('launching'); S.state.harbour.unshift({ id: g.id + '2', name: g.name, parts: g.parts.length, ended: 'грудень 2026' }); S.state.goals = S.state.goals.filter((x) => x !== g); S.state.tasks = S.state.tasks.filter((t) => t.goal !== id); ui.boat = 'harbour'; over.replaceChildren(); go('yard'); scene.set(spec()); ui.boat = 'harbour'; refreshYard() }, { cls: 'main' }))))
  anim($('.launch', over), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 300 })
}

// ---------- запуск ----------
function refreshAll(ms) { root.dataset.place = ui.place; renderSheet(); renderSea(); scene.set(spec()); renderYard(); aim(ms) }
function clean(next) { over.replaceChildren(); root.className = ''; clearTimeout(chain.t); Object.assign(ui, { place: 'day', sel: null, pending: null, boat: 'dyplom', sec: -1, focus: null, evening: false, tired: false, launched: null }); setBar(null); scene.cur.dim = 1; S.reset(next ?? seed()); refreshAll(0) }
addEventListener('resize', () => { measure(); refreshAll(0) })
addEventListener('themechange', () => { scene.theme(isDay()); refreshAll(0) })
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (ui.stuck) { over.replaceChildren(); ui.stuck = null; root.classList.remove('stucking') } else if (ui.pending) {} else if (ui.sel) select(ui.sel); else if (ui.place !== 'day') go('day') } if (e.key === 'n' && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); input.focus() } })
let turn = null
gl.addEventListener('pointerdown', (e) => { if (ui.place !== 'yard' && ui.mode !== 'desk') return; turn = [e.clientX, e.clientY]; gl.setPointerCapture(e.pointerId) })
gl.addEventListener('pointermove', (e) => { if (!turn) return; scene.turn(e.clientX - turn[0], e.clientY - turn[1]); turn = [e.clientX, e.clientY] })
gl.addEventListener('pointerup', () => { turn = null })
document.documentElement.classList.add('still'); measure(); clean(); requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('still'))); document.fonts.load('600 23px Handjet', 'а').then(renderSea)

const byTitle = (s) => S.state.tasks.find((t) => t.title.startsWith(s))
const emptySeed = () => { const s = seed(); s.tasks = s.tasks.filter((t) => t.state !== 'plan'); return s }
mockPanel([
  { id: 'day', name: 'День: четверо справ', run: () => clean() },
  { id: 'done', name: 'Справу закрито', run: () => { clean(); const a = byTitle('Зарядка'), b = byTitle('Полагодити імпорт'); S.close(a.id); S.close(b.id, 50); S.task(b.id).measured = true; refreshAll(0); chain(b, 45) } },
  { id: 'over', name: 'Перевантаження', run: () => { clean(); place(byTitle('Перевірити дослід').id, null, { asked: true }) } },
  { id: 'measure', name: 'Міра Майстра', run: () => { clean(); askSize(byTitle('Подарунок').id) ; document.querySelectorAll('.sizes button')[1].click() } },
  { id: 'focus', name: 'Одна справа (таймер)', run: () => { clean(); startFocus(byTitle('Написати вступ').id, 40) } },
  { id: 'low', name: 'Мало сил', run: () => { clean(); setTired(true) } },
  { id: 'evening', name: 'Вечір', run: () => { clean(); ['Зарядка', 'Полагодити імпорт', 'Написати вступ'].forEach((s) => S.close(byTitle(s).id)); refreshAll(0); endDay() } },
  { id: 'empty', name: 'Порожній аркуш', run: () => clean(emptySeed()) },
  { id: 'sea', name: 'Вода: усі справи', run: () => { clean(); go('sea') } },
  { id: 'yard', name: 'Верф: ціль', run: () => { clean(); go('yard') } },
  { id: 'section', name: 'Верф: один напрямок', run: () => { clean(); go('yard'); ui.sec = 2; refreshYard() } },
  { id: 'base', name: 'Верф: опора', run: () => { clean(); go('yard'); ui.boat = 'baza'; refreshYard() } },
  { id: 'harbour', name: 'Гавань', run: () => { clean(); go('yard'); ui.boat = 'harbour'; refreshYard() } },
  { id: 'stuck', name: 'Кістка в горлі', run: () => { clean(); openStuck(byTitle('Перевірити дослід').id) } },
  { id: 'launch', name: 'Ціль завершено', run: () => { clean(); launch('hra') } },
], { about: 'Ця панель не є частиною програми. Вона веде станами макета.' })
Object.assign(window, { S, ui, scene, close, place, byTitle })
