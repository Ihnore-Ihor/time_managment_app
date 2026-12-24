import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bargain, CardList, CardStage, CutPanel, Hold, PartsPanel, RoomOffer, SoundSwitch, TaskCard, UndoBar, skins, short, spoken, useStage,
  type ActionId, type CardView, type MotionLevel, type MoveIntent,
} from "../src";
import "../src/cards.css";
import "./fonts.css";
import "./demo.css";
import * as W from "./world";

type Panel = { id: string; kind: "acts" | "guess" | "cut" | "parts" } | null;
interface Last { key: number; text: string; world: W.World; ask?: string }

const q = new URLSearchParams(location.hash.slice(1));
const DAY_ACTS = (c: CardView): ActionId[] => [c.state === "running" ? "stop" : "start", "takeoff", "cut", "letgo"];
const DAY_ACTS_CUT = (c: CardView): ActionId[] => [c.state === "running" ? "stop" : "start", "parts", "takeoff", "letgo"];
const dayActs = (c: CardView) => (c.parts?.length ? DAY_ACTS_CUT(c) : DAY_ACTS(c));
const depthActs = (c: CardView): ActionId[] => (c.parts?.length ? ["today", "parts", "letgo"] : ["today", "guess", "cut", "letgo"]);

function App() {
  const [world, setWorld] = useState<W.World>(() => (q.has("many") ? { ...W.sample(), depth: [...W.sample().depth, ...W.many(Number(q.get("many")) || 60)] } : W.sample()));
  const [skin, setSkin] = useState<keyof typeof skins>((q.get("skin") as keyof typeof skins) ?? "painted");
  const [theme, setTheme] = useState<"night" | "day">((q.get("theme") as "day") ?? "night");
  const [motion, setMotion] = useState<MotionLevel | "system">((q.get("motion") as MotionLevel) ?? "system");
  const [sound, setSound] = useState({ enabled: false, volume: 0.5 });
  const ref = useRef(world);
  ref.current = world;
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const fitOf = useCallback((id: string) => W.fit(ref.current, W.find(ref.current, id)), []);
  const mover = useRef<(m: MoveIntent) => void>(() => {});
  const onMove = useCallback((m: MoveIntent) => mover.current(m), []);
  return (
    <CardStage skin={skins[skin]} theme={theme} motion={motion} sound={sound} fitOf={fitOf} onMove={onMove} className="demo">
      <Table world={world} setWorld={setWorld} mover={mover} />
      <Settings {...{ skin, setSkin, theme, setTheme, motion, setMotion, sound, setSound }} onMany={() => setWorld((w) => ({ ...w, depth: [...w.depth, ...W.many(60)] }))} onReset={() => setWorld(W.sample())} />
    </CardStage>
  );
}

