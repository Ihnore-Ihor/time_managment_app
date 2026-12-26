import test, { after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { chromium } from "./page.mjs";
const LONG = { dusk: 900, sail: 650 };
const b = await chromium.launch();
after(() => b.close());

test("кожен звук чутний, без тріску й тихий; коротший за 200 мс, крім вечора і спуску", async () => {
  const p = await b.newPage();
  const js = stripTypeScriptTypes(readFileSync(new URL("../src/sound.ts", import.meta.url), "utf8"));
  const out = await p.evaluate(async (js) => {
    const m = await import(URL.createObjectURL(new Blob([js], { type: "text/javascript" })));
    const res = {};
    for (const name of ["pick", "land", "refuse", "count", "nail", "stack", "saw", "splash", "water", "turn", "lamp", "swap", "tick", "dusk", "sail"])
      for (const weight of [0, 1]) {
        const c = new OfflineAudioContext(1, 44100 * 1.2, 44100);
        m.renderSound(c, c.destination, name, 0, { weight, step: weight * 4 });
        const d = (await c.startRendering()).getChannelData(0);
        let peak = 0, last = 0;
        d.forEach((v, i) => { const a = Math.abs(v); if (a > peak) peak = a; if (a > 0.003) last = i; });
        res[`${name}/${weight}`] = [+peak.toFixed(3), Math.round((last / 44100) * 1000)];
      }
    return res;
  }, js);
  const bad = Object.entries(out).filter(([n, [peak, ms]]) => peak < 0.01 || peak > 0.9 || ms > (LONG[n.split("/")[0]] ?? 210));
  assert.deepEqual(bad, [], JSON.stringify(out));
});
