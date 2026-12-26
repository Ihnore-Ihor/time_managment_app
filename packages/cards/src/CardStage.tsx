import { Component, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Fit, MotionLevel, MoveIntent } from "./types";
import { systemLevel } from "./motion";
import { Stage, type DragView } from "./stage";
import { MASKS } from "./masks";

const Ctx = createContext<Stage | null>(null);

export function useStage(): Stage {
  const s = useContext(Ctx);
  if (!s) throw new Error("Картки мають стояти всередині <CardStage>");
  return s;
}

/** Що зараз тримають (або на що навели «На сьогодні») і куди це впаде. */
export function useDrag(): DragView | null {
  const s = useStage();
  return useSyncExternalStore(s.subscribe, s.getView, () => null);
}

/** Елемент, до якого летить зроблена дошка. Для полотна з човном є stage.addTarget(id, () => ({ x, y })). */
export function useTarget<E extends HTMLElement = HTMLDivElement>(id: string) {
  const stage = useStage();
  const ref = useRef<E>(null);
  useLayoutEffect(() => (ref.current ? stage.addTarget(id, ref.current) : undefined), [stage, id]);
  return ref;
}

/**
 * Смужка сусіднього місця, на яку теж можна кинути картку: вона лягає в кінець.
 * `around`: поле навколо самого аркуша. Воно приймає, коли влучили поруч, і не перебиває вибір місця.
 */
export function useDropStrip<E extends HTMLElement = HTMLDivElement>(zone: string, look: "idea" | "plan", around = false) {
  const stage = useStage();
  const ref = useRef<E>(null);
  useLayoutEffect(() => (ref.current ? stage.addZone({ id: zone, el: ref.current, look, ...(around ? { around } : { endOnly: true }) }) : undefined), [stage, zone, look, around]);
  return ref;
}

/** Ловить місця карток безпосередньо перед зміною DOM. Хуком це зробити не можна. */
class Watch extends Component<{ stage: Stage; children?: ReactNode }> {
  override getSnapshotBeforeUpdate() {
    this.props.stage.snapshot();
    return null;
  }
  override componentDidUpdate() {
    this.props.stage.play();
  }
  override render() {
    return this.props.children;
  }
}

/** Поставити в кожен компонент, що сам змінює набір карток. */
export function Watched({ children }: { children: ReactNode }) {
  return <Watch stage={useStage()}>{children}</Watch>;
}

export function useMotionLevel(wanted?: MotionLevel | "system"): MotionLevel {
  const [sys, setSys] = useState<MotionLevel>(systemLevel);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setSys(systemLevel());
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return !wanted || wanted === "system" ? sys : wanted;
}

export interface CardStageProps {
  children: ReactNode;
  /** Тема. Без неї діє `data-theme` на предках: це зручніше, якщо тему має вся програма. */
  theme?: "night" | "day";
  /** «system» слухає налаштування «Зменшити рух». */
  motion?: MotionLevel | "system";
  sound?: { enabled: boolean; volume?: number };
  /** Яка зона є днем: для неї показуємо, чи влізе картка. */
  dayZone?: string;
  fitOf?: (cardId: string, zone: string) => Fit | null;
  onMove?: (m: MoveIntent) => void;
  className?: string;
}

/** Усі маски разом, щоб перший розсип не блимнув, поки браузер їх розбирає. */
const WARM = MASKS.flat().join(",");

export function CardStage({ children, theme, motion = "system", sound, dayZone = "day", fitOf, onMove, className }: CardStageProps) {
  const [stage] = useState(() => new Stage());
  const root = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const level = useMotionLevel(motion);

  // Рушій читає ці значення під час подій, тож оновлюємо їх до будь-якого ефекту дітей.
  useMemo(() => { stage.opts = { level, dayZone, fitOf, onMove }; }, [stage, level, dayZone, fitOf, onMove]);
  useEffect(() => stage.sound.set(!!sound?.enabled, sound?.volume), [stage, sound?.enabled, sound?.volume]);
  useLayoutEffect(() => stage.mount(root.current!, layer.current!, [a.current!, b.current!]), [stage]);
  useEffect(() => () => stage.sound.dispose(), [stage]);

  return (
    <Ctx.Provider value={stage}>
      <div ref={root} className={`tc-stage ${className ?? ""}`} data-theme={theme} data-motion={level}>
        <Watch stage={stage}>{children}</Watch>
        <span className="tc-warm" aria-hidden="true" style={{ backgroundImage: WARM }} />
        <div ref={layer} className="tc-layer" aria-hidden="true" />
        <div ref={a} className="tc-sr" role="status" aria-live="polite" />
        <div ref={b} className="tc-sr" role="status" aria-live="polite" />
      </div>
    </Ctx.Provider>
  );
}
