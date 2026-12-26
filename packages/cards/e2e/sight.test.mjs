import test, { after } from "node:test";
import assert from "node:assert/strict";
import { act, card, chromium, open, over, quick } from "./page.mjs";
const b = await chromium.launch();
after(() => b.close());

/** Усе, що видно й на що тиснуть: розмір, вихід за край, кегль. */
const audit = (p) => p.evaluate(() => {
  const bad = [];
  const seen = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !e.closest("[inert]"); };
  for (const e of document.querySelectorAll("button, input, select, summary")) {
    if (!seen(e)) continue;
    const r = e.getBoundingClientRect();
    if (Math.round(r.height) < 44 || Math.round(r.width) < 44) bad.push(`мала ціль ${Math.round(r.width)}×${Math.round(r.height)}: ${e.getAttribute("aria-label") ?? e.textContent.slice(0, 40)}`);
  }
  const w = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > w) bad.push(`сторінка ширша за екран на ${document.documentElement.scrollWidth - w}`);
  const walk = document.createTreeWalker(document.querySelector(".tc-stage"), NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    const e = n.parentElement;
    if (!n.data.trim() || !seen(e) || e.closest(".tc-sr")) continue;
    const s = parseFloat(getComputedStyle(e).fontSize);
    if (s < 15) bad.push(`дрібний текст ${s}: ${n.data.slice(0, 30)}`);
    if (/Handjet/.test(getComputedStyle(e).fontFamily.split(",")[0]) && s < 19) bad.push(`дрібні пікселі ${s}: ${n.data.slice(0, 30)}`);
  }
  return bad;
});
for (const size of ["small", "phone", "tablet", "desk"])
  test(`${size}: цілі не менші за 44, текст не менший за 15, нічого не вилазить`, async () => {
    const p = await open(b, { size });
    assert.deepEqual(await audit(p), [], "спокій");
    await act(p, "w6"); await p.waitForTimeout(300);
    assert.deepEqual(await audit(p), [], "дії");
    await p.locator('.tc-bar [data-act="cut"]').click(); await p.waitForTimeout(300);
    assert.deepEqual(await audit(p), [], "розпил");
    await p.keyboard.press("Escape"); await quick(p, "w4"); await p.waitForTimeout(300);
    assert.deepEqual(await audit(p), [], "відмова");
    await p.locator(".tc-refusal").click(); await p.waitForTimeout(500);
    assert.deepEqual(await audit(p), [], "не влазить");
  });

test("назва на 200 знаків і слово без пробілів не ламають картку", async () => {
  const p = await open(b, { size: "small" });
  const long = "Нормативнопсихофізіологічнеобґрунтуваннядокументообігу " + "перевірити ще раз усі додатки до договору ".repeat(4);
  await p.getByLabel("Нова думка").fill(long.slice(0, 200)); await p.keyboard.press("Enter");
  const li = p.locator(".tc-list li.tc-card").first();
  const check = async (l) => {
    const r = await l.evaluate((e) => { const c = e.querySelector(".tc-body").getBoundingClientRect(); const t = e.querySelector(".tc-title").getBoundingClientRect(); return [t.left >= c.left - 1, t.right <= c.right + 1, t.top >= c.top - 1, t.bottom <= c.bottom + 1, c.right <= innerWidth]; });
    assert.deepEqual(r, [true, true, true, true, true]);
  };
  await check(li);
  const id = await li.getAttribute("data-id");
  await p.waitForTimeout(350); // нова колода ще спливає
  await quick(p, id); await p.waitForTimeout(600);
  await check(card(p, id));
  assert.match(await p.locator(".tc-bar-t").innerText(), /Нормативно/);
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
});

test("збільшений утричі текст браузера не ховає дій", async () => {
  // 1280 px при 400 % дають 320 px ширини: та сама вимога, що й «small». Тут ще й великий шрифт.
  const p = await open(b, { size: "phone" });
  await p.addStyleTag({ content: "html{font-size:200%} .tc-bar{font-size:200%}" });
  await act(p, "d2"); await p.waitForTimeout(300);
  for (const x of await p.locator(".tc-bar .tc-btn").all()) {
    await x.scrollIntoViewIfNeeded();
    const r = await x.boundingBox();
    assert.ok(r.x >= 0 && r.x + r.width <= 390 && r.y + r.height <= 845, JSON.stringify(r));
  }
});

test("«Зменшити рух» у системі вимикає польоти, дії працюють", async () => {
  const p = await open(b, { hash: "", reducedMotion: "reduce" });
  assert.equal(await p.locator(".tc-stage").getAttribute("data-motion"), "calm");
  await p.evaluate(() => { window.moved = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList?.contains("tc-fly") || n.classList?.contains("tc-board")) window.moved++; }))).observe(document.querySelector(".tc-layer"), { childList: true }); });
  await quick(p, "w1"); await quick(p, "d2"); await act(p, "w2", "letgo"); await p.waitForTimeout(300);
  assert.equal(await p.evaluate(() => window.moved), 0);
  assert.equal(await card(p, "w1").getAttribute("data-look"), "plan");
  assert.equal(await card(p, "d2").getAttribute("data-look"), "done");
  assert.equal(await p.locator('li[data-id="w2"]').count(), 0);
});

test("«Без руху»: жодної анімації", async () => {
  const p = await open(b, { hash: "motion=none" });
  await quick(p, "w1"); await p.waitForTimeout(30);
  const run = () => p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => `${a.animationName ?? a.transitionProperty ?? "waapi"} ${a.effect?.target?.className}`));
  assert.deepEqual(await run(), []);
  await quick(p, "d2"); await p.waitForTimeout(30);
  assert.deepEqual(await run(), []);
});
