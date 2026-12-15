# Tidepool

Private two-person Windows tray app + phone PWA. Full spec: [Tidepool-handoff.md](Tidepool-handoff.md).

**Status:** phase 0 (scaffold). Both apps boot with placeholder screens.

## Layout

| Path              | What                                                      |
| ----------------- | --------------------------------------------------------- |
| `apps/desktop`    | Tauri v2 + Svelte 5 (host window + popup)                 |
| `apps/phone`      | Svelte 5 PWA                                              |
| `packages/core`   | Framework-free TS (i18n, errors; later datasource/sync/…) |
| `packages/ui`     | Theme tokens, Svelte components, sprites                  |
| `packages/config` | Shared tsconfig                                           |
| `supabase/`       | Migrations, seeds, functions, pgTAP (phase 1)             |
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

## Later setup (handoff §19)

Done by a human as phases land. Each step gets full instructions here when its phase is built.

1. Hosted Supabase project:
   1. Create a free project at https://supabase.com/dashboard (pick the region closest to you both). Save the database password in a password manager.
   2. Link and push the schema (avatars and prompts are included; local test users are not):
      ```powershell
      pnpm exec supabase login
      pnpm exec supabase link --project-ref YOUR_PROJECT_REF
      pnpm exec supabase db push
      ```
   3. Dashboard → Authentication → Sign In / Providers → Email: keep "Confirm email" on; set minimum password length to 10.
   4. Dashboard → Project Settings → Data API: exposed schemas should be only `public` and `graphql_public` (never `private`).
2. Phone notifications:
   1. Make the keys (prints three lines; keep them in a password manager, not in a file):
      ```powershell
      node scripts/vapid-keys.mjs
      ```
   2. Give the server its secrets and deploy the functions (use your own email for the subject):
      ```powershell
      pnpm exec supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... NOTIFY_SECRET=... VAPID_SUBJECT=mailto:you@example.com
      pnpm exec supabase functions deploy notify
      pnpm exec supabase functions deploy delete-account
      ```
   3. Tell the database where to send events. Dashboard → SQL Editor, with your project ref and the same `NOTIFY_SECRET`:
      ```sql
      insert into private.settings values
        ('notify_url', 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/notify'),
        ('notify_secret', 'THE_NOTIFY_SECRET');
      ```
   4. Put `VITE_VAPID_PUBLIC_KEY=...` (the public key only) in the phone app's build environment.
   5. The daily reminder runs every 5 minutes through `pg_cron` (scheduled by the migration). Check Dashboard → Integrations → Cron shows `tidepool-nudges`.
3. Deploy PWA to Cloudflare Pages; add URL to Supabase Auth redirect URLs (phase 6)
4. Backup workflow secrets (phase 11)
5. Installer: see [Releases](#releases). Install it on both PCs, sign in, and pair.
6. Phones: open the PWA, Add to Home Screen, open it from the home screen, sign in, then Settings → Notifications → Turn on notifications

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
