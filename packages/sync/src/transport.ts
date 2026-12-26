/** Розмова з сервером. Єдине місце, що знає про адреси й HTTP. */
import type { ErrorBody, ErrorCode, SyncRequest, SyncResponse } from "./protocol.ts";

export interface Credentials {
  person: string;
  device: string;
  secret: string;
}

/** Сервер відповів відмовою. */
export class ServerError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: ErrorBody["error"],
  ) {
    super(message);
    this.name = "ServerError";
  }
}

/** До сервера не достукатися: немає мережі, обрив, тиша. */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super("network", { cause });
    this.name = "NetworkError";
  }
}

/**
 * Те, що потрібно рушію синхронізації від сервера. Щоб перейти на інший
 * сервер (наприклад, Firebase), досить написати іншу реалізацію.
 */
export interface SyncTransport {
  sync(credentials: Credentials, request: SyncRequest): Promise<SyncResponse>;
}

export interface HttpOptions {
  /** Порожньо, якщо програму й сервер віддає одна адреса. */
  baseUrl?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export class HttpTransport implements SyncTransport {
  private readonly baseUrl: string;
  private readonly fetcher: typeof fetch;
  private readonly timeoutMs: number;

  constructor(options: HttpOptions = {}) {
    this.baseUrl = options.baseUrl ?? "";
    this.fetcher = options.fetch ?? ((...args) => fetch(...args));
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  sync(credentials: Credentials, request: SyncRequest): Promise<SyncResponse> {
    return this.call("POST", "/api/sync", { credentials, body: request });
  }

  async call<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    options: { credentials?: Credentials; body?: unknown } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {};
    if (options.credentials) {
      const { person, device, secret } = options.credentials;
      headers["authorization"] = `Bearer ${person}.${device}.${secret}`;
    }
    const init: RequestInit = { method, headers, cache: "no-store", credentials: "omit", redirect: "error" };
    if (options.body !== undefined) {
      headers["content-type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
    init.signal = AbortSignal.timeout(this.timeoutMs);
    let status: number;
    let text: string;
    try {
      const response = await this.fetcher(this.baseUrl + path, init);
      status = response.status;
      text = await response.text();
    } catch (cause) {
      throw new NetworkError(cause);
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch (cause) {
      // Не наш сервер відповів: готельний Wi-Fi, сторінка помилки, вичерпана денна межа.
      throw new NetworkError(cause);
    }
    const error = (body as Partial<ErrorBody> | null)?.error;
    if (error) throw new ServerError(error.code, error.message, error);
    if (status < 200 || status > 299) throw new NetworkError(new Error(`HTTP ${status}`));
    return body as T;
  }
}
