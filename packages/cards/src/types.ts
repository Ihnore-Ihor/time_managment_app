/** Дані, які компоненти отримують готовими. Жодне число тут не рахується: це робить packages/rules. */

/** Чим намальовано справу. Випливає з її стану, ніколи не з вибору вигляду. */
export type Look = "idea" | "plan" | "done";

export type CardState = "open" | "waiting" | "running" | "paused" | "done";

/** Стадія старіння, ті самі слова, що в packages/rules (`stageOf`). Пороги вирішують правила. */
export type AgeStage = "fresh" | "faded" | "stale";

/** Човен і відсік, до якого належить справа. */
export interface GoalRef {
  id: string;
  /** Назва цілі: «Диплом». */
  name: string;
  /** Назва напрямку: «Текст». */
  part?: string | null;
  /** Номер відсіку від корми, з нуля. */
  index?: number | null;
  /** Скільки відсіків у човні. */
  of?: number | null;
}

export interface CardView {
  id: string;
  title: string;
  /** Скільки місця займає картка: прогноз, а для зробленої скільки вийшло. */
  minutes: number;
  state: CardState;
  goal?: GoalRef | null;
  /** Людина ще не міряла, `minutes` взято навмання. */
  blind?: boolean;
  guessMin?: number | null;
  /** Перший крок, показуємо в смужці дій. */
  firstStep?: string | null;
  age?: { days: number; stage: AgeStage } | null;
  /** Мить початку й уже набігле раніше. Лічильник ніде не зберігається. */
  timer?: { startedAt: number | null; spentMs: number } | null;
  /** Готовий короткий текст строку: «завтра», «до пʼятниці». */
  due?: string | null;
  /**
   * Скільки написати на картці, якщо це не те саме, що місце: третя важка справа займає більше, ніж триває.
   * null: не писати нічого.
   */
  faceMin?: number | null;
  /** Коротке слово перед ціллю: «Шматок», коли на день узято лише частину справи. */
  tag?: string | null;
  /** Готове слово про справу у воді замість власного: «спить до 3 січня», «ціль спить». */
  word?: string | null;
  /** Одне запитання від програми просто на картці: «Поверталась тричі. Чому?». Дотик віддає дію `ask`. */
  ask?: string | null;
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

export type ActionId = "today" | "takeoff" | "done" | "reopen" | "start" | "stop" | "measure" | "cut" | "letgo" | "open" | "up" | "down" | "ask";

/** Що показати, коли справу закрито. */
export interface CloseStory {
  /** Куди летить дошка: id, зареєстрований через useTarget або stage.addTarget. Без нього дошка лишається на аркуші. */
  target?: string | null;
  /** Примусово коротка (true) або повна (false) версія. */
  brief?: boolean;
}

/** Відповідь правил на оцінку людини. */
export interface Quote {
  minutes: number;
  /** Схожа справа з минулого, якою пояснюється прогноз. */
  example?: { title: string; guessMin?: number | null; minutes: number } | null;
}

export type MotionLevel = "full" | "calm" | "none";
