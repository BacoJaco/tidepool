/// <reference types="svelte" />
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_PWA_URL?: string;
  readonly VITE_FAKE_BACKEND?: string;
  readonly VITE_VAPID_PUBLIC_KEY?: string;
}

declare const __APP_VERSION__: string;
