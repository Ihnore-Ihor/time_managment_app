import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { CardPart, CardView, Fit, Quote } from "./types";
import { T, short, spoken } from "./text";
import { Icon } from "./Icons";
import { useStage } from "./CardStage";
import { MS } from "./motion";

/** Фокус переходить у панель лише тоді, коли людина керує клавішами: інакше на телефоні стрибала б сторінка. */
function useKeyboardFocus<E extends HTMLElement>() {
  const ref = useRef<E>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const act = document.activeElement;
    if (!act || act === document.body || act.matches(":focus-visible")) el.focus({ preventScroll: true });
  }, []);
  return ref;
}

/* ───────── Торг оцінки ───────── */

export const SIZES = [15, 30, 60, 120, 240] as const;

export interface BargainProps {
  card: CardView;
  /** Правила відповідають на оцінку. */
  quote: (id: string, minutes: number) => Quote;
  onSettle: (id: string, guessMin: number, takenMin: number) => void;
  /** «Більше 4 годин» веде до розрізання. */
  onCut?: (id: string) => void;
  onSkip?: (id: string) => void;
}

/** Спершу кажеш ти, лише потім показано, як буває насправді. */
export function Bargain({ card, quote, onSettle, onCut, onSkip }: BargainProps) {
  const stage = useStage();
  const [guess, setGuess] = useState<number | null>(card.guessMin ?? null);
  const [grown, setGrown] = useState(0);
  const first = useKeyboardFocus<HTMLButtonElement>();
  const q = guess ? quote(card.id, guess) : null;
  const extra = q && guess ? Math.max(0, Math.round((q.minutes - guess) / 15)) : 0;

  useEffect(() => {
    if (!guess || !q) return;
    if (stage.opts.level !== "full" || !extra) { setGrown(extra); return; }
    setGrown(0);
    // Подовження йде поділками, щонайбільше за 300 мс, скільки б їх не було.
    const step = Math.min(60, MS.dailyMax / extra);
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setGrown(i);
      if (i <= 6) stage.sound.play("tick", { step: i });
      if (i >= extra) clearInterval(t);
    }, step);
    return () => clearInterval(t);
  }, [guess, extra, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (m: number) => {
    setGuess(m);
    stage.sound.play("pick", { weight: 0.3 });
    const a = quote(card.id, m);
    stage.say(`Ти кажеш ${spoken(m)}. Зазвичай виходить ${spoken(a.minutes)}.`);
  };

  const units = guess ? Math.round(guess / 15) : 0;
  return (
    <div className="tc-panel" role="group" aria-label="Прикинути час">
      <p className="tc-ask">Скільки це забере?</p>
      <div className="tc-sizes">
        {SIZES.map((m, i) => (
          <button type="button" key={m} ref={i === 0 ? first : undefined} className="tc-size" aria-pressed={guess === m} onClick={() => pick(m)}>{short(m)}</button>
        ))}
        {onCut && <button type="button" className="tc-size" onClick={() => onCut(card.id)}>більше</button>}
      </div>
      {q && guess ? (
        <div className="tc-offer">
          <div className="tc-rule" aria-hidden="true">
            {Array.from({ length: units + extra }, (_, i) => <i key={i} data-own={i < units || undefined} data-on={i < units + grown || undefined} data-hour={i % 4 === 3 || undefined} />)}
          </div>
          <p className="tc-said">
            {q.minutes === guess ? <>Схоже на правду: зазвичай так і виходить.</> : <>Ти кажеш {short(guess)}. Зазвичай таке виходить за <b>{short(q.minutes)}</b>.</>}
            {q.example && <> Минулого разу «{q.example.title}» забрало {short(q.example.minutes)}.</>}
          </p>
          <div className="tc-acts">
            <button type="button" className="tc-btn tc-btn-main" onClick={() => onSettle(card.id, guess, q.minutes)}>Рахувати {short(q.minutes)}</button>
            {q.minutes !== guess && <button type="button" className="tc-btn" onClick={() => onSettle(card.id, guess, guess)}>Лишити {short(guess)}</button>}
          </div>
        </div>
      ) : onSkip ? (
        <button type="button" className="tc-btn tc-btn-quiet" onClick={() => onSkip(card.id)}>Не знаю, хай буде {short(card.minutes)}</button>
      ) : null}
    </div>
  );
}

