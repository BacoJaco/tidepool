import { invoke } from '@tauri-apps/api/core';
import type { SecureStore } from '@tidepool/core';

/** Windows Credential Manager, through the Rust secure_store_* commands (host window only). */
export const credentialManager: SecureStore = {
  get: (key) => invoke<string | null>('secure_store_get', { key }),
  set: (key, value) => invoke<void>('secure_store_set', { key, value }),
  delete: (key) => invoke<void>('secure_store_delete', { key }),
};

/** True inside the Tauri webview; false when the UI runs in a plain browser (dev:desktop:web). */
export const isTauri = (): boolean => '__TAURI_INTERNALS__' in globalThis;
