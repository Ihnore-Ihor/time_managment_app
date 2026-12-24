/** Дані, які компоненти отримують готовими. Жодне число тут не рахується: це робить packages/rules. */

export type CardState = "idle" | "planned" | "running" | "paused" | "waiting";

/** Стадія старіння: свіжа, обросла, занурена. Пороги вирішують правила. */
export type AgeStage = "fresh" | "mossy" | "sunken";

export interface RibRef {
  id: string;
  /** Напрямок, до якого належить справа. */
  name: string;
  /** Номер вимпела 1…8: форма відрізняє напрямки без кольору. */
  mark: number;
}

export interface CardPart {
  id: string;
  title: string;
  minutes: number;
  done: boolean;
}

export interface CardView {
  id: string;
  title: string;
  /** Скільки місця займає картка: прогноз у хвилинах. */
  minutes: number;
  state: CardState;
  /** Оцінки ще немає, `minutes` взято навмання. */
  blind?: boolean;
  guessMin?: number | null;
  /** Звичайний діапазон для таких справ. */
  range?: readonly [number, number] | null;
  rib?: RibRef | null;
  heavy?: boolean;
  age?: { days: number; stage: AgeStage } | null;
  /** Мить початку й уже набігле раніше. Лічильник ніде не зберігається. */
  timer?: { startedAt: number | null; spentMs: number } | null;
  /** Розрізана картка: скріплена стопка. */
  parts?: readonly CardPart[] | null;
  /** Готовий короткий текст строку: «завтра», «до пʼятниці». */
  due?: string | null;
}

export type FitVerdict = "fits" | "tight" | "over" | "refused";

/** Відповідь правил на питання «чи влізе». */
export interface Fit {
  verdict: FitVerdict;
  /** Скільки буде взято після цієї дії. */
  afterMin: number;
  /** Скільки лишиться до межі; відʼємне означає перебір. */
  leftMin: number;
}

export interface HoldItem {
  id: string;
  minutes: number;
  done?: boolean;
  heavy?: boolean;
}

export interface HoldLoad {
  usedMin: number;
  limitMin: number;
  /** Стеля, вище якої правила не пускають (зазвичай 125 % межі). */
  ceilingMin: number;
  items: readonly HoldItem[];
}

export type MoveVia = "drag" | "button" | "key";

export interface MoveIntent {
  cardId: string;
  from: string;
  to: string;
  /** Місце в списку або null, якщо «в кінець». */
  index: number | null;
  fit: Fit | null;
  via: MoveVia;
}

export type ActionId =
  | "today"
  | "takeoff"
  | "done"
  | "start"
  | "stop"
  | "guess"
  | "cut"
  | "parts"
  | "letgo"
  | "open"
  | "up"
  | "down";

/** Ланцюжок підрахунку під час закриття. Чого немає, того не показуємо. */
export interface CloseStory {
  guessMin?: number | null;
  forecastMin?: number | null;
  factMin?: number | null;
  verdict?: "near" | "longer" | "quicker" | null;
  /** Куди летить згорнута картка: id, зареєстрований через useTarget. */
  target?: string;
  /** На що перетворюється картка. «bone» лише там, де на екрані є риба. */
  token?: "chip" | "bone";
  /** Примусово коротка версія. */
  brief?: boolean;
}

/** Відповідь правил на оцінку людини. */
export interface Quote {
  minutes: number;
  range?: readonly [number, number] | null;
  /** Схожа справа з минулого, якою пояснюється прогноз. */
  example?: { title: string; minutes: number } | null;
}

export type MotionLevel = "full" | "calm" | "none";
