// Стани поодинці, щоб подивитися очима: node e2e/states.mjs [hash] [phone|tablet|desk]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [, , hash = "", size = "phone"] = process.argv;
const url = "file://" + new URL("../demo/dist/index.html", import.meta.url).pathname + "#motion=full&" + hash;
const out = new URL("./shots/states/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const [w, h] = { phone: [390, 844], tablet: [820, 1180], desk: [1440, 900] }[size];
const tag = `${size}-${hash.replace(/\W/g, "") || "night"}`;
const on = (p, id) => p.locator(`.tc-card[data-id="${id}"]`).first();
const open = async (p, id, a) => { await on(p, id).locator(".tc-face").click(); if (a) await on(p, id).locator(`.tc-strip [data-act="${a}"]`).click(); };
const S = {
  acts: (p) => open(p, "d2"),
  guess: async (p) => { await open(p, "c2", "guess"); await on(p, "c2").getByText("1 год", { exact: true }).click(); },
  cut: (p) => open(p, "c5", "cut"),
  parts: async (p) => { await open(p, "c5", "cut"); await p.getByText("Взяти заготовку").click(); await on(p, "c5").locator('button[type="submit"]').click(); },
  offer: async (p) => { await on(p, "c5").locator(".tc-quick").click(); },
  refused: async (p) => { await on(p, "c8").locator(".tc-quick").click(); },
  running: async (p) => { await open(p, "d2", "start"); },
  bad: async (p) => { await on(p, "c5").scrollIntoViewIfNeeded(); const r = await on(p, "c5").boundingBox(); await p.mouse.move(r.x + 200, r.y + 40); await p.mouse.down(); const t = await p.locator(".tc-hold").boundingBox(); await p.mouse.move(t.x + 150, t.y + 130, { steps: 14 }); await p.waitForTimeout(250); },
  moss: async (p) => { await on(p, "c8").scrollIntoViewIfNeeded(); await p.mouse.move(2, 2); },
  focus: async (p) => { await p.locator("#add").focus(); await p.keyboard.press("Tab"); await p.keyboard.press("Tab"); await p.keyboard.press("ArrowDown"); },
};
await Promise.all(Object.entries(S).map(async ([n, f]) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, locale: "uk-UA" });
  const p = await c.newPage();
  p.on("pageerror", (e) => console.log(n, "ПОМИЛКА", e.message));
  await p.goto(url); await p.waitForSelector(".tc-card"); await p.evaluate(() => document.fonts.ready);
  try { await f(p); } catch (e) { console.log(n, e.message.split("\n")[0]); }
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}${tag}-${n}.png` });
}));
await b.close();
