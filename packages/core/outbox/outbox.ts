import type { AppError, Result } from '../errors/index.ts';

/**
 * Writes made while offline are queued here and retried. Each item's `id` is a client-generated
 * UUID that the server stores as `client_id` (unique per space), so a retry can never create a
 * duplicate row: the server answers "conflict", which counts as success.
 */
export interface OutboxItem {
  readonly id: string;
  readonly kind: string;
  readonly payload: unknown;
  readonly createdAt: number;
  readonly attempts: number;
  readonly nextAttemptAt: number;
  readonly lastError?: AppError['code'];
}

export interface OutboxStore {
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  delete(id: string): Promise<void>;
}

export type OutboxHandler = (item: OutboxItem) => Promise<Result<unknown>>;

export interface OutboxOptions {
  now?: () => number;
  random?: () => number;
  uuid?: () => string;
  /** Called when an item is dropped because it can never succeed (validation/forbidden). */
  onDrop?: (item: OutboxItem, error: AppError) => void;
  /** Runs a retry later (default setTimeout); tests pass their own. */
  schedule?: (run: () => void, ms: number) => void;
}

export const MAX_BACKOFF_MS = 60_000;

/** Exponential backoff with jitter: 1 s, 2 s, 4 s … capped at 60 s, each scaled into [50%, 100%]. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt);
  return Math.round(base / 2 + (random() * base) / 2);
}

/** Errors worth retrying later. Others mean the write can never succeed as-is. */
const RETRYABLE = new Set<AppError['code']>([
  'offline',
  'paused',
  'server',
  'rate_limited',
  'auth',
]);

export class Outbox {
  readonly #now: () => number;
  readonly #random: () => number;
  readonly #uuid: () => string;
  readonly #onDrop: OutboxOptions['onDrop'];
  readonly #schedule: (run: () => void, ms: number) => void;
  #retryAt = Infinity;
  #flushing: Promise<void> | null = null;
  #listeners = new Set<(pending: number) => void>();

  constructor(
    private readonly store: OutboxStore,
    private readonly handlers: Record<string, OutboxHandler>,
    opts: OutboxOptions = {},
  ) {
    this.#now = opts.now ?? Date.now;
    this.#random = opts.random ?? Math.random;
    this.#uuid = opts.uuid ?? (() => crypto.randomUUID());
    this.#onDrop = opts.onDrop;
    this.#schedule = opts.schedule ?? ((run, ms) => void setTimeout(run, ms));
  }

  /** Svelte-store-compatible count of pending writes ("2 changes waiting"). */
  subscribe(run: (pending: number) => void): () => void {
    this.#listeners.add(run);
    void this.#emit();
    return () => this.#listeners.delete(run);
  }

  async enqueue(kind: string, payload: unknown): Promise<string> {
    if (!this.handlers[kind]) throw new Error(`No outbox handler for ${kind}`);
    const id = this.#uuid();
    const now = this.#now();
    await this.store.put({ id, kind, payload, createdAt: now, attempts: 0, nextAttemptAt: now });
    await this.#emit();
    return id;
  }

  /** Send every due item, oldest first. Concurrent calls share one run. */
  flush(): Promise<void> {
    this.#flushing ??= this.#flush().finally(() => {
      this.#flushing = null;
    });
    return this.#flushing;
  }

  async #flush(): Promise<void> {
    // Oldest first, and stop at the first item that has to wait, so writes land in order.
    const items = (await this.store.all()).sort((a, b) => a.createdAt - b.createdAt);
    for (const item of items) {
      if (item.nextAttemptAt > this.#now()) break;
      const handler = this.handlers[item.kind];
      if (!handler) continue;
      const res = await handler(item);
      // A conflict without a reason is this same write already stored (a retry).
      if (res.ok || (res.error.code === 'conflict' && !res.error.reason)) {
        await this.store.delete(item.id);
      } else if (RETRYABLE.has(res.error.code)) {
        await this.store.put({
          ...item,
          attempts: item.attempts + 1,
          nextAttemptAt: this.#now() + backoffDelay(item.attempts, this.#random),
          lastError: res.error.code,
        });
        break;
      } else {
        await this.store.delete(item.id);
        this.#onDrop?.(item, res.error);
      }
    }
    await this.#emit();
    this.#scheduleRetry(await this.store.all());
  }

  /** Try again when the first waiting item is due, without waiting for the next refresh. */
  #scheduleRetry(items: OutboxItem[]): void {
    if (!items.length) return;
    const at = Math.min(...items.map((i) => i.nextAttemptAt));
    if (at >= this.#retryAt) return;
    this.#retryAt = at;
    this.#schedule(
      () => {
        this.#retryAt = Infinity;
        void this.flush();
      },
      Math.max(0, at - this.#now()),
    );
  }

  async #emit(): Promise<void> {
    if (this.#listeners.size === 0) return;
    const n = (await this.store.all()).length;
    for (const l of this.#listeners) l(n);
  }
}

export class MemoryOutboxStore implements OutboxStore {
  readonly items = new Map<string, OutboxItem>();
  async all() {
    return [...this.items.values()].sort((a, b) => a.nextAttemptAt - b.nextAttemptAt);
  }
  async put(item: OutboxItem) {
    this.items.set(item.id, item);
  }
  async delete(id: string) {
    this.items.delete(id);
  }
}
