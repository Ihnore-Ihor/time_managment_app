/**
 * Короткі коди: запрошення та код другого пристрою.
 *
 * Алфавіт Крокфорда без I, L, O, U: ці літери плутають з 1 і 0. Код можна
 * вводити малими літерами, з пробілами чи без, і навіть українською
 * розкладкою: схожі кириличні літери стають латинськими.
 */
import { randomText, sha256Text } from "./bytes.ts";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 12 знаків, 60 біт. */
export const INVITE_LENGTH = 12;
/** 8 знаків, 40 біт: живе 10 хвилин, спроби обмежено. */
export const LINK_LENGTH = 8;

const LOOKALIKES: Record<string, string> = {
  O: "0", I: "1", L: "1", U: "V",
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "0", Р: "P", С: "C", Т: "T", Х: "X", І: "1", Ї: "1", У: "Y", З: "3",
};

export function newCode(length: number): string {
  return randomText(length, ALPHABET);
}

export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}

/** Повертає чистий код або null, якщо це точно не код потрібної довжини. */
export function normalizeCode(input: string, length: number): string | null {
  let out = "";
  for (const char of input.toUpperCase()) {
    if (/[\s\-–—_.]/.test(char)) continue;
    const letter = LOOKALIKES[char] ?? char;
    if (!ALPHABET.includes(letter)) return null;
    out += letter;
  }
  return out.length === length ? out : null;
}

/** Сервер зберігає лише відбиток коду. Призначення входить у відбиток, щоб коди не плуталися. */
export function hashCode(kind: "invite" | "link" | "agent", code: string): Promise<string> {
  return sha256Text(`${kind}-code-v1:${code}`);
}
