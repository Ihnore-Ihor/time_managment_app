import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { CardView, Fit, Quote } from "./types";
import { T, fitLine, short, spoken } from "./text";
import { useStage } from "./CardStage";
import { EASE_OUT, MS } from "./motion";
import { t } from "../../lang/src/index";

/* Вміст смужки дій. Кожна панель є одним реченням і кнопками, без власного тла. */

/* ───────── Міра Майстра ───────── */

export const SIZES = [15, 30, 60, 120, 240] as const;

export interface BargainProps {
  card: CardView;
  /** Правила відповідають на оцінку. */
  quote: (id: string, minutes: number) => Quote;
  onSettle: (id: string, guessMin: number, takenMin: number) => void;
  /** «Більше» веде до розпилу. */
  onCut?: (id: string) => void;
  onSkip?: (id: string) => void;
}

/** Спершу кажеш ти, лише потім Майстер розкладає метр і показує, як буває насправді. */
export function Bargain({ card, quote, onSettle, onCut, onSkip }: BargainProps) {
  const stage = useStage();
  const [guess, setGuess] = useState<number | null>(null);
  const [grown, setGrown] = useState(0);
  const q = guess ? quote(card.id, guess) : null;
  const units = guess ? Math.max(1, Math.round(guess / 15)) : 0;
  const total = q ? Math.max(1, Math.round(q.minutes / 15)) : 0;
  const extra = Math.max(0, total - units);

  useEffect(() => {
    if (!guess) return;
    if (stage.opts.level !== "full" || !extra) { setGrown(extra); return; }
    setGrown(0);
    // Метр розкладається ланками, щонайбільше за 300 мс, скільки б їх не було.
    const step = Math.min(60, MS.dailyMax / extra);
    let i = 0;
    const t = setInterval(() => {
      i += 1;
      setGrown(i);
      if (i <= 6) stage.sound.play("tick", { step: i });
      if (i >= extra) clearInterval(t);
    }, step);
    return () => clearInterval(t);
  }, [guess, extra, stage]);

  const pick = (m: number) => {
    setGuess(m);
    stage.sound.play("pick", { weight: 0.3 });
    stage.say(t(`Ти кажеш ${spoken(m)}. Міра Майстра ${spoken(quote(card.id, m).minutes)}.`, `You say ${spoken(m)}. The Shipwright's measure is ${spoken(quote(card.id, m).minutes)}.`));
  };

  return (
    <>
      <p className="tc-bar-t">{t(`Скільки забере «${card.title}»?`, `How long will “${card.title}” take?`)}</p>
      <div className="tc-sizes">
        {SIZES.map((m) => (
          <button type="button" key={m} className="tc-size" style={{ ["--w" as string]: Math.sqrt(m / 240) }} aria-pressed={guess === m} onClick={() => pick(m)}>{short(m)}</button>
        ))}
        {onCut && <button type="button" className="tc-size" style={{ ["--w" as string]: 1 }} onClick={() => onCut(card.id)}>{t("Більше", "Longer")}</button>}
      </div>
      {q && guess ? (
        <>
          <div className="tc-measure" aria-hidden="true">
            {Array.from({ length: Math.max(units, total) }, (_, i) => <i key={i} data-own={i < units || undefined} data-on={i < units + grown || undefined} data-hour={i % 4 === 3 || undefined} />)}
          </div>
          <p className="tc-bar-s">
            {q.minutes === guess
              ? t("Стільки й запишемо.", `Then that's what we'll write down.`)
              : q.example
                ? <>{t(`Схоже на «${q.example.title}»: `, `Like “${q.example.title}”: `)}{q.example.guessMin ? <>{t(`думалось ${short(q.example.guessMin)}, `, `guessed ${short(q.example.guessMin)}, `)}</> : null}{t(`вийшло ${short(q.example.minutes)}.`, `took ${short(q.example.minutes)}.`)}</>
                : <>{t(`Такі справи зазвичай забирають ${short(q.minutes)}.`, `Tasks like this usually take ${short(q.minutes)}.`)}</>}
          </p>
          <div className="tc-acts">
            <button type="button" className="tc-btn" data-main="" onClick={() => onSettle(card.id, guess, q.minutes)}>{short(q.minutes)}<small>{t("міра Майстра", `Shipwright's`)}</small></button>
            {q.minutes !== guess && <button type="button" className="tc-btn" onClick={() => onSettle(card.id, guess, guess)}>{short(guess)}<small>{t("моя міра", "my measure")}</small></button>}
          </div>
        </>
      ) : onSkip ? (
        <button type="button" className="tc-link-btn" onClick={() => onSkip(card.id)}>{t(`Не знаю, хай буде ${short(card.minutes)}`, `Not sure, call it ${short(card.minutes)}`)}</button>
      ) : null}
    </>
  );
}

