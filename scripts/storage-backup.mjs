// Copies every photo out of (backup) or back into (restore) the project's Storage buckets, using
// the Storage REST API with the service-role key. No dependencies.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/storage-backup.mjs backup  <dir>
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/storage-backup.mjs restore <dir>
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';

const BUCKETS = ['snapshots', 'scrapbook'];
const PAGE = 1000;
const [mode, dir] = process.argv.slice(2);
const base = process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!['backup', 'restore'].includes(mode ?? '') || !dir || !base || !key) {
  console.error(
    'usage: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… storage-backup.mjs backup|restore <dir>',
  );
  process.exit(2);
}
const auth = { apikey: key, authorization: `Bearer ${key}` };
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');

async function api(path, init = {}) {
  const res = await fetch(`${base}/storage/v1/${path}`, {
    ...init,
    headers: { ...auth, ...(init.headers ?? {}) },
  });
  if (!res.ok)
    throw new Error(`${init.method ?? 'GET'} ${path.split('/')[0]}… → HTTP ${res.status}`);
  return res;
}

/** Every object path under a prefix (folders have no id). */
async function list(bucket, prefix = '') {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await api(`object/list/${bucket}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        prefix,
        limit: PAGE,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      }),
    });
    const page = await res.json();
    for (const o of page) {
      const path = prefix ? `${prefix}/${o.name}` : o.name;
      if (o.id) out.push(path);
      else out.push(...(await list(bucket, path)));
    }
    if (page.length < PAGE) return out;
  }
}

function walk(d) {
  return readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

let count = 0;
for (const bucket of BUCKETS) {
  const root = join(dir, bucket);
  if (mode === 'backup') {
    for (const path of await list(bucket)) {
      const res = await api(`object/${bucket}/${enc(path)}`);
      const file = join(root, ...path.split('/'));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, new Uint8Array(await res.arrayBuffer()));
      count++;
    }
  } else {
    // Nothing backed up for this bucket: nothing to put back.
    if (!existsSync(root)) continue;
    const files = walk(root);
    for (const file of files) {
      const path = relative(root, file).split(sep).join('/');
      await api(`object/${bucket}/${enc(path)}`, {
        method: 'POST',
        headers: { 'content-type': 'image/jpeg', 'x-upsert': 'true' },
        body: readFileSync(file),
      });
      count++;
    }
  }
}
console.log(`${mode}: ${count} files`);
