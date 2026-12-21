# Development

How to build, test, release and restore Tidepool. To set up your own server and devices, see [GOING_LIVE.md](GOING_LIVE.md). How it fits together is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Layout

| Path              | What                                                |
| ----------------- | --------------------------------------------------- |
| `apps/desktop`    | Tauri v2 + Svelte 5 (host window + popup)           |
| `apps/phone`      | Svelte 5 PWA                                        |
| `packages/core`   | Framework-free TS (data, sync, offline queue, i18n) |
| `packages/ui`     | Theme tokens, Svelte components, beach scene        |
| `packages/config` | Shared tsconfig                                     |
| `supabase/`       | Migrations, seeds, functions, pgTAP                 |
| `docs/`           | Decisions, architecture, privacy, threat model, QA  |

## Prerequisites (Windows, one time)

Run in PowerShell. Close and reopen the terminal afterwards so PATH updates.

1. Node 22 LTS: already installed? `node --version` should print `v22.12` or later.
2. pnpm:
   ```powershell
   corepack enable pnpm
   ```
   If that fails with a permissions error, run it in an Administrator PowerShell, or use `npm install -g pnpm@12.28.0`.
3. Rust (MSVC toolchain):
   ```powershell
   winget install --id Rustlang.Rustup -e
   ```
   Then in a new terminal: `rustup default stable-msvc`.
4. Visual Studio C++ Build Tools with the "Desktop development with C++" workload (Tauri needs MSVC + Windows SDK).
5. WebView2: built into Windows 10/11.
6. Docker Desktop (runs the local database). In an Administrator PowerShell:
   ```powershell
   winget install --id Docker.DockerDesktop -e
   ```
   Restart Windows if asked, start Docker Desktop once and accept its terms. It uses WSL 2.
   The Supabase CLI comes with `pnpm install` (run it as `pnpm exec supabase`).

## Run

```powershell
pnpm install
pnpm dev:phone      # http://localhost:5174
pnpm dev:desktop    # first run compiles Rust (several minutes)
pnpm dev:desktop:web  # desktop UI in a browser at http://localhost:1420, no Rust needed
```

Checks (same as CI):

```powershell
pnpm check
```

## Demo mode (no backend)

With no Supabase URL in `.env.local`, both apps run against an in-memory fake backend and show a "Demo mode" banner. Sign in as `fish@test.local` or `turtle@test.local` with password `tidepool-local-dev`; after you create a space, a pretend partner joins a few seconds later. Nothing is saved.

## Local database

Needs Docker Desktop running.

```powershell
pnpm exec supabase start      # first run downloads images (several minutes)
pnpm exec supabase test db    # run the database tests
pnpm exec supabase db reset   # rebuild from migrations + local test users
pnpm exec supabase stop
```

`supabase start` prints the local API URL and anon key; put them in `.env.local` (copy `.env.example`) to use the real local backend instead of demo mode.
Local test users (already paired): `fish@test.local` and `turtle@test.local`, password `tidepool-local-dev`.
Studio (database UI): http://127.0.0.1:54323. Emails sent locally appear at http://127.0.0.1:54324.

After changing a migration, regenerate types:

```powershell
pnpm exec supabase gen types typescript --local > packages/core/types/db.ts
```

## Restore from a backup

You need: the `.tar.gz.gpg` artifact, the passphrase, a new (or emptied) Supabase project, and Git Bash with `psql` (PostgreSQL client tools) on your PATH.

1. Unpack it:
   ```bash
   gpg --decrypt tidepool-backup-YYYY-MM-DD.tar.gz.gpg | tar -xzf - -C restore
   ```
   (`mkdir restore` first.) You get `db/roles.sql`, `db/schema.sql`, `db/data.sql` and `storage/`.
2. Load the database into the new project, using its Session pooler connection string:
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file restore/db/roles.sql --file restore/db/schema.sql \
     --command 'SET session_replication_role = replica' --file restore/db/data.sql \
     --dbname "NEW_DB_URL"
   ```
3. Put the photos back:
   ```bash
   SUPABASE_URL=https://NEW_REF.supabase.co SUPABASE_SERVICE_ROLE_KEY=... node scripts/storage-backup.mjs restore restore/storage
   ```
4. Redo the setup in [GOING_LIVE.md](GOING_LIVE.md) for the new project (auth settings, function secrets and deploys, the `private.settings` rows), and point both apps' `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` at it.

## Releases

The version lives in the root `package.json`; the installer and both apps' About pages read it.

1. One time: Repository → Settings → Secrets and variables → Actions → **Variables**: add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_PWA_URL` for the hosted project. They're public client values, so variables, not secrets.
2. Bump the version, commit, and tag:
   ```powershell
   node scripts/set-version.mjs 0.2.0
   ```
   Then `cargo check` in `apps/desktop/src-tauri` (updates `Cargo.lock`), commit, `git tag v0.2.0`, `git push --tags`.
3. Actions → Release builds `Tidepool_0.2.0_x64-setup.exe` and attaches it (with a `.sha256` and `latest.json`) to a **draft** release. Check it, then publish.
4. Installed copies offer the update themselves (below). Running the new installer over the old one works too. It installs for the current Windows user only (no admin prompt), keeps your sign-in and settings, and puts `THIRD_PARTY_NOTICES.md` next to the app.

Local build: `pnpm build:desktop` (uses `.env.local`). The installer lands in `apps/desktop/src-tauri/target/release/bundle/nsis/`.

### Automatic updates

Installed copies read `latest.json` from the newest **published** release, so nothing reaches anyone until you publish the draft. The app only installs files signed with your key; its public half is `plugins.updater.pubkey` in `tauri.conf.json`.

One-time setup, in PowerShell from the repo:

```powershell
pnpm --filter @tidepool/desktop tauri signer generate -w "$HOME\.tauri\tidepool.key"
```

```powershell
Get-Content "$HOME\.tauri\tidepool.key" -Raw | gh secret set TAURI_SIGNING_PRIVATE_KEY --repo BacoJaco/tidepool
```

```powershell
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD --repo BacoJaco/tidepool
```

Then put the contents of `tidepool.key.pub` in `pubkey`. Keep the key file and its password in your password manager. If you lose them, make a new pair; everyone reinstalls by hand once. The Release workflow stops if the secrets are missing or don't match `pubkey`.
