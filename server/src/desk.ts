/**
 * Стіл, за яким працює Claude: ще один «пристрій» людини, що живе в пам'яті
 * сервера. Він бачить той самий світ, кличе ті самі правила й надсилає зміни
 * тим самим шляхом, що й телефон. Окремого входу до даних немає.
 */
import { apply, look, rollDay, type View } from "../../packages/rules/src/index.ts";
import { newId, sha256Text } from "../../packages/sync/src/bytes.ts";
import type { Op, SyncResponse } from "../../packages/sync/src/protocol.ts";
import type { Commit, Snapshot, Storage } from "../../packages/sync/src/storage.ts";
import { WorldStore } from "../../packages/sync/src/world.ts";
import type { Result } from "./errors.ts";
import { TOOLS, readArgs, tooHeavy } from "./tools.ts";

/** Ім'я «пристрою» в мітках часу: видно, які поля змінив Claude. */
const DEVICE = "claude0";

/** Сховища немає: усе, що варто зберегти, одразу йде в базу людини. */
class NoStorage implements Storage {
  private revision = 0;
  load = async (): Promise<Snapshot> => ({ records: [], meta: new Map([["device", DEVICE]]), rev: this.revision });
  read = async () => this.load();
  rev = async () => this.revision;
  commit = async (_: Commit) => ++this.revision;
  clear = async () => {};
  close = () => {};
}

export interface Room {
  now(): number;
  exchange(cursor: number, ops: Op[]): Result<SyncResponse>;
  answered(key: string): string | null;
  remember(key: string, answer: string): void;
}

type Answer = Result<{ text: string; failed: boolean }>;

export class Desk {
  /** Більша база не вміститься в пам'ять разом із розібраним світом. */
  static readonly maxBytes = 20 * 1024 * 1024;

  private store: WorldStore | null = null;
  private cursor = 0;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(private readonly room: Room) {}

  /** Світ, яким він є зараз: для сповіщень. null: базу не прочитати. */
  see(zone: string): Promise<View | null> {
    const turn = this.tail.then(async () => {
      let view: View | null = null;
      try {
        if (!(await this.fresh())) view = this.view(zone);
        return view;
      } finally {
        if (!view) this.forget();
      }
    });
    this.tail = turn.catch(() => {});
    return turn;
  }

  /** По одній дії за раз: Claude може кликати кілька одночасно, а рахувати вони мають від того самого дня. */
  run(name: string, input: string, zone: string): Promise<Answer> {
    const turn = this.tail.then(async () => {
      let answer: Answer | null = null;
      try {
        return (answer = await this.act(name, input, zone));
      } finally {
        // У пам'яті могло лишитися незаписане: наступна дія почне з бази.
        if (!answer || answer.error) this.forget();
      }
    });
    this.tail = turn.catch(() => {});
    return turn;
  }

  private async act(name: string, input: string, zone: string): Promise<Answer> {
    const say = (value: object | string, failed = false) => ({ ok: { text: typeof value === "string" ? value : JSON.stringify(value), failed } });
    const tool = TOOLS.find((each) => each.name === name)!;
    const args = readArgs(tool, input);
    if (typeof args === "string") return say(args, true);

    // Лише для дій, що додають: повтор решти нічого не подвоює.
    const key = tool.adds === true || tool.adds?.(args) ? await sha256Text(`${name}:${input}`) : null;
    const before = key && this.room.answered(key);
    if (before) return say(before);

    const pulled = await this.fresh();
    if (pulled) return pulled;
    const view = this.view(zone);
    const answer = tool.run(view, args, newId);
    if (typeof answer === "string") return say(answer, true);
    const heavy = tooHeavy(view, answer.changes);
    if (heavy) return say(heavy, true);

    await this.store!.apply(answer.changes);
    const pushed = await this.sync();
    if (pushed) return pushed;
    const done = say(answer.data(look(this.store!.world(), view.now)));
    if (key) this.room.remember(key, done.ok.text);
    return done;
  }

  private async fresh(): Promise<Result<never> | null> {
    this.store ??= await WorldStore.open({ storage: new NoStorage(), wall: () => this.room.now() });
    return this.sync();
  }
  private view(zone: string): View {
    const world = this.store!.world();
    const now = { at: this.store!.store.now(), zone: world.me.zone ?? zone };
    const view = look(world, now);
    // Програму могли не відкривати тиждень: щотижневий урок усе одно вже наступний, а поїздка скінчилась.
    const moved = rollDay(world, view.day, now.at);
    return moved.length > 0 ? look(apply(world, moved), now) : view;
  }
  private forget(): void {
    this.store = null;
    this.cursor = 0;
  }

  /** Надіслати своє й забрати чуже. Повертає відмову, якщо база її дала. */
  private async sync(): Promise<Result<never> | null> {
    const { store } = this.store!;
    for (let more = true; more; ) {
      const ops = store.takeUnsent();
      const { ok, error } = this.room.exchange(this.cursor, ops);
      if (error) return { error };
      this.cursor = ok.cursor;
      more = ok.more || ok.reset === true || store.unsent > ops.length;
      await store.applyServer({ sent: ops, rejected: ok.rejected, changes: ok.changes, meta: {} });
      if (ok.rejected.length > 0) throw new Error(`rejected: ${ok.rejected[0]!.reason}`);
      more ||= store.unsent > 0;
    }
    return null;
  }
}
