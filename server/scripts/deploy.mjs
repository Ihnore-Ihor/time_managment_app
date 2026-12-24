/**
 * Публікація на безкоштовному Cloudflare: `npm run deploy`.
 * Перший раз відкриває вхід у Cloudflare й видає власницький код.
 * `npm run deploy -- --dry-run` лише перевіряє збірку й нічого не публікує.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dryRun = process.argv.includes("--dry-run");
const work = join(root, ".deploy");
const site = join(work, "site");
const report = join(work, "report.ndjson");
const codeFile = join(root, ".owner-code");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" };

function wrangler(args, options = {}) {
  // Без оболонки: шлях до теки може містити пробіли.
  const cli = join(root, "node_modules/wrangler/bin/wrangler.js");
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit", env, ...options });
}

function stop(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 19)) stop(`Потрібен Node.js 22.19 або новіший, а тут ${process.versions.node}. Візьми LTS на nodejs.org.`);
if (!existsSync(join(root, "node_modules/wrangler"))) stop("Спершу виконай у цій теці: npm ci");

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
const app = join(root, "../app/dist");
const hasApp = existsSync(join(app, "index.html"));
cpSync(hasApp ? app : join(root, "public"), site, { recursive: true });
if (!existsSync(join(site, "_headers"))) cpSync(join(root, "public/_headers"), join(site, "_headers"));
console.log(hasApp ? "• Програма: app/dist" : "• Програму ще не зібрано (немає app/dist), публікую сторінку-заглушку.");

if (dryRun) {
  const result = wrangler(["deploy", "--dry-run", "--assets", site, "--outdir", join(work, "worker")]);
  if (result.status !== 0) stop("Збірка не вдалася.");
  console.log("\n✓ Збірка справна. Нічого не опубліковано.\n");
  process.exit(0);
}

if (wrangler(["whoami", "--json"], { stdio: "ignore" }).status !== 0) {
  console.log("• Зараз відкриється сторінка Cloudflare. Увійди та дозволь доступ.");
  if (wrangler(["login"]).status !== 0) stop("Увійти не вдалося. Спробуй ще раз.");
}

if (!existsSync(codeFile)) {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const code = Array.from({ length: 12 }, () => alphabet[randomInt(alphabet.length)]).join("");
  writeFileSync(codeFile, `${code.match(/.{4}/g).join("-")}\n`, { mode: 0o600 });
}
const code = readFileSync(codeFile, "utf8").trim();
const secrets = join(work, "secrets.json");
writeFileSync(secrets, JSON.stringify({ OWNER_CODE: code }), { mode: 0o600 });

const result = wrangler(["deploy", "--assets", site, "--secrets-file", secrets], {
  env: { ...env, WRANGLER_OUTPUT_FILE_PATH: report },
});
rmSync(secrets, { force: true });
if (result.status !== 0) stop("Опублікувати не вдалося. Текст помилки вище; часті випадки описано в DEPLOY.md.");

const target = existsSync(report)
  ? readFileSync(report, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)).findLast((entry) => entry.type === "deploy")?.targets?.[0]
  : undefined;
const address = target ? (target.startsWith("http") ? target : `https://${target}`) : null;

let owner = null;
for (let n = 0; address && owner === null && n < 10; n++) {
  // Нова адреса починає відповідати не одразу.
  owner = await fetch(`${address}/api/health`).then((r) => r.json()).then((body) => body.owner, () => null);
  if (owner === null) await new Promise((resolve) => setTimeout(resolve, 3000));
}

console.log("\n✓ Опубліковано.");
if (address) console.log(`\n  Адреса:          ${address}`);
if (owner === true) console.log("  Власник уже є, власницький код більше не потрібен.\n");
else {
  console.log(`  Власницький код: ${code}`);
  console.log("\n  Відкрий адресу, введи код і запиши 12 слів, які побачиш.");
  console.log("  Код діє один раз. Нікому його не показуй, доки не ввійдеш.\n");
  if (owner === null && address) console.log("  Адреса ще прокидається. Якщо не відкриється, спробуй за кілька хвилин.\n");
}
