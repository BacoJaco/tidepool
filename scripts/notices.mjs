// Writes THIRD_PARTY_NOTICES.md: every npm package bundled into the desktop or phone app (recorded
// by the bundled-packages Vite plugin, so run `pnpm build` first), every Rust crate compiled into
// the Windows app, and the bundled fonts, each with its license text. Identical texts are printed
// once. Fails if anything that ships is GPL, LGPL or AGPL only, or has no license at all.
//
// Usage: node scripts/notices.mjs           write the file
//        node scripts/notices.mjs --check   fail if the file is out of date (CI)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CACHE } from './bundled-packages.mjs';
import { permissive, WEAK_COPYLEFT } from './spdx.mjs';

const ROOT = join(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const OUT = join(ROOT, 'docs', 'THIRD_PARTY_NOTICES.md');
const TAURI = join(ROOT, 'apps', 'desktop', 'src-tauri');
const TARGET = 'x86_64-pc-windows-msvc';

const clean = (s) =>
  s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .trim();

/** License-looking files in a package directory, in a stable order. */
function licenseTexts(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^(licen[cs]e|copying|notice|unlicense)/i.test(f))
    .sort()
    .map((f) => clean(readFileSync(join(dir, f), 'utf8')))
    .filter(Boolean);
}

// Packages whose metadata is missing or unclear, checked by hand.
const KNOWN = {};

function npmPackages() {
  const seen = new Map();
  for (const app of ['desktop', 'phone']) {
    const file = join(CACHE, `${app}.json`);
    if (!existsSync(file)) throw new Error(`${file} missing: run \`pnpm build\` first`);
    for (const p of JSON.parse(readFileSync(file, 'utf8'))) {
      const key = `${p.name}@${p.version}`;
      if (seen.has(key)) continue;
      const pkg = JSON.parse(readFileSync(join(p.dir, 'package.json'), 'utf8'));
      const license =
        KNOWN[p.name] ??
        (typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? null));
      seen.set(key, {
        kind: 'npm',
        name: p.name,
        version: p.version,
        license,
        texts: licenseTexts(p.dir),
        source:
          (typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url) ??
          `https://www.npmjs.com/package/${p.name}`,
      });
    }
  }
  return [...seen.values()];
}

function rustCrates() {
  const manifest = join(TAURI, 'Cargo.toml');
  execFileSync('cargo', ['fetch', '--manifest-path', manifest, '--target', TARGET], {
    stdio: 'ignore',
  });
  const meta = JSON.parse(
    execFileSync(
      'cargo',
      [
        'metadata',
        '--format-version',
        '1',
        '--locked',
        '--filter-platform',
        TARGET,
        '--manifest-path',
        manifest,
      ],
      { maxBuffer: 1 << 28, encoding: 'utf8' },
    ),
  );
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  // Walk normal (not build or dev) dependencies from the app: that's what gets compiled in.
  const root = meta.resolve.root;
  const keep = new Set();
  const stack = [root];
  while (stack.length) {
    const id = stack.pop();
    if (keep.has(id)) continue;
    keep.add(id);
    for (const d of nodes.get(id)?.deps ?? []) {
      if (d.dep_kinds.some((k) => k.kind === null)) stack.push(d.pkg);
    }
  }
  keep.delete(root);
  return [...keep]
    .map((id) => byId.get(id))
    .filter((p) => p && p.source) // registry and git crates; our own path crates are skipped
    .map((p) => ({
      kind: 'crate',
      name: p.name,
      version: p.version,
      license: KNOWN[p.name] ?? p.license ?? null,
      texts: licenseTexts(dirname(p.manifest_path)),
      source: p.repository ?? `https://crates.io/crates/${p.name}`,
    }));
}

function fonts() {
  const dir = join(ROOT, 'packages', 'ui', 'tokens', 'fonts');
  const ofl = (f) => [clean(readFileSync(join(dir, f), 'utf8'))];
  return [
    {
      kind: 'font',
      name: 'Jersey 10',
      version: '',
      license: 'OFL-1.1',
      texts: ofl('OFL-Jersey.txt'),
    },
    {
      kind: 'font',
      name: 'Jersey 15',
      version: '',
      license: 'OFL-1.1',
      texts: ofl('OFL-Jersey.txt'),
    },
    { kind: 'font', name: 'Tiny5', version: '', license: 'OFL-1.1', texts: ofl('OFL-Tiny5.txt') },
  ];
}

// MPL-2.0 (§3.2): tell people where the source of each covered component is. We ship them unmodified.
function sourceSection(items) {
  const weak = items.filter((i) => i.license && WEAK_COPYLEFT.has(i.license.trim()));
  if (!weak.length) return [];
  return [
    '## Source code for MPL-2.0 components',
    '',
    'These are used unmodified. Their source code is available at:',
    '',
    ...weak.map((i) => `- ${i.name} ${i.version}: ${i.source.replace(/^git\+/, '')}`),
    '',
  ];
}

function render(items) {
  const label = (i) => (i.version ? `${i.name} ${i.version}` : i.name);
  const groups = new Map();
  for (const i of items) {
    for (const text of i.texts) {
      const h = createHash('sha256').update(text).digest('hex');
      const g = groups.get(h) ?? { text, users: [] };
      g.users.push(label(i));
      groups.set(h, g);
    }
  }
  const section = (title, kind) => {
    const rows = items
      .filter((i) => i.kind === kind)
      .map((i) => `| ${i.name} | ${i.version} | ${i.license} |`);
    return [`## ${title}`, '', '| Name | Version | License |', '| --- | --- | --- |', ...rows, ''];
  };
  // Published without a license file: name the license and where the source and its terms are.
  for (const i of items.filter((x) => !x.texts.length)) {
    groups.set(`none:${i.name}`, {
      text: `Licensed under ${i.license}. No license file is included in the published package; the source and its license terms are at ${i.source}.`,
      users: [label(i)],
    });
  }
  const texts = [...groups.values()]
    .sort((a, b) => a.users[0].localeCompare(b.users[0]))
    .flatMap((g) => [`### ${g.users.join(', ')}`, '', '```text', g.text, '```', '']);
  return [
    '# Third-party notices',
    '',
    'Tidepool includes the following open-source software. Generated by `scripts/notices.mjs`;',
    "don't edit by hand.",
    '',
    ...section('Fonts', 'font'),
    ...section('JavaScript packages (desktop and phone apps)', 'npm'),
    ...section('Rust crates (Windows app)', 'crate'),
    ...sourceSection(items),
    '## License texts',
    '',
    ...texts,
  ].join('\n');
}

const items = [...fonts(), ...npmPackages(), ...rustCrates()].sort(
  (a, b) =>
    a.kind.localeCompare(b.kind) ||
    a.name.localeCompare(b.name) ||
    a.version.localeCompare(b.version),
);
const bad = items.filter((i) => !permissive(i.license));
if (bad.length) {
  for (const i of bad)
    console.error(`not allowed: ${i.name} ${i.version} (${i.license ?? 'no license'})`);
  process.exit(1);
}
const doc = render(items) + '\n';
if (process.argv.includes('--check')) {
  const now = existsSync(OUT) ? readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
  if (now !== doc) {
    console.error(
      'THIRD_PARTY_NOTICES.md is out of date: run `pnpm build && node scripts/notices.mjs`',
    );
    process.exit(1);
  }
  console.log(`notices up to date (${items.length} items)`);
} else {
  writeFileSync(OUT, doc);
  console.log(`wrote ${items.length} items`);
}
