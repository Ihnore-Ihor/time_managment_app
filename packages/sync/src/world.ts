/**
 * Міст між правилами гри (packages/rules) і сховищем із синхронізацією.
 *
 * Правила бачать звичайний `World` і повертають зміни; тут зміни лягають у
 * сховище по полях, а чужі зміни з'являються новим `World`. Окремий вхід
 * `@app/sync/world`, щоб саме сховище не залежало від правил.
 */
import type { Card, Change, Check, TableName, World } from "../../rules/src/types.ts";
import { roughOf } from "../../rules/src/forecast.ts";
import { linksOf } from "../../rules/src/when.ts";
import { emptyDay, emptyWeek, newCard, newDirection, newGoal, newMe, emptyWorld } from "../../rules/src/world.ts";
import { importBackup } from "./backup.ts";
import { CONFLICTS } from "./protocol.ts";
import { MemoryStorage } from "./storage.ts";
import { Store, type CollectionOptions, type Entity, type StoreChange, type StoreOptions, type Tx } from "./store.ts";
import { count, t } from "../../lang/src/index.ts";
import { durRange, hhmm, paceWords, repeatWords } from "../../lang/src/days.ts";

type Row<T extends TableName> = Omit<World[T][string], "id">;
type Rows = { [T in TableName]: Row<T> };

/** Програла версія тексту, який водночас змінили на двох пристроях. */
export interface Conflict {
  of: { coll: string; id: string; field: string };
  value: string;
}

export interface WorldSchema extends Rows {
  me: Omit<World["me"], "id">;
  conflicts: Conflict;
}

const TABLES: readonly TableName[] = ["goals", "directions", "cards", "placements", "sessions", "days", "weeks", "says"];

/** Без цих полів запис не має сенсу: такий приходить уламком після стирання назавжди. */
const REQUIRED: { readonly [T in TableName]: readonly (keyof Row<T> & string)[] } = {
  goals: ["title"], directions: ["goalId"], cards: ["title"], placements: ["cardId", "day"],
  sessions: ["cardId", "start"], days: [], weeks: [], says: ["day", "move"],
};

const START = { at: 0, zone: "UTC" };

/** Типові значення беремо з самих правил: нове поле картки з'явиться у старих картках без окремої праці. */
function defaultsOf(change: Change): object {
  const { id: _id, title: _title, ...rest } = change.set as Record<string, unknown>;
  return rest;
}

function collections(): { [C in keyof WorldSchema & string]?: CollectionOptions<WorldSchema[C]> } {
  const { goalId: _goal, ...direction } = defaultsOf(newDirection(START, "", "", "")) as Record<string, unknown>;
  const { id: _day, ...day } = emptyDay("");
  const { id: _week, ...week } = emptyWeek("");
  const { id: _me, ...me } = newMe();
  return {
    cards: {
      defaults: defaultsOf(newCard(emptyWorld(), START, "", "")) as Partial<WorldSchema["cards"]>,
      keepBoth: ["firstStep", "doneWhen"],
      quiet: ["order", "touchedAt", "touchedDay"],
    },
    goals: {
      defaults: defaultsOf(newGoal(START, "", "")) as Partial<WorldSchema["goals"]>,
      keepBoth: ["why", "doneWhen"],
      quiet: ["order"],
    },
    directions: { defaults: direction as Partial<WorldSchema["directions"]>, quiet: ["order"] },
    days: { defaults: day },
    weeks: { defaults: week },
    me: { defaults: me },
  };
}

/**
 * Підпункти картки в сховищі є окремими полями `check_<id>`, а не одним
 * списком: інакше дві позначки «зроблено», поставлені на різних пристроях,
 * затирали б одна одну.
 */
const CHECK = "check_";
type StoredCheck = { title: string; done: boolean; n: number } | null;

function checksToFields(checks: readonly Check[], current: object | undefined): Record<string, StoredCheck> {
  const out: Record<string, StoredCheck> = {};
  for (const name of Object.keys(current ?? {})) if (name.startsWith(CHECK)) out[name] = null;
  checks.forEach((check, n) => (out[CHECK + check.id] = { title: check.title, done: check.done, n }));
  return out;
}