function Table({ world, setWorld, mover }: { world: W.World; setWorld: (f: (w: W.World) => W.World) => void; mover: { current: (m: MoveIntent) => void } }) {
  const stage = useStage();
  const [panel, setPanel] = useState<Panel>(null);
  const [last, setLast] = useState<Last | null>(null);
  const [text, setText] = useState("");
  const n = useRef(0);
  const now = useRef(world);
  now.current = world;

  const change = useCallback((f: (w: W.World) => W.World, note?: string, ask?: string) => {
    const before = now.current;
    const after = f(before);
    if (after === before) return;
    now.current = after;
    setWorld(() => after);
    if (note) { setLast({ key: ++n.current, text: note, world: before, ask }); stage.say(note); }
    return after;
  }, [setWorld, stage]);

  mover.current = (m) => {
    const c = W.find(now.current, m.cardId);
    if (!c) return;
    const after = change((w) => W.move(w, m));
    if (!after || m.from === m.to) return;
    setPanel(null);
    const left = W.LIMIT - W.used(after);
    if (after.offer?.card.id === c.id) stage.say(`«${c.title}» не влазить. Виберіть, що робити.`);
    else {
      const note = m.to === "day" ? `«${c.title}» на сьогодні, лишилось ${short(Math.max(0, left))}.` : `«${c.title}» знято з дня.`;
      setLast({ key: ++n.current, text: note, world: ref0.current ?? world });
      stage.say(m.to === "day" ? `${c.title}: на сьогодні. Лишилось ${spoken(Math.max(0, left))}.` : note);
      // Торг відбувається, коли картка вже лягла на день.
      if (m.to === "day" && c.blind) setPanel({ id: c.id, kind: "guess" });
    }
  };
  const ref0 = useRef<W.World | null>(null);
  ref0.current = world;

  const act = useCallback((a: ActionId, id: string) => {
    const w = now.current;
    const c = W.find(w, id);
    if (!c) return;
    const from = w.day.includes(c) ? "day" : w.offer?.card === c ? "offer" : "depth";
    switch (a) {
      case "today": return mover.current({ cardId: id, from, to: "day", index: null, fit: W.fit(w, c), via: "button" });
      case "takeoff": return mover.current({ cardId: id, from, to: "depth", index: 0, fit: null, via: "button" });
      case "done": {
        const s = W.storyOf(c, true);
        stage.close(id, s);
        setPanel(null);
        change((x) => W.finish(x, id, s.factMin ?? null), `Закрито «${c.title}»${s.factMin ? `: ${s.guessMin ? `на око ${short(s.guessMin)}, ` : ""}вийшло ${short(s.factMin)}.` : "."}`);
        return;
      }
      case "start": stage.sound.play("lamp"); setPanel(null); change((x) => W.start(x, id)); return;
      case "stop": setPanel(null); change((x) => W.pause(x, id)); return;
      case "letgo": stage.letGo(id); setPanel(null); change((x) => W.drop(x, id), `Відпущено «${c.title}».`); return;
      case "guess": case "cut": case "parts": setPanel({ id, kind: a }); return;
    }
  }, [change, mover, stage]);

  const toggle = useCallback((id: string) => setPanel((p) => (p?.id === id ? null : { id, kind: "acts" })), []);
  const cutNow = (id: string, parts: { title: string; minutes: number }[]) => {
    stage.crack(id);
    const c = W.find(now.current, id)!;
    change((x) => W.cut(x, id, parts), `«${c.title}» розрізано на ${parts.length}.`);
    setPanel({ id, kind: "parts" });
  };
  const panelFor = (c: CardView) => {
    if (panel?.id !== c.id || panel.kind === "acts") return null;
    if (panel.kind === "guess")
      return <Bargain card={c} quote={W.quote} onCut={(id) => setPanel({ id, kind: "cut" })} onSkip={() => setPanel(null)}
        onSettle={(id, guessMin, minutes) => { change((w) => W.patch(w, id, { guessMin, minutes, blind: false, range: W.quote(id, guessMin).range })); setPanel(null); }} />;
    if (panel.kind === "cut") return <CutPanel card={c} onCut={cutNow} onCancel={() => setPanel(null)} />;
    return <PartsPanel card={c} onDone={(id, p) => { stage.sound.play("stack"); change((w) => W.patch(w, id, { parts: c.parts!.map((x) => (x.id === p.id ? { ...x, done: true } : x)), minutes: Math.max(15, c.minutes - p.minutes) })); }} />;
  };

  const load = useMemo(() => W.loadOf(world), [world]);
  const offer = world.offer;
  const fit = offer ? W.fit(world, offer.card)! : null;
  const swaps = offer ? W.swapsFor(world, offer.card) : [];
  const left = W.LIMIT - load.usedMin;

  return (
    <main className="demo-table">
      <section className="demo-day">
        <div className="demo-stick"><Hold load={load} done={world.done} /></div>
        {offer && fit && (
          <RoomOffer key={offer.card.id} card={offer.card} fit={fit} swaps={swaps} canForce={fit.verdict === "over" && world.forced < 2}
            forceNote={fit.verdict !== "over" ? "Стільки за день не береться зовсім." : world.forced < 2 ? `завтра буде на ${short(-fit.leftMin)} менше` : "Двічі на тиждень уже було. Сьогодні лише обмін."}
            onSwap={(a, b) => { stage.sound.play("swap"); change((w) => W.swap(w, a, b), "Обміняно."); }}
            onForce={() => change(W.force, "Узято понад марку.")}
            onCut={(id) => setPanel({ id, kind: "cut" })}
            onBack={() => { change(W.back); setPanel(null); }}>
            <TaskCard card={offer.card} zone="offer" fixed open={panel?.id === offer.card.id && panel.kind === "cut"}>{panelFor(offer.card)}</TaskCard>
          </RoomOffer>
        )}
        <CardList zone="day" label="Сьогодні" cards={world.day} quick="done" actions={dayActs} openId={panel?.id} onToggle={toggle} onAction={act} panel={panelFor}
          litIds={swaps.map((s) => s.id)} litNote="зняти?" sortable slot={left > 0 ? "Місце для ще однієї" : "День повний"} />
      </section>
      <section className="demo-depth">
        <form className="demo-add" data-flip="" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (!t) return; change((w) => ({ ...w, depth: [{ id: `n${Date.now()}`, title: t, minutes: 30, blind: true, guessMin: null, state: "idle" }, ...w.depth] })); setText(""); }}>
          <label htmlFor="add">Нова справа</label>
          <input id="add" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" enterKeyHint="done" />
          <button type="submit" className="tc-btn">Додати</button>
        </form>
        <CardList zone="depth" label="Глибина, усі справи" cards={world.depth} quick={quickDepth} actions={depthActs} openId={panel?.id} onToggle={toggle} onAction={act} panel={panelFor} sortable />
      </section>
      {last && (
        <div className="demo-undo">
          <UndoBar id={last.key} text={last.text} onUndo={() => { stage.finishAll(); change(() => last.world); setLast(null); }} onGone={() => setLast(null)} />
        </div>
      )}
    </main>
  );
}
const quickDepth = (c: CardView): ActionId | null => (c.state === "waiting" ? null : "today");

