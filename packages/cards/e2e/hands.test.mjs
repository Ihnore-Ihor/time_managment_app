import test, { after } from "node:test";
import assert from "node:assert/strict";
import { card, chromium, open } from "./page.mjs";
const b = await chromium.launch();
after(() => b.close());
const here = (p) => p.evaluate(() => { const a = document.activeElement; return { id: a.closest(".tc-card")?.dataset.id ?? null, cls: a.className, bar: !!a.closest(".tc-bar"), body: a === document.body, text: a.innerText?.split("\n")[0] ?? "" }; });
const day = (p) => p.locator(".tc-day > li").evaluateAll((l) => l.map((x) => x.dataset.id));

test("увесь шлях без миші: знайти, покласти, відкрити дії, закрити", async () => {
  const p = await open(b, { size: "desk" });
  await card(p, "w1").locator(".tc-face").focus();
  await p.keyboard.press("ArrowDown");
  assert.equal((await here(p)).id, "w2");
  await p.keyboard.press("ArrowUp");
  await p.keyboard.press("Control+Enter");
  await p.waitForTimeout(500);
  assert.ok((await day(p)).includes("w1"));
  let h = await here(p);
  assert.ok(!h.body && h.id, `фокус не загубився: ${JSON.stringify(h)}`);
  await card(p, "d2").locator(".tc-face").focus();
  await p.keyboard.press("Enter");
  h = await here(p);
  assert.ok(h.bar && /Почати/.test(h.text), "фокус перейшов на головну дію");
  await p.keyboard.press("Escape"); await p.waitForTimeout(60);
  assert.equal((await here(p)).id, "d2", "Esc повернув фокус на картку");
  await p.keyboard.press("Control+Enter"); await p.waitForTimeout(80);
  assert.equal(await card(p, "d2").getAttribute("data-look"), "done");
  assert.ok(!(await here(p)).body, "після закриття фокус на місці");
});

test("Alt зі стрілкою міняє порядок, фокус їде з карткою", async () => {
  const p = await open(b, { size: "desk" });
  await card(p, "d1").locator(".tc-face").focus();
  await p.keyboard.press("Alt+ArrowDown"); await p.waitForTimeout(300);
  assert.deepEqual(await day(p), ["d2", "d1", "d3", "d4"]);
  assert.equal((await here(p)).id, "d1");
});

test("Tab: список є однією зупинкою, видно, де фокус", async () => {
  const p = await open(b, { size: "desk" });
  await card(p, "d1").locator(".tc-quick").focus();
  await p.keyboard.press("Tab");
  assert.equal((await here(p)).id, "d1");
  assert.equal(await card(p, "d1").getAttribute("data-focus"), "");
  await p.keyboard.press("Tab");
  assert.notEqual((await here(p)).id, "d2");
});

/** Справжні дотики через протокол браузера, а не підроблені події. */
const finger = async (p) => {
  const c = await p.context().newCDPSession(p);
  const send = (type, pts) => c.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
  return {
    down: (x, y) => send("touchStart", [[x, y]]),
    move: async (x0, y0, x1, y1, n = 10) => { for (let i = 1; i <= n; i++) { await send("touchMove", [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]); await p.waitForTimeout(12); } },
    up: () => send("touchEnd", []),
  };
};
const mid = async (l) => { const r = await l.boundingBox(); return [Math.round(r.x + 60), Math.round(r.y + 20)]; };

test("палець угору гортає сторінку й не піднімає картку", async () => {
  const p = await open(b, { touch: true });
  const f = await finger(p);
  const [x, y] = await mid(card(p, "d4"));
  await f.down(x, y); await f.move(x, y, x + 6, y - 260, 14);
  assert.equal(await p.locator(".tc-fly").count(), 0);
  await f.up(); await p.waitForTimeout(200);
  assert.ok(await p.evaluate(() => scrollY) > 100, "сторінка погорталась");
});

test("палець убік піднімає колоду, над аркушем вона стає папером і лягає", async () => {
  const p = await open(b, { touch: true });
  await p.evaluate(() => scrollTo(0, 330)); await p.waitForTimeout(80);
  const f = await finger(p);
  const [x, y] = await mid(card(p, "w1").locator(".tc-face"));
  await f.down(x, y); await f.move(x, y, x + 40, y, 5);
  assert.equal(await p.locator(".tc-fly").count(), 1);
  const s0 = await p.evaluate(() => scrollY);
  const to = await p.locator(".tc-free").boundingBox();
  await f.move(x + 40, y, x + 60, to.y + 40, 14); await p.waitForTimeout(260);
  assert.equal(await p.evaluate(() => scrollY), s0, "сторінка під карткою не їде");
  assert.ok(await p.locator('.tc-fly .tc-side[data-look="plan"]').isVisible());
  await f.up(); await p.waitForTimeout(500);
  assert.equal((await day(p)).at(-1), "w1");
});

test("довгий дотик теж піднімає, короткий відкриває дії", async () => {
  const p = await open(b, { touch: true });
  const f = await finger(p);
  const [x, y] = await mid(card(p, "d2").locator(".tc-face"));
  await f.down(x, y); await p.waitForTimeout(320);
  assert.equal(await p.locator(".tc-fly").count(), 1);
  await f.up(); await p.waitForTimeout(400);
  assert.equal(await p.locator(".tc-bar[data-open]").count(), 0, "після перетягування дії не відкриваються");
  await p.touchscreen.tap(x, y);
  await p.locator(".tc-bar[data-open]").waitFor();
});
