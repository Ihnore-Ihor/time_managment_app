// Плавність: 70+ карток і сповільнений процесор. node e2e/perf.mjs [у скільки разів повільніше] [hash]
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const rate = Number(process.argv[2] ?? 6);
const url = "file://" + new URL("../demo/dist/index.html", import.meta.url).pathname + "#motion=full&many=60&" + (process.argv[3] ?? "");
const b = await chromium.launch();
const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "uk-UA" });
const p = await c.newPage();
await p.goto(url); await p.waitForSelector(".tc-card"); await p.evaluate(() => document.fonts.ready);
const cdp = await c.newCDPSession(p);
await cdp.send("Emulation.setCPUThrottlingRate", { rate });
await p.waitForTimeout(500);
await p.evaluate(() => {
  window.rec = null;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.rec?.long.push(Math.round(e.duration)))).observe({ entryTypes: ["longtask"] });
  const f = (t) => { if (window.rec) { if (window.rec.last) window.rec.d.push(t - window.rec.last); window.rec.last = t; } requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const run = async (name, fn, ms) => {
  await p.evaluate(() => { window.rec = { d: [], long: [], last: 0 }; });
  await fn(); await p.waitForTimeout(ms);
  const r = await p.evaluate(() => { const r = window.rec; window.rec = null; return r; });
  const d = r.d.sort((a, z) => a - z);
  const q = (x) => d[Math.min(d.length - 1, Math.floor(d.length * x))]?.toFixed(1);
  console.log(`${name.padEnd(26)} кадрів ${String(d.length).padStart(3)}  середина ${q(0.5)}  95% ${q(0.95)}  найгірший ${q(1)} мс  понад 34 мс: ${d.filter((x) => x > 34).length}  довгі задачі: ${r.long.join(", ") || "немає"}`);
};
console.log(`карток: ${await p.locator(".tc-card").count()}, процесор повільніший у ${rate} р.`);
await run("тиша", async () => {}, 500);
const r = await p.locator('[data-id="c1"]').boundingBox();
await run("тягнути по колу", async () => {
  await p.mouse.move(r.x + 80, r.y + 30); await p.mouse.down();
  for (let i = 0; i < 90; i++) await p.mouse.move(190 + Math.cos(i / 9) * 120, 420 + Math.sin(i / 9) * 230);
}, 100);
await run("покласти кинувши", async () => { await p.mouse.move(180, 120, { steps: 5 }); await p.mouse.up(); }, 700);
await run("покласти кнопкою", async () => { await p.locator('[data-id="c4"] .tc-quick').click({ force: true, noWaitAfter: true }); }, 700);
await run("закрити з підрахунком", async () => { await p.locator('[data-id="d1"] .tc-quick').click({ force: true, noWaitAfter: true }); }, 1500);
await b.close();
