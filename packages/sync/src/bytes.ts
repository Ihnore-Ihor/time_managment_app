/** Випадковість, відбитки та перетворення байтів. Усе вбудоване в браузер і в Worker. */

export function randomBytes(length: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function toBase64Url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function sha256(input: string | Uint8Array): Promise<Uint8Array> {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>));
}

export async function sha256Text(input: string | Uint8Array): Promise<string> {
  return toBase64Url(await sha256(input));
}

/** Рівномірний випадковий рядок з алфавіту, довжина якого не більша за 256. */
export function randomText(length: number, alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < limit && out.length < length) out += alphabet[byte % alphabet.length];
    }
  }
  return out;
}

const BASE36 = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Ідентифікатор запису: 16 знаків, близько 82 біт випадковості. */
export function newId(): string {
  return randomText(16, BASE36);
}

export function randomNode(length: number): string {
  return randomText(length, BASE36);
}

const encoder = new TextEncoder();
export function byteLength(text: string): number {
  return encoder.encode(text).length;
}
