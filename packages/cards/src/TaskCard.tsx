import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import type { ActionId, CardView } from "./types";
import { T, days, describe, short, timerLine } from "./text";
import { weightOf } from "./motion";
import { Icon, Pennant, Sinker } from "./Icons";
import { Moss, seedOf } from "./Moss";
import { useStage } from "./CardStage";

export interface TaskCardProps {
  card: CardView;
  zone: string;
  /** Одна найчастіша дія, завжди видна на картці. */
  quick?: ActionId | null;
  /** Решта дій у смужці, що відкривається дотиком. */
  actions?: readonly ActionId[];
  open?: boolean;
  onToggle?: (id: string) => void;
  onAction?: (action: ActionId, id: string) => void;
  /** Панель під карткою: торг, розрізання, частини. */
  children?: ReactNode;
  /** Позначка поруч із часом, наприклад «зняти?» під час обміну. */
  note?: string | null;
  lit?: boolean;
  /** Не піднімається: картка вже в панелі рішення. */
  fixed?: boolean;
  tabbable?: boolean;
}

/** Мить зараз, оновлюється лише тоді, коли картка в роботі. */
function useNow(on: boolean): number {
  const [n, set] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    set(Date.now());
    const t = setInterval(() => set(Date.now()), 5000);
    const wake = () => set(Date.now());
    document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", wake); };
  }, [on]);
  return n;
}

/** Перелік дій часто збирають наново в кожному рендері. Порівнюємо вміст, щоб решта карток не перемальовувалась. */
const same = (a: TaskCardProps, b: TaskCardProps) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof TaskCardProps)[]);
  for (const k of keys) {
    if (Object.is(a[k], b[k])) continue;
    if (k === "actions" && a.actions?.join() === b.actions?.join()) continue;
    return false;
  }
  return true;
};

