/**
 * Шкіра картки: лише вигляд і характер руху. Дані, жести, клавіатура й події однакові для всіх.
 * Малюнок живе в CSS під `[data-skin="<id>"]`, тут тільки числа, які потрібні рушієві.
 */
export interface Skin {
  id: string;
  /** Множник нахилу. 0 вимикає обертання: піксельний малюнок від нього кришиться. */
  tilt: number;
  /** Наскільки картка стискається й розтягується під час удару та польоту. */
  squash: number;
  /** Крок сітки в пікселях, до якого прилипає рух. 0 означає плавно. */
  grid: number;
  /** Кадри на секунду для дрібних рухів. 0 означає без обмеження. */
  fps: number;
}

export const painted: Skin = { id: "painted", tilt: 1, squash: 0.35, grid: 0, fps: 0 };
export const pixel: Skin = { id: "pixel", tilt: 0, squash: 1, grid: 3, fps: 24 };

export const skins = { painted, pixel } as const;
