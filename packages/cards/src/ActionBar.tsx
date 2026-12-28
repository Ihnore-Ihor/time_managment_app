import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import type { ActionId, CardView } from "./types";
import { T, days, goalLine, short, waterWord } from "./text";
import { useStage } from "./CardStage";
import { t } from "../../lang/src/index";

export interface ActionBarProps {
  /** Немає вмісту, смужка сховалась. */
  children?: ReactNode;
  /** Нове значення означає нову тему розмови: для неї плавна заміна вмісту. */
  topic?: string | number;
  label?: string;
  /** Картка, про яку мова. Смужка не затуляє її, а Esc повертає фокус на неї. */
  cardId?: string | null;
  onClose?: () => void;
  className?: string;
}

/**
 * Паперова смужка знизу, до великого пальця. Одна на всю програму: дії, міра, розпил,
 * вибір «не влазить», підсумок закриття. Розкладка сторінки каже, де їй стояти (--tc-bar-*).
 */
export function ActionBar({ children, topic, label = t("Дії", "Actions"), cardId, onClose, className }: ActionBarProps) {
  const stage = useStage();
  const bar = useRef<HTMLDivElement>(null);
  const open = children !== undefined && children !== null && children !== false;
  // Поки смужка зʼїжджає, на ній лишається те, що було.
  const last = useRef<ReactNode>(null);
  if (open) last.current = children;
  const byKey = useRef(false);

  useEffect(() => {
    const k = () => { byKey.current = true; };
    const p = () => { byKey.current = false; };
    window.addEventListener("keydown", k, true);
    window.addEventListener("pointerdown", p, true);
    return () => { window.removeEventListener("keydown", k, true); window.removeEventListener("pointerdown", p, true); };
  }, []);

  // Esc закриває смужку, де б не стояв фокус. Поки картку тримають, Esc належить рушієві.
  const shut = useRef(onClose);
  shut.current = onClose;
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !shut.current) return;
      e.preventDefault();
      const inside = bar.current?.contains(document.activeElement);
      shut.current();
      if (cardId && inside) requestAnimationFrame(() => stage.focusCard(cardId));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, cardId, stage]);

  // Дію вибрано з клавіатури, смужка сховалась: фокус іде на картку, а не губиться.
  const about = useRef<string | null>(null);
  if (open && cardId) about.current = cardId;
  useEffect(() => {
    if (open || !byKey.current || !about.current) return;
    const id = about.current;
    about.current = null;
    const f = requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body || bar.current?.contains(at)) stage.focusCard(id);
    });
    return () => cancelAnimationFrame(f);
  }, [open, stage]);

  // Висота смужки відома сторінці: картка, про яку мова, лишається видимою.
  useLayoutEffect(() => {
    const el = bar.current;
    const root = stage.root;
    if (!el || !root) return;
    const set = () => {
      stage.bar = open ? el.offsetHeight : 0;
      root.style.setProperty("--tc-bar", `${stage.bar}px`);
      if (open && cardId) stage.bring(cardId, true);
    };
    set();
    if (!open || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, topic, cardId, stage]);

  useEffect(() => {
    if (!open || !byKey.current) return;
    const find = (q: string) => bar.current?.querySelector<HTMLElement>(q);
    (find("[data-first]") ?? find("input, button:not([disabled])"))?.focus({ preventScroll: true });
  }, [open, topic]);

  return (
    <div ref={bar} className={`tc-bar ${className ?? ""}`} role="region" aria-label={label} data-open={open || undefined} inert={!open}>
      <div className="tc-bar-in" key={topic}>{open ? children : last.current}</div>
    </div>
  );
}

export interface CardActionsProps {
  card: CardView;
  /** До чотирьох дій. */
  actions: readonly ActionId[];
  /** Головна, якщо вона справді одна. */
  main?: ActionId | null;
  onAction: (action: ActionId, id: string) => void;
  children?: ReactNode;
}

/** Що можна зробити з вибраною карткою. Тут і повна назва, якщо на картці вона не влізла. */
export function CardActions({ card, actions, main, onAction, children }: CardActionsProps) {
  const facts = [
    goalLine(card) || t("Вільна справа", "Loose task"),
    card.state === "done" ? t(`вийшло ${short(card.minutes)}`, `took ${short(card.minutes)}`) : card.blind ? t("ще не міряли", "not measured yet") : t(`зазвичай ${short(card.minutes)}`, `usually ${short(card.minutes)}`),
    card.due,
    card.age && card.age.stage !== "fresh" ? t(`не чіпали ${days(card.age.days)}`, `untouched for ${days(card.age.days)}`) : waterWord(card),
  ].filter((x, i, a) => x && a.indexOf(x) === i);
  return (
    <>
      <p className="tc-bar-t">{card.title}</p>
      <p className="tc-bar-s">{facts.join(", ")}.{card.firstStep && card.state !== "done" ? <>{t(` Перший крок: ${card.firstStep}`, ` First step: ${card.firstStep}`)}</> : null}</p>
      {children}
      <div className="tc-acts">
        {actions.map((a) => <button type="button" key={a} className="tc-btn" data-main={a === main || undefined} data-first={a === (main ?? actions[0]) || undefined} data-act={a} onClick={() => onAction(a, card.id)}>{T[a]}</button>)}
      </div>
    </>
  );
}
