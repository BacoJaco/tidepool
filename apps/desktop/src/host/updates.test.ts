import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHECK_EVERY_MS, FIRST_CHECK_MS, Updates, type UpdatePlatform } from './updates.ts';

function setup(check?: UpdatePlatform['check']) {
  const kept = new Map<string, string>();
  const downloadAndInstall = vi.fn(async () => undefined);
  const platform = {
    check: vi.fn<UpdatePlatform['check']>(
      check ?? (async () => ({ version: '9.9.9', downloadAndInstall })),
    ),
    showWindow: vi.fn(async () => undefined),
    store: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    },
  };
  return { platform, kept, downloadAndInstall, updates: new Updates(platform) };
}

describe('desktop updates', () => {
  afterEach(() => vi.useRealTimers());

  it('checks shortly after launch, then every six hours, until stopped', async () => {
    vi.useFakeTimers();
    const { updates, platform } = setup();
    const stop = updates.start();
    expect(platform.check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(FIRST_CHECK_MS);
    expect(platform.check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS);
    expect(platform.check).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS * 2);
    expect(platform.check).toHaveBeenCalledTimes(2);
  });

  it('says when there is nothing newer, and when it could not check', async () => {
    const none = setup(async () => null);
    await none.updates.check();
    expect(get(none.updates)).toEqual({ status: 'current', version: null, failed: null });
    const offline = setup(async () => Promise.reject(new Error('offline')));
    await offline.updates.check();
    expect(get(offline.updates)).toEqual({ status: 'idle', version: null, failed: 'check' });
  });

  it('never installs by itself, and installs once when asked', async () => {
    const { updates, downloadAndInstall } = setup();
    await updates.check();
    expect(get(updates)).toEqual({ status: 'ready', version: '9.9.9', failed: null });
    expect(downloadAndInstall).not.toHaveBeenCalled();
    await Promise.all([updates.install(), updates.install()]);
    expect(downloadAndInstall).toHaveBeenCalledTimes(1);
  });

  it('keeps a found update when a later check fails', async () => {
    const { updates, platform } = setup();
    await updates.check();
    platform.check.mockRejectedValueOnce(new Error('offline'));
    await updates.check();
    expect(get(updates)).toMatchObject({ status: 'ready', version: '9.9.9' });
  });

  it('offers another try when installing fails', async () => {
    const { updates, downloadAndInstall, kept } = setup();
    downloadAndInstall.mockRejectedValueOnce(new Error('bad signature'));
    await updates.check();
    await updates.install();
    expect(get(updates)).toEqual({ status: 'ready', version: '9.9.9', failed: 'install' });
    expect(kept.size).toBe(0);
  });

  it('opens the window once after an update', async () => {
    const { updates, platform } = setup();
    await updates.check();
    await updates.install();
    for (let i = 0; i < 2; i++) {
      const next = new Updates(platform);
      next.start()();
      await Promise.resolve();
    }
    expect(platform.showWindow).toHaveBeenCalledTimes(1);
  });
});
