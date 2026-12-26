import { useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { ActionId, CardView } from "./types";
import { TaskCard } from "./TaskCard";
import { Watched, useDrag, useStage } from "./CardStage";
import { layoutDay, rulerLinks, textRoom, type DayItem } from "./layout";
import { dayLine, fitLine, spoken } from "./text";
import { useRoving } from "./useRoving";
import { t } from "../../lang/src/index";

export interface DaySheetProps {
  zone?: string;
  label?: string;
  cards: readonly CardView[];
  /** Межа дня сьогодні, уже без боргу. */
  limitMin: number;
  /** Скільки хвилин метра сьогодні складено: борг за вчора, втома. */
  debtMin?: number;
  /** Скільки окремого місця вже зайняв побут: метр довшає на окрему ланку, межа не меншає. */
  homeMin?: number;
  /** Пікселів на хвилину. Година має бути не нижча за 90 px. */
  ppm?: number;
  quick?: ActionId | null | ((c: CardView) => ActionId | null);
  openId?: string | null;
  onToggle?: (id: string) => void;
  onAction?: (action: ActionId, id: string) => void;
  /** Натиснули вільне місце. Без цього воно просто підписане. */
  onFree?: () => void;
  freeText?: string;
  /** Що стоїть на вільному місці замість підпису: готова пропозиція на порожній аркуш. */
  free?: ReactNode;
  /** Вечір під рискою межі. */
  children?: ReactNode;
}

const GAP = 5;

/**
 * Аркуш дня. Ліворуч складаний метр: одна ланка дорівнює годині. Висота картки дорівнює її часу.
 * Поки картку тримають, на аркуші вже видно, куди вона ляже й чи влізе.
 */
export function DaySheet({ zone = "day", label = t("Сьогодні", "Today"), cards, limitMin, debtMin = 0, homeMin = 0, ppm = 1.9, quick = "done", openId, onToggle, onAction, onFree, freeText = t("Покласти ще щось", "Add something else"), free, children }: DaySheetProps) {
  const stage = useStage();
  const list = useRef<HTMLUListElement>(null);
  const drag = useDrag();
  const { current, ...keys } = useRoving(zone, cards, true);
  const plan = useMemo(() => layoutDay(cards, { ppm, gap: GAP }), [cards, ppm]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const place = (order: readonly DayItem[]) => {
      const w = el.clientWidth;
      return new Map(layoutDay(order, { ppm, gap: GAP }).boxes.map((b) => [b.id, { x: b.col ? w / 2 + 3 : 0, y: b.y, w: b.half ? w / 2 - 3 : w, h: b.h }] as const));
    };
    return stage.addZone({ id: zone, el, look: "plan", arrange: place, size: (e) => place([{ id: "_", minutes: e.minutes }]).get("_")! });
  }, [stage, zone, ppm]);

  // Куди ляже картка, яку тримають, або та, на чию дію навели.
  const hint = useMemo(() => {
    if (!drag || (drag.over !== zone && !(drag.over === null && drag.fit && drag.from !== zone))) return null;
    const rest: DayItem[] = cards.filter((c) => c.id !== drag.id);
    const at = drag.over === zone && drag.index !== null ? drag.index : rest.length;
    const all = [...rest.slice(0, at), { id: drag.id, minutes: drag.minutes }, ...rest.slice(at)];
    const l = layoutDay(all, { ppm, gap: GAP });
    return { b: l.boxes.find((x) => x.id === drag.id)!, end: l.endPx, held: drag.over === zone, fit: drag.from === zone ? null : drag.fit };
  }, [drag, cards, zone, ppm]);

  const edge = limitMin + homeMin;
  const line = plan.yAt(edge);
  const over = plan.endMin > edge;
  const bad = hint?.fit && (hint.fit.verdict === "over" || hint.fit.verdict === "refused");
  // Вільне місце показуємо у справжній висоті, а кнопкою воно стає, лише коли в нього влучить палець.
  const room = line - plan.endPx - 4;
  const links = rulerLinks(plan.yAt, { limitMin, debtMin, homeMin });
  const height = Math.max(line, plan.endPx, hint ? Math.min(hint.end, line + 60) : 0);

  return (
    <div className="tc-sheet" data-over={over || undefined} data-bad={bad || undefined} data-aim={drag?.over === zone || undefined}>
      <div className="tc-field" style={{ minHeight: height }}>
        <div className="tc-ruler" aria-hidden="true">
          {links.map((l, i) => <span key={i} className="tc-link" data-kind={l.kind} data-short={l.h < 34 || undefined} style={{ transform: `translateY(${l.y.toFixed(1)}px)`, height: Math.max(3, l.h - 2) }}>{l.n > 0 && l.h >= 24 && <b>{l.n}</b>}</span>)}
        </div>
        <Watched>
          <ul ref={list} className="tc-day" aria-label={`${label}. ${dayLine(plan.endMin - homeMin, limitMin)}`} data-zone={zone} {...keys}>
            {cards.map((c, i) => {
              const b = plan.boxes[i]!;
              const melt = c.state === "done" ? 0 : Math.max(0, b.y + b.h - line);
              const dream = c.state !== "done" && b.y >= line - 2;
              const { small, lines } = textRoom(b.h);
              return (
                <TaskCard key={c.id} card={c} zone={zone} place="plan" quick={typeof quick === "function" ? quick(c) : quick} selected={openId === c.id} onToggle={onToggle} onAction={onAction}
                  tabbable={c.id === current} small={small} lines={lines} roomy={b.h > 118 && !b.half} melt={Math.min(melt, b.h - 36)} dream={dream}
                  box={{ top: b.y, left: b.col ? "calc(50% + 3px)" : 0, width: b.half ? "calc(50% - 3px)" : "100%", height: b.h } as CSSProperties} />
              );
            })}
          </ul>
        </Watched>
        {free && !cards.length ? <div className="tc-offer">{free}</div> : room >= (onFree ? 44 : 26) && !hint?.held && (
          onFree
            ? <button type="button" className="tc-free" data-hint={hint ? "" : undefined} style={{ top: plan.endPx, height: room }} onClick={onFree}>{hint?.fit ? fitLine(hint.fit) : freeText}</button>
            : <p className="tc-free" data-hint={hint ? "" : undefined} style={{ top: plan.endPx, height: room }}>{hint?.fit ? fitLine(hint.fit) : freeText}</p>
        )}
        {hint && (
          <span className="tc-place" data-bad={bad || undefined} data-held={hint.held || undefined} aria-hidden="true"
            style={{ transform: `translateY(${hint.b.y}px)`, height: hint.b.h, left: hint.b.col ? "calc(var(--tc-ruler) + (100% - var(--tc-ruler)) / 2 + 3px)" : "var(--tc-ruler)", width: hint.b.half ? "calc((100% - var(--tc-ruler)) / 2 - 3px)" : "calc(100% - var(--tc-ruler))" }} />
        )}
        <span className="tc-line" aria-hidden="true" style={{ transform: `translateY(${line.toFixed(1)}px)` }} />
      </div>
      {children}
    </div>
  );
}

/** Рядок під датою. Поки картку тримають, каже наслідок. */
export function DayLeft({ usedMin, limitMin, zone = "day" }: { usedMin: number; limitMin: number; zone?: string }) {
  const d = useDrag();
  const coming = d?.fit && d.from !== zone ? d.fit : null;
  const bad = coming ? coming.verdict === "over" || coming.verdict === "refused" : usedMin > limitMin;
  return (
    <p className="tc-left" data-bad={bad || undefined} role="meter" aria-label={t("Скільки дня зайнято", "How much of the day is taken")} aria-valuemin={0} aria-valuemax={limitMin} aria-valuenow={Math.min(usedMin, limitMin)} aria-valuetext={t(`${dayLine(usedMin, limitMin)}. Узято ${spoken(usedMin)} із ${spoken(limitMin)}`, `${dayLine(usedMin, limitMin)}. ${spoken(usedMin)} of ${spoken(limitMin)} taken`)}>
      {coming ? fitLine(coming) : dayLine(usedMin, limitMin)}
    </p>
  );
}

