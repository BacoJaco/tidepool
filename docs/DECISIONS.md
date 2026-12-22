# Decisions (ADRs)

Format: context → decision → consequences. Newest last.

## ADR-001: TypeScript 6.0, not 7.x (phase 0)

- **Context:** `typescript@latest` is 7.0.2, but `typescript-eslint` 8.75 supports `<6.1` and `svelte-check` 4.7 supports `^5 || ^6`.
- **Decision:** pin `typescript@6.0.3`.
- **Consequences:** revisit when both tools support TS 7.

## ADR-002: pnpm 12 via `packageManager` + corepack (phase 0)

- **Context:** spec says pnpm workspaces; no version given.
- **Decision:** `"packageManager": "pnpm@12.28.0"`. CI uses `pnpm/action-setup`, which reads that field. pnpm's supply-chain policy added two very new packages to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`; that list should shrink as those versions age.
- **Consequences:** everyone runs the same pnpm; `corepack pnpm …` works even without a global install.

## ADR-003: Source files live directly under package folders (phase 0)

- **Context:** §5 shows `packages/core/{datasource,…}` with no `src/`.
- **Decision:** follow §5 literally; packages export `.ts` sources directly (no build step). Vite compiles them in the apps; `allowImportingTsExtensions` + `noEmit` in the base tsconfig.
- **Consequences:** zero package build step. If a package is ever published, add a build.

## ADR-004: CSP without Supabase origins until phase 2 (phase 0)

- **Context:** §6.5 CSP needs `https://<project>.supabase.co`, unknown until the project exists. `tauri.conf.json` is static.
- **Decision:** phase 0 CSP keeps every §6.5 directive but only `'self'`, `ipc:` and `http://ipc.localhost` (Tauri IPC) in `connect-src`. `devCsp` additionally allows Vite HMR (`ws://localhost:1420`). Phase 2 adds the Supabase and Open-Meteo origins (local `127.0.0.1:54321` in `devCsp`, the real project in `csp`).
- **Consequences:** one config edit in phase 2. CSP is never `null`.

## ADR-005: Placeholder icons (phase 0)

- **Context:** Tauri won't compile without `icons/icon.ico`; real icons come from `scripts/gen-icons.ts` in phase 10.
- **Decision:** `scripts/gen-placeholder-icons.mjs` writes an original 16×16 pixel "pool" upscaled to the required sizes (no dependencies).
- **Consequences:** replace in phase 10. Provenance in `ASSETS.md`.
- **Update:** replaced by `scripts/gen-icons.mjs` (a tide pool with a heart, drawn natively at 16/24/32/48 px; larger sizes are whole-number enlargements). The tray states are still drawn in Rust on top of `32x32.png`.

## ADR-006: Tauri plugins added per phase (phase 0)

- **Context:** §3 lists ~10 plugins.
- **Decision:** phase 0 ships Tauri core only. Each plugin is added in the phase that uses it, with its capability entry, so capabilities never grant unused permissions.
- **Consequences:** `capabilities/host.json` grows over time; review each addition.

## ADR-007: `supabase/config.toml` deferred to phase 1 (phase 0)

- **Context:** the Supabase CLI isn't installed yet; hand-writing `config.toml` risks drifting from the CLI's template.
- **Decision:** phase 1 starts with `supabase init` and commits its output.
- **Consequences:** `supabase/` holds only folder placeholders in phase 0.

## ADR-008: `Cargo.lock` committed after first local Rust build (phase 0)

- **Context:** §3 says pin exact versions in lockfiles; the scaffold was written on a machine without Rust.
- **Decision:** `tauri` and `tauri-build` are pinned with `=` in `Cargo.toml`; the first `pnpm dev:desktop` generates `Cargo.lock`, which must be committed.
- **Consequences:** until then, CI resolves transitive crates fresh.

## ADR-009: Supabase CLI as a pinned dev dependency

