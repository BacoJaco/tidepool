// "Download my data" (§14.3): a ZIP with everything you can see, as JSON, plus the original
// photos. Built on the device from what the server already lets you read, so it can never include
// more than that.
import type { DataSource, PhotoBucket } from '../datasource/types.ts';
import { err, ok, type Result } from '../errors/index.ts';
import { zip, type ZipFile } from './zip.ts';

export interface ExportProgress {
  /** Photos fetched so far, and how many there are. */
  readonly done: number;
  readonly total: number;
}

export interface ExportOptions {
  readonly fetchFn?: typeof fetch;
  readonly onProgress?: (p: ExportProgress) => void;
  readonly now?: Date;
}

/** Signed links are asked for this many at a time. */
const SIGN_BATCH = 50;

const README = `Tidepool data export

data.json   everything you can see in Tidepool: both profiles, your space, the daily
            questions and answers, snapshots, scrapbook memories, the bucket list and plans.
photos/     the original photos. Each photo in data.json has a "file" field naming its file.

Hearts aren't included: they only last a day. Times are UTC (ISO 8601).
`;

const safe = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\w-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'x';

/** 'YYYY-MM-DD' in this device's timezone, for the file name. */
const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Storage paths are internal; the export names each photo's file instead. */
function withoutPaths<T extends { storagePath: string; thumbPath: string }>(
  x: T,
): Omit<T, 'storagePath' | 'thumbPath'> {
  const out: Record<string, unknown> = { ...x };
  delete out['storagePath'];
  delete out['thumbPath'];
  return out as Omit<T, 'storagePath' | 'thumbPath'>;
}

export async function buildExport(
  ds: DataSource,
  userId: string,
  opts: ExportOptions = {},
): Promise<Result<{ name: string; blob: Blob }>> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = opts.now ?? new Date();
  const [profiles, space, history, snapshots, scrapbook, bucket, events] = await Promise.all([
    ds.listProfiles(),
    ds.getSpace(),
    ds.listHistory(),
    ds.listSnapshots(),
    ds.listScrapbook(),
    ds.listBucket(),
    ds.listEvents(),
  ]);
  if (!profiles.ok) return profiles;
  if (!space.ok) return space;
  if (!history.ok) return history;
  if (!snapshots.ok) return snapshots;
  if (!scrapbook.ok) return scrapbook;
  if (!bucket.ok) return bucket;
  if (!events.ok) return events;

  const who = (id: string) =>
    id === userId
      ? 'me'
      : safe(profiles.value.find((p) => p.userId === id)?.displayName ?? 'partner');

  // Every photo once, with the file name it gets in the archive.
  const photos: { bucket: PhotoBucket; path: string; file: string }[] = [];
  const snaps = snapshots.value.map((s) => {
    const file = `photos/snapshots/${s.day}_${who(s.createdBy)}.jpg`;
    photos.push({ bucket: 'snapshots', path: s.storagePath, file });
    return { ...withoutPaths(s), file };
  });
  const entries = scrapbook.value.map((e) => ({
    ...e,
    photos: e.photos.map((p, i) => {
      const file = `photos/scrapbook/${e.happenedOn}_${safe(e.title)}_${e.id.slice(0, 8)}_${i + 1}.jpg`;
      photos.push({ bucket: 'scrapbook', path: p.storagePath, file });
      return { ...withoutPaths(p), file };
    }),
  }));

  const data = {
    exportedAt: now.toISOString(),
    you: userId,
    profiles: profiles.value,
    space: space.value,
    questions: history.value,
    snapshots: snaps,
    scrapbook: entries,
    bucketList: bucket.value,
    plans: events.value,
  };

  const enc = new TextEncoder();
  const files: ZipFile[] = [
    { name: 'README.txt', data: enc.encode(README) },
    { name: 'data.json', data: enc.encode(JSON.stringify(data, null, 2)) },
  ];
  let done = 0;
  opts.onProgress?.({ done, total: photos.length });
  for (const b of ['snapshots', 'scrapbook'] as const) {
    const mine = photos.filter((p) => p.bucket === b);
    for (let i = 0; i < mine.length; i += SIGN_BATCH) {
      const batch = mine.slice(i, i + SIGN_BATCH);
      const signed = await ds.signPhotoUrls(
        b,
        batch.map((p) => p.path),
      );
      if (!signed.ok) return signed;
      for (const p of batch) {
        const url = signed.value[p.path];
        // A photo still uploading on the partner's side can be missing: skip it, don't fail.
        if (url) {
          const res = await fetchFn(url).catch(() => null);
          if (!res) return err('offline');
          if (res.ok) files.push({ name: p.file, data: new Uint8Array(await res.arrayBuffer()) });
        }
        opts.onProgress?.({ done: ++done, total: photos.length });
      }
    }
  }
  return ok({
    name: `tidepool-export-${localDay(now)}.zip`,
    blob: zip(files, now),
  });
}
