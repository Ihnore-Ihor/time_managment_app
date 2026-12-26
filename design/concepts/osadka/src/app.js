import { h, $, wait, clamp, anim, flip, EASE, SPRING, calm, draggable, say, sound, mockPanel, MOCK_CSS, rng } from '../../../shared/ui.js'
import { createStore, seed, fmt, CAUSES, plural } from '../../../shared/core.js'
import { paintWorld } from './paint.js'
import { hull, fish, skeleton } from './art.js'

document.head.append(h('style', { html: MOCK_CSS }))
const fill = (el, ...k) => el.replaceChildren(...k.flat(9).filter((x) => x != null && x !== false))
const S = createStore(), root = $('#app'), ui = { sel: null, pending: null, mode: 'phone', goal: 0, drag: null, over: null }
const isDay = () => document.documentElement.dataset.theme === 'day'
const cv = h('canvas.paint', { 'aria-hidden': 'true' }), col = h('div.col', {}, cv), world = h('main.world', {}, col)
const deck = h('section.deck', { 'aria-label': 'Палуба: сьогодні' }), shoal = h('section.shoal', { 'aria-label': 'Косяк: усі справи' }), deep = h('section.deep', { 'aria-label': 'Глибина: цілі' })
const gauge = h('nav.gauge', { 'aria-label': 'Глибина' }), mini = h('button.mini', { type: 'button', onclick: () => dive(0) }), bar = h('div.bar', { role: 'region', 'aria-label': 'Дії' }), veil = h('div.veil')
col.append(shoal, deep, deck); root.append(world, mini, gauge, bar, veil)

const M = {}
function measure() {
  const W = innerWidth, H = innerHeight, mode = W >= 1060 ? 'desk' : W >= 700 ? 'tablet' : 'phone'; ui.mode = root.dataset.mode = mode
  const ph = mode === 'phone', ppm = ph ? 1.32 : mode === 'tablet' ? 2 : 1.62, inner = 240 * ppm + 10, bilge = 34
  Object.assign(M, { W, H, ppm, inner, bilge, hullH: inner + bilge + 16, hullW: ph ? W - 74 : mode === 'tablet' ? 600 : 560, line: Math.round(H * (ph ? 0.42 : mode === 'tablet' ? 0.44 : 0.46)) })
  M.hx = ph ? 18 : mode === 'desk' ? Math.round(W * 0.235) : Math.round((W - M.hullW) / 2)
}
const cap = () => S.state.cap, ratio = () => S.load() / cap()
// осадка: порожній човен сидить на третину, повний торкається марки за два пальці від борту
const draft = (r) => M.hullH * (r <= 1 ? 0.46 + 0.44 * r : 0.9 + (r - 1) * 1.15)
const hullTop = (r = ratio()) => Math.round(M.line - (M.hullH - draft(r)))