- **Context:** the CLI wasn't installed; v3 is distributed on npm and writes `supabase/config.jsonc` (not `config.toml` as §5 shows).
- **Decision:** `supabase@3.5.0` in root `devDependencies`; run it with `pnpm exec supabase …`. Keep the v3 `config.jsonc`.
- **Consequences:** no global install; everyone and CI use the same CLI version.

## ADR-010: Avatars and prompts are migrations, not seed files

- **Context:** §5 lists `seed/{prompts.sql, avatars.sql}`. `supabase db push` doesn't run seeds on hosted projects, but the app can't work without these rows.
- **Decision:** reference data lives in `migrations/…_reference_data.sql` (idempotent). `seed/` holds local-only data: two paired test users.
- **Consequences:** new prompts ship as new migrations. Production never gets test users.

## ADR-011: `join_space` returns NULL for bad, expired or full codes

- **Context:** raising an error rolls back the transaction, including the rate-limit counter, which would make brute-forcing unlimited.
- **Decision:** wrong/expired/full → `NULL` (the counter commits). Real errors (`already_in_space`, `rate_limited`, `not_authenticated`) still raise.
- **Consequences:** the client shows one generic "code didn't work" message; it doesn't reveal whether a code exists.

## ADR-012: Storage cleanup is queued, not done in SQL

- **Context:** Supabase blocks deleting `storage.objects` from SQL; deletions must use the Storage API.
- **Decision:** deleting `snapshots`/`scrapbook_photos` rows queues their paths in `private.storage_deletions` (trigger). A service-role job (built with the delete-account function) drains the queue. Clients may also delete scrapbook files directly (members have a delete policy).
- **Consequences:** files can outlive their rows until the job runs.

## ADR-013: Leaving and dissolved spaces

- **Decision:** `leave_space(keep_shared default false)` removes the caller's membership and marks the space `dissolved`. Unless `keep_shared`, it deletes everything the leaver created in that space. Reads use `is_member`; every write uses `is_active_member`, so a dissolved space is read-only for the remaining partner.
- **Consequences:** a user who left can create or join a new space right away.

## ADR-014: `get_or_create_today` extras

- **Decision:** besides the §8.5 fields it returns `partner_answered` / `partner_snapped` (whether, not what — the notification copy already says this), `server_now` (for clock-skew correction, §15) and `space_status`. Prompts are picked least-used-first, random among ties, so none repeats until the bank is exhausted.

## ADR-015: Changing `home_timezone` deferred

- **Context:** §10 F1 says a change takes effect from the next day, which needs an effective-date column.
- **Decision:** build it with the daily-question UI; no RPC yet.

## ADR-016: Dependabot ignores TypeScript and `@types/node` major bumps

- **Decision:** ignore semver-major updates for `typescript` (see ADR-001) and `@types/node` (must match the Node 22 runtime).

## ADR-017: Desktop session in Credential Manager, chunked

- **Context:** Credential Manager caps a credential at 2560 bytes; a Supabase session (tokens + user) is bigger.
- **Decision:** supabase-js uses a fixed storage key (`tidepool.auth`). The Rust `secure_store_*` commands accept only allow-listed keys and split values into ≤1000-character chunks (`<key>#0..N` plus a `chunks:N` header written last). The commands are declared in the app manifest, so they need explicit permissions, granted only in `capabilities/host.json`.
- **Consequences:** nothing auth-related touches localStorage in the installed app. In a plain browser (`dev:desktop:web`) it falls back to localStorage.

## ADR-018: keyring 3.6, not 4.x

- **Context:** keyring 4 split into keyring-core + per-OS stores with a new API.
- **Decision:** pin `keyring = "=3.6.3"` with the `windows-native` feature; the code sits behind a `Backend` trait, so moving to 4.x touches one file.

## ADR-019: CSP allows `*.supabase.co` until packaging

- **Context:** the project URL is unknown until the hosted project exists, and `tauri.conf.json` is static.
- **Decision:** `connect-src`/`img-src` allow `https://*.supabase.co` / `wss://*.supabase.co` plus Open-Meteo. `devCsp` also allows the local stack (`127.0.0.1:54321`). Packaging will narrow this to the real project.