/* ───────── Розпиляти ───────── */

export interface CutDraft { title: string; minutes: number }

export interface CutPanelProps {
  card: CardView;
  onCut: (id: string, parts: CutDraft[]) => void;
  onCancel: (id: string) => void;
  /** Заготовка назв. Правила або програма можуть дати кращу. */
  hints?: readonly string[];
  maxParts?: number;
}

const steps = () => [t("Дізнатись, що саме потрібно", `Find out what's needed`), t("Зробити першу частину", "Do the first part"), t("Перевірити й віддати", "Check and hand it in")];

/** Дві або більше частин. Перша така, щоб почати вже сьогодні. */
export function CutPanel({ card, onCut, onCancel, hints = steps(), maxParts = 6 }: CutPanelProps) {
  const uid = useId();
  const [parts, setParts] = useState<CutDraft[]>([{ title: "", minutes: 30 }, { title: "", minutes: 60 }]);
  const [asked, setAsked] = useState(false);
  const named = parts.filter((p) => p.title.trim());
  const few = named.length < 2;
  const set = (i: number, p: Partial<CutDraft>) => setParts((all) => all.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (few) return setAsked(true);
    onCut(card.id, named.map((p) => ({ ...p, title: p.title.trim() })));
  };
  return (
    <form className="tc-cut" aria-label={t("Розпиляти справу", "Cut up the task")} onSubmit={submit}>
      <p className="tc-bar-t">{t(`Розпиляти «${card.title}»`, `Cut up “${card.title}”`)}</p>
      <p className="tc-bar-s">{t("Перша частина має бути такою, щоб почати вже сьогодні.", "Make the first part small enough to start today.")}</p>
      <ol>
        {parts.map((p, i) => (
          <li key={i}>
            <label htmlFor={`${uid}-${i}`}>{i ? t("потім", "then") : t("сьогодні", "today")}</label>
            <input id={`${uid}-${i}`} value={p.title} aria-label={t(`Частина ${i + 1}`, `Part ${i + 1}`)} autoComplete="off" enterKeyHint="next" onChange={(e) => set(i, { title: e.target.value })} />
            <select value={p.minutes} aria-label={t(`Час на частину ${i + 1}`, `Time for part ${i + 1}`)} onChange={(e) => set(i, { minutes: Number(e.target.value) })}>
              {SIZES.map((m) => <option key={m} value={m}>{short(m)}</option>)}
            </select>
          </li>
        ))}
      </ol>
      {asked && few && <p className="tc-warn" role="alert">{t("Назви хоча б дві частини.", "Name at least two parts.")}</p>}
      <div className="tc-acts">
        <button type="submit" className="tc-btn" data-main="">{T.cut}</button>
        {!named.length
          ? <button type="button" className="tc-btn" onClick={() => setParts(hints.map((s, i) => ({ title: s, minutes: i === 1 ? 60 : 15 })))}>{t("Узяти заготовку", "Use a template")}</button>
          : parts.length < maxParts && <button type="button" className="tc-btn" onClick={() => setParts((a) => [...a, { title: "", minutes: 30 }])}>{t("Ще частина", "One more part")}</button>}
        <button type="button" className="tc-btn" onClick={() => onCancel(card.id)}>{t("Лишити цілою", "Keep it whole")}</button>
      </div>
    </form>
  );
}

