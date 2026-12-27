/**
 * Сповіщення цього пристрою. Є три шляхи, і кожен чесно названо в налаштуваннях:
 * push: пристрій увійшов у запис, і сервер надсилає, навіть коли програму закрито;
 * open: сервера немає, тож система показує сповіщення лише тоді, коли програма відкрита у вікні позаду;
 * рядок у самій програмі: завжди, без жодного дозволу.
 * Що й коли казати, вирішують правила (packages/rules/src/notices.ts), тут лише доставка.
 */
import { dayRec, fromApp, instantAt, keysOf, look, nextRing, noticePrefs, ringing, saidToday, type Notice, type View, type World } from '@app/rules'
import { noticeText, tryText } from '@app/lang/notice'
import { lang, onLang, t } from '@app/lang'
import { app, local } from './app.ts'

/** Вибір людини для цього пристрою. names: чи показувати назви справ там, де екран видно іншим. */
export interface Wish { on: boolean; names: boolean }
export type Way = 'off' | 'open' | 'push'
/** Чому сповіщень системи тут не буде: файл, браузер на iPhone без встановлення, заборона, старий браузер. */
export type Wall = 'file' | 'home' | 'denied' | 'old'

export const wish = (): Wish => { try { return { on: false, names: true, ...JSON.parse(local.get('notify') ?? '{}') as Partial<Wish> } } catch { return { on: false, names: true } } }
const apple = () => /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export function wall(): Wall | null {
  if (__FILE_BUILD__ || !/^https?:$/.test(location.protocol)) return 'file'
  if (apple() && !matchMedia('(display-mode: standalone)').matches) return 'home'
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return 'old'
  return Notification.permission === 'denied' ? 'denied' : null
}
const canPush = () => 'PushManager' in window
const account = () => { const a = app.own.live?.sync?.account; return a?.info() ? a : null }

/* ---------- стан для екрана ---------- */

let sent = local.get('push') // що сервер уже знає про цей пристрій
let trouble = ''
let seen = { way: 'off' as Way, trouble: '' }
const subs = new Set<() => void>()
const way = (): Way => (!wish().on || wall() ? 'off' : sent && account() ? 'push' : 'open')
function tell(): void {
  const now = { way: way(), trouble }
  if (now.way !== seen.way || now.trouble !== seen.trouble) seen = now
  subs.forEach(f => f())
}
export const watchNotify = (f: () => void) => { subs.add(f); return () => void subs.delete(f) }
export const notifyState = () => { const now = way(); if (now !== seen.way) seen = { way: now, trouble }; return seen }

function setSent(v: string | null): void { sent = v; local.set('push', v) }
const save = (w: Partial<Wish>): void => local.set('notify', JSON.stringify({ ...wish(), ...w }))

/* ---------- увімкнути, вимкнути ---------- */

/** Кличе лише дотик людини: інакше браузер дозволу не дасть, а iPhone навіть не спитає. */
export async function turnOn(): Promise<void> {
  trouble = ''
  if (wall()) { tell(); return }
  if (await Notification.requestPermission() !== 'granted') { tell(); return }
  save({ on: true })
  tell()
  await settle(true)
  plan()
}
export async function turnOff(): Promise<void> {
  save({ on: false })
  trouble = ''
  tell()
  await leave()
}
export async function showNames(names: boolean): Promise<void> {
  save({ names })
  tell()
  await settle()
}

const worker = () => navigator.serviceWorker.getRegistration().then(r => r ?? null)
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i])
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

let busy: Promise<void> | null = null
/** Звести підписку пристрою з тим, чого хоче людина: мова, назви, вхід і вихід. Без мережі спробує наступного разу. */
export function settle(loud = false): Promise<void> {
  return (busy ??= join(loud).finally(() => { busy = null; tell() }))
}
async function join(loud: boolean): Promise<void> {
  const me = account(), reg = wall() || !wish().on || Notification.permission !== 'granted' ? null : await worker()
  if (!me || !reg || !canPush()) { if (sent && !me) await leave(); return }
  const day = app.view.day, shape = (endpoint: string) => JSON.stringify([endpoint, lang(), wish().names, me.info()!.device, day])
  try {
    let sub = await reg.pushManager.getSubscription()
    if (sub && sent === shape(sub.endpoint)) return
    const key = bytes(await me.pushKey())
    if (sub && !same(sub.options.applicationServerKey, key)) { await sub.unsubscribe(); sub = null }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    const { endpoint, keys } = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
    await me.setPush({ endpoint, p256dh: keys.p256dh, auth: keys.auth, language: lang(), names: wish().names, zone: app.now().zone })
    setSent(shape(endpoint))
    trouble = ''
  } catch (e) {
    console.warn('Сповіщення:', e)
    if (loud || !sent) trouble = e instanceof Error ? e.name : 'error'
  }
}
/** Прибрати підписку і тут, і на сервері. */
async function leave(): Promise<void> {
  setSent(null)
  await account()?.dropPush().catch(() => {})
  await worker().then(r => r && canPush() ? r.pushManager.getSubscription() : null).then(s => s?.unsubscribe()).catch(() => {})
  tell()
}