## ADR-020: In-memory fake backend and demo mode

- **Decision:** `FakeDataSource` implements `DataSource` in memory. Unit tests use it, and the apps use it when no Supabase URL is configured (or `VITE_FAKE_BACKEND=1`). Demo mode shows a banner, seeds the local test users, and a pretend partner joins 3 s after you create a space.
- **Consequences:** the whole onboarding flow can be clicked through without Docker. Real rules are still tested only against Postgres (pgTAP + integration tests).

## ADR-021: Shared screens live in `packages/ui`; hash routing

- **Decision:** sign-in, profile, pairing and settings are shared Svelte components driven by `SyncService`. Each app adds its own last onboarding step (desktop tray tour, phone install guide) and shell. The desktop main window uses `#/route` hash routing; no SvelteKit.

## ADR-022: Account deletion through cascades

- **Decision:** `delete-account` verifies the JWT, deletes the auth user (foreign keys cascade to every row they created; triggers queue their photos and dissolve their space), then drains the storage queue through `take_storage_deletions` (service role only) and the Storage API.
- **Consequences:** one source of truth for "what belongs to a user": the `created_by … on delete cascade` foreign keys.

## ADR-023: Email links land on the phone app

- **Context:** a desktop app can't receive web redirects.
- **Decision:** sign-up confirmation and password-reset links go to the PWA (`VITE_PWA_URL`, `/reset` for resets). Desktop users confirm by email, then sign in.

## ADR-024: Autostart choice moves to the desktop shell work

- **Decision:** the tray tour ships now; the autostart toggle arrives with the autostart plugin (tray, popup and lifecycle work), so no plugin is added before it's used (ADR-006).

## ADR-025: The beach scene is drawn on a canvas in code

- **Decision:** `packages/ui/scene` draws the beach, the fish and the turtle on a small canvas in art pixels, scaled up by a whole number so the pixels stay sharp. All art is drawn in code (no image files). Time of day and season come from the viewer's timezone and latitude; the partner's sleep window decides when they doze. `PoolScene.svelte` hosts it on the desktop home and the phone Glance tab. Reduced motion stops the idle animation.
- **Consequences:** no asset pipeline, and one engine for both apps. The layout switches between a wide and a tall arrangement by aspect ratio.

## ADR-026: Character options live in `profiles.theme`

- **Decision:** per-person look options are stored in the existing `profiles.theme` jsonb and parsed by `parseTheme` (unknown keys and bad values fall back to defaults). The first option is `fishBall`: the fish leaves the tidepool and rolls along the sand beside the turtle in a water ball. It is off by default, and the partner sees it too. Saving the profile form without a theme keeps the stored one.
- **Consequences:** no migration for new look options; the RLS "update own profile" policy already covers writes.

## ADR-027: Tray icon states drawn in Rust from the app icon

- **Decision:** the unread dot, offline dimming, paused-server "!" and incoming-heart frames are drawn over the 32 px app icon at startup in Rust, instead of shipping a PNG per state.
- **Consequences:** no extra assets to keep in sync with the icon; the art can be swapped for sprite frames during design polish without changing the commands.

## ADR-028: The popup may quit the app directly

- **Context:** §6.5 limits the popup to events, hiding itself and `open_main`. Quit lives in the popup footer and must always be reachable.
- **Decision:** the popup also gets `app_quit`, so Quit works even when the host window is unresponsive. It still has no fs, dialog, secure store, notification or network access.

## ADR-029: "Pause notifications" waits for notifications

- **Decision:** the popup footer ships with Open, Settings and Quit. The pause options arrive with the notification work, so the button never does nothing.

## ADR-030: The app UI follows the time of day

