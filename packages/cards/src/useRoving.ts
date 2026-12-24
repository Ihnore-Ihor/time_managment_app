import { useState, type FocusEvent, type KeyboardEvent } from "react";
import type { CardView } from "./types";
import { useStage } from "./CardStage";
import { t } from "../../lang/src/index";

/**
 * Список карток є однією зупинкою клавіші Tab. Стрілки ходять між картками,
 * Alt зі стрілкою міняє порядок, Home і End ведуть на краї.
 */
export function useRoving(zone: string, cards: readonly CardView[], sortable?: boolean) {
  const stage = useStage();
  const [at, setAt] = useState<string | null>(null);
  const current = cards.some((c) => c.id === at) ? at : cards[0]?.id ?? null;
  const onFocus = (e: FocusEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>(".tc-card")?.dataset.id;
    if (id && id !== at) setAt(id);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.closest("input,textarea,select") || !["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const i = cards.findIndex((c) => c.id === el.closest<HTMLElement>(".tc-card")?.dataset.id);
    if (i < 0) return;
    e.preventDefault();
    const j = e.key === "Home" ? 0 : e.key === "End" ? cards.length - 1 : i + (e.key === "ArrowDown" ? 1 : -1);
    if (j < 0 || j >= cards.length || j === i) return;
    if (e.altKey) {
      if (!sortable) return;
      stage.opts.onMove?.({ cardId: cards[i]!.id, from: zone, to: zone, index: j, fit: null, via: "key" });
      stage.say(t(`Місце ${j + 1} з ${cards.length}`, `Place ${j + 1} of ${cards.length}`));
      return;
    }
    const next = stage.elementOf(cards[j]!.id);
    next?.querySelector<HTMLElement>(".tc-face")?.focus({ preventScroll: true });
    stage.bring(cards[j]!.id);
  };
  return { current, onFocus, onKeyDown };
}
