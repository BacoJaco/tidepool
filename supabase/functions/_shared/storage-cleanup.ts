// Removes photo files queued in private.storage_deletions (SQL can't delete storage objects).
// Used after account deletion and by the hourly cleanup the database asks `notify` to run.

import type { createClient } from 'npm:@supabase/supabase-js@2.120.0';

export async function drainStorageQueue(admin: ReturnType<typeof createClient>): Promise<number> {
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
      if (removeError) console.error('storage cleanup: remove failed', bucket);
      else total += names.length;
    }
  }
  return total;
}
