// Спільне для знімків, фільмів, замірів і перевірок у браузері.
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
// Playwright стоїть у системі. Локальний, якщо він є, має перевагу.
const get = () => { try { return createRequire(import.meta.url)("playwright"); } catch { return createRequire("/opt/node22/lib/node_modules/")("playwright"); } };
export const { chromium } = get();
export const SIZES = { phone: [390, 844], small: [320, 568], tablet: [820, 1180], desk: [1440, 900] };
const file = new URL("../demo/dist/index.html", import.meta.url);
if (!existsSync(file)) throw new Error("Спершу зберіть пробу: npm run build:demo");
export const shots = new URL("./shots/", import.meta.url).pathname;

/** Відкриває пробу. Помилки сторінки збирає в p.errors. */
export async function open(browser, { size = "phone", hash = "motion=full", scale = 1, touch = false, ...rest } = {}) {
  const [width, height] = SIZES[size];
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: "uk-UA", hasTouch: touch, isMobile: touch, ...rest });
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") p.errors.push(m.text()); });
  await p.goto(`${file.href}#${hash}`);
  await p.waitForSelector(".tc-card");
  await p.evaluate(() => document.fonts.ready);
  return p;
}
/** Картка або її копія в польоті ніколи не плутаються: шукаємо лише справжню. */
export const card = (p, id) => p.locator(`li.tc-card[data-id="${id}"]`);
export const quick = (p, id) => card(p, id).locator(".tc-quick").click({ force: true, noWaitAfter: true });
export const act = async (p, id, a) => { await card(p, id).locator(".tc-face").click(); if (a) await p.locator(`.tc-bar [data-act="${a}"]`).click({ noWaitAfter: true }); };
/** «Не влазить», а далі «Що зробити»: чотири виходи. */
export const over = async (p, id) => { await quick(p, id); await p.locator(".tc-refusal").click(); };
