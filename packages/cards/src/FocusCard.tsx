import { useEffect, useRef, type ReactNode } from "react";
import type { CardView } from "./types";
import { goalLine, short, timerLine } from "./text";
import { useSpent } from "./TaskCard";
import { useStage } from "./CardStage";
import { EASE_OUT, clamp } from "./motion";
import { t } from "../../lang/src/index";

export interface FocusCardProps {
  card: CardView;
  onDone: (id: string) => void;
  onStop: (id: string) => void;
  /** Наприклад «Досить на сьогодні», коли час вийшов за прогноз. */
  children?: ReactNode;
}

/**
 * Одна справа. Аркуш темніє, картка виростає зі свого місця, час іде вгору,
 * а папір зліва направо стає деревом. Дерево дійшло до краю: прогноз минув.
 */
export function FocusCard({ card, onDone, onStop, children }: FocusCardProps) {
  const stage = useStage();
  const box = useRef<HTMLDivElement>(null);
  const big = useRef<HTMLDivElement>(null);
  const spent = useSpent(card);
  const part = clamp(spent / (Math.max(1, card.minutes) * 60000), 0, 1);

  useEffect(() => {
    const from = stage.elementOf(card.id)?.getBoundingClientRect();
    const el = big.current;
    const back = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    const level = stage.opts.level;
    if (el?.animate && level !== "none") {
      box.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: "ease-out" });
      const to = el.getBoundingClientRect();
      if (level === "full" && from?.width && to.width && from.bottom > 0 && from.top < innerHeight) {
        const x = from.left + from.width / 2 - (to.left + to.width / 2);
        const y = from.top + from.height / 2 - (to.top + to.height / 2);
        el.animate([{ transform: `translate(${x}px, ${y}px) scale(${from.width / to.width}, ${clamp(from.height / to.height, 0.1, 1)})` }, { transform: "none" }], { duration: 280, easing: EASE_OUT });
      }
    }
    return () => back?.isConnected ? back.focus({ preventScroll: true }) : stage.focusCard(card.id);
  }, [card.id, stage]);

  return (
    <div ref={box} className="tc-focus" role="dialog" aria-modal="true" aria-label={t(`Одна справа: ${card.title}`, `One task: ${card.title}`)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onStop(card.id); } }}>
      <div ref={big} className="tc-big">
        <span className="tc-big-wood" aria-hidden="true" style={{ transform: `scaleX(${part.toFixed(4)})` }} />
        <div className="tc-big-in">
          <p>{goalLine(card) || t("Вільна справа", "Loose task")}</p>
          <h2>{card.title}</h2>
          {card.firstStep && <p className="tc-step">{card.firstStep}</p>}
          <p className="tc-clock">{(timerLine(spent, card.state === "running")).replace(/^./, (c) => c.toUpperCase())}</p>
          <p>{t(`Зазвичай ${short(card.minutes)}`, `Usually ${short(card.minutes)}`)}</p>
        </div>
      </div>
      <div className="tc-acts">
        <button type="button" className="tc-btn" data-lamp="" onClick={() => onDone(card.id)}>{t("Готово", "Done")}</button>
        <button type="button" className="tc-btn" onClick={() => onStop(card.id)}>{t("Відкласти", "Pause")}</button>
        {children}
      </div>
    </div>
  );
}
