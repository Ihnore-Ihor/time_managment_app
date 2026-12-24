// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ActionBar, Bargain, CardActions, CardList, CardStage, CutPanel, DaySheet, RoomOffer, SoundSwitch, type CardView } from "../src";

afterEach(cleanup);
const card = (id: string, o: Partial<CardView> = {}): CardView => ({ id, title: `Справа ${id}`, minutes: 45, state: "open", ...o });
const stage = (ui: React.ReactNode) => render(<CardStage motion="none">{ui}</CardStage>);

describe("картка лише показує дані й віддає події", () => {
  it("дія на самій картці й вибір", () => {
    const act = vi.fn();
    const toggle = vi.fn();
    stage(<DaySheet cards={[card("a")]} limitMin={240} onAction={act} onToggle={toggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Готово: Справа a" }));
    expect(act).toHaveBeenCalledWith("done", "a");
    fireEvent.click(screen.getByRole("button", { name: /Справа a.*зазвичай 45 хвилин/ }));
    expect(toggle).toHaveBeenCalledWith("a");
  });
  it("Ctrl+Enter виконує головну дію картки", () => {
    const act = vi.fn();
    stage(<CardList zone="water" label="Вода" cards={[card("a")]} quick="today" onAction={act} />);
    fireEvent.keyDown(screen.getByRole("button", { name: /зазвичай/ }), { key: "Enter", ctrlKey: true });
    expect(act).toHaveBeenCalledWith("today", "a");
  });
  it("зроблена картка не має кнопки «Готово»", () => {
    stage(<DaySheet cards={[card("a", { state: "done" })]} limitMin={240} />);
    expect(screen.queryByRole("button", { name: /^Готово/ })).toBeNull();
    expect(screen.getByRole("listitem").dataset.look).toBe("done");
  });
  it("що за межею дня, те сказано словами", () => {
    stage(<DaySheet cards={[card("a", { minutes: 200 }), card("b", { minutes: 90 })]} limitMin={240} />);
    expect(screen.getByRole("button", { name: /Справа b.*не влазить у день/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Справа a.*не влазить/ })).toBeNull();
    expect(screen.getByRole("list", { name: /Понад метр на 50/ })).toBeTruthy();
  });
  it("Alt зі стрілкою просить змінити порядок, сама нічого не міняє", () => {
    const move = vi.fn();
    render(<CardStage motion="none" onMove={move}><DaySheet cards={[card("a"), card("b")]} limitMin={240} /></CardStage>);
    fireEvent.keyDown(screen.getByRole("button", { name: /Справа a.*зазвичай/ }), { key: "ArrowDown", altKey: true });
    expect(move).toHaveBeenCalledWith({ cardId: "a", from: "day", to: "day", index: 1, fit: null, via: "key" });
    expect(screen.getAllByRole("listitem").map((x) => x.dataset.id)).toEqual(["a", "b"]);
  });
});

describe("слова з правил", () => {
  it("шматок, інша міра й запитання на високій картці", () => {
    const act = vi.fn();
    stage(<DaySheet cards={[card("a", { minutes: 90, faceMin: 60, tag: "Шматок", goal: { id: "g", name: "Диплом", part: "Текст" }, ask: "Чому?" })]} limitMin={240} onAction={act} />);
    expect(screen.getByRole("button", { name: /зазвичай 1 година, Шматок\. Диплом, текст/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Чому? Справа a" }));
    expect(act).toHaveBeenCalledWith("ask", "a");
  });
  it("на низькій картці запитання не тулиться", () => {
    stage(<DaySheet cards={[card("a", { minutes: 30, ask: "Чому?" })]} limitMin={240} />);
    expect(screen.queryByRole("button", { name: /^Чому/ })).toBeNull();
  });
  it("у воді своє слово й строк", () => {
    stage(<CardList zone="water" label="Вода" cards={[card("a", { state: "waiting", word: "спить до 3 січня", due: "до 5 січня" })]} />);
    const text = screen.getByRole("listitem").textContent!;
    expect(text).toMatch(/спить до 3 січня/);
    expect(text).toMatch(/до 5 січня/);
  });
  it("місце для дому не рахується перебором", () => {
    const { container } = stage(<DaySheet cards={[card("a", { minutes: 240 }), card("b", { minutes: 30 })]} limitMin={240} homeMin={30} />);
    expect(container.querySelector(".tc-sheet")!.hasAttribute("data-over")).toBe(false);
    expect(container.querySelectorAll('[data-kind="home"]')).toHaveLength(1);
  });
  it("порожній аркуш показує пропозицію замість підпису", () => {
    stage(<DaySheet cards={[]} limitMin={240} free={<p>Ось що ляже</p>} />);
    expect(screen.getByText("Ось що ляже")).toBeTruthy();
    expect(screen.queryByText("Покласти ще щось")).toBeNull();
  });
});

describe("смужка дій", () => {
  it("не більше чотирьох дій, головна одна, Esc закриває", () => {
    const close = vi.fn();
    const act = vi.fn();
    stage(<ActionBar topic="a" cardId="a" onClose={close}><CardActions card={card("a", { title: "Дуже довга назва" })} actions={["start", "cut", "takeoff"]} main="start" onAction={act} /></ActionBar>);
    const bar = screen.getByRole("region", { name: "Дії" });
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Почати", "Розпиляти", "У воду"]);
    expect(bar.querySelectorAll("[data-main]")).toHaveLength(1);
    fireEvent.click(within(bar).getByText("Розпиляти"));
    expect(act).toHaveBeenCalledWith("cut", "a");
    fireEvent.keyDown(bar, { key: "Escape" });
    expect(close).toHaveBeenCalled();
  });
  it("порожня смужка недоступна для фокуса", () => {
    stage(<ActionBar>{null}</ActionBar>);
    expect(document.querySelector(".tc-bar")!.hasAttribute("inert")).toBe(true);
  });
});

describe("панелі", () => {
  it("міра: прогноз видно лише після власної відповіді", () => {
    const settle = vi.fn();
    const quote = vi.fn((_: string, m: number) => ({ minutes: m * 2 }));
    stage(<Bargain card={card("a", { blind: true })} quote={quote} onSettle={settle} />);
    expect(quote).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "30\u00a0хв" }));
    fireEvent.click(screen.getByText("міра Майстра"));
    expect(settle).toHaveBeenCalledWith("a", 30, 60);
  });
  it("розпил: менше двох назв не приймає й пояснює", () => {
    const cut = vi.fn();
    stage(<CutPanel card={card("a")} onCut={cut} onCancel={() => {}} />);
    fireEvent.submit(screen.getByRole("form"));
    expect(cut).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Назви хоча б дві частини.");
    fireEvent.change(screen.getByLabelText("Частина 1"), { target: { value: " Знайти теку " } });
    fireEvent.change(screen.getByLabelText("Частина 2"), { target: { value: "Прочитати" } });
    fireEvent.submit(screen.getByRole("form"));
    expect(cut).toHaveBeenCalledWith("a", [{ title: "Знайти теку", minutes: 30 }, { title: "Прочитати", minutes: 60 }]);
  });
  it("не влазить: без дозволу правил немає «усе одно взяти»", () => {
    const base = { card: card("a"), fit: { afterMin: 300, leftMin: -60, verdict: "over" as const }, swaps: [card("b", { minutes: 60 })], onSwap: vi.fn(), onForce: vi.fn(), onCut: vi.fn(), onBack: vi.fn() };
    const { rerender } = render(<CardStage motion="none"><RoomOffer {...base} canForce /></CardStage>);
    expect(screen.getAllByRole("button")).toHaveLength(4);
    fireEvent.click(screen.getByText(/Зняти «Справа b»/));
    expect(base.onSwap).toHaveBeenCalledWith("a", "b");
    rerender(<CardStage motion="none"><RoomOffer {...base} canForce={false} /></CardStage>);
    expect(screen.queryByText(/Усе одно/)).toBeNull();
  });
  it("звук вимкнено, доки людина не ввімкне", () => {
    const set = vi.fn();
    stage(<SoundSwitch on={false} volume={0.5} onChange={set} />);
    fireEvent.click(screen.getByRole("button"));
    expect(set).toHaveBeenCalledWith(true, 0.5);
  });
});
