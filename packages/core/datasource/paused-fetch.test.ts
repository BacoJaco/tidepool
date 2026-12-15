import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVER_PAUSED, toAppError } from '../errors/index.ts';
import { pausedAwareFetch } from './supabase.ts';

describe('pausedAwareFetch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('turns a paused project (HTTP 540) into a paused error', async () => {
    vi.stubGlobal('fetch', async () => new Response('paused', { status: 540 }));
    const e = await pausedAwareFetch('https://x.supabase.co/rest/v1/t').catch((x: unknown) => x);
    expect((e as Error).message).toBe(SERVER_PAUSED);
    expect(toAppError(e).code).toBe('paused');
  });

  it('passes every other response through', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
    expect((await pausedAwareFetch('https://x.supabase.co/rest/v1/t')).status).toBe(404);
  });
});
