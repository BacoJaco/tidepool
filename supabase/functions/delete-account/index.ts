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
import { drainStorageQueue } from '../_shared/storage-cleanup.ts';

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
