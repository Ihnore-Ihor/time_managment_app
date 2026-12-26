import { memo, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent } from "react";
import type { ActionId, CardView } from "./types";
import { T, describe, faceMin, goalLine, short, timerLine, waterWord } from "./text";
import { lookOf, seedOf } from "./looks";
import { meltMask } from "./masks";
import { Hull } from "./Hull";
import { useStage } from "./CardStage";
import { lang, onLang, t } from "../../lang/src/index";

export interface TaskCardProps {
  card: CardView;
  zone: string;
  /** Де лежить картка: у воді чи на аркуші. Зроблена всюди стає дошкою. */
  place: "idea" | "plan";
  /** Одна найчастіша дія просто на картці: ромб «готово» на папері, зріз колоди «на сьогодні» у воді. */
  quick?: ActionId | null;
  /** Картку вибрано: її дії зараз у смужці. */
  selected?: boolean;
  onToggle?: (id: string) => void;
  onAction?: (action: ActionId, id: string) => void;
  /** Місце й розмір, які порахував аркуш або вода. */
  box?: CSSProperties;
  small?: boolean;
  /** Картка досить висока, щоб унизу вмістилось запитання. */
  roomy?: boolean;
  lines?: number;
  /** Скільки пікселів знизу вже за межею дня. */
  melt?: number;
  /** Уся картка за межею: це ще не план. */
  dream?: boolean;
  /** Не піднімається. */
  fixed?: boolean;
  tabbable?: boolean;
}

/** Скільки набігло, оновлюється лише тоді, коли картка в роботі. */
export function useSpent(card: Pick<CardView, "timer" | "state">): number {
  const on = card.state === "running" && !!card.timer?.startedAt;
  const [n, set] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    set(Date.now());
    const t = setInterval(() => set(Date.now()), 5000);
    const wake = () => set(Date.now());
    document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", wake); };
  }, [on]);
  const t = card.timer;
  return t ? t.spentMs + (on && t.startedAt ? Math.max(0, n - t.startedAt) : 0) : 0;
}

/** Місце картки щоразу новий обʼєкт. Порівнюємо вміст, щоб решта карток не перемальовувалась. */
const same = (a: TaskCardProps, b: TaskCardProps) => {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)] as (keyof TaskCardProps)[])) {
    if (Object.is(a[k], b[k])) continue;
    if (k === "box" && JSON.stringify(a.box) === JSON.stringify(b.box)) continue;
    return false;
  }
  return true;
};

