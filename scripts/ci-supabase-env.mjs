// CI helper: turn `supabase status -o json` into TIDEPOOL_IT_* lines for $GITHUB_ENV.
// These are the local stack's well-known development keys, not secrets. Key names differ
// between CLI versions, so several spellings are accepted. Only names are printed to the log.
import { readFileSync } from 'node:fs';

const status = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const pick = (...names) => names.map((n) => status[n]).find(Boolean);

const env = {
  TIDEPOOL_IT_URL: pick('API_URL', 'api_url', 'apiUrl'),
  TIDEPOOL_IT_ANON_KEY: pick('ANON_KEY', 'anon_key', 'PUBLISHABLE_KEY', 'publishable_key'),
  TIDEPOOL_IT_SERVICE_KEY: pick('SERVICE_ROLE_KEY', 'service_role_key', 'SECRET_KEY', 'secret_key'),
};

console.error(`supabase status keys: ${Object.keys(status).join(', ')}`);
for (const [name, value] of Object.entries(env)) {
  if (!value) {
    console.error(`missing ${name}`);
    process.exit(1);
  }
  console.log(`${name}=${value}`);
}
