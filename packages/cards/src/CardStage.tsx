import { Component, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Fit, MotionLevel, MoveIntent } from "./types";
import { painted, type Skin } from "./skins";
import { systemLevel } from "./motion";
import { Stage, type DragView } from "./stage";
import { MossDefs } from "./Moss";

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

/** Елемент, до якого летить закрита картка. */
export function useTarget(id: string) {
  const stage = useStage();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => (ref.current ? stage.addTarget(id, ref.current) : undefined), [stage, id]);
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
  skin?: Skin;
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

export function CardStage({ children, skin = painted, theme = "night", motion = "system", sound, dayZone = "day", fitOf, onMove, className }: CardStageProps) {
  const [stage] = useState(() => new Stage());
  const root = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const level = useMotionLevel(motion);

  // Рушій читає ці значення під час подій, тож оновлюємо їх до будь-якого ефекту дітей.
  useMemo(() => { stage.opts = { skin, level, dayZone, fitOf, onMove }; }, [stage, skin, level, dayZone, fitOf, onMove]);
  useEffect(() => stage.sound.set(!!sound?.enabled, sound?.volume), [stage, sound?.enabled, sound?.volume]);
  useLayoutEffect(() => stage.mount(root.current!, layer.current!, [a.current!, b.current!]), [stage]);
  useEffect(() => () => stage.sound.dispose(), [stage]);

  return (
    <Ctx.Provider value={stage}>
      <div ref={root} className={`tc-stage ${className ?? ""}`} data-skin={skin.id} data-theme={theme} data-motion={level}>
        <MossDefs />
        <Watch stage={stage}>{children}</Watch>
        <div ref={layer} className="tc-layer" aria-hidden="true" />
        <div ref={a} className="tc-sr" role="status" aria-live="polite" />
        <div ref={b} className="tc-sr" role="status" aria-live="polite" />
      </div>
    </Ctx.Provider>
  );
}
