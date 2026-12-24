// Скриншоти для перегляду очима: node e2e/look.mjs [частина назви]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const page0 = "file://" + new URL("../demo/dist/index.html", import.meta.url).pathname;
const out = new URL("./shots/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const only = process.argv[2] ?? "";
const sizes = { phone: [390, 844, true], tablet: [820, 1180, true], desk: [1440, 900, false] };
const b = await chromium.launch();
const jobs = [];
for (const [n, [w, h, t]] of Object.entries(sizes)) for (const [v, hash] of [["night", ""], ["pixel", "skin=pixel"], ["day", "theme=day"], ["pixel-day", "skin=pixel&theme=day"]]) {
  const name = `${n}-${v}`;
  if (!name.includes(only)) continue;
  jobs.push((async () => {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: t, locale: "uk-UA" });
    const p = await c.newPage();
    p.on("pageerror", (e) => console.log(name, "ПОМИЛКА", e.message));
    p.on("console", (m) => m.type() === "error" && console.log(name, m.text()));
    await p.goto(page0 + "#" + hash);
    await p.waitForSelector(".tc-card");
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: `${out}${name}.png` });
    await c.close();
  })());
}
await Promise.all(jobs);
await b.close();
