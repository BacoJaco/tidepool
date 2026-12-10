import type { SupportedStorage } from '@supabase/supabase-js';
import type { SecureStore } from '../platform/index.ts';

/** supabase-js session storage backed by a SecureStore (desktop: Credential Manager). */
export function secureStorageAdapter(store: SecureStore): SupportedStorage {
  return {
    getItem: (key) => store.get(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  };
}
