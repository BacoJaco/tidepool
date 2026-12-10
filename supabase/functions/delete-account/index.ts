// Deletes the caller's account and everything they created.
//
// 1. Verify the caller from their JWT.
// 2. Delete the auth user. Foreign keys cascade to every row they created; triggers queue their
//    photo files and dissolve their space.
// 3. Remove the queued files through the Storage API (SQL can't delete storage objects).
//
// Idempotent: a second call for an already-deleted user returns 401 (no such user), and any
// leftover queued files are removed by the next call to this function.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { corsHeaders, json } from '../_shared/cors.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'not_authenticated' }, 401);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !data.user) return json({ error: 'not_authenticated' }, 401);

  const { error: deleteError } = await admin.auth.admin.deleteUser(data.user.id);
  if (deleteError) {
    console.error('delete-account: deleteUser failed', deleteError.status ?? '');
    return json({ error: 'server' }, 500);
  }

  const removed = await drainStorageQueue(admin);
  return json({ ok: true, filesRemoved: removed });
});

async function drainStorageQueue(admin: ReturnType<typeof createClient>): Promise<number> {
  let total = 0;
  for (let round = 0; round < 20; round++) {
    const { data, error } = await admin.rpc('take_storage_deletions', { max_rows: 500 });
    if (error || !data || data.length === 0) break;
    const byBucket = new Map<string, string[]>();
    for (const row of data as { bucket_id: string; name: string }[]) {
      byBucket.set(row.bucket_id, [...(byBucket.get(row.bucket_id) ?? []), row.name]);
    }
    for (const [bucket, names] of byBucket) {
      const { error: removeError } = await admin.storage.from(bucket).remove(names);
      if (removeError) console.error('delete-account: storage remove failed', bucket);
      else total += names.length;
    }
  }
  return total;
}
