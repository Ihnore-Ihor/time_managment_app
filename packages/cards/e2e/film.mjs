// Кадри руху підряд, щоб побачити його очима: node e2e/film.mjs <сценарій> [hash] [phone|desk]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const [, , what = "place", hash = "", size = "phone"] = process.argv;
const url = "file://" + new URL("../demo/dist/index.html", import.meta.url).pathname + "#motion=full&" + hash;
const out = new URL("./shots/film/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const [w, h] = size === "phone" ? [390, 844] : [1440, 900];
const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: "uk-UA" });
const p = await c.newPage();
p.on("pageerror", (e) => console.log("ПОМИЛКА", e.message));
await p.goto(url);
await p.waitForSelector(".tc-card");
await p.evaluate(() => document.fonts.ready);
const cdp = await c.newCDPSession(p);
const frames = [];
cdp.on("Page.screencastFrame", (f) => { frames.push({ t: f.metadata.timestamp, d: f.data }); void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); });
const cap = async (fn, ms) => {
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 80, everyNthFrame: 1 });
  await p.waitForTimeout(60);
  const t0 = Date.now() / 1000;
  await fn();
  await p.waitForTimeout(ms);
  await cdp.send("Page.stopScreencast");
  return t0;
};
const act = (id, a) => p.locator(`.tc-card[data-id="${id}"] .tc-quick`).first().click({ force: true, noWaitAfter: true });
let t0;
if (what === "place") t0 = await cap(() => act("c1"), 700);
if (what === "close") t0 = await cap(() => act("d2"), 1500);
if (what === "letgo") { await p.locator('[data-id="c1"] .tc-face').click(); await p.waitForTimeout(300); t0 = await cap(() => p.locator('[data-id="c1"] [data-act="letgo"]').click(), 900); }
if (what === "drag") {
  const r = await p.locator('[data-id="c1"] .tc-face').boundingBox();
  t0 = await cap(async () => {
    await p.mouse.move(r.x + 60, r.y + 30); await p.mouse.down();
    const [tx, ty] = size === "phone" ? [200, 90] : [1000, 330];
    for (let i = 1; i <= 24; i++) { const k = i / 24; await p.mouse.move(r.x + 60 + (tx - r.x - 60) * k + Math.sin(k * 6) * 30, r.y + 30 + (ty - r.y - 30) * k); await p.waitForTimeout(14); }
    await p.mouse.up();
  }, 600);
}
const list = frames.map((f, i) => { const n = `${what}-${String(i).padStart(3, "0")}.jpg`; writeFileSync(out + n, Buffer.from(f.d, "base64")); return [n, Math.round((f.t - t0) * 1000)]; });
writeFileSync(out + what + ".json", JSON.stringify(list));
console.log(list.length, "кадрів", list.map((l) => l[1]).join(" "));
await b.close();