// ---------- палуба ----------
const COLOR = { dyplom: 'brick', hra: 'ochre', mova: 'sea', baza: 'slate' }
function crates() { const list = S.today(), rows = []; for (const t of list) { const f = S.forecast(t), last = rows.at(-1); if (f <= 15 && last?.half && last.items.length < 2) last.items.push(t); else rows.push({ half: f <= 15, items: [t], h: Math.max(44, f * M.ppm) }) } const sum = rows.reduce((a, r) => a + r.h, 0); let y = M.inner - sum; const out = []; for (const r of rows) { r.items.forEach((t, i) => out.push({ t, y, h: r.h - 4, half: r.half ? i : null })); y += r.h } return { out, sum } }
function crateEl({ t, y, h: hh, half }) {
  const g = S.goal(t.goal), done = t.state === 'done', el = h('article.crate', { 'data-key': t.id, 'data-id': t.id, class: `crate c-${COLOR[t.goal] ?? 'salt'}${done ? ' done' : ''}${ui.pending === t.id ? ' pending' : ''}${ui.sel === t.id ? ' sel' : ''}${hh < 56 ? ' low' : ''}`, style: { top: y + 'px', height: hh + 'px', left: half === 1 ? '50.4%' : 0, width: half == null ? '100%' : '49.6%' } },
    done ? h('span.knot.off', { 'aria-hidden': 'true' }) : h('button.knot', { type: 'button', 'aria-label': `Готово: ${t.title}`, onclick: () => !ui.pending && close(t.id) }),
    h('button.body', { type: 'button', onclick: () => select(t.id) }, h('b', {}, t.title), hh >= 56 && h('span', {}, g ? `${g.name}, ${g.parts[t.part].toLowerCase()}` : 'Вільна справа')), h('span.time', {}, half != null ? '' : done ? 'баласт' : fmt(S.forecast(t))))
  if (!done) dragIt(el, t, true)
  return el
}
function renderDeck(ms = 0) {
  const { out } = crates(), left = cap() - S.load(), words = left < 0 ? `Човен бере воду: понад марку на ${fmt(-left)}` : left === 0 ? 'Повний' : out.length ? `До марки ще ${fmt(left)}` : `Порожній, місця на ${fmt(cap())}`
  const was = $('.boat', deck), from = was ? new DOMMatrix(getComputedStyle(was).transform).m42 : hullTop(), to = hullTop()
  const boat = h('div.boat', { style: { width: M.hullW + 'px', height: M.hullH + 'px', left: M.hx + 'px', transform: `translateY(${to}px)` } }, h('div.hull', { html: hull(M.hullW, M.hullH, M.bilge) }), h('span.lamp', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 60 120" width="60" height="120"><path fill="none" stroke="#2b2622" stroke-width="5" d="M8 120V14H40V26"/><path fill="#2b2622" d="M30 26h20l4 7H26zM28 62h24l-4 7H32z"/><path class="lit" d="M30 34h20v28H30z"/></svg>' }),
    h('span.mark', { 'aria-hidden': 'true', style: { top: M.hullH * 0.1 + 'px' } }), h('div.load', { style: { height: M.inner + 'px' } }, out.map(crateEl), !ui.pending && left >= 30 && h('button.room', { type: 'button', style: { height: Math.max(44, out.length ? out[0].y - 8 : M.inner - 8) + 'px' }, onclick: suggest }, out.length ? 'Покласти ще' : 'Узяти щось із води')))
  fill(deck, boat, h('div.sea-front', { 'aria-hidden': 'true', style: { top: M.line - 9 + 'px' } }), ratio() > 1 && h('div.flood', { 'aria-hidden': 'true', style: { top: M.line - 2 + 'px', height: Math.max(74, M.line - to < 0 ? 0 : M.line - to + 74) + 'px' } }),
    h('header.head', {}, h('h1', {}, S.state.date), h('p', { class: left < 0 ? 'warn' : '' }, words)), h('div.deck-acts', {}, h('button', { type: 'button', onclick: tired }, 'Мало сил'), h('button', { type: 'button', onclick: anchor }, 'Кинути якір')),
    ui.mode !== 'desk' && h('button.down', { type: 'button', style: { top: M.H - 58 + 'px' }, onclick: () => dive(1) }, `Нижче: косяк, ${S.pool().length} ${plural(S.pool().length, 'справа', 'справи', 'справ')}`))
  if (was && ms && !calm()) boat.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to + (to - from) * 0.16}px)`, offset: 0.55, easing: 'ease-in-out' }, { transform: `translateY(${to}px)` }], { duration: ms, easing: EASE })
  mini.textContent = left < 0 ? `Палуба: понад марку на ${fmt(-left)}` : `Палуба: вільно ${fmt(left)}`
}

// ---------- косяк ----------
function layoutShoal() {
  const pool = S.pool(), out = []; let y = M.H + (ui.mode === 'desk' ? 90 : 74), n = 0
  const size = (t, max) => { const f = S.forecast(t), w = Math.round(clamp(178 + f * 0.62, t.title.length > 26 ? 262 : 206, max)); return [w, Math.round(clamp(w * 0.29, 60, 98))] }
  if (ui.mode === 'desk') {
    const sides = [M.hx - 30, M.W - M.hx - M.hullW - 110], spots = pool.slice(0, 6); spots.forEach((t, i) => { const left = i % 2 === 0, side = sides[i % 2], [w, hh] = size(t, side - 34); out.push({ t, w, h: hh, x: (left ? 26 : M.hx + M.hullW + 40) + (i * 47) % Math.max(20, side - w - 24), y: M.line + 96 + Math.floor(i / 2) * 122 + (left ? 0 : 30) }) }); n = spots.length
  }
  const cols = ui.mode === 'desk' ? 4 : ui.mode === 'tablet' ? 2 : 1, area = M.W - (ui.mode === 'phone' ? 58 : 130), cw = area / cols; let zone = ''
  pool.slice(n).forEach((t, i) => {
    const z = t.age >= 30 ? 'Під камінням' : t.age >= 14 ? 'Глибше' : ui.mode === 'desk' ? '' : 'Під човном'; if (z !== zone) { if (z) { if (out.length > n) y += i % cols ? 112 : 6; out.push({ zone: z, y }); y += 44 } zone = z; out.at(-1).c0 = i; layoutShoal.c = 0 }
    const c = (layoutShoal.c = (layoutShoal.c ?? 0)) % cols; layoutShoal.c++; const [w, hh] = size(t, cw - 14), free = cw - w - 8
    out.push({ t, w, h: hh, x: 22 + c * cw + Math.max(0, ((parseInt(t.id.slice(1)) * 0.618) % 1) * free), y: y + (cols > 1 ? (c % 2) * 26 : 0) }); if (c === cols - 1) y += hh + (cols > 1 ? 62 : 34)
  })
  M.shoalEnd = y + 130; return out
}
function renderShoal() {
  const items = layoutShoal(); M.deepTop = M.shoalEnd + 30; M.total = M.deepTop + Math.max(M.H, 800); col.style.height = M.total + 'px'
  fill(shoal, h('div.throw', { style: { top: M.H + (ui.mode === 'desk' ? 14 : 8) + 'px' } }, input), items.map((r) => { if (r.zone) return h('h2.zone', { style: { top: r.y + 'px' } }, r.zone); const { t } = r, g = S.goal(t.goal), left = parseInt(t.id.slice(1)) % 2 === 0
    const el = h('div.swim', { 'data-key': 's' + t.id, 'data-id': t.id, class: `swim f-${COLOR[t.goal] ?? 'salt'}${t.age >= 14 ? ' old' : ''}${ui.sel === t.id ? ' sel' : ''}${left ? ' left' : ''}`, style: { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' } }, h('span', { html: fish(r.w, r.h, t.id, left) }), h('button', { type: 'button', onclick: () => select(t.id) }, h('b', {}, t.title), g && h('small', {}, g.name))); dragIt(el, t, false); return el }))
}
const input = h('input', { type: 'text', placeholder: 'Пустити у воду думку', 'aria-label': 'Нова думка', enterkeyhint: 'done', autocomplete: 'off', onkeydown: (e) => { const v = input.value.trim(); if (e.key === 'Enter' && v) { S.add(v[0].toUpperCase() + v.slice(1)); input.value = ''; flip(shoal, renderShoal); sound.play(180, { ms: 120 }); input.focus(); say('Думка у воді') } } })

// ---------- глибина: кістяки цілей ----------
const PIP = '<svg viewBox="0 0 26 11" width="26" height="11"><path d="M1 1.500 5 0.500 7 3.500 19 3.500 21 0.500 25 1.500 24 5.500 25 9.500 21 10.500 19 7.500 7 7.500 5 10.500 1 9.500 2 5.500Z"/></svg>'
function renderDeep() {
  const w = ui.mode === 'phone' ? M.W - 66 : ui.mode === 'tablet' ? 350 : Math.min(340, Math.round((M.W - 260) / 4)), rh = 66, head = ui.mode === 'phone' ? 118 : 130
  const goals = S.state.goals.map((g) => {
    const rows = g.parts.map((name, i) => { const l = S.partTasks(g.id, i); return { name, l, all: Math.max(l.length, 3), done: l.filter((t) => t.state === 'done').length } })
    return h('article.goal', { 'data-goal': g.id, style: { width: w + 'px' } }, h('header', {}, h('h2', {}, g.name), h('p', {}, `Готово, коли ${g.done}.`)), h('div.skel', {}, h('div.art', { html: skeleton(w, rows, rh, head, g.id) }), h('div.rows', { style: { top: head + 8 + 'px' } }, rows.map((r, i) => h('button', { type: 'button', style: { height: rh + 'px' }, onclick: () => openRib(g, i) }, h('b', {}, r.name), h('span.pips', { 'aria-label': `${r.done} з ${r.l.length}` }, r.l.slice(0, 5).map((t) => h('i', { class: t.state, html: PIP }))))))))
  })
  const b = S.state.base, anchorEl = h('article.goal.anchor', { style: { width: Math.min(w, 300) + 'px' } }, h('header', {}, h('h2', {}, 'Якір'), h('p', {}, 'Тіло, дім і гроші. Це не ціль, це те, що тримає.')), h('div.art', { html: '<svg viewBox="0 0 200 230" width="200" height="230"><path fill="none" stroke="#6b7f83" stroke-width="13" stroke-linejoin="bevel" d="M100 50V206M58 78H142M24 146 34 184 66 206H134L166 184 176 146"/><path fill="none" stroke="#8fa3a2" stroke-width="8" d="M100 8 118 26 100 46 82 26Z"/><path fill="#8fa3a2" d="M10 156 24 124 44 150zM190 156 176 124 156 150z"/></svg>' }), h('div.list', {}, b.parts.map((p, i) => { const l = S.partTasks('baza', i); return h('button', { type: 'button', onclick: () => openRib(b, i) }, h('b', {}, p), h('small', {}, l.length ? l[0].title : 'тихо')) })))
  const x = $('.goals', deep)?.scrollLeft ?? 0; deep.style.top = M.deepTop + 'px'; deep.replaceChildren(h('div.goals', {}, goals, anchorEl)); $('.goals', deep).scrollLeft = x
}
function openRib(g, i) {
  const l = S.partTasks(g.id, i), row = (t) => h('button', { type: 'button', class: `li ${t.state}`, onclick: () => { ui.sel = null; t.state === 'done' ? 0 : select(t.id) } }, h('span', {}, t.title), h('small', {}, { done: 'кістка на місці', plan: 'у човні', idea: fmt(S.forecast(t)) }[t.state]))
  setBar([h('p.bar-t', {}, `${g.name}: ${g.parts[i].toLowerCase()}`), l.length ? h('div.lis', {}, l.map(row)) : h('p.bar-s', {}, 'Ребро ще порожнє. Кинь думку у воду, а потім прикріпи її сюди.'), h('div.acts', {}, act('Згорнути', () => setBar(null)))])
}

// ---------- занурення ----------
const stops = () => [0, ui.mode === 'desk' ? M.H - 40 : M.H - 58, M.deepTop - 26]
function dive(i) { world.scrollTo({ top: stops()[i], behavior: calm() ? 'instant' : 'smooth' }) }
gauge.append(h('span.rope', { 'aria-hidden': 'true' }), h('span.lead', { 'aria-hidden': 'true' }), ...['Палуба', 'Косяк', 'Глибина'].map((n, i) => h('button', { type: 'button', style: { top: [0, 50, 100][i] + '%' }, onclick: () => dive(i) }, h('span', {}, n))))
world.addEventListener('scroll', onScroll, { passive: true })
function onScroll() { const y = world.scrollTop, s = stops(), k = y < s[1] ? (y / s[1]) * 50 : 50 + clamp((y - s[1]) / Math.max(1, s[2] - s[1])) * 50; gauge.style.setProperty('--k', k + '%'); [...gauge.querySelectorAll('button')].forEach((b, i) => b.toggleAttribute('aria-current', Math.round(k / 50) === i)); root.classList.toggle('under', y > M.line * 0.7) }

// ---------- смужка дій ----------
function setBar(c) { if (!c) { bar.classList.remove('open'); bar.inert = true; return } bar.inert = false; bar.replaceChildren(h('div.bar-in', {}, c)); bar.classList.add('open') }
const act = (label, fn, o = {}) => h('button.act', { type: 'button', class: `act ${o.main ? 'main' : ''}`, onclick: fn }, h('span', {}, label), o.note && h('small', {}, o.note))
const mate = (text) => h('div.mate', {}, h('span', { 'aria-hidden': 'true', html: '<svg viewBox="0 0 52 40" width="48" height="37"><path fill="none" stroke="currentColor" stroke-width="3" d="M4 12 48 7M16 11V27M40 8V14"/><path fill="currentColor" d="M36 14h9l3 10H33zM8 27h16l-3 7H11z"/><path fill="var(--lure)" d="M24 6l4-.500 1 8-4 .500z"/></svg>' }), h('p', {}, text))
function mark() { document.querySelectorAll('.crate, .swim').forEach((e) => e.classList.toggle('sel', e.dataset.id === ui.sel)) }
function select(id) {
  const t = S.task(id); if (!t || ui.pending) return; const drop = () => { ui.sel = null; mark(); setBar(null) }
  if (ui.sel === id) return drop(); ui.sel = id; mark()
  if (t.state === 'done') return setBar([h('p.bar-t', {}, t.title), h('p.bar-s', {}, 'Зроблено. Ящик лишається баластом: місце на сьогодні вже використано.'), h('div.acts', {}, act('Добре', drop, { main: true }))])
  if (t.state === 'plan') return setBar([h('p.bar-t', {}, t.title), t.step && h('p.bar-s', {}, `Перший рух: ${t.step.toLowerCase()}`), h('div.acts', {}, act('Почати', () => { drop(); focus(id) }, { main: true }), act('Розділити', () => cut(id)), act('За борт', () => { drop(); overboard(id) }))])
  setBar([h('p.bar-t', {}, t.title), h('p.bar-s', {}, `${S.where(t)}. Зазвичай ${fmt(S.forecast(t))}.`), t.back >= 3 && h('button.stuck', { type: 'button', onclick: () => stuck(id) }, 'Тричі зривалась із гачка. Чому?'), h('div.acts', {}, act('У човен', () => { drop(); load(id) }, { main: true }), act('Розділити', () => cut(id)), act('Відпустити', () => { drop(); S.release(id); flip(shoal, renderShoal) }))])
}
function suggest() { const l = S.suggest(); setBar([h('p.bar-t', {}, `Що влізе до марки, ${fmt(Math.max(15, S.left()))}`), h('div.lis', {}, l.map((t) => h('button.li.idea', { type: 'button', onclick: () => load(t.id) }, h('span', {}, t.title), h('small', {}, fmt(S.forecast(t)))))), h('div.acts', {}, act('Пірнути в косяк', () => { setBar(null); dive(1) }), act('Лишити порожнім', () => setBar(null)))]) }

// ---------- вантаження ----------
async function load(id, at = 0, asked) {
  const t = S.task(id); if (world.scrollTop > 40) { dive(0); await wait(calm() ? 0 : 520) }
  if (t.fresh && !asked) return weigh(id)
  const f = S.fits(t); if (f.hard) return setBar([mate(`«${t.title}» тягне на ${fmt(S.forecast(t))}. Сьогодні такого не візьмемо.`), h('div.acts', {}, act('Розділити', () => cut(id), { main: true }), act('Хай пливе', () => setBar(null)))])
  if (f.over > 0) ui.pending = id
  flip(deck, () => { S.plan(id, at); renderDeck(900) }, { duration: 420 }); renderShoal(); renderDeep()
  const el = $(`.crate[data-id="${id}"]`, deck); if (el && !calm()) el.animate([{ transform: 'translateY(-70px) rotate(-3deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, easing: SPRING }); sound.play(90, { ms: 220, vol: 0.18, noise: 0.08 })
  if (ui.pending) overload(id, S.load() - cap()); else { setBar(null); say(`У човні. ${$('.head p', deck).textContent}`) }
}
function overload(id, by) {
  const undo = () => { ui.pending = null; S.unplan(id, false); renderDeck(700); renderShoal(); setBar(null) }, sw = S.swapFor(by).find((t) => t.id !== id)
  setBar([h('p.bar-t.warn', {}, `Човен сів нижче марки на ${fmt(by)}`), h('div.acts.grid', {}, sw && act(`За борт «${sw.title}»`, () => { ui.pending = null; overboard(sw.id); setBar(null) }, { note: `підніме на ${fmt(S.forecast(sw))}` }), act('Розділити нову', () => { ui.pending = null; S.unplan(id, false); renderDeck(600); cut(id) }, { note: 'взяти лише першу частину' }), act('Так і пливти', () => { ui.pending = null; renderDeck(); setBar([mate(`Завтра марка нижча на ${fmt(by)}.`), h('div.acts', {}, act('Гаразд', () => setBar(null), { main: true }))]) }, { note: `завтра марка нижча на ${fmt(by)}` }), act('Не брати', undo))]); say(`Понад марку на ${fmt(by)}`)
}
function overboard(id) { const el = $(`.crate[data-id="${id}"]`, deck), fin = () => { flip(deck, () => { S.unplan(id); renderDeck(800) }, { duration: 380 }); renderShoal(); renderDeep() }; if (!el || calm()) return fin(); el.animate([{ transform: 'none' }, { transform: `translate(${M.hullW * 0.7}px, 90px) rotate(24deg)`, opacity: 0 }], { duration: 360, easing: 'cubic-bezier(.4,0,.7,1)' }).finished.then(fin); sound.play(140, { ms: 260, noise: 0.12 }) }
function weigh(id) { const t = S.task(id), pick = (m) => { t.est = m; const f = S.forecast(t); setBar([mate(m <= 15 ? 'Дрібне. Клади.' : `Кажеш ${fmt(m)}. Безмін показує ${fmt(f)}: «Подарунок братові» тягнув майже вдвічі більше.`), h('div.acts', {}, act(fmt(f), () => load(id, 0, true), { main: true, note: 'вага за безміном' }), m > 15 && act(fmt(m), () => { t.type = 'talk'; t.est = m / 1.1; load(id, 0, true) }, { note: 'моя вага' }))]) }; setBar([h('p.bar-t', {}, `Скільки важить «${t.title}»?`), h('div.sizes', {}, [15, 30, 60, 120, 240].map((m) => h('button', { type: 'button', style: { '--w': Math.sqrt(m / 240) }, onclick: () => pick(m) }, fmt(m))))]) }
function cut(id) { const t = S.task(id), ins = ['Дізнатись, що саме потрібно', 'Зробити першу частину', 'Перевірити й віддати'].map((v) => h('input', { type: 'text', value: v })); setBar([h('p.bar-t', {}, `Розділити «${t.title}»`), h('div.cuts', {}, ins.map((n, i) => h('label', {}, h('small', {}, i ? 'потім' : 'сьогодні'), n))), h('div.acts', {}, act('Розділити', () => { const was = t.state, p = S.cut(id, ins.map((x) => x.value.trim()).filter(Boolean)); ui.sel = null; setBar(null); if (was === 'plan') { renderDeck(700); renderShoal() } else load(p[0].id, 0, true) }, { main: true }), act('Лишити цілою', () => { ui.sel = null; mark(); setBar(null) }))]) }
function stuck(id) { const t = S.task(id); setBar([h('p.bar-t', {}, `«${t.title}» тричі зривалась із гачка`), h('div.lis', {}, CAUSES.map((c) => h('button.li.idea', { type: 'button', onclick: () => { t.back = 0; if (c.id === 'big') cut(id); else if (c.id === 'gone') { S.release(id); setBar(null); renderShoal() } else if (c.id === 'no') { t.est = 15; load(id, 0, true) } else { setBar(null); renderShoal() } } }, h('span', {}, c.name), h('small', {}, c.act))))]) }

// ---------- закриття: вузол розв'язано, кістка йде на дно й стає на ребро ----------
async function close(id) {
  const t = S.task(id), el = $(`.crate[data-id="${id}"]`, deck), g = S.goal(t.goal); if (!el || el.dataset.busy) return; el.dataset.busy = 1; ui.sel = null; setBar(null)
  sound.play(220, { type: 'square', ms: 80, vol: 0.08, noise: 0.2 }); if (!calm()) await el.animate([{ transform: 'none' }, { transform: 'translateY(4px) scale(.985)', offset: 0.3 }, { transform: 'translateY(-3px)' }, { transform: 'none' }], { duration: 240, easing: EASE }).finished
  const r = el.getBoundingClientRect(); S.close(id); renderDeck(); renderDeep(); say(`Готово: ${t.title}`)
  if (g && t.goal !== 'baza') {
    if (!calm()) { const b = h('div.bone-fall', { html: PIP, style: { left: r.left + r.width / 2 - 45 + 'px', top: r.top + r.height / 2 - 20 + 'px' } }); root.append(b); await b.animate([{ transform: 'translateY(-10px) scale(.4)', opacity: 0 }, { transform: 'translateY(-34px) scale(1)', opacity: 1, offset: 0.25, easing: 'cubic-bezier(.5,0,.8,.6)' }, { transform: `translate(20px, ${innerHeight - r.top}px) scale(.7) rotate(50deg)`, opacity: 1 }], { duration: 760 }).finished; b.remove() }
    sound.play(70, { type: 'sine', ms: 420, vol: 0.2 }); setBar([h('p.bar-t', {}, `Кістка лягла на ребро «${g.parts[t.part]}»`), h('p.bar-s', {}, `Думалось ${fmt(t.est)}, безмін показав ${fmt(S.forecast(t))}.`), h('div.acts', {}, act('Глянути', () => { setBar(null); showGoal(t.goal); }, { main: true }), act('Далі', () => setBar(null)))])
  }
}
function showGoal(id) { dive(2); const el = $(`[data-goal="${id}"]`, deep); $('.goals', deep).scrollTo({ left: el.offsetLeft - 20, behavior: 'instant' }) }

// ---------- перетягування ----------
let ghost = null
function dragIt(el, t, aboard) {
  draggable(el, { start: ({ x, y }) => { ui.sel = null; setBar(null); ghost = h('div.ghost', { class: `ghost c-${COLOR[t.goal] ?? 'salt'}` }, h('b', {}, t.title), h('span', {}, fmt(S.forecast(t)))); root.append(ghost); el.style.opacity = 0.2; root.classList.add('dragging'); if (!aboard && world.scrollTop > 40) dive(0); at(x, y) }, move: ({ x, y }) => at(x, y),
    end: ({ x, y, cancel }) => { const r = $('.boat', deck).getBoundingClientRect(), inn = x > r.left - 30 && x < r.right + 30 && y > r.top - 120 && y < r.bottom + 20; ghost.remove(); ghost = null; el.style.opacity = ''; root.classList.remove('dragging'); if (cancel) return; if (inn) { const others = [...deck.querySelectorAll('.crate')].filter((e) => e.dataset.id !== t.id); let i = others.findIndex((e) => { const q = e.getBoundingClientRect(); return y < q.top + q.height / 2 }); if (i < 0) i = others.length; if (aboard) { S.unplan(t.id, false); flip(deck, () => { S.plan(t.id, i); renderDeck() }) } else load(t.id, i) } else if (aboard) overboard(t.id) } })
}
function at(x, y) { ghost.style.transform = `translate(${x - ghost.offsetWidth / 2}px, ${y - 34}px) rotate(-2deg)` }

// ---------- таймер, мало сил, якір, ціль завершено ----------
function cover(cls, ...kids) { veil.className = `veil ${cls}`; veil.replaceChildren(...kids); anim(veil, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 }); $('button', veil)?.focus({ preventScroll: true }) }
const uncover = () => { veil.className = 'veil'; veil.replaceChildren(); root.classList.remove('night') }
function focus(id) { const t = S.task(id); cover('focus', h('div.line', { 'aria-hidden': 'true' }), h('div', { class: `one c-${COLOR[t.goal] ?? 'salt'}` }, h('small', {}, S.where(t)), h('h2', {}, t.title), t.step && h('p', {}, t.step), h('p.clock', {}, 'Щойно почато'), h('p', {}, `Зазвичай ${fmt(S.forecast(t))}`)), h('div.acts', {}, act('Готово', () => { uncover(); close(id) }, { main: true }), act('Відкласти', uncover))) }
function tired() { const t = S.easy()[0]; setBar(null); cover('tired', h('h2', {}, 'Мало сил'), h('p', {}, 'Стаємо в затоці. Один легкий ящик або жодного.'), h('div.acts.col', {}, act(t.title, () => { uncover(); if (t.state !== 'plan') S.plan(t.id, 0); renderDeck(600); focus(t.id) }, { main: true, note: fmt(S.forecast(t)) }), act('Кинути якір', () => { uncover(); anchor() }, { note: 'решта почекає у воді' }), h('button.txt', { type: 'button', onclick: uncover }, 'Назад на палубу'))) }
function anchor() { setBar(null); world.scrollTo({ top: 0 }); const done = S.today().filter((t) => t.state === 'done'); S.state.tasks.forEach((t) => { if (t.state === 'plan') t.state = 'idea'; if (t.state === 'done') t.today = false }); renderDeck(1200); renderShoal(); root.classList.add('night'); cover('rest', h('h2', {}, 'Якір кинуто'), done.length ? h('ul', {}, done.map((t) => h('li', {}, t.title))) : h('p', {}, 'Порожній човен теж відпочиває.'), h('p', {}, 'Решта пливе внизу. До ранку тихо.'), h('button.txt', { type: 'button', onclick: () => { uncover() } }, 'Підняти якір')) }
async function finish(id) {
  const g = S.goal(id); g.parts.forEach((_, i) => { S.partTasks(id, i).forEach((t) => { t.state = 'done'; t.today = false; t.actual ??= t.est }); while (S.partTasks(id, i).length < 3) S.state.tasks.push({ id: `x${Math.random()}`, goal: id, part: i, title: '', est: 30, type: 'any', state: 'done', actual: 30 }) })
  renderDeck(); renderShoal(); renderDeep(); world.scrollTo({ top: stops()[2], behavior: 'instant' }); showGoal(id); await wait(calm() ? 0 : 200)
  const el = $(`[data-goal="${id}"] .skel`, deep); el.classList.add('alive'); if (!calm()) { await wait(700); await el.animate([{ transform: 'none' }, { transform: 'translateY(16px) rotate(1deg)', offset: 0.18 }, { transform: 'translateY(-34px) rotate(-4deg)' }], { duration: 1200, easing: 'cubic-bezier(.5,0,.3,1)' }).finished; el.style.transform = 'translateY(-34px) rotate(-4deg)' }
  cover('gone', h('h2', {}, `«${g.name}» поплила`), h('p', {}, `${g.done[0].toUpperCase()}${g.done.slice(1)}.`), h('div.acts', {}, act('Відпустити в море', async () => { veil.className = 'veil'; if (!calm()) await el.animate([{ transform: 'translateY(-34px) rotate(-4deg)' }, { transform: 'translateY(-120vh) rotate(-8deg)' }], { duration: 900, easing: 'cubic-bezier(.6,0,.8,.5)' }).finished; S.state.goals = S.state.goals.filter((x) => x !== g); S.state.tasks = S.state.tasks.filter((t) => t.goal !== id); uncover(); all(); dive(0) }, { main: true })))
}

// ---------- запуск ----------
function all() { renderDeck(); renderShoal(); renderDeep(); onScroll() }
function paint() { paintWorld(cv, M.W, M.H, M.line, M.total, M.deepTop + Math.max(M.H, 800) - 130, isDay()) }
function clean(next) { uncover(); setBar(null); Object.assign(ui, { sel: null, pending: null }); S.reset(next ?? seed()); measure(); all(); world.scrollTo({ top: 0, behavior: 'instant' }) }
addEventListener('resize', () => { measure(); all(); paint() }); addEventListener('themechange', () => { all(); paint() })
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (veil.childElementCount) uncover(); else if (ui.sel) select(ui.sel); else if (!ui.pending) setBar(null) } })
const by = (s) => S.state.tasks.find((t) => t.title.startsWith(s))
clean(); paint()
mockPanel([
  { id: 'day', name: 'День: човен до марки', run: () => clean() },
  { id: 'done', name: 'Справу закрито', run: () => { clean(); S.close(by('Зарядка').id); renderDeck(); close(by('Полагодити імпорт').id) } },
  { id: 'over', name: 'Перевантаження', run: () => { clean(); load(by('Перевірити дослід').id, 0, true) } },
  { id: 'measure', name: 'Безмін', run: () => { clean(); weigh(by('Подарунок').id); bar.querySelectorAll('.sizes button')[1].click() } },
  { id: 'focus', name: 'Одна справа (таймер)', run: () => { clean(); focus(by('Написати вступ').id) } },
  { id: 'low', name: 'Мало сил', run: () => { clean(); tired() } },
  { id: 'evening', name: 'Якір кинуто', run: () => { clean(); ['Зарядка', 'Полагодити імпорт', 'Написати вступ'].forEach((s) => S.close(by(s).id)); renderDeck(); anchor() } },
  { id: 'empty', name: 'Порожній човен', run: () => { const s = seed(); s.tasks = s.tasks.filter((t) => t.state !== 'plan'); clean(s) } },
  { id: 'sea', name: 'Косяк: усі справи', run: () => { clean(); world.scrollTo({ top: stops()[1], behavior: 'instant' }) } },
  { id: 'goal', name: 'Глибина: кістяки цілей', run: () => { clean(); world.scrollTo({ top: stops()[2], behavior: 'instant' }) } },
  { id: 'rib', name: 'Одне ребро', run: () => { clean(); world.scrollTo({ top: stops()[2], behavior: 'instant' }); openRib(S.goal('dyplom'), 2) } },
  { id: 'launch', name: 'Ціль завершено', run: () => { clean(); finish('hra') } },
], { about: 'Ця панель не є частиною програми. Вона веде станами макета.' })
Object.assign(window, { S, ui, world, by })
