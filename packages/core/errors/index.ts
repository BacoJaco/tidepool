import type { MessageKey } from '../i18n/index.ts';
import { hasMessage, t } from '../i18n/index.ts';

/** Raw server errors never reach the UI; they are mapped to one of these codes. */
export type AppErrorCode =
  | 'offline'
  /** The Supabase project is paused (free projects sleep after a week without use). */
  | 'paused'
  | 'auth'
  | 'forbidden'
  | 'conflict'
  | 'rate_limited'
  | 'server'
  | 'validation';

/**
 * Supabase answers HTTP 540 for a paused project. The data source's fetch throws this message so
 * every client (database, auth, storage, functions) reports it the same way.
 */
export const SERVER_PAUSED = 'tidepool:server-paused';
export const PAUSED_STATUS = 540;

/** Finer-grained reasons the UI may react to. Each has a `reason.*` string. */
export type AppErrorReason =
  | 'invalid_code'
  | 'already_in_space'
  | 'space_full'
  | 'no_space'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'email_taken'
  | 'weak_password'
  | 'invalid_timezone'
  | 'photo_too_big'
  | 'photo_unsupported'
  | 'already_snapped'
  | 'already_answered'
  | 'stale_day';

export interface AppError {
  readonly code: AppErrorCode;
  readonly reason?: AppErrorReason;
  /** User-safe, already translated. */
  readonly message: string;
}

export type Result<T, E = AppError> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export function appError(code: AppErrorCode, reason?: AppErrorReason): AppError {
  const reasonKey = `reason.${reason}`;
  const message =
    reason && hasMessage(reasonKey) ? t(reasonKey as MessageKey) : t(`error.${code}` as MessageKey);
  return reason ? { code, reason, message } : { code, message };
}

export const err = (code: AppErrorCode, reason?: AppErrorReason): Result<never> => ({
  ok: false,
  error: appError(code, reason),
});

const SERVER_REASONS: Record<string, [AppErrorCode, AppErrorReason?]> = {
  rate_limited: ['rate_limited'],
  already_in_space: ['conflict', 'already_in_space'],
  space_full: ['conflict', 'space_full'],
  no_space: ['forbidden', 'no_space'],
  not_authenticated: ['auth'],
  invalid_timezone: ['validation', 'invalid_timezone'],
  stale_day: ['validation', 'stale_day'],
};

const PG_CODES: Record<string, AppErrorCode> = {
  '42501': 'forbidden',
  '28000': 'auth',
  '23505': 'conflict',
  '23502': 'validation',
  '23503': 'validation',
  '23514': 'validation',
  '22023': 'validation',
  '22P02': 'validation',
  PGRST301: 'auth',
  PGRST302: 'auth',
  PGRST303: 'auth',
};

const AUTH_CODES: Record<string, [AppErrorCode, AppErrorReason?]> = {
  invalid_credentials: ['auth', 'invalid_credentials'],
  email_not_confirmed: ['auth', 'email_not_confirmed'],
  user_already_exists: ['conflict', 'email_taken'],
  email_exists: ['conflict', 'email_taken'],
  weak_password: ['validation', 'weak_password'],
  over_request_rate_limit: ['rate_limited'],
  over_email_send_rate_limit: ['rate_limited'],
  session_not_found: ['auth'],
  refresh_token_not_found: ['auth'],
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function looksOffline(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : isRecord(e) ? String(e['message'] ?? '') : '';
  const name = e instanceof Error ? e.name : isRecord(e) ? String(e['name'] ?? '') : '';
  return (
    /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(msg) ||
    name === 'AuthRetryableFetchError' ||
    name === 'FunctionsFetchError'
  );
}

/**
 * Map anything thrown or returned by supabase-js (PostgREST, Auth, Storage, Functions) or the
 * network to a user-safe AppError. Never forwards raw server text.
 */
export function toAppError(e: unknown): AppError {
  const text = e instanceof Error ? e.message : isRecord(e) ? String(e['message'] ?? '') : '';
  if (text.includes(SERVER_PAUSED) || (isRecord(e) && e['status'] === PAUSED_STATUS))
    return appError('paused');
  if (looksOffline(e)) return appError('offline');
  if (!isRecord(e)) return appError('server');

  const message = typeof e['message'] === 'string' ? e['message'] : '';
  const code = typeof e['code'] === 'string' ? e['code'] : '';
  const status = typeof e['status'] === 'number' ? e['status'] : undefined;

  const serverReason = SERVER_REASONS[message];
  if (serverReason) return appError(...serverReason);

  const authCode = AUTH_CODES[code];
  if (authCode) return appError(...authCode);

  const pgCode = PG_CODES[code];
  if (pgCode) return appError(pgCode);

  if (status === 429) return appError('rate_limited');
  if (status === 401) return appError('auth');
  if (status === 403) return appError('forbidden');
  if (status === 422 || status === 400) return appError('validation');
  return appError('server');
}

/** Run an async call and turn throws into a Result. */
export async function attempt<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return ok(await fn());
  } catch (e) {
    return { ok: false, error: toAppError(e) };
  }
}
