import { describe, expect, it } from 'vitest';
import type { SecureStore } from '../platform/index.ts';
import { secureStorageAdapter } from './secure-storage.ts';

class MemoryStore implements SecureStore {
  data = new Map<string, string>();
  async get(k: string) {
    return this.data.get(k) ?? null;
  }
  async set(k: string, v: string) {
    this.data.set(k, v);
  }
  async delete(k: string) {
    this.data.delete(k);
  }
}

describe('secureStorageAdapter', () => {
  it('round-trips through the secure store', async () => {
    const store = new MemoryStore();
    const adapter = secureStorageAdapter(store);
    await adapter.setItem('tidepool.auth', '{"a":1}');
    expect(await adapter.getItem('tidepool.auth')).toBe('{"a":1}');
    await adapter.removeItem('tidepool.auth');
    expect(await adapter.getItem('tidepool.auth')).toBeNull();
  });
});
