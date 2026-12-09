// Framework-agnostic core. Never import Svelte or Tauri here (§5, enforced by ESLint).
export { t, type MessageKey } from './i18n/index.ts';
export { type AppError, type AppErrorCode, type Result, ok, err } from './errors/index.ts';

export const APP_NAME = 'Tidepool';
