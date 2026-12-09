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
6. Phase 1+: Docker Desktop and the Supabase CLI (see "Later setup").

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

After the first `pnpm dev:desktop`, commit `apps/desktop/src-tauri/Cargo.lock`.

## Later setup (handoff §19)

Done by a human as phases land. Each step gets full instructions here when its phase is built.

1. Supabase project + `supabase link` + `supabase db push` + seed (phase 1)
2. VAPID keys, Edge Function secrets, DB webhooks → `notify` (phase 9)
3. Deploy PWA to Cloudflare Pages; add URL to Supabase Auth redirect URLs (phase 6)
4. Backup workflow secrets (phase 11)
5. Build installer, install on both PCs, pair (phase 11)
6. Phones: open PWA, Add to Home Screen, sign in, enable notifications (phase 6/9)

## Unsigned builds

Until a code-signing certificate exists, Windows SmartScreen warns on install: click **More info → Run anyway**.