export const TaskCard = memo(function TaskCard({ card, zone, place, quick = null, selected = false, onToggle, onAction, box, small, roomy, lines, melt = 0, dream, fixed, tabbable = true }: TaskCardProps) {
  const stage = useStage();
  useSyncExternalStore(onLang, lang); // картка памʼятає свій вигляд, тож про нову мову дізнається сама
  const li = useRef<HTMLLIElement>(null);
  const shift = useRef<HTMLDivElement>(null);
  const plank = useRef<HTMLDivElement>(null);
  const look = lookOf(card.state, place);
  const spent = useSpent(card);
  const timed = card.state === "running" || card.state === "paused";
  const total = Math.max(1, card.minutes) * 60000;

  useLayoutEffect(
    () => stage.addCard({ id: card.id, title: card.title, zone, minutes: card.minutes, look, li: li.current!, shift: shift.current!, plank: plank.current! }),
    [stage, card.id, card.title, card.minutes, zone, look],
  );

  const act = (a: ActionId) => { stage.setPeek(null); onAction?.(a, card.id); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && quick) { e.preventDefault(); act(quick); }
  };
  const peek = quick === "today"
    ? { onPointerEnter: (e: { pointerType: string }) => { if (e.pointerType === "mouse") stage.setPeek(card.id); }, onPointerLeave: () => stage.setPeek(null), onFocus: () => stage.setPeek(card.id), onBlur: () => stage.setPeek(null) }
    : {};
  const seed = seedOf(card.id);
  const goal = goalLine(card);
  const word = look === "idea" ? waterWord(card) : "";
  const min = faceMin(card);
  const time = timed ? timerLine(spent, card.state === "running") : min === null ? "" : card.blind ? (look === "idea" ? "" : `${short(min)}?`) : short(min);
  const ask = card.ask && look === "plan" && roomy && !timed && !dream ? card.ask : null;
  // Під час на папері лишаємо рівно стільки місця, скільки він займає.
  const style = { ...box, "--lines": lines } as CSSProperties;
  // Ці числа їдуть разом із дошкою, коли вона летить.
  const own = { "--sx": seed % 160, "--t": `${Math.round(time.length * 7.8 + 12)}px` } as CSSProperties;
  const m = melt > 2 && look === "plan" ? meltMask(melt) : null;

  const button = look === "done" || !quick
    ? <span key="q" className="tc-quick" aria-hidden="true" data-idle="" />
    : <button key="q" type="button" className="tc-quick" tabIndex={tabbable ? 0 : -1} title={T[quick]} aria-label={`${T[quick]}: ${card.title}`} onClick={() => act(quick)} {...peek} />;
  const face = (
    <button key="f" type="button" className="tc-face" aria-pressed={onToggle ? selected : undefined} tabIndex={tabbable ? 0 : -1} onClick={() => onToggle?.(card.id)}
      onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) li.current!.dataset.focus = ""; }} onBlur={() => { delete li.current?.dataset.focus; }}>
      <span className="tc-title">{card.title}</span>
      <span className="tc-info" aria-hidden="true">
        <span className="tc-time" data-over={(timed && spent > total) || undefined}>{time}</span>
        {goal && <span className="tc-goal">{card.goal?.of ? <Hull of={card.goal!.of} on={card.goal.index ?? null} /> : null}<span>{goal}</span></span>}
        {word && <span className="tc-word">{word}</span>}
        {look === "idea" && card.due && <span className="tc-due">{card.due}</span>}
      </span>
      <span className="tc-sr">. {describe(card)}{dream || melt > 2 ? t(", не влазить у день", `, doesn't fit in the day`) : ""}</span>
    </button>
  );

  return (
    <li
      ref={li}
      className="tc-card"
      data-id={card.id}
      data-look={look}
      data-state={card.state}
      data-cut={seed % 4}
      data-age={card.age && card.age.stage !== "fresh" ? card.age.stage : undefined}
      data-selected={selected || undefined}
      data-small={small || undefined}
      data-melt={(m && "") ?? undefined}
      data-dream={dream || undefined}
      data-fixed={fixed || look === "done" || undefined}
      style={style}
      onKeyDown={key}
    >
      <span className="tc-well" aria-hidden="true" />
      <div ref={shift} className="tc-shift">
        <div ref={plank} className="tc-plank" data-cut={seed % 4} style={own}>
          <span className="tc-shadow" aria-hidden="true" />
          <div className="tc-body">
            <span className="tc-paint" aria-hidden="true" />
            {timed && (
              <span className="tc-grow" aria-hidden="true" key={card.state === "running" ? `r${card.timer?.startedAt}` : "p"}
                style={{ animationDuration: `${total}ms`, animationDelay: `${-Math.min(spent, total)}ms`, animationPlayState: card.state === "running" ? "running" : "paused" }} />
            )}
            {look === "idea" ? [face, button] : [button, face]}
          </div>
          {ask && <button type="button" className="tc-ask" data-no-drag="" tabIndex={tabbable ? 0 : -1} aria-label={`${ask} ${card.title}`} onClick={() => act("ask")}>{ask}</button>}
          {card.age && card.age.stage !== "fresh" && <span className="tc-moss" data-age={card.age.stage} aria-hidden="true" />}
          {m && <span className="tc-melt" aria-hidden="true" style={{ height: m.h, WebkitMask: `${m.url} 0 0/${m.w}px ${m.h}px`, mask: `${m.url} 0 0/${m.w}px ${m.h}px` }} />}
          <span className="tc-light" aria-hidden="true" />
        </div>
      </div>
    </li>
  );
}, same);