/* ───────── Не влазить: чотири виходи ───────── */

export interface RoomOfferProps {
  /** Картка, що лягла за риску. */
  card: CardView;
  fit: Fit;
  /** Що радять зняти: спершу найкраще. */
  swaps: readonly CardView[];
  /** Чи дозволяють правила взяти понад метр. Понад стелю такого виходу немає. */
  canForce: boolean;
  /** Чим обернеться «усе одно взяти» або чому його немає. */
  forceNote?: string;
  onSwap: (inId: string, outId: string) => void;
  onForce: (id: string) => void;
  onCut?: (id: string) => void;
  onBack: (id: string) => void;
}

export function RoomOffer({ card, fit, swaps, canForce, forceNote, onSwap, onForce, onCut, onBack }: RoomOfferProps) {
  const over = Math.max(0, -fit.leftMin);
  return (
    <>
      <p className="tc-bar-t tc-warn">{t(`Не влазить ${short(over)}`, `Doesn't fit, ${short(over)} over`)}</p>
      <p className="tc-bar-s">{!canForce && forceNote ? forceNote : t("Те, що нижче риски, ще не план.", `Anything below the line isn't a plan yet.`)}</p>
      <div className="tc-acts" data-grid="">
        {swaps.slice(0, 1).map((s) => (
          <button type="button" key={s.id} data-first="" className="tc-btn" onClick={() => onSwap(card.id, s.id)}><span>{t(`Зняти «${s.title}»`, `Take off “${s.title}”`)}</span><small>{t(`звільнить ${short(s.minutes)}`, `frees ${short(s.minutes)}`)}</small></button>
        ))}
        {onCut && <button type="button" className="tc-btn" onClick={() => onCut(card.id)}><span>{t("Розпиляти нову", "Cut up the new one")}</span><small>{t("сьогодні лише перша частина", "only the first part today")}</small></button>}
        {canForce && <button type="button" className="tc-btn" onClick={() => onForce(card.id)}><span>{t("Усе одно взяти", "Take it anyway")}</span>{forceNote && <small>{forceNote}</small>}</button>}
        <button type="button" className="tc-btn" onClick={() => onBack(card.id)}>{t("Не брати", "Leave it")}</button>
      </div>
    </>
  );
}

/* ───────── Підсумок закриття ───────── */

export interface CloseChainProps {
  title: string;
  guessMin?: number | null;
  /** Міра Майстра. */
  forecastMin?: number | null;
  /** Немає, якщо час не міряли: тоді питаємо одним дотиком. */
  factMin?: number | null;
  /** Одне речення Майстра. */
  verdict?: string | null;
  /** Відповідь, якщо таймера не було. */
  onSaid?: (how: "same" | "longer" | "quicker") => void;
  onUndo?: () => void;
  /** Коли починати рахувати: після цвяхів. */
  delay?: number;
  brief?: boolean;
}

