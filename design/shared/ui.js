// Дрібні спільні інструменти макетів: побудова елементів, рух, звук, перетягування.
export const h = (tag, props = {}, ...kids) => {
  const [name, ...cls] = tag.split('.')
  const el = document.createElement(name || 'div')
  if (cls.length) el.className = cls.join(' ')
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') for (const [a, b] of Object.entries(v)) a.startsWith('--') ? el.style.setProperty(a, b) : (el.style[a] = b)
    else if (k === 'html') el.innerHTML = v
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false))
  return el
}
export const $ = (q, r = document) => r.querySelector(q)
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const wait = (ms) => new Promise((r) => setTimeout(r, ms))
export function rng(seed) { let s = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }

// Рух. Криві зі скіла animate; пружина з одним перельотом як linear().
export const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)', EASE_IO = 'cubic-bezier(0.77, 0, 0.175, 1)'
export const SPRING = (() => { // згасна пружина, bounce 0.25
  const z = 0.75, w = 2 * Math.PI, out = []
  for (let i = 0; i <= 28; i++) { const t = (i / 28) * 1.25, wd = w * Math.sqrt(1 - z * z); out.push(+(1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t))).toFixed(4)) }
  out[28] = 1
  return `linear(${out.join(',')})`
})()
export const calm = () => document.documentElement.dataset.motion === 'calm' || matchMedia('(prefers-reduced-motion: reduce)').matches
export const anim = (el, frames, o = {}) => {
  if (calm()) frames = frames.map(({ transform, ...f }) => f).filter((f) => Object.keys(f).length)
  if (!frames.length) return { finished: Promise.resolve(), cancel() {} }
  const a = el.animate(frames, { duration: 220, easing: EASE, fill: 'none', ...o, ...(calm() ? { duration: 150, delay: 0 } : {}) })
  a.finished.catch(() => {})
  return a
}
// FLIP для елементів із data-key
export function flip(root, change, o = {}) {
  const before = new Map([...root.querySelectorAll('[data-key]')].map((e) => [e.dataset.key, e.getBoundingClientRect()]))
  change()
  if (calm()) return
  for (const e of root.querySelectorAll('[data-key]')) {
    const a = before.get(e.dataset.key); if (!a) continue
    const b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top
    if (Math.abs(dx) + Math.abs(dy) > 1) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 300, easing: SPRING, ...o })
  }
}

// Звук: усе синтезується тут, типово вимкнено.
let ctx = null
export const sound = {
  on: false,
  play(f = 200, { type = 'triangle', ms = 90, vol = 0.12, drop = 0.5, noise = 0 } = {}) {
    if (!this.on) return
    ctx ??= new AudioContext()
    const t = ctx.currentTime, g = ctx.createGain(); g.connect(ctx.destination)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000)
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * drop, t + ms / 1000); o.connect(g); o.start(t); o.stop(t + ms / 1000)
    if (noise) {
      const b = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate), d = b.getChannelData(0)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
      const n = ctx.createBufferSource(), ng = ctx.createGain(); n.buffer = b; ng.gain.value = noise; n.connect(ng); ng.connect(ctx.destination); n.start(t)
    }
  },
}

// Перетягування одним пальцем або мишею. Довге торкання чи зсув починає рух, короткий дотик лишається дотиком.
export function draggable(el, { start, move, end, tap, axis = 'both' }) {
  let p = null
  el.addEventListener('pointerdown', (e) => {
    if (e.button || p) return
    p = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === 'touch', t: performance.now() }
    if (p.touch) p.timer = setTimeout(() => begin(e), 220)
    addEventListener('pointermove', onMove); addEventListener('pointerup', up); addEventListener('pointercancel', up) // на вікні: швидка миша встигає вийти за край картки
  })
  const off = () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
  const begin = (e) => { if (!p || p.on) return; p.on = true; p.moved = true; el.setPointerCapture(p.id); start?.({ x: p.x, y: p.y, el, e }) }
  function onMove(e) {
    if (!p || e.pointerId !== p.id) return
    const d = Math.hypot(e.clientX - p.x, e.clientY - p.y)
    if (!p.on) { if (d > 8) { if (p.touch) { clearTimeout(p.timer); p = null; off(); return } begin(e) } else return }
    move?.({ x: e.clientX, y: e.clientY, dx: e.clientX - p.x, dy: e.clientY - p.y, vx: e.movementX, el })
  }
  function up(e) {
    if (!p || e.pointerId !== p.id) return
    clearTimeout(p.timer); const was = p; p = null; off()
    if (was.on) { end?.({ x: e.clientX, y: e.clientY, el, cancel: e.type === 'pointercancel' }); el.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault() }, { capture: true, once: true }); setTimeout(() => {}, 0) }
  }
  el.addEventListener('touchmove', (e) => { if (p?.on) e.preventDefault() }, { passive: false })
}

export const say = (text) => { const l = $('#live'); if (l) { l.textContent = ''; requestAnimationFrame(() => (l.textContent = text)) } }

// Панель «Стани макета». Вона не частина програми: веде глядача станами й дає адреси для скриншотів.
export function mockPanel(states, { about }) {
  const go = (id) => { const st = states.find((s) => s.id === id); if (st) { history.replaceState(null, '', `#${id}`); st.run(); list.hidden = true; btn.setAttribute('aria-expanded', 'false') } }
  const list = h('div.mock-list', { hidden: true }, h('p', {}, about), states.map((s) => h('button', { type: 'button', onclick: () => go(s.id) }, s.name)),
    h('button', { type: 'button', onclick: () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'day' ? 'night' : 'day'; window.dispatchEvent(new Event('themechange')) } }, 'Денна / нічна тема'),
    h('button', { type: 'button', onclick: () => { const r = document.documentElement; r.dataset.motion = r.dataset.motion === 'calm' ? 'full' : 'calm' } }, 'Спокійний рух: увімкнути / вимкнути'),
    h('button', { type: 'button', onclick: () => { sound.on = !sound.on; sound.play(300) } }, 'Звук: увімкнути / вимкнути'))
  const btn = h('button.mock-btn', { type: 'button', 'aria-expanded': 'false', onclick: () => { list.hidden = !list.hidden; btn.setAttribute('aria-expanded', String(!list.hidden)) } }, 'Макет')
  document.body.append(h('div.mock', {}, list, btn))
  const q = new URLSearchParams(location.search)
  if (q.has('clean')) document.body.classList.add('clean')
  if (q.get('theme')) document.documentElement.dataset.theme = q.get('theme')
  if (q.get('motion')) document.documentElement.dataset.motion = q.get('motion')
  window.dispatchEvent(new Event('themechange'))
  window.mockGo = go
  if (location.hash) go(location.hash.slice(1))
}
export const MOCK_CSS = `.mock{position:fixed;right:0;top:50%;z-index:999;font:14px/1.35 system-ui,sans-serif;display:flex;align-items:center;transform:translateY(-50%)}
.mock-btn{writing-mode:vertical-rl;background:#000;color:#fff;border:0;padding:14px 5px;font:inherit;opacity:.55;cursor:pointer}.mock-btn:hover,.mock-btn:focus-visible{opacity:1}
.mock-list{background:#000;color:#fff;padding:12px;width:250px;max-height:86vh;overflow:auto}.mock-list p{margin:0 0 8px;opacity:.75}.mock-list button{display:block;width:100%;text-align:left;font:inherit;padding:9px 10px;margin:2px 0;background:#222;color:#fff;border:0;cursor:pointer}.mock-list button:hover{background:#444}.clean .mock{display:none}`