- **Decision:** panel colours switch with the phase of day where the viewer lives: light panels and dark text at dawn and day, dark panels and light text at dusk and night. Accent colours stay with each person's character. Contrast of text is tested at every phase. Panels are solid paper with a dark outline, like the things on the beach; see-through glass looked like a website over a game.
- **Consequences:** no separate light/dark setting for now; the scene and the panels always agree. A manual override can come with the customization work.
- **Update:** Settings → Look now offers Follow the time of day (default), Light or Dark, saved in `profiles.theme.ui`. The choice changes only the panels; the beach scene keeps following the real time.

## ADR-031: Hearts are sent now or not at all

- **Decision:** a heart is not put in the offline outbox. If it can't be sent, the button says why. Arriving hearts are announced once, using a watermark kept in the cache; on a fresh device or after sign-in, existing hearts only set the watermark.
- **Consequences:** no late "thinking of you" hours after the moment. A restart or reconnect never replays old notifications.

## ADR-032: Quiet hours silence the desktop notification too

- **Decision:** during quiet hours an arriving heart only animates the tray icon: no Windows notification and no chime. A burst of hearts within a minute makes at most two notifications (the first, then the total).
- **Consequences:** a heart sent late at night is seen in the tally and the tray, not as a pop-up.

## ADR-033: Changing the shared day applies from the next question

- **Decision:** `set_home_timezone` changes the space's home timezone straight away. Today's question and answers stay as they are; the next question arrives at midnight in the new timezone. Either member of an active space can change it.
- **Consequences:** no pending-change bookkeeping. A change can make the next question arrive a few hours earlier or later once, which the confirmation message explains.

## ADR-034: The client deletes scrapbook files, with the queue as a backstop

- **Decision:** after deleting a photo or memory row, the client removes the storage files itself. The existing delete trigger still queues the paths for the server cleanup job.
- **Consequences:** files disappear at once in the normal case; if the client is offline or the request fails, the cleanup job removes them later. Removing an already-deleted file is harmless.

## ADR-035: Photos are cached by storage path in Cache Storage

- **Decision:** downloaded snapshot and scrapbook photos are kept in the browser's Cache Storage, keyed by bucket and path. Signed URLs are only used to fetch a photo the first time.
- **Consequences:** fewer downloads and instant reopening. The cache is per device and is cleared on sign-out or when another account signs in, so one person's photos don't remain for the next.

## ADR-036: Bucket-list order uses fractional sort values

- **Decision:** each item stores a floating-point `sort`. Moving an item sets it to the midpoint of its new neighbours; the list is renumbered only when two values get too close to split.
- **Consequences:** a move is one row update, so two people reordering different items rarely conflict. If both move items at the same moment, the last write wins and both screens settle on the server's order after the next refresh.

## ADR-037: Web Push without a library

- **Decision:** the notify function encrypts and signs pushes itself with WebCrypto (RFC 8291 and RFC 8292), about 200 lines, tested against the RFC's example message and by decrypting fresh messages.
- **Consequences:** no third-party push library in the server, no Node compatibility layer in Deno, and nothing to keep up to date. Only one record per message, which is plenty for our short JSON.

## ADR-038: The database calls the notify function itself

- **Decision:** triggers call `private.post_notify`, which sends `{kind, ids}` with `pg_net` to the notify function using a shared secret stored in `private.settings`, instead of dashboard-configured database webhooks. The function skips Supabase's user-token check and checks the secret instead.
- **Consequences:** the setup is in migrations and tested in pgTAP; each project only needs two settings rows. Without them nothing is sent, which keeps local development quiet. Failures to post are logged and never undo the write.

## ADR-039: A new phone version waits for "Reload"

- **Decision:** the service worker doesn't take over by itself. The app shows "A new version of Tidepool is ready" with a Reload button.
- **Consequences:** an upload or a half-written answer is never interrupted by an update; until Reload, the old version keeps working.

## ADR-040: Accessories unlock with shared keepsakes, never streaks

