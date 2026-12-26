/**
 * Перевірка в справжньому Chromium: IndexedDB, дві вкладки, пропала мережа,
 * перезапуск, правила безпеки сторінки. Запуск: npm run test:browser
 */
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const root = new URL("../..", import.meta.url).pathname;
const { chromium } = require("playwright");
const { build } = require("esbuild");

const dir = mkdtempSync(join(tmpdir(), "sync-browser-"));
const site = join(dir, "site");
cpSync(join(root, "public"), site, { recursive: true });
await build({
  entryPoints: [join(root, "test/browser/page.ts")],
  bundle: true, minify: true, format: "esm", target: "es2022", outfile: join(site, "page.js"), logLevel: "warning",
});
writeFileSync(join(site, "index.html"), '<!doctype html><meta charset="utf-8"><title>проба</title><body><script type="module" src="/page.js"></script>');

const port = 8790 + Math.floor(Math.random() * 100);
const server = spawn(
  "npx",
  ["wrangler", "dev", "--local", "--port", String(port), "--assets", site, "--persist-to", join(dir, "state"), "--var", "OWNER_CODE:TEST-0000-TEST"],
  { cwd: root, stdio: ["ignore", "pipe", "pipe"], detached: true, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
);
let log = "";
server.stdout.on("data", (chunk) => (log += chunk));
server.stderr.on("data", (chunk) => (log += chunk));

const base = `http://localhost:${port}`;
const passed = [];
const check = (what) => passed.push(what);
let browser;
try {
  for (let n = 0; ; n++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
    if (n > 60) throw new Error(`сервер не піднявся:\n${log}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  browser = await chromium.launch();
  const problems = [];
  const open = async (context) => {
    const page = await context.newPage();
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error" && !/Failed to load resource|ERR_INTERNET/.test(message.text())) problems.push(message.text());
    });
    await page.goto(base);
    await page.waitForSelector("body[data-ready]", { state: "attached" });
    return page;
  };
  const has = (page, titles) =>
    page.waitForFunction((wanted) => JSON.stringify(window.app.titles()) === JSON.stringify([...wanted].sort()), titles, { timeout: 10_000 });

  const mac = await browser.newContext();
  const phone = await browser.newContext();
  const one = await open(mac);
  await one.evaluate(() => window.app.add("Без сервера"));
  await one.reload();
  await one.waitForSelector("body[data-ready]", { state: "attached" });
  await has(one, ["Без сервера"]);
  assert.equal(await one.evaluate(() => window.app.engine.status().phase), "local");
  check("дані переживають перезапуск без сервера");

  const words = await one.evaluate(() => window.app.account.join({ code: "test 0000 test", name: "Я", deviceName: "Mac" }));
  assert.equal(words.length, 12);
  const { code } = await one.evaluate(() => window.app.account.createLinkCode());
  const small = await open(phone);
  await small.evaluate((code) => window.app.account.link({ code, deviceName: "iPhone" }), code);
  await has(small, ["Без сервера"]);
  check("другий пристрій за кодом бачить те саме");

  const two = await open(mac);
  await two.evaluate(() => window.app.add("З другої вкладки"));
  await has(one, ["Без сервера", "З другої вкладки"]);
  await has(small, ["Без сервера", "З другої вкладки"]);
  check("дві вкладки й другий пристрій сходяться самі, без кнопок");

  await phone.setOffline(true);
  await small.evaluate(() => window.app.add("У літаку"));
  await one.evaluate(() => window.app.add("Удома"));
  await small.waitForFunction(() => window.app.engine.status().phase === "offline" && window.app.engine.status().unsent === 1);
  await phone.setOffline(false);
  const all = ["Без сервера", "З другої вкладки", "У літаку", "Удома"];
  await has(small, all);
  await has(one, all);
  await has(two, all);
  check("після появи мережі все сходиться саме");

  const restored = await open(await browser.newContext());
  const file = await one.evaluate(() => window.app.exportBackup(window.app.world.store));
  await restored.evaluate((file) => window.app.importBackup(window.app.world.store, file), file);
  await has(restored, all);
  check("копія у файл і назад");

  const mine = await small.evaluate(() => window.app.account.info().device);
  await one.evaluate((id) => window.app.account.revokeDevice(id, true), mine);
  await small.waitForFunction(() => window.app.engine.status().phase === "local" && window.app.titles().length === 0);
  await small.reload();
  await small.waitForSelector("body[data-ready]", { state: "attached" });
  await has(small, []);
  check("загублений телефон стирає дані, щойно вийде на зв'язок");

  assert.deepEqual(problems, []);
  check("жодних помилок сторінки й порушень політики безпеки");

  const { gzipSync } = require("node:zlib");
  const { readFileSync } = require("node:fs");
  const own = await build({ entryPoints: [join(root, "../packages/sync/src/index.ts")], bundle: true, minify: true, format: "esm", write: false });
  console.log(passed.map((what) => `  ✓ ${what}`).join("\n"));
  console.log(`  вага packages/sync: ${(gzipSync(own.outputFiles[0].contents).length / 1024).toFixed(1)} кБ стиснуто; разом із правилами гри ${(gzipSync(readFileSync(join(site, "page.js"))).length / 1024).toFixed(1)} кБ`);
} catch (error) {
  console.log(passed.map((what) => `  ✓ ${what}`).join("\n"));
  console.error(error, log.split("\n").slice(-15).join("\n"));
  process.exitCode = 1;
} finally {
  await browser?.close();
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(dir, { recursive: true, force: true });
}
