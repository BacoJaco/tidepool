// A Vite plugin that records which npm packages end up in a production build, so the third-party
// notices list exactly what ships (bundled dev dependencies such as Svelte included, unused
// dependencies left out). Writes node_modules/.cache/tidepool/<name>.json; read by notices.mjs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE = join(ROOT, 'node_modules', '.cache', 'tidepool');

/** The package directory a module id belongs to, or null for our own code. */
function packageDir(id) {
  const path = id.split('?')[0].replaceAll('\0', '').replaceAll('/', sep);
  const marker = `${sep}node_modules${sep}`;
  const at = path.lastIndexOf(marker);
  if (at < 0) return null;
  const rest = path.slice(at + marker.length).split(sep);
  const parts = rest[0]?.startsWith('@') ? rest.slice(0, 2) : rest.slice(0, 1);
  return path.slice(0, at + marker.length) + parts.join(sep);
}

/** @param {string} name which app this build is for */
export function bundledPackages(name) {
  return {
    name: 'tidepool-bundled-packages',
    apply: 'build',
    generateBundle(_options, bundle) {
      const dirs = new Set();
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk') continue;
        for (const id of Object.keys(out.modules)) {
          const d = packageDir(id);
          if (d) dirs.add(d);
        }
      }
      const pkgs = [...dirs]
        .map((dir) => {
          const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
          return { name: pkg.name, version: pkg.version, dir };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
      mkdirSync(CACHE, { recursive: true });
      writeFileSync(join(CACHE, `${name}.json`), JSON.stringify(pkgs, null, 2));
    },
  };
}