- **Context:** small rewards for using Tidepool together, without pressure to show up every day.
- **Decision:** answered days (both of you), scrapbook memories and finished bucket-list ideas each count as a keepsake. Four accessories unlock at 3, 10, 25 and 50. The count is shared, so you earn them together. Your choice is saved in `profiles.theme.accessory` and shows on your character on both screens. Locks are only in the settings UI; a worn accessory stays on even if the count drops (a memory deleted), so nothing is ever taken away.
- **Consequences:** accessories are drawn on top of the character sprite from an anchor per sprite frame (`packages/ui/scene/wear.ts`); a new character sprite needs its own anchor.

## ADR-041: Third-party notices come from what actually ships

- **Context:** §14.6 asks for notices via `license-checker` and `cargo-about`. Vite bundles some dev dependencies (Svelte) and leaves out unused ones, so a dependency list doesn't match what ships.
- **Decision:** a small Vite plugin records the npm packages inside each production build; `scripts/notices.mjs` adds the Windows crates from `cargo metadata` (normal dependencies only) and the fonts, prints each license text once, and fails on GPL/LGPL/AGPL-only or unlicensed items. No extra tools to install. CI checks the file is current. Settings → About loads it on demand; the phone doesn't precache it.
- **Consequences:** after changing dependencies, run `pnpm build && node scripts/notices.mjs` and commit the result.

## ADR-042: The data export is built on the device

