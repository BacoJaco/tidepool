// The tray popup must never contain the server client (§6.5). After `pnpm build`, look through
// every chunk the popup page loads for code that only the Supabase or cache libraries contain.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'apps/desktop/dist';
const html = readFileSync(join(dist, 'popup.html'), 'utf8');
const entry = /src="\/?(assets\/[^"]+\.js)"/.exec(html)?.[1];
if (!entry) throw new Error('popup entry script not found in popup.html');

const seen = new Set();
const queue = [entry];
while (queue.length) {
  const file = queue.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  const code = readFileSync(join(dist, file), 'utf8');
  for (const m of code.matchAll(/(?:from|import\()\s*["']\.\/([^"']+\.js)["']/g))
    queue.push(`assets/${m[1]}`);
  for (const marker of [
    'createClient',
    'GoTrueClient',
    'RealtimeClient',
    'PostgrestClient',
    'Dexie',
  ]) {
    if (code.includes(marker)) {
      console.error(`popup bundle ${file} contains ${marker}`);
      process.exit(1);
    }
  }
}
console.log(`popup bundle clean (${seen.size} files)`);
