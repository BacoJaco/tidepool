import { expect, it, vi } from 'vitest';
import { enableAutostartOnce } from './autostart.ts';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

it('turns autostart on once, then leaves the choice alone', async () => {
  const store = memory();
  const on = vi.fn(async () => {});
  await enableAutostartOnce(store, on, true);
  await enableAutostartOnce(store, on, true);
  expect(on).toHaveBeenCalledTimes(1);
});

it('retries next time if switching it on failed, and never runs in dev', async () => {
  const store = memory();
  await enableAutostartOnce(store, () => Promise.reject(new Error('x')), true);
  const on = vi.fn(async () => {});
  await enableAutostartOnce(store, on, false);
  expect(on).not.toHaveBeenCalled();
  await enableAutostartOnce(store, on, true);
  expect(on).toHaveBeenCalledTimes(1);
});
