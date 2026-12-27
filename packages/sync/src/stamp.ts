/**
 * Мітка часу поля: гібридний годинник, упакований у 20 знаків, які правильно
 * сортуються звичайним порівнянням рядків.
 *
 *   mmmmmmmmm ccc dddddddt
 *   9 знаків  3   8 знаків
 *   мілісекунди, лічильник, пристрій (7) і вкладка (1); усе в base36.
 *
 * Більша мітка перемагає. Лічильник розрізняє події в одній мілісекунді й
 * зберігає порядок «я бачив твою зміну, а потім зробив свою», навіть якщо
 * годинник пристрою відстає.
 */
export type Stamp = string;

const MS_LEN = 9;
const COUNTER_LEN = 3;
const DEVICE_LEN = 7;
export const NODE_LEN = 8;
export const STAMP_LEN = MS_LEN + COUNTER_LEN + NODE_LEN;
const COUNTER_MAX = 36 ** COUNTER_LEN - 1;
const STAMP_RE = /^[0-9a-z]{20}$/;
const NODE_RE = /^[0-9a-z]{8}$/;

/** Мітки, молодші за цю мить, означають «до появи облікового запису» і ніколи не перемагають справжніх. */
export const ANCIENT_MS = 1_000_000_000_000;

export function isStamp(value: unknown): value is Stamp {
  return typeof value === "string" && STAMP_RE.test(value);
}

export function packStamp(ms: number, counter: number, node: string): Stamp {
  if (!NODE_RE.test(node)) throw new Error("bad node id");
  const whole = Math.max(0, Math.floor(ms));
  return whole.toString(36).padStart(MS_LEN, "0") + counter.toString(36).padStart(COUNTER_LEN, "0") + node;
}

export function stampMs(stamp: Stamp): number {
  return parseInt(stamp.slice(0, MS_LEN), 36);
}

function stampCounter(stamp: Stamp): number {
  return parseInt(stamp.slice(MS_LEN, MS_LEN + COUNTER_LEN), 36);
}

/** Пристрій без вкладки: дві вкладки одного пристрою не сперечаються між собою. */
export function stampDevice(stamp: Stamp): string {
  return stamp.slice(MS_LEN + COUNTER_LEN, MS_LEN + COUNTER_LEN + DEVICE_LEN);
}

export function stampNode(stamp: Stamp): string {
  return stamp.slice(MS_LEN + COUNTER_LEN);
}

/** Найменша мітка вузла `node`, більша за `after`. */
export function stampAfter(after: Stamp, node: string): Stamp {
  const ms = stampMs(after);
  const counter = stampCounter(after);
  return counter >= COUNTER_MAX ? packStamp(ms + 1, 0, node) : packStamp(ms, counter + 1, node);
}

const HOUR = 3_600_000;

/**
 * Мітка для того, що програма зробила сама, без людини: одразу за версією, яку вона замінила, або
 * найдавніша, якщо не замінила нічого. Тож будь-яка справжня дія людини на іншому пристрої, про яку
 * тут ще не знають, перемагає. З двох таких самостійних змін перемагає пізніша.
 */
export function stampQuiet(over: Stamp | undefined, now: number, node: string): Stamp {
  if (over === undefined) return packStamp(Math.min(now / 1000, ANCIENT_MS - 1), 0, node);
  const next = stampAfter(over, node);
  const hours = Math.min(COUNTER_MAX, Math.floor((now - stampMs(over)) / HOUR));
  return stampMs(next) === stampMs(over) && hours > stampCounter(next) ? packStamp(stampMs(over), hours, node) : next;
}

/**
 * Хто перемагає. Однакова мітка з різним значенням можлива лише тоді, коли
 * сховище пристрою скопіювали; тоді вирішує саме значення, щоб усі дійшли одного.
 */
export function wins(aStamp: Stamp, aValue: string, bStamp: Stamp, bValue: string): boolean {
  if (aStamp !== bStamp) return aStamp > bStamp;
  return aValue > bValue;
}

export class HybridClock {
  /** Скільки додати до годинника пристрою, щоб дістати час сервера. */
  offset: number;
  private last: Stamp = "";

  constructor(
    readonly node: string,
    private readonly wall: () => number = Date.now,
    offset = 0,
  ) {
    this.offset = offset;
  }

  /** Виправлений теперішній час. */
  now(): number {
    return Math.floor(this.wall() + this.offset);
  }

  rawNow(): number {
    return this.wall();
  }

  tick(): Stamp {
    const fresh = packStamp(this.now(), 0, this.node);
    const ahead = this.last !== "" && this.last >= fresh;
    this.last = ahead ? stampAfter(this.last, this.node) : fresh;
    return this.last;
  }

  observe(stamp: Stamp): void {
    if (stamp > this.last) this.last = stamp;
  }

  /** Забути побачене й почати від `last`: потрібно після виправлення годинника. */
  rewind(last: Stamp): void {
    this.last = last;
  }
}