function Settings(p: {
  skin: string; setSkin: (s: "painted" | "pixel") => void; theme: string; setTheme: (t: "night" | "day") => void; motion: string; setMotion: (m: MotionLevel | "system") => void;
  sound: { enabled: boolean; volume: number }; setSound: (s: { enabled: boolean; volume: number }) => void; onMany: () => void; onReset: () => void;
}) {
  const pick = (name: string, value: string, set: (v: never) => void, opts: [string, string][]) => (
    <fieldset><legend>{name}</legend>{opts.map(([v, t]) => <button type="button" key={v} className="tc-size" aria-pressed={value === v} onClick={() => set(v as never)}>{t}</button>)}</fieldset>
  );
  return (
    <details className="demo-set">
      <summary>Вигляд, рух і звук</summary>
      <div className="demo-set-in">
        {pick("Шкіра", p.skin, p.setSkin, [["painted", "Мальована"], ["pixel", "Піксельна"]])}
        {pick("Світло", p.theme, p.setTheme, [["night", "Ніч"], ["day", "День"]])}
        {pick("Рух", p.motion, p.setMotion, [["system", "Як у системі"], ["full", "Повний"], ["calm", "Спокійний"], ["none", "Без руху"]])}
        <SoundSwitch on={p.sound.enabled} volume={p.sound.volume} onChange={(enabled, volume) => p.setSound({ enabled, volume })} />
        <div className="tc-acts">
          <button type="button" className="tc-btn" onClick={p.onMany}>Додати ще 60 карток</button>
          <button type="button" className="tc-btn" onClick={p.onReset}>Почати спочатку</button>
        </div>
        <p>Це проба карток, а не програма: справи вигадані, а час «вийшло» підставлено, щоб показати підрахунок. Нічого не зберігається.</p>
        <p>Мишею або пальцем убік картку можна взяти й кинути на човен. Клавіші: Tab, стрілки, Enter, Ctrl+Enter для головної дії, Alt зі стрілкою для порядку, Esc.</p>
      </div>
    </details>
  );
}

createRoot(document.getElementById("app")!).render(<StrictMode><App /></StrictMode>);
