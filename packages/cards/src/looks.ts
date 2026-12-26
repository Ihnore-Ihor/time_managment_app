import type { CardState, Look } from "./types";

/**
 * Характер руху для кожного матеріалу. Малюнок живе в CSS під `[data-look="…"]`,
 * тут тільки числа, які потрібні рушієві. Дані, жести й події від матеріалу не залежать.
 */
export interface LookFeel {
  /** Множник нахилу. 0 вимикає обертання: піксельний малюнок від нього кришиться. */
  tilt: number;
  /** Наскільки річ стискається під час удару та польоту. */
  squash: number;
  /** Крок сітки в пікселях, до якого прилипає рух. 0 означає плавно. */
  grid: number;
  /** Кадри на секунду для дрібних рухів. 0 означає без обмеження. */
  fps: number;
}

export const FEEL: Record<Look, LookFeel> = {
  idea: { tilt: 0, squash: 0.9, grid: 3, fps: 24 },
  plan: { tilt: 1, squash: 0.35, grid: 0, fps: 0 },
  done: { tilt: 0.7, squash: 0.12, grid: 0, fps: 0 },
};

/** Матеріал картки: зроблене завжди дерево, решта залежить від місця. */
export const lookOf = (state: CardState, place: "idea" | "plan"): Look => (state === "done" ? "done" : place);

/** Довжина колоди: частка ширини води. Довша справа довша, найдовша займає все. */
export const logShare = (minutes: number): number => Math.min(1, Math.max(0.5, 0.42 + minutes / 330));

/**
 * Скільки пікселів треба, щоб назва влізла: коротка в один рядок, довга у два.
 * Лічимо за середньою шириною знака. `info` є довжиною рядка під колодою.
 */
export const logNeed = (title: string, info = 0): number => {
  const longest = title.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
  const chars = title.length <= 17 ? title.length : Math.max(title.length * 0.56, longest + 1, 17);
  return Math.ceil(Math.max(chars * 10.4 + 78, info * 7.7 + 26));
};

/** Розмір колоди у воді такої ширини. */
export const logSize = (width: number, e: { title: string; minutes: number }) => {
  const w = Math.min(width, Math.max(width * logShare(e.minutes), logNeed(e.title)));
  return { w, h: e.title.length * 10.4 + 78 > w ? 63 : 48 };
};

export const seedOf = (id: string): number => {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
};