/* ───────── Розрізання ───────── */

export interface CutDraft { title: string; minutes: number }

export interface CutPanelProps {
  card: CardView;
  onCut: (id: string, parts: CutDraft[]) => void;
  onCancel: (id: string) => void;
  maxParts?: number;
}

const STEPS = ["Дізнатись", "Зробити", "Перевірити", "Віддати"];

/** Дві або більше частин. Перша така, щоб почати сьогодні. */
export function CutPanel({ card, onCut, onCancel, maxParts = 6 }: CutPanelProps) {
  const uid = useId();
  const [parts, setParts] = useState<CutDraft[]>([{ title: "", minutes: 30 }, { title: "", minutes: 60 }]);
  const [asked, setAsked] = useState(false);
  const first = useKeyboardFocus<HTMLInputElement>();
  const named = parts.filter((p) => p.title.trim());
  const short2 = named.length < 2;
  const set = (i: number, p: Partial<CutDraft>) => setParts((all) => all.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (short2) return setAsked(true);
    onCut(card.id, named.map((p) => ({ ...p, title: p.title.trim() })));
  };
  return (
    <form className="tc-panel" aria-label="Розрізати справу" onSubmit={submit}>
      <p className="tc-ask">На які частини? Перша має бути така, щоб почати сьогодні.</p>
      <ol className="tc-cuts">
        {parts.map((p, i) => (
          <li key={i}>
            <label className="tc-sr" htmlFor={`${uid}-${i}`}>Частина {i + 1}</label>
            <input id={`${uid}-${i}`} ref={i === 0 ? first : undefined} value={p.title} placeholder={i === 0 ? "Найменший перший крок" : "Далі"} autoComplete="off" enterKeyHint="next" onChange={(e) => set(i, { title: e.target.value })} />
            <label className="tc-sr" htmlFor={`${uid}-m${i}`}>Час на частину {i + 1}</label>
            <select id={`${uid}-m${i}`} value={p.minutes} onChange={(e) => set(i, { minutes: Number(e.target.value) })}>
              {SIZES.map((m) => <option key={m} value={m}>{short(m)}</option>)}
            </select>
          </li>
        ))}
      </ol>
      {asked && short2 && <p className="tc-warn" role="alert">Потрібні назви хоча б для двох частин.</p>}
      <div className="tc-acts">
        <button type="submit" className="tc-btn tc-btn-main"><Icon name="cut" />{T.cut}</button>
        {parts.length < maxParts && <button type="button" className="tc-btn" onClick={() => setParts((a) => [...a, { title: "", minutes: 30 }])}>Ще частина</button>}
        {!named.length && <button type="button" className="tc-btn" onClick={() => setParts(STEPS.map((s, i) => ({ title: s, minutes: i === 1 ? 60 : 15 })))}>Взяти заготовку</button>}
        <button type="button" className="tc-btn tc-btn-quiet" onClick={() => onCancel(card.id)}>Не різати</button>
      </div>
    </form>
  );
}

export function PartsPanel({ card, onDone }: { card: CardView; onDone: (id: string, part: CardPart) => void }) {
  return (
    <ul className="tc-parts" aria-label="Частини">
      {card.parts?.map((p) => (
        <li key={p.id} data-done={p.done || undefined}>
          <span>{p.title}<small>{p.done ? "зроблено" : short(p.minutes)}</small></span>
          {!p.done && <button type="button" className="tc-btn" aria-label={`${T.done}: ${p.title}`} onClick={() => onDone(card.id, p)}><Icon name="done" />{T.done}</button>}
        </li>
      ))}
    </ul>
  );
}

/* ───────── Не влізло: вибір ───────── */