export const TaskCard = memo(function TaskCard({ card, zone, quick = null, actions = [], open = false, onToggle, onAction, children, note, lit, fixed, tabbable = true }: TaskCardProps) {
  const stage = useStage();
  const li = useRef<HTMLLIElement>(null);
  const shift = useRef<HTMLDivElement>(null);
  const plank = useRef<HTMLDivElement>(null);
  const strip = useId();
  const running = card.state === "running";
  const nowMs = useNow(running);
  const spent = card.timer ? card.timer.spentMs + (card.timer.startedAt ? Math.max(0, nowMs - card.timer.startedAt) : 0) : 0;
  const timed = running || card.state === "paused";

  useLayoutEffect(
    () => stage.addCard({ id: card.id, zone, minutes: card.minutes, li: li.current!, shift: shift.current!, plank: plank.current! }),
    [stage, card.id, card.minutes, zone],
  );

  // Відкрита смужка має бути видна, навіть якщо картка стояла внизу екрана.
  const panel = useRef<HTMLDivElement>(null);
  const kind = open ? (children ? "panel" : "acts") : "";
  useEffect(() => {
    const el = panel.current;
    if (!kind || !el) return;
    const show = () => el.scrollIntoView?.({ block: "nearest", behavior: stage.opts.level === "full" ? "smooth" : "auto" });
    if (typeof ResizeObserver === "undefined") return show();
    // Панель росте на очах (торг, нові частини): слідкуємо лише за збільшенням.
    let tall = 0;
    const ro = new ResizeObserver(() => { const h = el.offsetHeight; if (h > tall) show(); tall = h; });
    ro.observe(el);
    return () => ro.disconnect();
  }, [kind, stage]);

  const act = (a: ActionId) => { stage.setPeek(null); onAction?.(a, card.id); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) { e.stopPropagation(); onToggle?.(card.id); li.current?.querySelector<HTMLElement>(".tc-face")?.focus(); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && quick) { e.preventDefault(); act(quick); }
  };
  const peek = quick === "today" ? { onPointerEnter: (e: { pointerType: string }) => e.pointerType === "mouse" && stage.setPeek(card.id), onPointerLeave: () => stage.setPeek(null), onFocus: () => stage.setPeek(card.id), onBlur: () => stage.setPeek(null) } : {};

  const age = card.age && card.age.stage !== "fresh" ? card.age : null;
  const doneParts = card.parts?.filter((p) => p.done).length ?? 0;
  const total = Math.max(1, card.minutes) * 60000;
  const style = { "--w": weightOf(card.minutes).toFixed(3), "--half": Math.max(1, Math.round(card.minutes / 30)) } as CSSProperties;

  return (
    <li
      ref={li}
      className="tc-card"
      data-id={card.id}
      data-state={card.state}
      data-cut={seedOf(card.id) % 4}
      data-open={open || undefined}
      data-heavy={card.heavy || undefined}
      data-blind={card.blind || undefined}
      data-age={age?.stage}
      data-stack={card.parts?.length ? "" : undefined}
      data-lit={lit || undefined}
      data-fixed={fixed || undefined}
      style={style}
      onKeyDown={key}
    >
      <span className="tc-well" aria-hidden="true" />
      <div ref={shift} className="tc-shift">
        <div ref={plank} className="tc-plank">
          <span className="tc-shadow" aria-hidden="true" />
          {card.parts?.length ? <><span className="tc-under tc-under-2" aria-hidden="true" /><span className="tc-under" aria-hidden="true" /></> : null}
          <div className="tc-body">
            <span className="tc-paint" aria-hidden="true" />
            {timed && (
              <span className="tc-burn" aria-hidden="true" key={running ? `r${card.timer?.startedAt}` : "p"}
                style={{ animationDuration: `${total}ms`, animationDelay: `${-Math.min(spent, total)}ms`, animationPlayState: running ? "running" : "paused" }} />
            )}
            <Moss id={card.id} stage={age?.stage ?? "fresh"} pixel={stage.opts.skin.id === "pixel"} />
            <button type="button" className="tc-face" aria-expanded={onToggle ? open : undefined} aria-controls={open ? strip : undefined}
              tabIndex={tabbable ? 0 : -1} onClick={() => onToggle?.(card.id)}
              onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) li.current!.dataset.focus = ""; }} onBlur={() => { delete li.current?.dataset.focus; }}>
              <span className="tc-title">{card.title}</span>
              <span className="tc-meta" aria-hidden="true">
                <span className="tc-time" data-over={timed && spent > total ? "" : undefined}>{timed ? timerLine(card.minutes, spent) : short(card.minutes)}</span>
                {card.blind && !timed && <span className="tc-tag">навмання</span>}
                <span className="tc-rib"><Pennant mark={card.rib?.mark ?? null} />{card.rib?.name ?? "вільна"}</span>
                {card.heavy && <Sinker />}
                {card.state === "waiting" && <span className="tc-tag">чекає на відповідь</span>}
                {card.state === "paused" && <span className="tc-tag">пауза</span>}
                {card.parts?.length ? <span className="tc-tag">частин {doneParts} з {card.parts.length}</span> : null}
                {card.due && <span className="tc-tag tc-tag-due">{card.due}</span>}
                {age && <span className="tc-tag tc-tag-age">{days(age.days)}</span>}
                {note && <span className="tc-tag tc-tag-note">{note}</span>}
              </span>
              <span className="tc-sr">{describe(card)}</span>
              <span className="tc-tally" aria-hidden="true" />
            </button>
            {quick && (
              <button type="button" className="tc-quick" data-act={quick} tabIndex={tabbable ? 0 : -1} title={T[quick]} aria-label={`${T[quick]}: ${card.title}`} onClick={() => act(quick)} {...peek}>
                <Icon name={quick} />
              </button>
            )}
            {card.parts?.length ? <span className="tc-cord" aria-hidden="true" /> : null}
          </div>
          <span className="tc-light" aria-hidden="true" />
        </div>
        {open && (
          <div ref={panel} className="tc-strip" id={strip} role="group" aria-label={`Дії: ${card.title}`}>
            {children ?? (
              <div className="tc-acts">
                {card.range && <p className="tc-range">Зазвичай таке забирає {short(card.range[0])} – {short(card.range[1])}.</p>}
                {actions.map((a) => (
                  <button type="button" key={a} className="tc-btn" data-act={a} onClick={() => act(a)}>
                    <Icon name={a} />{T[a]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}, same);
