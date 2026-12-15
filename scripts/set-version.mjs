// Sets the app version everywhere it's written down. The root package.json is the source: the
// desktop installer (tauri.conf.json points at it) and both apps' About pages read it.
//
// Usage: node scripts/set-version.mjs 0.2.0
import { readFileSync, writeFileSync } from 'node:fs';

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('usage: node scripts/set-version.mjs MAJOR.MINOR.PATCH');
  process.exit(2);
}
const root = new URL('../', import.meta.url);
for (const f of [
  'package.json',
  'apps/desktop/package.json',
  'apps/phone/package.json',
  'packages/core/package.json',
  'packages/ui/package.json',
  'packages/config/package.json',
]) {
  const u = new URL(f, root);
  writeFileSync(u, readFileSync(u, 'utf8').replace(/("version":\s*")[^"]+(")/, `$1${version}$2`));
}
const cargo = new URL('apps/desktop/src-tauri/Cargo.toml', root);
writeFileSync(
  cargo,
  readFileSync(cargo, 'utf8').replace(/^(version\s*=\s*")[^"]+(")/m, `$1${version}$2`),
);
console.log(`version ${version}`);
console.log(`Next: update Cargo.lock (cargo check), commit, then tag: git tag v${version}`);
