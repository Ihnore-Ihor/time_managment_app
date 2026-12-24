import test, { after } from "node:test";
import assert from "node:assert/strict";
import { act, card, chromium, open, over, quick } from "./page.mjs";
const b = await chromium.launch();
after(() => b.close());
const day = (p) => p.locator(".tc-day > li").evaluateAll((l) => l.map((x) => x.dataset.id));
const water = (p) => p.locator(".tc-list li.tc-card").evaluateAll((l) => l.map((x) => x.dataset.id));
const still = (p) => p.waitForFunction(() => !document.querySelector(".tc-fly, .tc-board"), null, { timeout: 3000 });
const bar = (p) => p.locator(".tc-bar[data-open]");
const drag = async (p, id, to, steps = 12) => {
  const r = await card(p, id).locator(".tc-face").boundingBox();
  await p.mouse.move(r.x + 40, r.y + 18); await p.mouse.down();
  await p.mouse.move(to[0], to[1], { steps }); await p.waitForTimeout(140);
};

test("кнопка кладе картку на день одразу, політ її не блокує", async () => {
  const p = await open(b);
  await quick(p, "w1");
  // Картка вже на аркуші й відповідає, хоча копія ще летить.
  assert.deepEqual(await day(p), ["d1", "d2", "d3", "d4", "w1"]);
  assert.equal(await card(p, "w1").getAttribute("data-look"), "plan");
  await card(p, "w1").locator(".tc-face").dispatchEvent("click");
  await bar(p).getByText("Запросити п’ятьох на перевірку").waitFor();
  await still(p);
  assert.deepEqual(p.errors, []);
});

test("щоденна дія вкладається у 300 мс", async () => {
  const p = await open(b);
  const ms = await p.evaluate(async () => {
    const t = performance.now();
    document.querySelector('li[data-id="w1"] .tc-quick').click();
    await new Promise(requestAnimationFrame);
    while (document.querySelector(".tc-fly")) await new Promise(requestAnimationFrame);
    return performance.now() - t;
  });
  assert.ok(ms < 420, `політ тривав ${ms.toFixed(0)} мс (300 мс руху, далі запас на кадри)`);
});

test("мишею: картка лягає туди, де її відпустили", async () => {
  const p = await open(b, { size: "desk" });
  const r = await card(p, "d2").boundingBox();
  await drag(p, "w1", [r.x + 200, r.y + 14]);
  assert.ok(await p.locator('.tc-fly .tc-side[data-look="plan"]').isVisible(), "над аркушем картка паперова");
  await p.mouse.up(); await still(p);
  assert.deepEqual(await day(p), ["d1", "w1", "d2", "d3", "d4"]);
  // Знов у воду тим самим жестом.
  const w = await card(p, "w3").boundingBox();
  await drag(p, "w1", [w.x + 60, w.y + 20]);
  await p.mouse.up(); await still(p);
  assert.ok((await water(p)).includes("w1"));
  assert.deepEqual(p.errors, []);
});

test("порядок дня міняється перетягуванням, Esc повертає картку", async () => {
  const p = await open(b, { size: "desk" });
  const r = await card(p, "d1").boundingBox();
  await drag(p, "d4", [r.x + 200, r.y + 20]);
  await p.keyboard.press("Escape"); await p.mouse.up(); await still(p);
  assert.deepEqual(await day(p), ["d1", "d2", "d3", "d4"]);
  await drag(p, "d4", [r.x + 200, r.y + 20]);
  await p.mouse.up(); await still(p);
  assert.equal((await day(p))[0], "d4");
});

test("на смужку вгорі телефона теж можна кинути", async () => {
  const p = await open(b);
  await card(p, "w3").scrollIntoViewIfNeeded();
  await drag(p, "w3", [200, 30]);
  await p.mouse.up(); await still(p);
  assert.equal((await day(p)).at(-1), "w3");
});

test("не влазить: спершу один рядок, картка лишається у воді", async () => {
  const p = await open(b);
  const was = await water(p);
  await quick(p, "w4"); await still(p);
  assert.deepEqual(await water(p), was);
  assert.equal(await bar(p).getByRole("button").count(), 1);
  assert.match(await bar(p).innerText(), /Не влазить 45/);
  await p.keyboard.press("Escape");
  // Рукою так само: відпустили над повним аркушем, і вона вернулась.
  await p.evaluate(() => scrollTo(0, 330));
  const f = await p.locator(".tc-free").boundingBox();
  await drag(p, "w4", [f.x + 100, f.y + 30]);
  assert.ok(await p.locator('.tc-fly .tc-side[data-look="plan"] .tc-melt').count(), "сипеться вже в руці");
  await p.mouse.up(); await still(p);
  assert.deepEqual(await water(p), was);
  assert.match(await bar(p).innerText(), /Не влазить 45/);
  assert.deepEqual(p.errors, []);
});

test("що зробити: картка за рискою, рівно чотири виходи, обмін працює", async () => {
  const p = await open(b);
  await over(p, "w4"); await still(p);
  assert.equal(await card(p, "w4").getAttribute("data-melt"), "");
  assert.equal(await bar(p).getByRole("button").count(), 4);
  await bar(p).getByRole("button").first().click(); await still(p);
  assert.ok((await day(p)).includes("w4"));
  assert.equal((await day(p)).length, 4, "одну зняли, одну поклали");
  assert.equal(await card(p, "w4").getAttribute("data-melt"), null);
  assert.deepEqual(p.errors, []);
});

