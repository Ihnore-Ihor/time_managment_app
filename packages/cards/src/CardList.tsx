import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import type { ActionId, CardView } from "./types";
import { TaskCard } from "./TaskCard";
import { Watched, useDrag, useStage } from "./CardStage";
import { fitLine } from "./text";

export interface CardListProps {
  zone: string;
  label: string;
  cards: readonly CardView[];
  quick?: ActionId | null | ((c: CardView) => ActionId | null);
  actions?: readonly ActionId[] | ((c: CardView) => readonly ActionId[]);
  openId?: string | null;
  onToggle?: (id: string) => void;
  onAction?: (action: ActionId, id: string) => void;
  panel?: (c: CardView) => ReactNode;
  /** Картки, які правила радять зняти. */
  litIds?: readonly string[];
  litNote?: string;
  /** Чи можна міняти порядок клавішами Alt+↑ і Alt+↓. */
  sortable?: boolean;
  /** Порожнє місце внизу списку, куди лягає наступна картка. */
  slot?: ReactNode;
  className?: string;
}

/**
 * Список карток, одна зупинка клавіші Tab. Стрілки ходять між картками,
 * Enter відкриває дії, Ctrl/⌘+Enter виконує головну дію, Esc закриває.
 */
export function CardList({ zone, label, cards, quick = null, actions = [], openId, onToggle, onAction, panel, litIds, litNote, sortable, slot, className }: CardListProps) {
  const stage = useStage();
  const box = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const current = cards.some((c) => c.id === at) ? at : cards[0]?.id;

  useLayoutEffect(() => (box.current ? stage.addZone({ id: zone, el: box.current, endOnly: false }) : undefined), [stage, zone]);

  const onFocus = (e: FocusEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>(".tc-card")?.dataset.id;
    if (id && id !== at) setAt(id);
  };
  const onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.closest("input,textarea,select") || !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const li = el.closest<HTMLElement>(".tc-card");
    const i = cards.findIndex((c) => c.id === li?.dataset.id);
    if (i < 0) return;
    e.preventDefault();
    const j = e.key === "Home" ? 0 : e.key === "End" ? cards.length - 1 : i + (e.key === "ArrowDown" ? 1 : -1);
    if (j < 0 || j >= cards.length) return;
    if (e.altKey && sortable) {
      stage.opts.onMove?.({ cardId: cards[i]!.id, from: zone, to: zone, index: j, fit: null, via: "key" });
      return;
    }
    const next = stage.elementOf(cards[j]!.id)?.querySelector<HTMLElement>(".tc-face");
    next?.focus();
    next?.closest(".tc-card")?.scrollIntoView({ block: "nearest" });
  };

  return (
    <Watched>
      <ul ref={box} className={`tc-list ${className ?? ""}`} aria-label={label} data-zone={zone} onFocus={onFocus} onKeyDown={onKey}>
        {cards.map((c) => (
          <TaskCard
            key={c.id}
            card={c}
            zone={zone}
            quick={typeof quick === "function" ? quick(c) : quick}
            actions={typeof actions === "function" ? actions(c) : actions}
            open={openId === c.id}
            onToggle={onToggle}
            onAction={onAction}
            lit={litIds?.includes(c.id)}
            note={litIds?.includes(c.id) ? litNote : null}
            tabbable={c.id === current}
          >
            {openId === c.id ? panel?.(c) : null}
          </TaskCard>
        ))}
        {slot !== undefined && <li className="tc-slot" data-flip=""><SlotText zone={zone} idle={slot} /></li>}
      </ul>
    </Watched>
  );
}

/** Місце внизу дня каже, що буде, поки картку тримають. */
function SlotText({ zone, idle }: { zone: string; idle: ReactNode }) {
  const d = useDrag();
  if (!d?.fit || d.from === zone) return <>{idle}</>;
  return <strong data-fit={d.fit.verdict}>{fitLine(d.fit)}</strong>;
}