/** Показати одне зараз, щоб людина побачила, як це виглядає саме в неї. */
export async function tryOne(): Promise<void> {
  if (way() === 'push') { await account()!.testPush(); return }
  await show(tryText(), 'try')
}
/** Приклад для налаштувань: справжня найближча подія, а як немає, вигадана. */
export function sample(names = wish().names): { title: string; body: string } {
  const view = app.view
  const next = Object.values(view.world.cards).filter(c => c.at && !c.at.noHour && c.state === 'open' && c.at.day > view.day).sort((a, b) => (a.at!.day < b.at!.day ? -1 : 1))[0]
  if (next) {
    // Так, як воно прозвучить тоді, а не зараз.
    const { zone } = view.now, at = instantAt(view.world, next.at!, zone) - (next.at!.roadMin + noticePrefs(view.world).leadMin) * 60_000
    return noticeText(look(view.world, { at, zone }), { kind: 'event', cardId: next.id, items: [], signal: null }, names)
  }
  return demoText(names)
}
const demoText = (names: boolean) => ({ title: names ? t('Лікар, о 14:00', 'Doctor, at 14:00') : t('Подія о 14:00', 'Event at 14:00'), body: t('За 15 хв', 'In 15 min') })

/* ---------- поки програма відкрита ---------- */

const KEEP = 60 * 24 * 3600_000
let heard = new Map<string, number>()
/** Журнал спільний для всіх вкладок. */
function recall(): void {
  try { heard = new Map(Object.entries(JSON.parse(local.get('heard') ?? '{}') as Record<string, number>).filter(([, at]) => Date.now() - at < KEEP)) } catch { heard = new Map() }
}
function mark(n: Notice): void {
  for (const k of keysOf(n)) heard.set(k, Date.now())
  local.set('heard', JSON.stringify(Object.fromEntries(heard)))
}

async function show(text: { title: string; body: string }, id: string): Promise<void> {
  const options = { body: text.body, tag: id, lang: lang(), icon: './icons/icon-192.png', data: { id } }
  // Одразу після першого відкриття програма ще вкладається на пристрій або навіть не почала: показати сповіщення поки нікому, чекаємо.
  const found = await worker(), reg = found?.active || import.meta.env.DEV ? found : await Promise.race([navigator.serviceWorker.ready, new Promise<null>(ok => setTimeout(ok, 20_000, null))])
  if (reg) await reg.showNotification(text.title, options)
  else new Notification(text.title, options)
}

let clock: ReturnType<typeof setTimeout> | null = null
let world: World | null = null
let waiting: Notice[] = []

/** Програму сьогодні вже відкривали: у ранковому сповіщенні лишилися тільки завтрашні строки. */
const opened = (view: View): boolean => dayRec(view.world, view.day).seen

/** Рядок у програмі не перебиває того, що людина саме робить. */
function speak(): void {
  if (!waiting.length || document.hidden || app.isDemo || app.ui.lesson || app.ui.over || app.ui.bar && !['say', 'note', 'done', 'card', 'measure'].includes(app.ui.bar.k)) return
  const n = waiting.shift()!
  if (Date.now() >= n.till) return
  mark(n)
  if (n.kind === 'day') app.bar({ k: 'today', eve: true })
  else app.bar({ k: 'notice', id: n.cardId!, kind: n.kind as 'event' | 'bell' })
}

export function plan(): void {
  if (clock) clearTimeout(clock)
  clock = null
  recall()
  waiting = []
  world = app.own.world()
  const view = look(world, app.now()), known = (k: string) => heard.has(k)
  const w = way(), far = w === 'push' && navigator.onLine // сервер скаже сам
  for (const n of ringing(view, known, saidToday(view, heard))) {
    // Решту людина бачить на аркуші й біля таймера. Завтрашнього строку на аркуші немає.
    if (!document.hidden) { if (!fromApp(n) || n.kind === 'day' && opened(view) && !far) waiting.push(n); continue }
    if (w === 'open' || w === 'push' && !navigator.onLine) { mark(n); void show(noticeText(view, n, wish().names), n.id).catch(() => {}) }
  }
  speak()
  clock = setTimeout(plan, Math.min(6 * 3600_000, Math.max(1000, nextRing(view, known) - view.now.at + 200)))
}

/** Service worker питає: чи людина вже бачить це просто в програмі? Межу дня, таймер і ранкове видно на екрані й так, завтрашній строк ні. */
function sees(ring: string): boolean {
  if (document.hidden || !document.hasFocus() || app.isDemo) return false
  plan()
  const [kind, id] = ring.split(':'), b = app.ui.bar
  if (kind === 'day') return !opened(app.view)
  return kind !== 'event' && kind !== 'bell' || b?.k === 'notice' && b.kind === kind && b.id === id
}

/** Один раз після відкриття програми. */
export function startNotices(): void {
  let soon: ReturnType<typeof setTimeout> | null = null
  app.subscribe(() => {
    if (waiting.length) queueMicrotask(speak)
    if (soon || app.own.world() === world) return
    soon = setTimeout(() => { soon = null; plan() }, 400)
  })
  onLang(() => void settle())
  const wake = () => {
    if (document.hidden) return
    plan()
    void settle()
    // Людина вже в програмі: те, що висить у центрі сповіщень, більше не потрібне.
    if (!wall()) void worker().then(r => r?.getNotifications()).then(l => l?.forEach(x => x.close())).catch(() => {})
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) plan(); else wake() })
  addEventListener('online', () => void settle())
  if (!__FILE_BUILD__ && 'serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ remind?: string; ring?: string }>) => {
      if (e.data?.remind) app.remind(e.data.remind)
      if (e.data?.ring) e.ports[0]?.postMessage(sees(e.data.ring))
    })
  }
  wake()
}
