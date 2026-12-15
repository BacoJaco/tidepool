# Tidepool

Private two-person Windows tray app + phone PWA. Full spec: [Tidepool-handoff.md](Tidepool-handoff.md).

**Status:** feature-complete, version 0.1.0. To put it on your devices, follow [docs/GOING_LIVE.md](docs/GOING_LIVE.md).

## Layout

| Path              | What                                                      |
| ----------------- | --------------------------------------------------------- |
| `apps/desktop`    | Tauri v2 + Svelte 5 (host window + popup)                 |
| `apps/phone`      | Svelte 5 PWA                                              |
| `packages/core`   | Framework-free TS (i18n, errors; later datasource/sync/…) |
| `packages/ui`     | Theme tokens, Svelte components, sprites                  |
| `packages/config` | Shared tsconfig                                           |
| `supabase/`       | Migrations, seeds, functions, pgTAP                       |
| `docs/`           | Decisions, architecture, privacy, threat model, QA        |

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
   Restart Windows if asked, start Docker Desktop once and accept its terms. It uses WSL 2, which is already set up on this machine.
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

## Going live

Creating the hosted project, push keys, phone-app hosting, backups, the installer and setting up both PCs and phones: step by step in [docs/GOING_LIVE.md](docs/GOING_LIVE.md).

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
4. Redo the setup steps above for the new project (auth settings, function secrets and deploys, the `private.settings` rows), and point both apps' `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` at it.

## Releases

The version lives in the root `package.json`; the installer and both apps' About pages read it.

1. One time: Repository → Settings → Secrets and variables → Actions → **Variables**: add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_PWA_URL` for the hosted project. They're public client values, so variables, not secrets.
2. Bump the version, commit, and tag:
   ```powershell
   node scripts/set-version.mjs 0.2.0
   ```
   Then `cargo check` in `apps/desktop/src-tauri` (updates `Cargo.lock`), commit, `git tag v0.2.0`, `git push --tags`.
3. Actions → Release builds `Tidepool_0.2.0_x64-setup.exe` and attaches it (with a `.sha256`) to a **draft** release. Check it, then publish.
4. To update a PC, run the new installer over the old one. It installs for the current Windows user only (no admin prompt), keeps your sign-in and settings, and puts `THIRD_PARTY_NOTICES.md` next to the app.

Local build: `pnpm build:desktop` (uses `.env.local`). The installer lands in `apps/desktop/src-tauri/target/release/bundle/nsis/`.

### Automatic updates (optional, not turned on)

Tauri's updater needs a signing key that only you hold. To turn it on later: `pnpm --filter @tidepool/desktop tauri signer generate -w ~/.tauri/tidepool.key` (keep the key and its password offline and in your password manager), add `tauri-plugin-updater`, put the public key and `https://github.com/BacoJaco/tidepool/releases/latest/download/latest.json` in `tauri.conf.json` under `plugins.updater`, set `bundle.createUpdaterArtifacts`, and give the Release workflow the `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets. A lost key means users must reinstall by hand once.

## Unsigned builds

Until a code-signing certificate exists, Windows SmartScreen warns on install ("Windows protected your PC"): click **More info → Run anyway**. That's expected for any new unsigned app, and it shows once per version. Check the download against the `.sha256` on the release page if you like:

```powershell
Get-FileHash .\Tidepool_0.1.0_x64-setup.exe -Algorithm SHA256
```

## License

All rights reserved (see `LICENSE`). The code is public to read, not to reuse. Third-party parts keep their own licenses, listed in `THIRD_PARTY_NOTICES.md`.
