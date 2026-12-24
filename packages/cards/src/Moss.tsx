import { memo } from "react";
import type { AgeStage } from "./types";

/** Жмутки моху: одна форма на сторінку, картки лише посилаються на неї. */
export function MossDefs() {
  return (
    <svg className="tc-defs" aria-hidden="true" width="0" height="0">
      <defs>
        <g id="tc-moss-0"><path d="M-13 1 -10-5 -6-4 -3-10 2-7 5-11 9-5 13-4 14 1Z" className="tc-moss-a" /><path d="M-8 1-5-4 0-5 4-3 7 1Z" className="tc-moss-b" /></g>
        <g id="tc-moss-1"><path d="M-10 1-9-4-4-8 1-6 4-9 8-3 11 1Z" className="tc-moss-a" /><path d="M-3 1 1-4 6-1 7 1Z" className="tc-moss-b" /></g>
        <g id="tc-moss-2"><path d="M-17 1-14-3-9-3-7-8-2-6 1-13 6-8 11-7 13-2 17 1Z" className="tc-moss-a" /><path d="M-10 1-6-4 1-7 6-3 10 1Z" className="tc-moss-b" /></g>
        <g id="tc-mosspx-0"><path d="M-12 0V-6H-9V-9H-3V-6H0V-12H6V-9H9V-3H12V0Z" className="tc-moss-a" /><path d="M-6 0V-3H0V-6H3V-3H6V0Z" className="tc-moss-b" /></g>
        <g id="tc-mosspx-1"><path d="M-9 0V-3H-6V-9H0V-6H6V-3H9V0Z" className="tc-moss-a" /><path d="M-3 0V-3H3V0Z" className="tc-moss-b" /></g>
        <g id="tc-mosspx-2"><path d="M-15 0V-3H-12V-6H-9V-9H-3V-15H3V-12H6V-6H12V-3H15V0Z" className="tc-moss-a" /><path d="M-9 0V-3H-3V-9H0V-3H6V0Z" className="tc-moss-b" /></g>
      </defs>
    </svg>
  );
}

export const seedOf = (id: string) => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Мох росте знизу й з боків. Та сама картка завжди обростає однаково. */
export const Moss = memo(function Moss({ id, stage, pixel }: { id: string; stage: AgeStage; pixel: boolean }) {
  if (stage === "fresh") return null;
  let s = seedOf(id) % 2147483647 || 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const n = stage === "mossy" ? 5 : 13;
  const px = pixel ? "tc-mosspx-" : "tc-moss-";
  const at = Array.from({ length: n }, (_, i) => {
    const k = Math.floor(rnd() * 3);
    // Росте від правого краю, щоб не закрити зарубки часу ліворуч.
    const x = stage === "mossy" ? 52 + rnd() * 46 : 26 + ((i + rnd() * 0.9) / n) * 74;
    return <use key={i} href={`#${px}${k}`} x={`${x.toFixed(1)}%`} y="100%" />;
  });
  const side = stage === "sunken" ? [0, 1, 2].map((i) => <use key={`s${i}`} href={`#${px}${i}`} x="0" y="0" style={{ transform: `translateY(${22 + i * 26}%) rotate(90deg)` }} />) : null;
  return <svg className="tc-moss" aria-hidden="true">{at}{side}</svg>;
});
