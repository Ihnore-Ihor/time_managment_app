// Плавність: 70+ карток і сповільнений процесор. node e2e/perf.mjs [у скільки разів повільніше] [hash]
import { act, card, chromium, open, quick } from "./page.mjs";
const rate = Number(process.argv[2] ?? 6);
const b = await chromium.launch();
const p = await open(b, { hash: "motion=full&many=60&" + (process.argv[3] ?? ""), scale: 2 });
const cdp = await p.context().newCDPSession(p);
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
  console.log(`${name.padEnd(24)} кадрів ${String(d.length).padStart(3)}  середина ${q(0.5)}  95% ${q(0.95)}  найгірший ${q(1)} мс  понад 34 мс: ${d.filter((x) => x > 34).length}  довгі задачі: ${r.long.join(", ") || "немає"}`);
};
console.log(`карток: ${await p.locator("li.tc-card").count()}, процесор повільніший у ${rate} р.`);
await run("тиша", async () => {}, 500);
await run("гортання", async () => { for (let i = 0; i < 20; i++) { await p.mouse.wheel(0, 160); await p.waitForTimeout(16); } }, 200);
await p.evaluate(() => scrollTo(0, 330)); await p.waitForTimeout(200);
const r = await card(p, "w1").boundingBox();
await run("тягнути по колу", async () => {
  await p.mouse.move(r.x + 80, r.y + 24); await p.mouse.down();
  for (let i = 0; i < 90; i++) await p.mouse.move(190 + Math.cos(i / 9) * 120, 420 + Math.sin(i / 9) * 230);
}, 100);
await run("покласти кинувши", async () => { await p.mouse.move(180, 150, { steps: 5 }); await p.mouse.up(); }, 700);
await run("покласти кнопкою", async () => { await quick(p, "w5"); }, 700);
await act(p, "d3"); await p.waitForTimeout(500);
await run("зняти", async () => { await p.locator('.tc-bar [data-act="takeoff"]').click({ noWaitAfter: true, force: true }); }, 700);
await run("закрити з підрахунком", async () => { await quick(p, "d1"); }, 1500);
await b.close();
