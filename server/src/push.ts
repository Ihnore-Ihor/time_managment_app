/**
 * Web Push без сторонніх бібліотек: підпис VAPID (RFC 8292) і шифрування вмісту (RFC 8291, aes128gcm).
 * Служба Google, Apple, Mozilla чи Microsoft лише переносить конверт: прочитати його може тільки той браузер, що підписався.
 */
import { toBase64Url } from "../../packages/sync/src/bytes.ts";

export interface Vapid {
  /** Відкритий ключ, як його чекає браузер: 65 байтів, base64url. */
  key: string;
  secret: JsonWebKey;
}
export interface Address {
  endpoint: string;
  p256dh: string;
  auth: string;
}
/** gone: підписки більше немає; later: служба тимчасово не приймає; bad: не приймає саме так. */
export type Sent = "ok" | "gone" | "later" | "bad";
export type Post = (url: string, init: { method: "POST"; headers: Record<string, string>; body: Uint8Array }) => Promise<{ status: number }>;

const EC = { name: "ECDSA", namedCurve: "P-256" } as const;
const text = new TextEncoder();

export function fromBase64Url(value: string): Uint8Array {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * Адресу дає браузер, але прийти сюди може що завгодно. Сервер стукає лише до відомих служб,
 * інакше ним можна було б ходити по чужих мережах.
 */
export function isPushAddress(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1024) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:" && url.port === "" && url.username === "" && url.password === ""
    && /^(fcm\.googleapis\.com|([a-z0-9-]+\.)+(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com))$/.test(url.hostname);
}
export const isPushKey = (value: unknown, bytes: number): value is string => {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{16,120}$/.test(value)) return false;
  return fromBase64Url(value).length === bytes;
};

export async function newVapid(): Promise<Vapid> {
  const pair = (await crypto.subtle.generateKey(EC, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = (await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer;
  return { key: toBase64Url(new Uint8Array(raw)), secret: (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey };
}

/** contact: адреса самого сервера. Служби хочуть знати, кому писати; пошту людини туди не даємо. */
async function signature(endpoint: string, vapid: Vapid, contact: string, now: number): Promise<string> {
  const part = (value: object) => toBase64Url(text.encode(JSON.stringify(value)));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact };
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
  const key = await crypto.subtle.importKey("jwk", vapid.secret, EC, false, ["sign"]);
  const sign = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text.encode(head));
  return `vapid t=${head}.${toBase64Url(new Uint8Array(sign))}, k=${vapid.key}`;
}

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** Конверт для одного браузера: разовий ключ, сіль, один запис. */
export async function seal(message: string, to: Pick<Address, "p256dh" | "auth">): Promise<Uint8Array> {
  const theirs = fromBase64Url(to.p256dh);
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const mine = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const peer = await crypto.subtle.importKey("raw", theirs, { name: "ECDH", namedCurve: "P-256" }, false, []);
  // У типів Cloudflare це поле має іншу назву, ніж у стандарті; працює стандартна.
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer } as unknown as SubtleCryptoDeriveKeyAlgorithm, pair.privateKey, 256));
  const secret = await hkdf(fromBase64Url(to.auth), shared, join(text.encode("WebPush: info\0"), theirs, mine), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await hkdf(salt, secret, text.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, secret, text.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
  // Байт 2 означає, що цей запис останній.
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, join(text.encode(message), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([mine.length]), mine, body);
}

export async function sendPush(
  post: Post, to: Address, message: string,
  how: { vapid: Vapid; contact: string; now: number; /** Скільки секунд служба береже недоставлене. */ ttl: number; urgent: boolean },
): Promise<Sent> {
  const headers = {
    authorization: await signature(to.endpoint, how.vapid, how.contact, how.now),
    "content-encoding": "aes128gcm", "content-type": "application/octet-stream",
    ttl: String(Math.max(0, Math.round(how.ttl))), urgency: how.urgent ? "high" : "normal",
  };
  let status: number;
  try {
    ({ status } = await post(to.endpoint, { method: "POST", headers, body: await seal(message, to) }));
  } catch (error) {
    console.error("push", error instanceof Error ? error.message : String(error));
    return "later";
  }
  if (status >= 200 && status < 300) return "ok";
  if (status === 404 || status === 410) return "gone";
  return status === 429 || status >= 500 ? "later" : "bad";
}
