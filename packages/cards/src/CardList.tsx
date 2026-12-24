import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { ActionId, CardView } from "./types";
import { TaskCard } from "./TaskCard";
import { Watched, useStage } from "./CardStage";
import { logNeed, logShare, logSize, seedOf } from "./looks";
import { waterLine } from "./text";
import { useRoving } from "./useRoving";

export interface CardListProps {
  zone: string;
  label: string;
  cards: readonly CardView[];
  quick?: ActionId | null | ((c: CardView) => ActionId | null);
  /** Вибрана картка: її дії зараз у смужці. */
  openId?: string | null;
  onToggle?: (id: string) => void;
  onAction?: (action: ActionId, id: string) => void;
  /** Чи можна міняти порядок пальцем і клавішами Alt+↑, Alt+↓. */
  sortable?: boolean;
  /** Заголовок перед карткою: «Під поверхнею», «Глибше», «Дно». */
  heading?: (c: CardView, prev: CardView | null) => ReactNode;
  className?: string;
}

/** Вода: усі справи піксельними колодами. Довша справа має довшу колоду. */
export function CardList({ zone, label, cards, quick = "today", openId, onToggle, onAction, sortable, heading, className }: CardListProps) {
  const stage = useStage();
  const box = useRef<HTMLUListElement>(null);
  const { current, ...keys } = useRoving(zone, cards, sortable);

  useLayoutEffect(() => {
    const el = box.current;
    return el ? stage.addZone({ id: zone, el, look: "idea", size: (e) => logSize(el.clientWidth, e) }) : undefined;
  }, [stage, zone]);

  return (
    <Watched>
      <ul ref={box} className={`tc-list ${className ?? ""}`} aria-label={label} data-zone={zone} {...keys}>
        {cards.map((c, i) => {
          const head = heading?.(c, cards[i - 1] ?? null);
          const card = (
            <TaskCard key={c.id} card={c} zone={zone} place="idea" quick={typeof quick === "function" ? quick(c) : quick} selected={openId === c.id} onToggle={onToggle} onAction={onAction}
              tabbable={c.id === current} box={{ "--len": logShare(c.minutes).toFixed(3), "--need": `${logNeed(c.title, waterLine(c).length)}px`, "--at": ((seedOf(c.id) >>> 7) % 100) / 100 } as CSSProperties} />
          );
          return head ? [<li key={`h-${c.id}`} className="tc-zone" data-flip="" role="presentation">{head}</li>, card] : card;
        })}
      </ul>
    </Watched>
  );
}
