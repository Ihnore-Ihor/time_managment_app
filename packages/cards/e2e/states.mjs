// Стани поодинці, щоб подивитися очима: node e2e/states.mjs [hash] [phone|tablet|desk|small]
import { mkdirSync } from "node:fs";
import { act, card, chromium, open, over, quick, shots } from "./page.mjs";
const [, , hash = "", size = "phone"] = process.argv;
const out = shots + "states/";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const tag = `${size}-${hash.replace(/\W/g, "") || "night"}`;
const btn = (p, t) => p.locator(".tc-bar").getByRole("button", { name: t });
const S = {
  acts: (p) => act(p, "d2"),
  water: (p) => act(p, "w6"),
  measure: async (p) => { await quick(p, "w2"); await btn(p, "1 год").first().click(); },
  cut: async (p) => { await act(p, "w8", "cut"); await btn(p, "Узяти заготовку").click(); },
  refusal: (p) => quick(p, "w4"),
  over: (p) => over(p, "w4"),
  refused: (p) => over(p, "w8"),
  running: async (p) => { await act(p, "d1", "start"); },
  chain: async (p) => { await quick(p, "d2"); await p.waitForTimeout(1300); },
  note: async (p) => { await act(p, "w2", "letgo"); },
  bottom: async (p) => { await card(p, "w12").scrollIntoViewIfNeeded(); await act(p, "w13"); },
  focus: async (p) => { await card(p, "d1").locator(".tc-quick").focus(); await p.keyboard.press("ArrowDown"); },
  settings: async (p) => { await p.locator(".demo-set summary").click(); await p.locator(".demo-set").scrollIntoViewIfNeeded(); },
};
await Promise.all(Object.entries(S).map(async ([n, f]) => {
  const p = await open(b, { size, hash: "motion=full&" + hash });
  try { await f(p); } catch (e) { console.log(n, e.message.split("\n")[0]); }
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}${tag}-${n}.png` });
  if (p.errors.length) console.log(n, p.errors.join("; "));
}));
await b.close();
