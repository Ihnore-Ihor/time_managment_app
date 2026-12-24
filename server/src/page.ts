/** Сторінка, на якій людина дозволяє Claude працювати зі своїм планом. Єдина сторінка, яку малює сервер. */
import type { ErrorCode, Language } from "../../packages/sync/src/protocol.ts";

export type Trouble = ErrorCode | "shape";

const WORDS = {
  uk: {
    app: "Плавник",
    title: "Підключити Claude",
    lead: "Claude просить доступ до твого плану. Дозволяй, лише якщо це ти зараз підключаєш Claude.",
    can: "Claude зможе",
    canList: ["бачити твої справи, цілі й план", "додавати справи й цілі та змінювати їх", "переносити справи між днями й позначати зробленими"],
    cannot: "Claude не зможе нічого видалити, запланувати понад межу дня чи побачити дані інших людей.",
    privacy: "Те, що Claude тут прочитає, потрапить у розмову з ним. Забрати доступ можна будь-коли в налаштуваннях програми.",
    goes: (host: string) => `Доступ отримає ${host}.`,
    local: (host: string) => `Доступ отримає програма на цьому комп'ютері (${host}), наприклад Claude Code. Якщо ти зараз нічого такого не підключаєш, натисни «Не дозволяти».`,
    code: "Код із «Плавника»",
    where: "У програмі відкрий «Налаштування», знайди «Claude» і натисни «Показати код».",
    yes: "Дозволити",
    no: "Не дозволяти",
    other: "English",
    broken: "Це посилання не працює",
    brokenText: "Тут можна підключити лише Claude. Відкрий Claude і почни підключення звідти ще раз.",
    trouble: {
      shape: "У коді 8 знаків. Перевір, чи всі на місці.",
      "bad-code": "Такого коду немає. Перевір, чи всі знаки на місці.",
      "expired-code": "Код застарів: він діє 10 хвилин. Візьми в програмі новий.",
      "used-code": "Цим кодом уже скористалися. Візьми в програмі новий.",
      "rate-limited": "Забагато спроб поспіль. Зачекай 10 хвилин.",
      blocked: "Власник призупинив синхронізацію, тож підключити Claude зараз не можна.",
    } as Partial<Record<Trouble, string>>,
    unknown: "Не вийшло. Спробуй ще раз.",
  },
  en: {
    app: "Driftwood",
    title: "Connect Claude",
    lead: "Claude is asking for access to your plan. Allow it only if you are connecting Claude right now.",
    can: "Claude will be able to",
    canList: ["see your tasks, goals and plan", "add tasks and goals, and change them", "move tasks between days and mark them done"],
    cannot: "Claude will not be able to delete anything, plan past the limit of a day or see other people's data.",
    privacy: "What Claude reads here becomes part of your conversation with it. You can take access back at any time in the app's settings.",
    goes: (host: string) => `Access goes to ${host}.`,
    local: (host: string) => `Access goes to a program on this computer (${host}), such as Claude Code. If you are not connecting one right now, choose “Don't allow”.`,
    code: "Code from Driftwood",
    where: "In the app, open Settings, find Claude and choose “Show code”.",
    yes: "Allow",
    no: "Don't allow",
    other: "Українська",
    broken: "This link does not work",
    brokenText: "Only Claude can be connected here. Open Claude and start connecting from there again.",
    trouble: {
      shape: "The code has 8 characters. Check that none are missing.",
      "bad-code": "There is no such code. Check that every character is right.",
      "expired-code": "This code is out of date: it works for 10 minutes. Get a new one in the app.",
      "used-code": "This code has already been used. Get a new one in the app.",
      "rate-limited": "Too many tries in a row. Wait 10 minutes.",
      blocked: "The owner has paused syncing, so Claude cannot be connected now.",
    } as Partial<Record<Trouble, string>>,
    unknown: "That did not work. Try again.",
  },
};

