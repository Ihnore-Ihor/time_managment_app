import { StrictMode, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ActionBar, Bargain, CardActions, CardList, CardStage, CloseChain, CutPanel, DayLeft, DaySheet, FocusCard, Hull, Notice, Refusal, RoomOffer, SoundSwitch,
  short, spoken, useDropStrip, useStage, useTarget, type ActionId, type CardView, type MotionLevel, type MoveIntent,
} from "../src";
import "../src/fonts.css";
import "../src/cards.css";
import "./demo.css";
import * as W from "./world";

type Topic =
  | { kind: "acts" | "measure" | "cut"; id: string }
  | { kind: "refused"; id: string; key: number }
  | { kind: "over"; id: string; world: W.World }
  | { kind: "chain"; id: string; title: string; guess: number | null; forecast: number; fact: number | null; brief: boolean; world: W.World }
  | { kind: "note"; key: number; text: string; world: W.World }
  | null;

const q = new URLSearchParams(location.hash.slice(1));
const dayActs = (c: CardView): ActionId[] => (c.state === "done" ? ["reopen"] : ["start", "cut", "takeoff"]);
const waterActs = (c: CardView): ActionId[] => (c.state === "waiting" ? ["letgo"] : ["today", c.blind ? "measure" : "cut", "letgo"]);
const zoneName = (c: CardView | null) => (!c ? "" : c.age?.stage === "stale" ? "Дно" : c.age?.stage === "faded" ? "Глибше" : "Під поверхнею");

function App() {
  const [world, setWorld] = useState<W.World>(() => { const w = W.sample(); return q.has("many") ? { ...w, water: [...w.water, ...W.many(Number(q.get("many")) || 60)] } : w; });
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
    <CardStage motion={motion} sound={sound} fitOf={fitOf} onMove={onMove} className="demo">
      <Table world={world} setWorld={setWorld} mover={mover} settings={
        <Settings {...{ theme, setTheme, motion, setMotion, sound, setSound }} onMany={() => setWorld((w) => ({ ...w, water: [...w.water, ...W.many(60)] }))} onReset={() => setWorld(W.sample())} />
      } />
    </CardStage>
  );
}

