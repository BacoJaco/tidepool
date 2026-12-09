import type { MessageKey } from '../i18n/index.ts';
import { t } from '../i18n/index.ts';

/** §7.1: raw server errors never reach the UI; they are mapped to one of these codes. */
export type AppErrorCode =
  'offline' | 'auth' | 'forbidden' | 'conflict' | 'rate_limited' | 'server' | 'validation';

export interface AppError {
  readonly code: AppErrorCode;
  /** User-safe, already translated. */
  readonly message: string;
}

export type Result<T, E = AppError> = { ok: true; value: T } | { ok: false; error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = (code: AppErrorCode): Result<never> => ({
  ok: false,
  error: { code, message: t(`error.${code}` as MessageKey) },
});