export interface RoomOfferProps {
  /** Картка, що зависла над днем. */
  card: CardView;
  fit: Fit;
  /** Що радять зняти: спершу найкраще. */
  swaps: readonly CardView[];
  /** Чи дозволяють правила взяти понад марку. Якщо ні, поясніть чому в `forceNote`. */
  canForce: boolean;
  forceNote?: string;
  onSwap: (inId: string, outId: string) => void;
  onForce: (id: string) => void;
  onCut?: (id: string) => void;
  onBack: (id: string) => void;
  /** Сама картка: її малює застосунок, щоб вона прилетіла сюди з-під пальця. */
  children: ReactNode;
}

export function RoomOffer({ card, fit, swaps, canForce, forceNote, onSwap, onForce, onCut, onBack, children }: RoomOfferProps) {
  const first = useKeyboardFocus<HTMLButtonElement>();
  const box = useRef<HTMLElement>(null);
  // Рішення має бути перед очима. До першого кадру, тож картки просто зʼїжджають на нові місця.
  useLayoutEffect(() => box.current?.scrollIntoView?.({ block: "nearest" }), []);
  return (
    <section ref={box} className="tc-room" data-flip="" aria-label="Не влазить у день" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onBack(card.id); } }}>
      <ul className="tc-hang">{children}</ul>
      <p className="tc-ask">Понад марку на {short(-fit.leftMin)}. Що робимо?</p>
      <div className="tc-acts tc-acts-col">
        {swaps.map((s, i) => (
          <button type="button" key={s.id} ref={i === 0 ? first : undefined} className="tc-btn" onClick={() => onSwap(card.id, s.id)}>
            <Icon name="swap" /><span>Замість «{s.title}» <small>{short(s.minutes)}</small></span>
          </button>
        ))}
        {onCut && <button type="button" ref={swaps.length ? undefined : first} className="tc-btn" onClick={() => onCut(card.id)}><Icon name="cut" />Розрізати й узяти частину</button>}
        {canForce && <button type="button" className="tc-btn" onClick={() => onForce(card.id)}><Icon name="force" /><span>Усе одно взяти {forceNote && <small>{forceNote}</small>}</span></button>}
        <button type="button" className="tc-btn" onClick={() => onBack(card.id)}><Icon name="back" />Хай полежить</button>
      </div>
      {!canForce && forceNote && <p className="tc-said">{forceNote}</p>}
    </section>
  );
}

/* ───────── Повернути ───────── */

export interface UndoBarProps {
  /** Нове `key` означає нову подію. */
  id: string | number;
  text: string;
  onUndo: () => void;
  onGone: () => void;
  ms?: number;
  /** Тиха відповідь одним дотиком: «вийшло як думали / довше». */
  children?: ReactNode;
}

/** Десять секунд на те, щоб передумати. Час стоїть, поки на смужці палець або фокус. */
export function UndoBar({ id, text, onUndo, onGone, ms = 10_000, children }: UndoBarProps) {
  const [held, setHeld] = useState(false);
  const left = useRef(ms);
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => { left.current = ms; }, [id, ms]);
  useEffect(() => {
    if (held) return;
    const from = Date.now();
    const t = setTimeout(() => gone.current(), left.current);
    return () => { clearTimeout(t); left.current = Math.max(1500, left.current - (Date.now() - from)); };
  }, [held, id]);
  return (
    <div className="tc-undo" key={id} role="group" aria-label="Остання дія"
      onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <p>{text}</p>
      {children}
      <button type="button" className="tc-btn" onClick={onUndo}><Icon name="back" />{T.undo}</button>
    </div>
  );
}

/* ───────── Звук ───────── */

export function SoundSwitch({ on, volume, onChange }: { on: boolean; volume: number; onChange: (on: boolean, volume: number) => void }) {
  const id = useId();
  const stage = useStage();
  return (
    <div className="tc-sound">
      <button type="button" className="tc-btn" aria-pressed={on} onClick={() => { onChange(!on, volume); if (!on) { stage.sound.set(true, volume); stage.sound.play("land", { weight: 0.4 }); } }}>
        <Icon name={on ? "sound" : "mute"} />{on ? "Звук увімкнено" : "Без звуку"}
      </button>
      {on && <><label className="tc-sr" htmlFor={id}>Гучність</label>
        <input id={id} type="range" min={0.1} max={1} step={0.1} value={volume} onChange={(e) => onChange(true, Number(e.target.value))} /></>}
    </div>
  );
}
