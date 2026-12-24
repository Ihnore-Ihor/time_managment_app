import { useEffect, useLayoutEffect, useReducer, useRef, type CSSProperties, type ReactNode } from "react";
import type { HoldLoad } from "./types";
import { fitLine, loadLeft, loadWord, short, spoken } from "./text";
import { useDrag, useStage, useTarget } from "./CardStage";
import { easing } from "./motion";

export interface HoldProps {
  load: HoldLoad;
  zone?: string;
  /** Закриті сьогодні: складаються на березі. */
  done?: readonly { id: string; minutes: number }[];
  label?: string;
  children?: ReactNode;
}

/**
 * Човен дня. Довжина ящика дорівнює часу справи, а вантажна марка на борту показує межу:
 * коли вода доходить до марки, день повний. Поки картку тримають, човен уже показує наслідок.
 */
export function Hold({ load, zone = "day", done = [], label = "Скільки взято на сьогодні", children }: HoldProps) {
  const stage = useStage();
  const drag = useDrag();
  const root = useRef<HTMLDivElement>(null);
  const boat = useRef<HTMLDivElement>(null);
  const pile = useTarget("done");
  const [, again] = useReducer((n: number) => n + 1, 0);

  useLayoutEffect(() => (root.current ? stage.addZone({ id: zone, el: root.current, endOnly: true }) : undefined), [stage, zone]);

  useEffect(
    () => stage.onEvent((e) => {
      if (e.type === "stacked") again();
      if (stage.opts.level !== "full") return;
      const skin = stage.opts.skin;
      if (e.type === "impact" && e.zone === zone) {
        const d = 2 + 6 * e.weight;
        boat.current?.animate(
          [{ transform: "none" }, { transform: `translateY(${d}px) rotate(${0.5 * skin.tilt + e.weight * skin.tilt}deg)`, offset: 0.28 }, { transform: `translateY(${-d * 0.3}px) rotate(${-0.4 * skin.tilt}deg)`, offset: 0.65 }, { transform: "none" }],
          { duration: 420, easing: easing(skin, 420, "ease-out") },
        );
      }
      if (e.type === "stacked" && e.target === "done") {
        pile.current?.animate([{ transform: "none" }, { transform: "scale(1.06, 0.86)", offset: 0.35 }, { transform: "none" }], { duration: 180, easing: easing(skin, 180, "ease-out") });
      }
    }),
    [stage, zone, pile],
  );

  const coming = drag?.fit && drag.from !== zone ? drag : null;
  const leaving = !coming && drag && drag.from === zone && drag.over !== null && drag.over !== zone ? drag.id : null;
  const used = coming?.fit ? coming.fit.afterMin : load.usedMin - (leaving ? drag!.minutes : 0);
  const max = Math.max(load.ceilingMin, load.limitMin, 1);
  const pc = (m: number) => (m / max) * 100;
  const draft = Math.min(1.3, load.limitMin ? used / load.limitMin : used ? 1.3 : 0);
  let x = 0;
  const bad = coming && (coming.fit!.verdict === "over" || coming.fit!.verdict === "refused");
  const over = load.usedMin > load.limitMin;

  return (
    <div ref={root} className="tc-hold" data-aim={drag?.over === zone && drag.from !== zone ? "" : undefined} data-bad={bad ? "" : undefined} data-over={over || undefined}>
      <div className="tc-sea" aria-hidden="true">
        <span className="tc-sky" />
        <div className="tc-draft" style={{ "--draft": draft.toFixed(3) } as CSSProperties}>
          <div ref={boat} className="tc-boat">
            <div className="tc-cargo" style={{ "--limit": `${pc(load.limitMin)}%` } as CSSProperties}>
              {load.items.map((i) => {
                const left = x;
                x += i.minutes;
                return <span key={i.id} className="tc-crate" data-done={i.done || undefined} data-heavy={i.heavy || undefined} data-out={leaving === i.id || undefined}
                  style={{ transform: `translateX(${pc(left).toFixed(2)}%) scaleX(${(pc(i.minutes) / 100).toFixed(4)})` }} />;
              })}
              {coming && <span className="tc-crate tc-ghost" data-bad={bad || undefined} style={{ transform: `translateX(${pc(load.usedMin).toFixed(2)}%) scaleX(${(pc(coming.minutes) / 100).toFixed(4)})` }} />}
              <span className="tc-post" />
            </div>
            <div className="tc-hull"><span className="tc-mark" /></div>
          </div>
        </div>
        <span className="tc-tide" />
        <span className="tc-pier" />
        <div className="tc-pile" ref={pile}>
          {done.filter((d) => !stage.closing.has(d.id)).slice(-7).map((d) => <i key={d.id} style={{ width: `${(28 + 60 * Math.min(1, d.minutes / 240)).toFixed(0)}%` }} />)}
        </div>
      </div>
      <p className="tc-hold-text" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={load.limitMin} aria-valuenow={Math.min(load.usedMin, load.limitMin)}
        aria-valuetext={`${loadWord(load)}. Взято ${spoken(load.usedMin)} із ${spoken(load.limitMin)}`}>
        <b>{short(load.usedMin)} <small>із {short(load.limitMin)}</small></b>
        {coming ? <span data-fit={coming.fit!.verdict}>{fitLine(coming.fit!)}</span> : <span data-fit={over ? "over" : undefined}>{loadWord(load)}, {loadLeft(load)}</span>}
      </p>
      {children}
    </div>
  );
}