test("понад стелю дня «усе одно взяти» немає, «Не брати» повертає у воду", async () => {
  const p = await open(b);
  const was = await water(p);
  await over(p, "w8"); await still(p);
  assert.equal(await bar(p).getByRole("button", { name: /Усе одно/ }).count(), 0);
  await bar(p).getByRole("button", { name: "Не брати" }).click(); await still(p);
  assert.deepEqual(await water(p), was, "на те саме місце");
  assert.deepEqual(await day(p), ["d1", "d2", "d3", "d4"]);
});

test("закриття: дошка, підрахунок, човен росте, усе не довше 1,6 с", async () => {
  const p = await open(b);
  const f = () => p.locator('.demo-boat path').evaluateAll((l) => l.map((x) => x.style.getPropertyValue("--f")).join());
  const was = await f();
  const ms = await p.evaluate(async () => {
    const t = performance.now();
    document.querySelector('li[data-id="d2"] .tc-quick').click();
    const until = async (f) => { while (!f() && performance.now() - t < 3000) await new Promise(requestAnimationFrame); };
    await until(() => document.querySelector(".tc-board"));
    await until(() => !document.querySelector(".tc-board"));
    return performance.now() - t;
  });
  assert.ok(ms > 500 && ms < 1700, `${ms.toFixed(0)} мс`);
  assert.equal(await card(p, "d2").getAttribute("data-look"), "done");
  assert.equal(await p.locator(".tc-chain li").count(), 2);
  await p.getByRole("button", { name: "Так і вийшло" }).click();
  assert.equal(await p.locator(".tc-chain li").count(), 3);
  assert.notEqual(await f(), was);
  await bar(p).getByRole("button", { name: "Повернути" }).click();
  assert.equal(await card(p, "d2").getAttribute("data-look"), "plan");
  assert.deepEqual(p.errors, []);
});

test("дотик посеред показу обриває його, дія лишається", async () => {
  const p = await open(b);
  await quick(p, "d2"); await p.waitForTimeout(200);
  assert.ok(await p.locator(".tc-fly").count());
  await p.mouse.click(300, 20);
  await p.waitForTimeout(60);
  assert.equal(await p.locator(".tc-fly").count(), 0);
  assert.equal(await card(p, "d2").getAttribute("data-look"), "done");
});

test("третє закриття поспіль коротше", async () => {
  const p = await open(b);
  const one = (id) => p.evaluate(async (id) => {
    const t = performance.now();
    document.querySelector(`li[data-id="${id}"] .tc-quick`).click();
    await new Promise((r) => setTimeout(r, 60));
    while (document.querySelector(".tc-fly, .tc-board")) await new Promise(requestAnimationFrame);
    return performance.now() - t;
  }, id);
  const [x, , z] = [await one("d1"), await one("d2"), await one("d3")];
  assert.ok(z < x * 0.75, `перше ${x.toFixed(0)} мс, третє ${z.toFixed(0)} мс`);
});

test("розпил: перша частина на дні, решта у воді, можна повернути", async () => {
  const p = await open(b);
  await act(p, "d1", "cut");
  await bar(p).getByRole("button", { name: "Розпиляти" }).click();
  await bar(p).getByRole("alert").waitFor();
  await bar(p).getByRole("button", { name: "Узяти заготовку" }).click();
  await bar(p).getByRole("button", { name: "Розпиляти" }).click(); await still(p);
  assert.equal((await day(p)).length, 4);
  assert.equal((await water(p)).length, 15);
  await bar(p).getByRole("button", { name: "Повернути" }).click(); await still(p);
  assert.deepEqual(await day(p), ["d1", "d2", "d3", "d4"]);
});

test("міра: спершу людина, потім Майстер", async () => {
  const p = await open(b);
  await quick(p, "w2"); await still(p);
  assert.equal(await bar(p).getByText("міра Майстра").count(), 0, "до відповіді людини підказки немає");
  await bar(p).getByRole("button", { name: "30 хв", exact: true }).click();
  await bar(p).getByText("міра Майстра").click();
  assert.match(await card(p, "w2").locator(".tc-time").innerText(), /45/);
});

test("таймер: картка в роботі одна, екран роботи закриває справу", async () => {
  const p = await open(b);
  await act(p, "d1", "start");
  await p.locator(".tc-focus").waitFor();
  await p.locator(".tc-focus").getByRole("button", { name: "Відкласти" }).click();
  assert.equal(await card(p, "d1").getAttribute("data-state"), "paused");
  await act(p, "d2", "start");
  assert.equal(await p.locator('[data-state="running"]').count(), 1);
  await p.locator(".tc-focus").getByRole("button", { name: "Готово" }).click(); await still(p);
  assert.equal(await card(p, "d2").getAttribute("data-look"), "done");
});

test("відпустити й повернути", async () => {
  const p = await open(b);
  await act(p, "w2", "letgo"); await still(p);
  assert.ok(!(await water(p)).includes("w2"));
  await bar(p).getByRole("button", { name: "Повернути" }).click();
  assert.ok((await water(p)).includes("w2"));
  assert.deepEqual(p.errors, []);
});
