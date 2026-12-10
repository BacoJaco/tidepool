import { createBackend } from '@tidepool/core';

const env = import.meta.env;

export const backend = createBackend({
  supabaseUrl: env.VITE_SUPABASE_URL,
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY,
  appUrl: env.VITE_PWA_URL ?? location.origin,
  // Email confirmation and password-reset links land here with a one-time code.
  detectSessionInUrl: true,
  fake: env.VITE_FAKE_BACKEND === '1',
});