export function languageOf(request: Request, url: URL): Language {
  const asked = url.searchParams.get("lang");
  if (asked === "uk" || asked === "en") return asked;
  const first = (request.headers.get("accept-language") ?? "").split(",").map((part) => part.trim().slice(0, 2).toLowerCase()).find((code) => code === "uk" || code === "en");
  return first === "uk" ? "uk" : "en";
}

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const STYLE = `
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px 16px;background:#0c1a20;color:#e4dcc6;font:17px/1.4 "Fira Sans Condensed","Avenir Next Condensed","Segoe UI",system-ui,sans-serif}
main{width:100%;max-width:440px;background:#173440;border:1px solid #2c5662;padding:12px 22px 20px}
header{display:flex;justify-content:space-between;align-items:baseline;gap:12px;color:#a9bdb4}
h1{font:700 30px/1.08 Podkova,"Rockwell","Roboto Slab",Georgia,serif;margin:6px 0 10px}
h2{font-size:17px;font-weight:600;margin:14px 0 4px}
p{margin:0 0 10px}ul{margin:0;padding:0 0 0 20px}li{margin:2px 0}
.soft{color:#a9bdb4}.not{margin-top:10px}.goes{border-left:3px solid #c9a765;padding-left:10px;margin:14px 0 0}
form{margin-top:16px;background:#ddd6c1;color:#17272d;padding:16px}
label{display:block;font-weight:600}
form p{color:#4d5a55;margin:2px 0 10px}form .bad{color:#9a3420;font-weight:600}
input{width:100%;height:52px;border:1px solid #4d5a55;background:#fbf6e6;color:#17272d;font:600 24px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;text-align:center;text-transform:uppercase;padding:0 8px;border-radius:0}
.acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
button{flex:1 1 150px;min-height:48px;font-family:inherit;font-size:17px;font-weight:600;line-height:1.1;border:1px solid #17272d;background:none;color:#17272d;cursor:pointer;border-radius:0}
button.yes{background:#f0b45c;color:#2a1a08;border-color:#2a1a08}
a{color:#f0b45c;display:inline-block;padding:10px 0}
:focus-visible{outline:3px solid #f0b45c;outline-offset:2px}form :focus-visible{outline-color:#17272d}
`;

function html(language: Language, title: string, body: string, status: number): Response {
  const page = `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`;
  return new Response(page, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "x-frame-options": "DENY",
      // form-action навмисно не обмежено: після «Дозволити» Claude сам веде людину далі, і браузер перервав би цей шлях.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

export function brokenPage(language: Language): Response {
  const words = WORDS[language];
  return html(language, words.broken, `<header>${words.app}</header><h1>${words.broken}</h1><p>${words.brokenText}</p>`, 400);
}

export function consentPage(input: { language: Language; url: URL; client: "claude" | "local"; host: string; typed?: string; trouble?: Trouble }): Response {
  const words = WORDS[input.language];
  const other = new URL(input.url);
  other.searchParams.set("lang", input.language === "uk" ? "en" : "uk");
  const host = `<b>${escape(input.host)}</b>`;
  const trouble = input.trouble && `<p class="bad" role="alert" id="bad">${words.trouble[input.trouble] ?? words.unknown}</p>`;
  return html(input.language, words.title, `
<header><span>${words.app}</span><a href="${escape(other.pathname + other.search)}" hreflang="${input.language === "uk" ? "en" : "uk"}">${words.other}</a></header>
<h1>${words.title}</h1>
<p>${words.lead}</p>
<h2>${words.can}</h2><ul>${words.canList.map((item) => `<li>${item}</li>`).join("")}</ul>
<p class="not">${words.cannot}</p>
<p class="goes">${input.client === "local" ? words.local(host) : words.goes(host)}</p>
<form method="post">
<label for="code">${words.code}</label><p id="where">${words.where}</p>${trouble ?? ""}
<input id="code" name="code" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="20" value="${escape(input.typed ?? "")}" aria-describedby="where${trouble ? " bad" : ""}"${trouble ? " autofocus" : ""}>
<div class="acts"><button class="yes" name="answer" value="yes">${words.yes}</button><button name="answer" value="no">${words.no}</button></div>
</form>
<p class="soft" style="margin-top:16px">${words.privacy}</p>`, input.trouble ? 400 : 200);
}
