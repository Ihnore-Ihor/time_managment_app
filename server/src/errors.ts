import type { ErrorBody, ErrorCode } from "../../packages/sync/src/protocol.ts";

const STATUS: Record<ErrorCode, number> = {
  "bad-request": 400,
  "not-found": 404,
  "too-large": 413,
  unauthorized: 401,
  revoked: 401,
  blocked: 403,
  forbidden: 403,
  "rate-limited": 429,
  "daily-limit": 429,
  "storage-full": 507,
  clock: 409,
  "update-required": 426,
  "bad-code": 400,
  "expired-code": 400,
  "used-code": 400,
  "bad-recovery": 400,
  "too-many-devices": 409,
  "too-many-people": 409,
  "too-many-invites": 409,
  "last-owner": 409,
  "not-ready": 503,
  "push-failed": 502,
  server: 500,
};

/** Те, що побачить людина. Програма може показати своє, спираючись на код. */
const MESSAGE: Record<ErrorCode, string> = {
  "bad-request": "Запит незрозумілий. Спробуй оновити програму.",
  "not-found": "Такого немає.",
  "too-large": "Забагато даних за один раз.",
  unauthorized: "Цей пристрій не впізнано. Увійди ще раз.",
  revoked: "Цей пристрій відключено з іншого пристрою.",
  blocked: "Власник призупинив синхронізацію. Дані на пристрої лишаються.",
  forbidden: "Це може зробити лише власник.",
  "rate-limited": "Забагато спроб поспіль. Зачекай трохи.",
  "daily-limit": "На сьогодні досить змін для сервера. Решта піде завтра, а програма працює далі.",
  "storage-full": "Місце на сервері скінчилося. Програма працює далі на пристрої.",
  clock: "Годинник пристрою помиляється.",
  "update-required": "Програму треба оновити.",
  "bad-code": "Такого коду немає. Перевір, чи всі знаки на місці.",
  "expired-code": "Код застарів. Попроси новий.",
  "used-code": "Цим кодом уже скористалися. Попроси новий.",
  "bad-recovery": "За цими словами нічого не знайдено.",
  "too-many-devices": "Забагато пристроїв. Спершу відключи один зі старих.",
  "too-many-people": "Місць більше немає.",
  "too-many-invites": "Забагато невикористаних запрошень. Скасуй старе.",
  "last-owner": "Власник не може призупинити сам себе.",
  "not-ready": "Сервер ще не налаштовано: немає власницького коду.",
  "push-failed": "Служба сповіщень не прийняла. Вимкни сповіщення тут і ввімкни знову.",
  server: "На сервері щось зламалося. Дані на пристрої цілі.",
};

export type Failure = ErrorBody["error"];
/** Об'єкти бази відповідають так, а не винятком: винятки між об'єктами гублять подробиці. */
export type Result<T> = { ok: T; error?: undefined } | { ok?: undefined; error: Failure };

export function failure(code: ErrorCode, extra: Partial<Failure> = {}): { error: Failure } {
  return { error: { code, message: MESSAGE[code], ...extra } };
}

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

export function reply(body: unknown, status = 200): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: HEADERS });
}

export function respond<T>(result: Result<T>): Response {
  if (!result.error) return reply(result.ok);
  const response = reply({ error: result.error }, STATUS[result.error.code]);
  if (result.error.retryAfter) response.headers.set("retry-after", String(result.error.retryAfter));
  return response;
}
