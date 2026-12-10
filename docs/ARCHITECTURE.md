# Architecture

Source of truth for intent: `Tidepool-handoff.md` §4–§8. This file records what is actually built.

## Status

| Piece                | Path                               | State                                                                                                                         |
| -------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Desktop host window  | `apps/desktop/src/host`            | Onboarding, home placeholder, settings; owns the backend                                                                      |
| Desktop popup        | `apps/desktop/src/popup`           | Entry point builds; window created in phase 3                                                                                 |
| Host⇄popup bus types | `apps/desktop/src/bus/protocol.ts` | Types only                                                                                                                    |
| Rust core            | `apps/desktop/src-tauri`           | Host window + `secure_store_*` commands (Credential Manager)                                                                  |
| Phone PWA            | `apps/phone`                       | Onboarding, install guide, password reset, tabs, settings                                                                     |
| Core                 | `packages/core`                    | `DataSource` (+ Supabase and fake versions), errors, i18n, Dexie cache, outbox, `SyncService`, timezone and geocoding helpers |
| UI                   | `packages/ui`                      | Theme tokens, shared screens (auth, profile, pairing, settings, onboarding gate)                                              |
| Supabase             | `supabase/`                        | Folders only (phase 1)                                                                                                        |

## Rules

- `packages/core` never imports Svelte or Tauri (ESLint enforces).
- Only the host webview talks to Supabase. The popup uses the bus.
- No user strings in components; use `t()`.

## Database

- `public`: API-exposed tables. RLS on all; `anon` has no grants.
- `private`: helpers (`my_space_id`, `is_member`, `is_active_member`, `space_today`, `has_answered`, `has_snapped`, `check_rate`, storage path checks) and internal tables. Not exposed.
- Clients never set `created_by`, `space_id` or `day`: BEFORE INSERT triggers stamp them from the JWT and server clock.
- Reads require membership; writes require membership of an _active_ (not dissolved) space.
- RPCs: `create_space`, `join_space`, `rotate_invite`, `leave_space`, `get_or_create_today`, `get_storage_usage`.
- Storage: private buckets `snapshots` and `scrapbook` (JPEG, 10 MB). Snapshot files follow the same reveal rule as rows.

## App data flow

- `createBackend()` wires `DataSource` → `SyncService` + Dexie cache + outbox. Apps hold one instance (desktop: host window only).
- `SyncService` is a Svelte store (`$sync`). It renders cached data first, refetches everything on sign-in, focus, network return, realtime reconnect and every 10 minutes, and treats realtime events only as "refetch" signals (debounced 250 ms).
- Sign-out and account deletion wipe the local cache; a different user signing in on the same PC never sees the previous person's cached data.

## Beach scene

- `packages/ui/scene`: `world.ts` builds the static beach once per size, season, weather and lighting; `engine.ts` (`PoolEngine`) draws water, characters, hearts, weather and light every frame (~30 fps, paused while the window is hidden); `sprites.ts` holds the pixel art; `time.ts` works out phase of day, season and sleep.
- `PoolScene.svelte` turns `me`/`partner` profiles into scene actors, picks a whole-number pixel scale, overlays name tags as HTML, and handles clicks (yourself: send a heart; partner: a gentle poke). A hidden text description covers screen readers.
- The fish's water ball (`theme.fishBall`) follows the turtle a short gap behind it, within a lane on the sand.
