import { describe, expect, it, vi } from 'vitest';
import { err, ok } from '../errors/index.ts';
import { backoffDelay, MemoryOutboxStore, Outbox, type OutboxItem } from './outbox.ts';

function setup(results: Array<ReturnType<typeof ok> | ReturnType<typeof err>>) {
  let clock = 1_000;
  let n = 0;
  const store = new MemoryOutboxStore();
  const sent: OutboxItem[] = [];
  const onDrop = vi.fn();
  const outbox = new Outbox(
    store,
    {
      answer: async (item) => {
        sent.push(item);
        return results.shift() ?? ok(undefined);
      },
    },
    { now: () => clock, random: () => 0.5, uuid: () => `id-${++n}`, onDrop, schedule: () => {} },
  );
  return { store, sent, onDrop, outbox, tick: (ms: number) => (clock += ms) };
}

describe('backoffDelay', () => {
  it('doubles from 1 s and caps at 60 s, with jitter in [50%, 100%]', () => {
    expect(backoffDelay(0, () => 1)).toBe(1000);
    expect(backoffDelay(1, () => 1)).toBe(2000);
    expect(backoffDelay(0, () => 0)).toBe(500);
    expect(backoffDelay(10, () => 1)).toBe(60_000);
    expect(backoffDelay(30, () => 0.5)).toBe(45_000);
  });
});

describe('Outbox', () => {
  it('sends queued items and removes them on success', async () => {
    const { outbox, store, sent } = setup([ok(undefined)]);
    const id = await outbox.enqueue('answer', { body: 'hi' });
    await outbox.flush();
    expect(sent.map((s) => s.id)).toEqual([id]);
    expect(store.items.size).toBe(0);
  });

  it('keeps the same idempotency key across retries and treats conflict as success', async () => {
    const { outbox, store, sent, tick } = setup([err('offline'), err('conflict')]);
    await outbox.enqueue('answer', { body: 'hi' });
    await outbox.flush();
    expect(store.items.size).toBe(1);
    const retry = [...store.items.values()][0]!;
    expect(retry.attempts).toBe(1);
    expect(retry.nextAttemptAt).toBe(1_000 + 750);

    await outbox.flush(); // not due yet
    expect(sent).toHaveLength(1);

    tick(750);
    await outbox.flush();
    expect(sent.map((s) => s.id)).toEqual(['id-1', 'id-1']);
    expect(store.items.size).toBe(0);
  });

  it('drops items that can never succeed and reports them', async () => {
    const { outbox, store, onDrop } = setup([err('validation')]);
    await outbox.enqueue('answer', { body: '' });
    await outbox.flush();
    expect(store.items.size).toBe(0);
    expect(onDrop).toHaveBeenCalledOnce();
  });

  it('stops at the first offline failure to keep order', async () => {
    const { outbox, sent } = setup([err('offline')]);
    await outbox.enqueue('answer', { n: 1 });
    await outbox.enqueue('answer', { n: 2 });
    await outbox.flush();
    expect(sent).toHaveLength(1);
  });

  it('keeps everything queued, in order, while the server is asleep', async () => {
    const { outbox, sent, store, onDrop } = setup([err('paused')]);
    await outbox.enqueue('answer', { n: 1 });
    await outbox.enqueue('answer', { n: 2 });
    await outbox.flush();
    expect(sent).toHaveLength(1);
    expect(store.items.size).toBe(2);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('publishes the pending count', async () => {
    const { outbox } = setup([err('offline')]);
    const seen: number[] = [];
    outbox.subscribe((n) => seen.push(n));
    await outbox.enqueue('answer', {});
    await outbox.flush();
    expect(seen.at(-1)).toBe(1);
  });

  it('keeps order: a later item waits while an earlier one is retrying', async () => {
    const { outbox, sent, tick } = setup([err('server'), ok(undefined), ok(undefined)]);
    const a = await outbox.enqueue('answer', { n: 1 });
    tick(1);
    const b = await outbox.enqueue('answer', { n: 2 });
    await outbox.flush();
    expect(sent.map((s) => s.id)).toEqual([a]);
    tick(60_000);
    await outbox.flush();
    expect(sent.map((s) => s.id)).toEqual([a, a, b]);
  });

  it('drops a conflict with a reason (a different write already there) and reports it', async () => {
    const { outbox, store, onDrop } = setup([err('conflict', 'already_answered')]);
    await outbox.enqueue('answer', { body: 'x' });
    await outbox.flush();
    expect(store.items.size).toBe(0);
    expect(onDrop).toHaveBeenCalledOnce();
  });
});
