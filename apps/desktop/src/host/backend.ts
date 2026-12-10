import { createBackend } from '@tidepool/core';
import { credentialManager, isTauri } from '../platform/secure-store.ts';

const env = import.meta.env;

/** The host window is the only place a backend (session, realtime, cache) lives. */
export const backend = createBackend({
  supabaseUrl: env.VITE_SUPABASE_URL,
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY,
  appUrl: env.VITE_PWA_URL,
  // In the real app the session lives in Windows Credential Manager. In a plain browser
  // (pnpm dev:desktop:web) there is no Rust side, so supabase-js falls back to localStorage.
  ...(isTauri() ? { secureStore: credentialManager } : {}),
  detectSessionInUrl: false,
  fake: env.VITE_FAKE_BACKEND === '1',
});