function Table({ world, setWorld, mover, settings }: { world: W.World; setWorld: (w: W.World) => void; mover: { current: (m: MoveIntent) => void }; settings: ReactNode }) {
  const stage = useStage();
  const [topic, setTopic] = useState<Topic>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [text, setText] = useState("");
  const n = useRef(0);
  const now = useRef(world);
  now.current = world;
  const top = useDropStrip<HTMLElement>("day", "plan");

  const change = useCallback((f: (w: W.World) => W.World) => {
    const before = now.current;
    const after = f(before);
    if (after !== before) { now.current = after; setWorld(after); }
    return before;
  }, [setWorld]);
  const note = useCallback((t: string, w: W.World) => { setTopic({ kind: "note", key: ++n.current, text: t, world: w }); stage.say(t); }, [stage]);

  mover.current = (m) => {
    const c = W.find(now.current, m.cardId);
    if (!c) return;
    const fit = m.to === "day" && m.from !== "day" ? W.fit(now.current, c) : null;
    if (fit && fit.leftMin < 0) {
      stage.refuse(c.id);
      stage.say(`«${c.title}» не влазить: бракує ${spoken(-fit.leftMin)}.`);
      return setTopic({ kind: "refused", id: c.id, key: ++n.current });
    }
    const before = change((w) => W.move(w, m));
    if (m.from === m.to) return;
    const after = now.current;
    if (m.to !== "day") return note(`«${c.title}» знов у воді.`, before);
    const left = W.limit(after) - W.used(after);
    stage.say(`${c.title}: на сьогодні. ${left > 0 ? `Вільно ${spoken(left)}` : "Аркуш повний"}.`);
    // Мірять тоді, коли картка вже лягла: спершу дія, потім питання.
    setTopic(c.blind ? { kind: "measure", id: c.id } : null);
  };

  const done = useCallback((id: string) => {
    const c = W.find(now.current, id);
    if (!c) return;
    const ms = W.spent(c);
    const fact = ms > 60_000 ? Math.max(5, Math.round(ms / 300_000) * 5) : null;
    const { brief } = stage.close(id, { target: c.goal?.id });
    const before = change((w) => W.finish(w, id, fact ?? c.minutes));
    setTopic({ kind: "chain", id, title: c.title, guess: c.guessMin, forecast: c.minutes, fact, brief, world: before });
    stage.say(`Готово: ${c.title}.`);
  }, [change, stage]);

  const act = useCallback((a: ActionId, id: string) => {
    const w = now.current;
    const c = W.find(w, id);
    if (!c) return;
    const from = w.day.includes(c) ? "day" : "water";
    switch (a) {
      case "today": return mover.current({ cardId: id, from, to: "day", index: null, fit: W.fit(w, c), via: "button" });
      case "takeoff": return mover.current({ cardId: id, from, to: "water", index: 0, fit: null, via: "button" });
      case "done": return done(id);
      case "reopen": setTopic(null); return void change((x) => W.patch(x, id, { state: "open" }));
      case "start": stage.sound.play("lamp"); setTopic(null); change((x) => W.start(x, id)); return setFocus(id);
      case "stop": change((x) => W.stop(x, id)); return setFocus(null);
      case "letgo": { stage.letGo(id); const before = change((x) => W.drop(x, id)); return note(`Відпущено: «${c.title}». Повернути можна ще 30 днів.`, before); }
      case "measure": case "cut": return setTopic({ kind: a, id });
    }
  }, [change, done, mover, note, stage]);

  const toggle = useCallback((id: string) => {
    if (now.current.pending) return;
    setTopic((t) => (t?.kind === "acts" && t.id === id ? null : { kind: "acts", id }));
  }, []);

  const cutNow = (id: string, drafts: { title: string; minutes: number }[]) => {
    const parts = drafts.map((p) => ({ ...p, id: `c${++n.current}-${Date.now()}` }));
    stage.saw(id, parts.map((p) => p.id));
    const title = W.find(now.current, id)!.title;
    note(`«${title}» розпиляно на ${parts.length}.`, change((w) => W.cut(w, id, parts)));
  };

  const shut = () => { if (topic?.kind === "over") change(() => topic.world); setTopic(null); };
  // Вибрали «Що зробити»: картка лягає за риску, поруч чотири виходи.
  const choose = (id: string) => setTopic({ kind: "over", id, world: change((w) => W.lay(w, id)) });
  const undo = (w: W.World) => { stage.finishAll(); change(() => w); setTopic(null); };
  const about = topic && "id" in topic ? W.find(world, topic.id) : undefined;
  const panel = (() => {
    if (!topic) return null;
    if (topic.kind === "note") return <Notice id={topic.key} text={topic.text} onUndo={() => undo(topic.world)} onGone={() => setTopic(null)} />;
    if (topic.kind === "chain") return (
      <Notice id={`${topic.id}${topic.fact}`} text="" onGone={() => setTopic(null)}>
        <div className="demo-chain">
          <CloseChain title={topic.title} guessMin={topic.guess} forecastMin={topic.forecast} factMin={topic.fact} brief={topic.brief} onUndo={() => undo(topic.world)}
            verdict={topic.fact === null ? null : Math.abs(topic.fact - topic.forecast) / topic.forecast <= 0.25 ? "Майстер відміряв рівно." : topic.fact < topic.forecast ? "Вийшло швидше. Майстер запамʼятав." : "Довше, ніж міряли. Наступну таку візьмемо довшою."}
            onSaid={(how) => { const fact = Math.max(5, Math.round((topic.forecast * { same: 1, longer: 1.4, quicker: 0.65 }[how]) / 5) * 5); change((w) => W.patch(w, topic.id, { minutes: fact })); setTopic({ ...topic, fact }); }} />
        </div>
      </Notice>
    );
    if (!about) return null;
    if (topic.kind === "refused") return <Refusal id={topic.key} fit={W.fit(world, about)!} onChoose={() => choose(topic.id)} onGone={() => setTopic(null)} />;
    if (topic.kind === "measure") return <Bargain card={about} quote={W.quote} onCut={(id) => setTopic({ kind: "cut", id })} onSkip={() => setTopic(null)} onSettle={(id, guessMin, minutes) => { change((w) => W.patch(w, id, { guessMin, minutes, blind: false })); setTopic(null); }} />;
    if (topic.kind === "cut") return <CutPanel card={about} onCut={cutNow} onCancel={shut} />;
    if (topic.kind === "over") {
      const f = W.fit(world, about)!;
      return <RoomOffer card={about} fit={f} swaps={W.swapsFor(world)} canForce={f.verdict === "over" && world.forced < 2}
        forceNote={f.verdict === "refused" ? "Стільки за день не береться зовсім." : world.forced < 2 ? `завтра метр коротший на ${short(-f.leftMin)}` : "Двічі на тиждень уже було. Сьогодні лише обмін."}
        onSwap={(_, out) => { stage.sound.play("swap"); change((w) => W.swap(w, out)); setTopic(null); }} onForce={() => { change(W.force); setTopic(null); }} onCut={(id) => setTopic({ kind: "cut", id })} onBack={shut} />;
    }
    return <CardActions card={about} actions={world.day.includes(about as W.Card) ? dayActs(about) : waterActs(about)} main={about.state === "done" ? null : world.day.includes(about as W.Card) ? "start" : about.state === "waiting" ? null : "today"} onAction={act} />;
  })();
  const openId = topic?.kind === "acts" || topic?.kind === "measure" || topic?.kind === "cut" ? topic.id : null;
  const running = focus ? W.find(world, focus) : null;

  return (
    <>
      <header className="demo-yard" ref={top}>
        <div className="demo-boats">{Object.entries(W.GOALS).map(([id, g]) => <Boat key={id} id={id} name={g.name} fill={world.hull[id]!.map((x) => Math.min(1, x / 3))} />)}</div>
      </header>
      <section className="demo-sheet" aria-label="Сьогодні">
        <div className="demo-head"><h1>Середа, 24 грудня</h1><DayLeft usedMin={W.used(world)} limitMin={W.limit(world)} /></div>
        <div className="demo-scroll">
          <DaySheet cards={world.day} limitMin={W.limit(world)} debtMin={world.debt} ppm={1.9} quick={(c) => (c.id === world.pending ? null : "done")} openId={openId ?? world.pending} onToggle={toggle} onAction={act}>
            <div className="demo-evening"><button type="button" className="demo-enough" onClick={() => note("День закрито. Решта почекає у воді.", change((w) => ({ ...w, day: w.day.filter((c) => c.state === "done"), water: [...w.day.filter((c) => c.state !== "done"), ...w.water], pending: null })))}>Досить на сьогодні</button></div>
          </DaySheet>
        </div>
      </section>
      <section className="demo-water" aria-label="Вода: усі справи">
        <form className="demo-add" data-flip="" onSubmit={(e) => { e.preventDefault(); const t = text.trim(); if (!t) return; change((w) => ({ ...w, water: [{ id: `n${Date.now()}`, title: t, minutes: 30, blind: true, guessMin: null, state: "open", goal: null }, ...w.water] })); setText(""); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Нова думка" placeholder="Кинь у воду, що в голові" autoComplete="off" enterKeyHint="done" />
          <button type="submit">Кинути</button>
        </form>
        <CardList zone="water" label="Вода: усі справи" cards={world.water} quick={quickWater} openId={openId} onToggle={toggle} onAction={act} sortable heading={(c, p) => (zoneName(c) !== zoneName(p) && (c.age || !p) ? zoneName(c) : null)} />
        {settings}
      </section>
      <ActionBar topic={topic ? `${topic.kind}${"key" in topic ? topic.key : topic.id}` : ""} cardId={topic && "id" in topic ? topic.id : null} onClose={shut}>{panel}</ActionBar>
      {running && <FocusCard card={running} onDone={(id) => { setFocus(null); done(id); }} onStop={(id) => act("stop", id)} />}
    </>
  );
}
const quickWater = (c: CardView): ActionId | null => (c.state === "waiting" ? null : "today");

function Boat({ id, name, fill }: { id: string; name: string; fill: number[] }) {
  const stage = useStage();
  const ref = useTarget(id);
  useEffect(() => stage.onEvent((e) => {
    if (e.type !== "stacked" || e.target !== id || stage.opts.level !== "full") return;
    ref.current?.animate([{ transform: "none" }, { transform: `translateY(${3 + 5 * e.weight}px) rotate(${1.5 + 2 * e.weight}deg)`, offset: 0.25 }, { transform: "translateY(-2px) rotate(-1deg)", offset: 0.6 }, { transform: "none" }], { duration: 380, easing: "ease-out" });
  }), [id, ref, stage]);
  return <div className="demo-boat"><div ref={ref}><Hull of={fill.length} fill={fill} className="demo-hull" /></div><span>{name}</span></div>;
}

function Settings(p: { theme: string; setTheme: (t: "night" | "day") => void; motion: string; setMotion: (m: MotionLevel | "system") => void; sound: { enabled: boolean; volume: number }; setSound: (s: { enabled: boolean; volume: number }) => void; onMany: () => void; onReset: () => void }) {
  const pick = (name: string, value: string, set: (v: never) => void, opts: [string, string][]) => (
    <fieldset><legend>{name}</legend>{opts.map(([v, t]) => <button type="button" key={v} className="tc-size" aria-pressed={value === v} onClick={() => set(v as never)}>{t}</button>)}</fieldset>
  );
  return (
    <details className="demo-set">
      <summary>Світло, рух і звук</summary>
      <div className="demo-set-in">
        {pick("Світло", p.theme, p.setTheme, [["night", "Синька, ніч"], ["day", "Калька, день"]])}
        {pick("Рух", p.motion, p.setMotion, [["system", "Як у системі"], ["full", "Повний"], ["calm", "Спокійний"], ["none", "Без руху"]])}
        <SoundSwitch on={p.sound.enabled} volume={p.sound.volume} onChange={(enabled, volume) => p.setSound({ enabled, volume })} />
        <div className="tc-acts">
          <button type="button" className="tc-btn" onClick={p.onMany}>Додати 60 справ</button>
          <button type="button" className="tc-btn" onClick={p.onReset}>Почати спочатку</button>
        </div>
        <p>Це проба карток, а не програма: справи вигадані, нічого не зберігається.</p>
        <p>Мишею або пальцем убік справу можна взяти й кинути на аркуш. Клавіші: Tab, стрілки, Enter відкриває дії, Ctrl+Enter виконує головну, Alt зі стрілкою міняє порядок, Esc закриває.</p>
      </div>
    </details>
  );
}

createRoot(document.getElementById("app")!).render(<StrictMode><App /></StrictMode>);