function cardOf(stored: Entity<WorldSchema["cards"]>): Card {
  const card: Record<string, unknown> = {};
  const checks: (Check & { n: number })[] = [];
  for (const [name, value] of Object.entries(stored)) {
    if (!name.startsWith(CHECK)) card[name] = value;
    else if (value !== null) checks.push({ id: name.slice(CHECK.length), ...(value as unknown as NonNullable<StoredCheck>) });
  }
  checks.sort((a, b) => a.n - b.n || (a.id < b.id ? -1 : 1));
  card["checks"] = checks.map(({ id, title, done }) => ({ id, title, done }));
  return card as unknown as Card;
}

export class WorldStore {
  private current: World;
  /** Картка зі сховища → картка для правил: незмінені картки лишаються тими самими об'єктами. */
  private readonly cards = new WeakMap<object, Card>();
  private readonly listeners = new Set<(change: StoreChange) => void>();

  private constructor(readonly store: Store<WorldSchema>) {
    this.current = this.build(new Set([...TABLES, "me"]), emptyWorld());
    // Світ перебудовуємо раніше, ніж дізнаються екрани.
    store.subscribe((change) => {
      this.current = this.build(change.collections, this.current);
      for (const listener of [...this.listeners]) listener(change);
    });
  }

  static async open(options: Omit<StoreOptions<WorldSchema>, "collections">): Promise<WorldStore> {
    return new WorldStore(await Store.open<WorldSchema>({ ...options, collections: collections() }));
  }

  /** Той самий об'єкт, доки нічого не змінилося; незмінені таблиці теж ті самі. */
  world(): World {
    return this.current;
  }

