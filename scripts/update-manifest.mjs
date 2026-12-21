// Writes latest.json, the file installed copies of Tidepool read to find a newer version. Fails if
// the installer wasn't signed with the key the app trusts, since such an update would be refused.
//
// Usage: node scripts/update-manifest.mjs path/to/Tidepool_0.2.0_x64-setup.exe v0.2.0 latest.json
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const CONFIG = new URL('../apps/desktop/src-tauri/tauri.conf.json', import.meta.url);
const DOWNLOADS = 'https://github.com/BacoJaco/tidepool/releases/download';

/** The key id inside a base64-wrapped minisign public key or signature. */
export function keyId(wrapped) {
  const line = Buffer.from(wrapped, 'base64').toString('utf8').split('\n')[1] ?? '';
  const id = Buffer.from(line, 'base64').subarray(2, 10);
  if (id.length !== 8) throw new Error('not a minisign key or signature');
  return id.toString('hex');
}

export function manifest({ file, tag, signature, pubkey, date }) {
  if (!pubkey) throw new Error('plugins.updater.pubkey is empty in tauri.conf.json');
  if (keyId(signature) !== keyId(pubkey))
    throw new Error("the installer's signature doesn't match the public key in tauri.conf.json");
  return {
    version: tag.replace(/^v/, ''),
    pub_date: date,
    platforms: { 'windows-x86_64': { signature, url: `${DOWNLOADS}/${tag}/${file}` } },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [exe, tag, out] = process.argv.slice(2);
  if (!exe || !tag || !out) {
    console.error('usage: node scripts/update-manifest.mjs INSTALLER TAG OUTPUT');
    process.exit(2);
  }
  const body = manifest({
    file: basename(exe),
    tag,
    signature: readFileSync(`${exe}.sig`, 'utf8').trim(),
    pubkey: JSON.parse(readFileSync(CONFIG, 'utf8')).plugins.updater.pubkey,
    date: new Date().toISOString(),
  });
  writeFileSync(out, JSON.stringify(body, null, 2) + '\n');
  console.log(`${out}: ${body.version}`);
}
