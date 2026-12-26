import { afterEach, describe, expect, it } from "vitest";
import { setLang } from "../../lang/src/index";
import type { CardView } from "../src/types";
import { T, dayLine, days, describe as say, fitLine, goalLine, plural, short, spoken, timerLine } from "../src/text";

const n = (s: string) => s.replace(/\u00a0/g, " ");
const card = (o: Partial<CardView> = {}): CardView => ({ id: "a", title: "Справа", minutes: 45, state: "open", ...o });

describe("час і числа", () => {
  it("множина", () => {
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111, 0].map((x) => plural(x, ["день", "дні", "днів"], ["day", "days"]))).toEqual(["день", "дні", "днів", "днів", "днів", "день", "дні", "днів", "днів", "днів"]);
    expect(n(days(41))).toBe("41 день");
  });
  it("коротко й уголос", () => {
    expect([0, 45, 60, 90, 330].map((m) => n(short(m)))).toEqual(["0 хв", "45 хв", "1 год", "1 год 30 хв", "5 год 30 хв"]);
    expect([0, 1, 45, 60, 121].map(spoken)).toEqual(["0 хвилин", "1 хвилина", "45 хвилин", "1 година", "2 години 1 хвилина"]);
  });
  it("число не відривається від одиниці", () => expect(short(90)).toBe("1\u00a0год 30\u00a0хв"));
  it("таймер лічить угору", () => {
    expect(timerLine(0, true)).toBe("щойно почато");
    expect(n(timerLine(26 * 60000, true))).toBe("іде 26 хв");
    expect(n(timerLine(26 * 60000, false))).toBe("було 26 хв");
  });
});

describe("слова про день", () => {
  it("аркуш", () => {
    expect(n(dayLine(195, 240))).toBe("Вільно 45 хв");
    expect(dayLine(240, 240)).toBe("Аркуш повний");
    expect(n(dayLine(0, 240))).toBe("Чистий аркуш, 4 год");
    expect(n(dayLine(270, 240))).toBe("Понад метр на 30 хв");
  });
  it("що станеться, якщо покласти", () => {
    expect(n(fitLine({ afterMin: 210, leftMin: 30, verdict: "fits" }))).toBe("Лишиться 30 хв");
    expect(fitLine({ afterMin: 240, leftMin: 0, verdict: "tight" })).toBe("Рівно на весь аркуш");
    expect(n(fitLine({ afterMin: 285, leftMin: -45, verdict: "over" }))).toBe("Не влазить 45 хв");
  });
});

describe("опис картки", () => {
  it("ціль із частиною, абревіатура лишається великою", () => {
    expect(goalLine(card({ goal: { id: "d", name: "Диплом", part: "Текст" } }))).toBe("Диплом, текст");
    expect(goalLine(card({ goal: { id: "d", name: "Робота", part: "API" } }))).toBe("Робота, API");
    expect(goalLine(card())).toBe("");
  });
  it("читач екрана чує все, що видно", () => {
    const s = say(card({ goal: { id: "d", name: "Диплом", part: "Текст" }, age: { days: 41, stage: "stale" }, due: "завтра" }));
    expect(s).toBe("зазвичай 45 хвилин, Диплом, текст, завтра, не чіпали 41 день");
    expect(say(card({ state: "done", minutes: 60 }))).toContain("зроблено, вийшло 1 година");
  });
  it("без знаків оклику й докорів", () => {
    const all = [...Object.values(T), dayLine(300, 240), dayLine(0, 240), say(card({ age: { days: 60, stage: "stale" } }))].join(" ");
    expect(all).not.toMatch(/!|простроч|запізн|пропущ|провал|забув/i);
  });
});

describe("англійською", () => {
  afterEach(() => setLang("uk"));
  it("час, множина й межа дня", () => {
    setLang("en");
    expect([0, 45, 60, 90].map((m) => n(short(m)))).toEqual(["0 min", "45 min", "1 h", "1 h 30 min"]);
    expect([1, 61, 120].map(spoken)).toEqual(["1 minute", "1 hour 1 minute", "2 hours"]);
    expect([1, 2, 21].map((x) => n(days(x)))).toEqual(["1 day", "2 days", "21 days"]);
    expect(n(dayLine(195, 240))).toBe("45 min free");
    expect(n(fitLine({ afterMin: 285, leftMin: -45, verdict: "over" }))).toBe("Doesn't fit, 45 min over");
    expect(T.done).toBe("Done");
  });
  it("опис картки без жодної української літери", () => {
    setLang("en");
    const text = [say(card({ title: "Task" })), say(card({ title: "Task", blind: true, state: "paused", age: { days: 40, stage: "stale" } })), timerLine(60000, true), timerLine(60000, false)].join(" ");
    expect(text).not.toMatch(/[\u0400-\u04ff]/);
  });
});