  subscribe(listener: (change: StoreChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Записати зміни, які повернули правила. Одна дія людини є одним викликом.
   * `byItself`: змінила не людина, а програма на початку дня; див. `Store.mutate`.
   */
  apply(changes: readonly Change[], options: { byItself?: boolean } = {}): Promise<void> {
    if (changes.length === 0) return Promise.resolve();
    return this.store.mutate((tx) => {
      for (const change of changes) this.write(tx, change);
    }, options);
  }

  private write(tx: Tx<WorldSchema>, change: Change): void {
    const how = change.byRule ? { byItself: true } : undefined;
    if (change.table !== "cards") {
      tx.set(change.table, change.id, change.set as never, how);
      return;
    }
    const { checks, ...set } = change.set;
    tx.set("cards", change.id, {
      ...set,
      ...(checks && checksToFields(checks, tx.get("cards", change.id))),
    }, how);
  }

  /** Тексти, які чекають на вибір людини. */
  conflicts(): readonly Entity<Conflict>[] {
    return this.store.list(CONFLICTS);
  }

  /** Людина обрала: повернути програлу версію або лишити, як є. */
  resolveConflict(id: string, take: "saved" | "current"): Promise<void> {
    return this.store.mutate((tx) => {
      const conflict = tx.get(CONFLICTS, id);
      if (!conflict) return;
      const { coll, id: record, field } = conflict.of;
      // Сервер кладе значення так, як воно лежало в полі.
      if (take === "saved") tx.set(coll as "cards", record, { [field]: conflict.value });
      tx.purge(CONFLICTS, id);
    });
  }

  /** Стерти запис назавжди, разом із вмістом на сервері та інших пристроях. */
  purge(table: TableName, id: string): Promise<void> {
    return this.store.mutate((tx) => tx.purge(table, id));
  }

  private build(changed: ReadonlySet<string>, before: World): World {
    const next: World = { ...before };
    let any = false;
    if (changed.has("me")) {
      next.me = { ...newMe(), ...this.store.get("me", "me"), id: "me" };
      any = true;
    }
    for (const table of TABLES) {
      if (!changed.has(table)) continue;
      const required = REQUIRED[table] as readonly string[];
      const rows: Record<string, unknown> = Object.create(null);
      for (const row of this.store.list(table)) {
        const fields = row as unknown as Record<string, unknown>;
        if (required.some((name) => fields[name] === undefined || fields[name] === null)) continue;
        rows[row.id] = table === "cards" ? this.card(row as Entity<WorldSchema["cards"]>) : row;
      }
      (next as unknown as Record<string, unknown>)[table] = rows;
      any = true;
    }
    return any ? next : before;
  }

  private card(stored: Entity<WorldSchema["cards"]>): Card {
    let card = this.cards.get(stored);
    if (!card) this.cards.set(stored, (card = cardOf(stored)));
    return card;
  }
}

/** Світ, яким він був у файлі копії, і коли її зроблено. Даних пристрою не торкається. */
export async function openBackup(text: string): Promise<{ at: number | null; world: World }> {
  const store = await WorldStore.open({ storage: new MemoryStorage() });
  await importBackup(store.store, text);
  const at = Date.parse(String((JSON.parse(text) as { exportedAt?: unknown }).exportedAt));
  return { at: Number.isNaN(at) ? null : at, world: store.world() };
}

/** Усі справи звичайним текстом (Markdown): щоб прочитати без програми. */
export function worldToText(world: World): string {
  const lines: string[] = [t("# Мої справи", "# My tasks"), ""];
  const cards = Object.values(world.cards).filter((card) => card.state !== "split");
  const order = <T extends { order: string; id: string }>(a: T, b: T) =>
    a.order < b.order ? -1 : a.order > b.order ? 1 : a.id < b.id ? -1 : 1;
  // Рядок людини не має перетворитися на заголовок чи список.
  const plain = (text: string) => text.replace(/\s+/g, " ").trim();
  /** На що чекає: назви справ чи цілей або слова людини, і скільки днів після того. */
  const after = (w: NonNullable<Card["when"]>) => {
    const on = (w.id ? linksOf(w).map((id) => (world.cards[id] ?? world.goals[id])?.title) : [w.what]).filter((x): x is string => !!x).map(plain).join(", ");
    return on && t(`чекає на: ${on}`, `waits for: ${on}`) + (w.gap ? t(", ще ", ", plus ") + count(w.gap, ["день", "дні", "днів"], ["day", "days"]) + t(" після", "") : "");
  };
  const line = (card: Card) => {
    const mark = card.state === "done" ? "x" : " ", rough = roughOf(card);
    const extra = [
      rough ? durRange(rough.from, rough.to) : card.estimateMin ? t(`${card.estimateMin} хв`, `${card.estimateMin} min`) : "", card.due ? t(`до ${card.due}`, `by ${card.due}`) : "",
      card.at ? `${card.at.day}${card.at.noHour ? "" : ` ${hhmm(card.at.min)}`}${card.at.to ? ` – ${card.at.to}` : ""}` : "",
      card.repeat ? repeatWords(card.repeat) : "", card.state !== "done" && card.pace ? paceWords(card.pace) : "", card.state !== "done" && card.left ? t(`лишилось десь ${card.left.min} хв`, `about ${card.left.min} min left`) : "",
      ...(card.state !== "done" && card.when ? [card.when.from ? t(`приблизно ${card.when.from} – ${card.when.to}`, `roughly ${card.when.from} – ${card.when.to}`) : "", after(card.when)] : []), card.state !== "done" && card.bell ? t(`нагадати ${card.bell.day} ${hhmm(card.bell.min)}`, `remind ${card.bell.day} ${hhmm(card.bell.min)}`) : "",
      card.state === "waiting" ? t("чекає", "waiting") : card.state === "sleeping" ? (card.until ? t("спить", "asleep") : t("колись", "someday")) : card.state === "released" ? t("відпущено", "let go") : "",
    ].filter(Boolean);
    lines.push(`- [${mark}] ${plain(card.title)}${extra.length ? ` (${extra.join(", ")})` : ""}`);
    for (const check of card.checks) lines.push(`  - [${check.done ? "x" : " "}] ${plain(check.title)}`);
  };
  for (const goal of Object.values(world.goals).sort(order)) {
    lines.push(`## ${plain(goal.title)}`, "");
    if (goal.why) lines.push(plain(goal.why), "");
    for (const direction of Object.values(world.directions).filter((d) => d.goalId === goal.id).sort(order)) {
      lines.push(`### ${plain(direction.title)}`, "");
      cards.filter((card) => card.directionId === direction.id).sort(order).forEach(line);
      lines.push("");
    }
  }
  const known = new Set(Object.values(world.directions).filter((d) => world.goals[d.goalId]).map((d) => d.id));
  const loose = cards.filter((card) => !card.directionId || !known.has(card.directionId)).sort(order);
  if (loose.length > 0) {
    lines.push(t("## Вільні справи", "## Loose tasks"), "");
    loose.forEach(line);
    lines.push("");
  }
  return lines.join("\n");
}
