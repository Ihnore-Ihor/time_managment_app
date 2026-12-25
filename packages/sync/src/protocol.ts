/**
 * Мова, якою говорять клієнт і сервер. Файл спільний для обох боків.
 *
 * Сервер не заглядає у значення полів: для нього це непрозорий рядок (JSON).
 * Тому нові поля й колекції не потребують змін на сервері, а шифрування
 * вмісту можна додати згодом, не чіпаючи сервера.
 */
import { isStamp, type Stamp } from "./stamp.ts";

export const PROTOCOL_VERSION = 1;

export const LIMITS = {
  /** Одне значення поля, байтів. */
  valueBytes: 64 * 1024,
  /** Усі поля одного запису разом, байтів. */
  recordBytes: 1024 * 1024,
  fieldsPerRecord: 100,
  opsPerRequest: 2000,
  /** Тіло запиту синхронізації, байтів. */
  syncBodyBytes: 1024 * 1024,
  /** Тіло будь-якого іншого запиту, байтів. */
  smallBodyBytes: 4 * 1024,
  /** Відповідь синхронізації ділиться на частини приблизно такого розміру. */
  pageBytes: 1024 * 1024,
  pageRecords: 1000,
  /** Уся база однієї людини, байтів. */
  personBytes: 50 * 1024 * 1024,
  /** Скільки записів одна людина може змінити на сервері за добу. */
  recordsPerDay: 15_000,
  devices: 12,
  people: 50,
  activeInvites: 20,
  name: 40,
  inviteDays: 7,
  linkMinutes: 10,
  /** Скільки підключень Claude тримає одна людина; зайве найдавніше зникає. */
  agents: 6,
  /** Наскільки годинник пристрою може розходитися з годинником сервера. */
  clockToleranceMs: 60_000,
} as const;

/** Мова, якою програма говорить із людиною. */
export type Language = "uk" | "en";

/** Поле, яке означає «видалено». Рядок у базі лишається, щоб інші пристрої дізналися. */
export const DELETED = "deleted";
/** Колекція, куди сервер кладе програлу версію довгої нотатки. */
export const CONFLICTS = "conflicts";

const COLL_RE = /^[a-z][A-Za-z0-9]{0,31}$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:@~-]{0,239}$/;
const FIELD_RE = /^[a-z][A-Za-z0-9_]{0,47}$/;

/** Одна зміна одного поля. Імена короткі, бо їх буває тисячі в одному запиті. */
export interface Op {
  /** Колекція. */
  c: string;
  /** Ідентифікатор запису. */
  i: string;
  /** Поле. */
  f: string;
  /** Значення: рядок JSON. */
  v: string;
  /** Мітка часу. */
  s: Stamp;
  /** Мітка версії, яку ця зміна замінила; порожньо, якщо поля на сервері ще не було. */
  b: Stamp | "";
  /** 1: якщо хтось інший водночас змінив це поле, зберегти обидві версії. */
  k?: 1;
}

/** Змінені поля одного запису: поле → [значення, мітка]. */
export interface RecordChange {
  c: string;
  i: string;
  f: Record<string, [value: string, stamp: Stamp]>;
}

export interface SyncRequest {
  v: number;
  /** Виправлений годинник пристрою в мить надсилання. */
  clock: number;
  /** Останній номер зміни, який пристрій уже має. */
  cursor: number;
  ops: Op[];
}

export interface RejectedOp {
  c: string;
  i: string;
  f: string;
  s: Stamp;
  reason: OpProblem;
}

export interface SyncResponse {
  now: number;
  cursor: number;
  /** Є ще зміни, запитати знову. */
  more: boolean;
  /** Сервер пам'ятає менше, ніж пристрій: пристрій має надіслати все заново. */
  reset?: true;
  changes: RecordChange[];
  rejected: RejectedOp[];
}

export type ErrorCode =
  | "bad-request"
  | "not-found"
  | "too-large"
  | "unauthorized"
  | "revoked"
  | "blocked"
  | "forbidden"
  | "rate-limited"
  | "daily-limit"
  | "storage-full"
  | "clock"
  | "update-required"
  | "bad-code"
  | "expired-code"
  | "used-code"
  | "bad-recovery"
  | "too-many-devices"
  | "too-many-people"
  | "too-many-invites"
  | "last-owner"
  | "not-ready"
  | "push-failed"
  | "server";

export interface ErrorBody {
  error: { code: ErrorCode; message: string; now?: number; wipe?: boolean; retryAfter?: number };
}

export type OpProblem = "shape" | "name" | "value" | "value-size" | "record-size" | "stamp";

export function isCollection(value: unknown): value is string {
  return typeof value === "string" && COLL_RE.test(value);
}
export function isRecordId(value: unknown): value is string {
  return typeof value === "string" && ID_RE.test(value);
}
export function isField(value: unknown): value is string {
  // Назви на кшталт constructor або toString є в кожного об'єкта й плутали б код.
  return typeof value === "string" && FIELD_RE.test(value) && !(value in {});
}

const encoder = new TextEncoder();

/** Перевірка однієї зміни. Клієнт робить її перед записом, сервер перед прийомом. */
export function opProblem(op: unknown): OpProblem | null {
  if (typeof op !== "object" || op === null) return "shape";
  const { c, i, f, v, s, b, k } = op as Partial<Op>;
  if (!isCollection(c) || !isRecordId(i) || !isField(f)) return "name";
  if (typeof v !== "string") return "value";
  if (v.length > LIMITS.valueBytes || encoder.encode(v).length > LIMITS.valueBytes) return "value-size";
  if (!isStamp(s) || (b !== "" && !isStamp(b))) return "stamp";
  if (k !== undefined && k !== 1) return "shape";
  return null;
}
