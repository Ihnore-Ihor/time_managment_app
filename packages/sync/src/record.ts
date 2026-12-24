/** Запис на пристрої та правила злиття двох його копій. */
import { DELETED } from "./protocol.ts";
import { wins, type Stamp } from "./stamp.ts";

export interface Field {
  /** Значення: рядок JSON. */
  v: string;
  s: Stamp;
  /**
   * Є лише в полі, якого сервер ще не підтвердив: мітка серверної версії,
   * яку воно замінило, або "" для нового поля. Немає `b` означає «збігається із сервером».
   */
  b?: Stamp | "";
  /** Сервер відмовився прийняти це значення; не надсилати, доки його не змінять. */
  x?: 1;
}

export interface Rec {
  c: string;
  i: string;
  f: Record<string, Field>;
}

export function recordKey(coll: string, id: string): string {
  return `${coll}/${id}`;
}

export function isDirty(field: Field): boolean {
  return field.b !== undefined;
}

export function mustSend(field: Field): boolean {
  return field.b !== undefined && field.x !== 1;
}

/** Комутативне: порядок злиття не змінює результату. */
export function mergeField(a: Field, b: Field): Field {
  if (a.s === b.s && a.v === b.v) {
    // Хтось уже дістав підтвердження саме цієї версії.
    return isDirty(a) ? b : a;
  }
  return wins(a.s, a.v, b.s, b.v) ? a : b;
}

export function mergeRecord(a: Rec | undefined, b: Rec): Rec {
  if (!a) return b;
  const fields: Record<string, Field> = { ...a.f };
  for (const [name, field] of Object.entries(b.f)) {
    const mine = fields[name];
    fields[name] = mine ? mergeField(mine, field) : field;
  }
  return { c: b.c, i: b.i, f: fields };
}

/**
 * Видалення проти зміни: перемагає пізніша дія. Якщо картку видалили на одному
 * пристрої, а потім змінили на іншому, який про видалення не знав, картка
 * повертається, і праця не зникає. «Тихі» поля (наприклад, порядок) не рахуються.
 */
export function isAlive(record: Rec, quiet: ReadonlySet<string>): boolean {
  const deleted = record.f[DELETED];
  if (!deleted || deleted.v !== "true") return true;
  for (const [name, field] of Object.entries(record.f)) {
    if (name !== DELETED && !quiet.has(name) && field.s > deleted.s) return true;
  }
  return false;
}