/** «Думалось → міра Майстра → вийшло»: ланки стають одна за одною, кожна вища звуком. */
export function CloseChain({ title, guessMin, forecastMin, factMin, verdict, onSaid, onUndo, delay = 460, brief }: CloseChainProps) {
  const stage = useStage();
  const row = useRef<HTMLOListElement>(null);
  const links = ([[t("думалось", "you guessed"), guessMin], [t("міра Майстра", `Shipwright's`), forecastMin], [t("вийшло", "it took"), factMin]] as const).filter((l): l is readonly [typeof l[0], number] => typeof l[1] === "number");
  const seen = useRef(0);

  useEffect(() => {
    const cells = [...(row.current?.children ?? [])];
    const from = seen.current;
    seen.current = cells.length;
    if (stage.opts.level !== "full" || brief) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    cells.slice(from).forEach((li, i) => {
      const at = (from ? 0 : delay) + i * MS.link;
      const last = from + i === 2;
      li.animate?.([{ opacity: 0, transform: "translateY(8px) scale(0.94)" }, { opacity: 1, transform: `translateY(-1px) scale(${last ? 1.12 : 1.05})`, offset: 0.55 }, { opacity: 1, transform: "none" }],
        { duration: last ? 260 : 190, delay: at, easing: EASE_OUT, fill: "backwards" });
      timers.push(setTimeout(() => stage.sound.play("count", { step: from + i + (last ? 1 : 0) }), at + 40));
    });
    return () => timers.forEach(clearTimeout);
  }, [links.length, stage]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <p className="tc-bar-t">{title}</p>
      {links.length > 0 && <ol ref={row} className="tc-chain">{links.map(([w, m]) => <li key={w} data-fact={w === t("вийшло", "it took") || undefined}><small>{w}</small>{short(m)}</li>)}</ol>}
      {verdict && <p className="tc-bar-s">{verdict}</p>}
      {(onSaid && typeof factMin !== "number") || onUndo ? (
        <div className="tc-acts" data-grid={onSaid && typeof factMin !== "number" ? "" : undefined}>
          {onSaid && typeof factMin !== "number" && <>
            <button type="button" className="tc-btn" onClick={() => onSaid("same")}>{t("Так і вийшло", "About right")}</button>
            <button type="button" className="tc-btn" onClick={() => onSaid("longer")}>{t("Довше", "Longer")}</button>
            <button type="button" className="tc-btn" onClick={() => onSaid("quicker")}>{t("Швидше", "Quicker")}</button>
          </>}
          {onUndo && <button type="button" className="tc-btn" onClick={onUndo}>{T.undo}</button>}
        </div>
      ) : null}
    </>
  );
}

/* ───────── Повернути ───────── */

export interface NoticeProps {
  /** Нове значення означає нову подію. */
  id: string | number;
  text: string;
  onUndo?: () => void;
  onGone: () => void;
  ms?: number;
  children?: ReactNode;
}

export interface RefusalProps {
  fit: Fit;
  /** Показати чотири виходи. */
  onChoose: () => void;
  onGone: () => void;
  id: string | number;
}

/**
 * Перша відповідь на «не влазить»: один рядок, без вибору, якого не просили. Картка вже знов
 * там, звідки її взяли. Хто хоче щось вирішити, торкається рядка, решті він зникає сам.
 */
export function Refusal({ fit, onChoose, onGone, id }: RefusalProps) {
  return (
    <Notice id={id} text="" onGone={onGone}>
      <button type="button" className="tc-refusal" data-first="" onClick={onChoose}><b>{fitLine(fit)}</b><span>{t("Що зробити", "What to do")}</span></button>
    </Notice>
  );
}

/** Десять секунд на те, щоб передумати. Час стоїть, поки на смужці палець, миша або фокус. */
export function Notice({ id, text, onUndo, onGone, ms = 10_000, children }: NoticeProps) {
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
    <div className="tc-notice" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      {text && <p className="tc-bar-s">{text}</p>}
      {children}
      {onUndo && <button type="button" className="tc-btn" onClick={onUndo}>{T.undo}</button>}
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
        {on ? t("Звук увімкнено", "Sound on") : t("Без звуку", "Muted")}
      </button>
      {on && <><label className="tc-sr" htmlFor={id}>{t("Гучність", "Volume")}</label>
        <input id={id} type="range" min={0.1} max={1} step={0.1} value={volume} onChange={(e) => onChange(true, Number(e.target.value))} /></>}
    </div>
  );
}