- **Context:** §9.3/§14.3 describe an `export-data` Edge Function returning a ZIP. On the free plan a function has tight memory and time limits, and up to 1 GB of photos won't fit through it.
- **Decision:** the app builds the ZIP itself from the same reads it already makes (row rules decide what's included) plus the original photos through signed links. A small store-only ZIP writer (`packages/core/export/zip.ts`) avoids a dependency. The desktop saves through a native Save dialog (`tauri-plugin-dialog`, with `tauri-plugin-fs` writing only to the chosen path); the phone uses the share sheet where it takes files, otherwise a download.
- **Consequences:** no new server code or secrets. History follows the app's two-year read limit; hearts are left out.

## ADR-043: Weekly encrypted backups as workflow artifacts

- **Context:** free Supabase projects have no automatic backups (§15). The repository is public, so workflow artifacts can be downloaded by any signed-in GitHub user.
- **Decision:** `backup.yml` runs every Monday (and on demand): `supabase db dump` for roles, schema and data (the steps from Supabase's migration guide), plus every photo through the Storage REST API (`scripts/storage-backup.mjs`). The bundle is encrypted with GPG (AES-256) using the `BACKUP_PASSPHRASE` secret and kept 90 days. Without the secrets the workflow skips with a warning. CI runs the same dump commands and a photo backup/restore round trip against the local stack.
- **Consequences:** the passphrase is the only thing protecting a backup; it lives in the owner's password manager. Restore steps are in docs/DEVELOPMENT.md.

## ADR-044: Per-user NSIS installer from tagged releases, updater left off

- **Context:** §17 stage 11 asks for an NSIS installer, versioning and an optional updater. Installs must work on a fresh Windows account, and there's no code-signing certificate.
- **Decision:** the root `package.json` holds the version (`tauri.conf.json` points at it; `scripts/set-version.mjs` keeps the other manifests in step). NSIS installs per user (`currentUser`, no admin prompt) and ships `THIRD_PARTY_NOTICES.md`. Pushing a `v*` tag runs `release.yml`, which checks the tag matches the version, builds with the public client values from repository variables, warns past the 20 MB budget, and attaches the installer and its SHA-256 to a draft release. The updater stays off: it needs a signing key only the owner can hold; docs/DEVELOPMENT.md explains how to turn it on.
- **Consequences:** updates mean running the new installer over the old one. Builds are unsigned, so SmartScreen warns once per version.

## ADR-045: Fixes from the pre-release review

- **Context:** a review before going live found writes that could be lost or misfiled, and setup gaps.
- **Decision:**
  - Answers queued offline carry their question's day. The server refuses an answer for a day that has ended (`stale_day`), and the app puts the text back as today's draft. A second answer for the same day is reported (`already_answered`), not treated as success.
  - The outbox sends in order, retries on its own timer, and clears an item's "waiting" state when it gives up.
  - A phone's push endpoint belongs to whoever turned notifications on there last (`save_push_subscription`). Sign-out unsubscribes the phone.
  - Inserting an answer or snapshot bumps `daily_prompts.activity_at` so both members get a realtime signal. The rows themselves stay hidden by the reveal rule.
  - Deleted photo files are removed hourly by `notify` (`{kind:'cleanup'}`, scheduled through pg_cron).
  - The reset-password email links to `/reset?token_hash=…`, which the app verifies itself, so the link works on any device. PKCE links only work in the browser that asked for them.
- **Consequences:** the hosted project needs the reset email template pasted in once (docs/GOING_LIVE.md). The endpoint handover relies on endpoints being unguessable, which push services guarantee.

## ADR-046: Larger interface, with zoom

- **Context:** one art pixel was one screen pixel, rounded down, so at 125% display scaling everything drew at 80% of its intended size.
- **Decision:** on the PC an art pixel is about 1.25 CSS px, rounded to a quarter of a screen pixel. Sign-in and setup are drawn 1.25 times larger, on phones too. Ctrl and +/- move through 75%, 100%, 125%, 150% and 175%, and Ctrl+0 resets. The zoom is kept per device in localStorage, held down where the window is too small, and the tray popup's window grows with it (`popup_set_zoom`).
- **Consequences:** text edges land between screen pixels at some sizes, which is slightly softer but reads better than tiny crisp text.

## ADR-047: Your own character, with five saved looks

- **Context:** the design mockup had an avatar editor (recolour the character, paint pixels on it) that the app never got; only the fish/turtle choice and the unlockable accessories (ADR-040) were built.
- **Decision:** a "Your character" settings tab for both characters. You recolour the fish's body or the turtle's shell and skin (swatches or any colour) and paint single pixels on the character. Paint is stored on the first frame facing right, moves with each frame's bob, and is drawn only where the body is, so nothing floats when the turtle tucks in. Buttons and name tags follow your main colour, nudged lighter or darker until text on them stays readable. Up to five looks (colours, paint and accessory) are kept in slots. Everything lives in `profiles.theme` (`avatar`, `saved`), so no database change; a look made for the other character is kept but can't be worn until you switch back. Accessories moved here from the Look tab.
- **Consequences:** a new character sprite needs paint that fits its shape; designs for the old shape are still stored but may land in odd places. Painted pixels sit on top of the face, so painting over an eye hides its blinks.

## ADR-048: Desktop updates from GitHub releases

- **Context:** every new Windows version meant downloading and running an installer (ADR-044).
- **Decision:** `tauri-plugin-updater` checks `latest.json` on the newest published release at launch and every six hours. An update is only installed when you press Restart to update. The Release workflow signs the installer with the owner's key (GitHub Actions secrets) and `scripts/update-manifest.mjs` refuses a signature that doesn't match the app's public key.
- **Consequences:** 0.1.2 and older need one last manual install. Losing the signing key means one manual reinstall for everyone. Someone with both the key and release access could ship a fake update, so the key stays in the owner's password manager.

## ADR-049: Three sections and one list

- **Context:** plans, the bucket list, the scrapbook, snapshots and past answers each had their own page, and several overlapped.
- **Decision:** three sections: Beach (today), Us (everything shared, in one timeline) and Next (one list). Plans moved into `bucket_items` as items with a date, and list categories are no longer shown. Old plans moved over with their dates, and the `events` table stays, empty and read-only.
- **Consequences:** the database change has to go out before the apps that use it. Until it updates, an older app shows no plans or countdown and can't save new plans; everything else in it works.

## ADR-050: Hits and kisses in their own table

- **Context:** hits and kisses are sent like hearts, but they wait for the other person and never notify.
- **Decision:** a new `pokes` table with a `seen_at` time, instead of new kinds in `pings`. Every version up to 0.1.4 counts each ping as a heart, and each new ping sends a phone notification.
- **Consequences:** the database change has to go out before the apps that use it. An older app shows nothing; what was sent to it waits up to 30 days for the update.
