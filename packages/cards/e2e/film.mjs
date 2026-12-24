// Кадри руху підряд, щоб побачити його очима: node e2e/film.mjs place,close [hash] [phone|desk]
import { mkdirSync, writeFileSync } from "node:fs";
import { act, card, chromium, open, over, quick, shots } from "./page.mjs";
const [, , names = "place", hash = "", size = "phone"] = process.argv;
const out = shots + "film/";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const slow = async (p, from, to, n = 24, wobble = 30) => {
  await p.mouse.move(...from); await p.mouse.down();
  for (let i = 1; i <= n; i++) { const k = i / n; await p.mouse.move(from[0] + (to[0] - from[0]) * k + Math.sin(k * 6) * wobble * (1 - k), from[1] + (to[1] - from[1]) * k); await p.waitForTimeout(14); }
};
const at = async (l, dx, dy) => { const r = await l.boundingBox(); return [r.x + dx, r.y + dy]; };
const F = {
  place: [async () => {}, (p) => quick(p, "w1"), 700],
  refuse: [async () => {}, (p) => quick(p, "w4"), 700],
  over: [(p) => quick(p, "w4"), (p) => p.locator(".tc-refusal").click({ noWaitAfter: true }), 800],
  close: [async () => {}, (p) => quick(p, "d2"), 1700],
  takeoff: [(p) => act(p, "d4"), (p) => p.locator('.tc-bar [data-act="takeoff"]').click({ noWaitAfter: true }), 700],
  letgo: [(p) => act(p, "w2"), (p) => p.locator('.tc-bar [data-act="letgo"]').click({ noWaitAfter: true }), 900],
  saw: [async (p) => { await act(p, "d1", "cut"); await p.getByText("Узяти заготовку").click(); }, (p) => p.locator('.tc-cut button[type="submit"]').click({ noWaitAfter: true }), 900],
  swap: [async (p) => { await over(p, "w4"); await p.waitForTimeout(700); }, (p) => p.locator(".tc-bar .tc-btn").first().click({ noWaitAfter: true }), 900],
  drag: [async () => {}, async (p) => { await slow(p, await at(card(p, "w1").locator(".tc-face"), 60, 20), await at(p.locator(".tc-day"), 160, 250)); await p.waitForTimeout(120); await p.mouse.up(); }, 600],
  dragover: [async () => {}, async (p) => { await slow(p, await at(card(p, "w4").locator(".tc-face"), 60, 20), await at(p.locator(".tc-day"), 160, 420)); await p.waitForTimeout(200); await p.mouse.up(); }, 600],
};
await Promise.all(names.split(",").map(async (n) => {
  const p = await open(b, { size, hash: "motion=full&" + hash });
  const [pre, go, ms] = F[n];
  if (["drag", "dragover", "over", "refuse"].includes(n) && size === "phone") await p.evaluate(() => scrollTo(0, 330));
  await pre(p); await p.waitForTimeout(500);
  const cdp = await p.context().newCDPSession(p);
  const frames = [];
  cdp.on("Page.screencastFrame", (f) => { frames.push({ t: f.metadata.timestamp, d: f.data }); void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, everyNthFrame: 1 });
  await p.waitForTimeout(60);
  const t0 = Date.now() / 1000;
  await go(p); await p.waitForTimeout(ms);
  await cdp.send("Page.stopScreencast");
  const list = frames.map((f, i) => { const k = `${n}-${String(i).padStart(3, "0")}.jpg`; writeFileSync(out + k, Buffer.from(f.d, "base64")); return [k, Math.round((f.t - t0) * 1000)]; });
  writeFileSync(`${out}${n}.json`, JSON.stringify(list));
  console.log(n, list.length, "кадрів", p.errors.join("; "));
}));
await b.close();
