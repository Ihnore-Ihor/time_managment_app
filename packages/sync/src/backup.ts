/**
 * Копія всіх даних у файл і назад. Файл містить усе, що є на пристрої, разом
 * із мітками часу, тож повернення зливає, а не затирає. Ключів доступу у
 * файлі немає ніколи.
 */
import { isCollection, isField, isRecordId, LIMITS } from "./protocol.ts";
import { byteLength } from "./bytes.ts";
import { isStamp, packStamp, stampMs, stampNode, type Stamp } from "./stamp.ts";
import { isAlive, mergeRecord, type Rec } from "./record.ts";
import type { Schema, Store } from "./store.ts";

const FORMAT = "time-app-backup";
const VERSION = 1;

interface BackupFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  /** Скільки записів у файлі: обрізаний файл видно одразу. */
  count: number;
  /** колекція → запис → поле → [значення, мітка часу]. */
  data: Record<string, Record<string, Record<string, [value: unknown, stamp: Stamp]>>>;
}

export type BackupProblem = "not-a-backup" | "newer-version" | "damaged";

export class BackupError extends Error {
  constructor(readonly code: BackupProblem) {
    super(code);
    this.name = "BackupError";
  }
}

export interface ImportResult {
  /** Скільки записів було у файлі. */
  total: number;
  /** Скількох на пристрої не було зовсім. */
  added: number;
  /** Скільки наявних змінилося. */
  changed: number;
  /** Скільки лишилося не такими, як у файлі, бо тут вони новіші або видалені згодом. */
  kept: number;
}

export function exportBackup<S extends Schema>(store: Store<S>): string {
  const data: BackupFile["data"] = {};
  let count = 0;
  for (const record of store.allRecords()) {
    count++;
    const fields: Record<string, [unknown, Stamp]> = {};
    for (const [name, field] of Object.entries(record.f)) fields[name] = [JSON.parse(field.v), field.s];
    (data[record.c] ??= {})[record.i] = fields;
  }
  const file: BackupFile = {
    format: FORMAT,
    version: VERSION,
    exportedAt: new Date(store.now()).toISOString(),
    count,
    data,
  };
  return JSON.stringify(file, null, 1);
}

function parseBackup(text: string): Rec[] {
  let file: Partial<BackupFile> | null;
  try {
    file = JSON.parse(text) as Partial<BackupFile> | null;
  } catch {
    throw new BackupError("not-a-backup");
  }
  if (typeof file !== "object" || file === null || file.format !== FORMAT) throw new BackupError("not-a-backup");
  if (typeof file.version !== "number" || file.version > VERSION) throw new BackupError("newer-version");
  if (typeof file.data !== "object" || file.data === null) throw new BackupError("damaged");
  const records: Rec[] = [];
  for (const [c, coll] of Object.entries(file.data)) {
    if (!isCollection(c) || typeof coll !== "object" || coll === null) throw new BackupError("damaged");
    for (const [i, fields] of Object.entries(coll)) {
      if (!isRecordId(i) || typeof fields !== "object" || fields === null) throw new BackupError("damaged");
      const record: Rec = { c, i, f: {} };
      for (const [name, pair] of Object.entries(fields)) {
        if (!isField(name) || !Array.isArray(pair) || pair.length !== 2 || !isStamp(pair[1])) {
          throw new BackupError("damaged");
        }
        const v = JSON.stringify(pair[0] ?? null);
        if (byteLength(v) > LIMITS.valueBytes) throw new BackupError("damaged");
        record.f[name] = { v, s: pair[1] };
      }
      records.push(record);
    }
  }
  if (records.length !== file.count) throw new BackupError("damaged");
  return records;
}

/**
 * Додати дані з файла: для кожного поля перемагає новіше, хай де воно лежить, тож нічого не губиться.
 * Якщо час у файлі неможливий (мітка з майбутнього), лишається те, що є тут.
 * «Повернути, як у файлі» робить `backTo` у правилах: там відомо, що вже прожито.
 *
 * Файл перевіряється весь ще до першої зміни.
 */
export async function importBackup<S extends Schema>(
  store: Store<S>,
  text: string,
): Promise<ImportResult> {
  const records = parseBackup(text);
  const mine = new Map<string, Rec>();
  for (const record of store.allRecords()) mine.set(`${record.c}/${record.i}`, record);

  const now = store.now();
  const incoming: Rec[] = [];
  let added = 0;
  let changed = 0;
  let kept = 0;
  for (const record of records) {
    const current = mine.get(`${record.c}/${record.i}`);
    const fields: Rec["f"] = {};
    for (const [name, field] of Object.entries(record.f)) {
      const have = current?.f[name];
      if (have?.v === field.v && have.s >= field.s) continue;
      // Мітка з майбутнього: годинник того пристрою поспішав, і справжнього часу вже не дізнатися.
      // Тому таке поле лише заповнює порожнє місце, а наявного не перекриває.
      if (stampMs(field.s) > now) {
        if (!have) fields[name] = { v: field.v, s: packStamp(now, 0, stampNode(field.s)) };
      }
      else if (!have || field.s > have.s) fields[name] = field;
    }
    if (current) {
      const quiet = store.quietOf(record.c);
      const after = mergeRecord(current, { ...record, f: fields });
      const differs = Object.entries(record.f).some(([name, field]) => !quiet.has(name) && after.f[name]!.v !== field.v);
      if (differs || (isAlive(record, quiet) && !isAlive(after, quiet))) kept++;
    }
    if (Object.keys(fields).length === 0) continue;
    if (current) changed++;
    else added++;
    incoming.push({ c: record.c, i: record.i, f: fields });
  }
  await store.importRecords(incoming);
  return { total: records.length, added, changed, kept };
}
