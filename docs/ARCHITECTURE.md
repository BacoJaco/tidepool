# Architecture

Source of truth for intent: `Tidepool-handoff.md` §4–§8. This file records what is actually built.

## Status

| Piece               | Path                     | State                                                                                                                                                                                                                               |
| ------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop host window | `apps/desktop/src/host`  | Onboarding, beach scene, dashboard strip, hearts, daily question, Swaps gallery, Scrapbook, Bucket list, Plans, settings (+ notifications, start with Windows, diagnostics); owns the backend; serves the popup and drives the tray |
| Desktop popup       | `apps/desktop/src/popup` | Dashboard strip, beach scene, today's question card (drafts kept by the host), snapshot status with thumbnails, bucket-list idea with Shuffle, heart button and tally, Open / Settings / Quit; data only through the bus            |
| Host⇄popup bus      | `apps/desktop/src/bus`   | Typed requests (5 s timeout → offline) and pushed view-model updates over Tauri events                                                                                                                                              |
| Rust core           | `apps/desktop/src-tauri` | Tray (icon states, tooltip), popup window, single instance, autostart, window state, rotating logs, `secure_store_*`, `tray_set_*`, `open_main`, `app_quit`                                                                         |
| Phone PWA           | `apps/phone`             | Onboarding, install guide, password reset, tabs (Glance dashboard with latest memories, Snap, Question, Heart, Memory, Idea or Plan under Add), settings                                                                            |
| Core                | `packages/core`          | `DataSource` (+ Supabase and fake versions), errors, i18n, Dexie cache, outbox, `SyncService`, timezone and geocoding helpers                                                                                                       |
| UI                  | `packages/ui`            | Pixel look (`look/`, `tokens/base.css`, bundled fonts), beach scene, shared screens (auth, profile, pairing, settings, onboarding gate), status strip, icon menu                                                                    |
| Supabase            | `supabase/`              | Migrations, pgTAP tests, Edge Functions `delete-account` and `notify`                                                                                                                                                               |

## Rules

- `packages/core` never imports Svelte or Tauri (ESLint enforces).
- Only the host webview talks to Supabase. The popup uses the bus.
- No user strings in components; use `t()`.

## Database

- `public`: API-exposed tables. RLS on all; `anon` has no grants.
- `private`: helpers (`my_space_id`, `is_member`, `is_active_member`, `space_today`, `has_answered`, `has_snapped`, `check_rate`, storage path checks) and internal tables. Not exposed.
- Clients never set `created_by`, `space_id` or `day`: BEFORE INSERT triggers stamp them from the JWT and server clock.
- Reads require membership; writes require membership of an _active_ (not dissolved) space.
- RPCs: `create_space`, `join_space`, `rotate_invite`, `leave_space`, `get_or_create_today`, `set_home_timezone`, `get_storage_usage`.
- Storage: private buckets `snapshots` and `scrapbook` (JPEG, 10 MB). Snapshot files follow the same reveal rule as rows.

## App data flow

- `createBackend()` wires `DataSource` → `SyncService` + Dexie cache + outbox. Apps hold one instance (desktop: host window only).
- `SyncService` is a Svelte store (`$sync`). It renders cached data first, refetches everything on sign-in, focus, network return, realtime reconnect and every 10 minutes, and treats realtime events only as "refetch" signals (debounced 250 ms).
- Sign-out and account deletion wipe the local cache; a different user signing in on the same PC never sees the previous person's cached data.
- A paused Supabase project (free projects sleep after about a week without use) answers HTTP 540. The data source's `fetch` turns that into a `paused` error for every client. The app then shows "Tidepool's server is sleeping" with how to resume it, the tray shows its "!" icon, and answers, bucket items and queued changes wait in the outbox instead of being dropped.

## Beach scene

- `packages/ui/scene`: `world.ts` builds the static beach once per size, season, weather and lighting; `engine.ts` (`PoolEngine`) draws water, characters, hearts, weather and light every frame (~30 fps, paused while the window is hidden); `sprites.ts` holds the pixel art; `time.ts` works out phase of day, season and sleep.
- `PoolScene.svelte` turns `me`/`partner` profiles into scene actors, picks a whole-number pixel scale, overlays name tags as HTML, and handles clicks (either character: send a heart). A hidden text description covers screen readers.
- The fish's water ball (`theme.fishBall`) follows the turtle a short gap behind it, within a lane on the sand.

## Sections

Both apps have three sections, plus Settings behind the gear in the top corner:

- **Beach**: the scene and a Today button, which opens today's hearts, kisses and hits, the question and the snapshots in a panel. A coral dot on it means the question needs your answer, or your partner sent something you haven't looked at on this device (`packages/ui/data/today.ts`).
- **Us**: everything you've shared, newest first (`packages/ui/data/timeline.ts`). Memories are cards; each day's answers and snapshots share one row that opens. Search and tags sit behind the search button.
- **Next**: one list of things to do together. Items with a date count down; the rest wait under Someday.

The phone menu also has a camera button for today's snapshot (`apps/phone/src/tabs.ts`).

## Clocks, weather and plans

- The status strip shows both local times (ticking on the minute), each person's current weather, an "asleep" mark from the partner's self-set sleep window only, and a countdown to the soonest upcoming plan ("Next visit · 12d 4h"); clicking it opens Next.
- On someone's birthday (`profiles.birthday`, `MM-DD`, set by hand in the database) their character wears a party hat and the beach says so on both sides, from midnight to midnight in their own timezone (`isBirthday`).
- Weather comes from Open-Meteo (`WeatherService`), using the rounded coordinates in each profile. It's cached for 30 minutes per place in memory and in the Dexie `kv` table, and the last value is kept when offline. `LiveWeather` (`packages/ui/data`) keeps both people's weather fresh in the host or phone app; the popup gets it through the bus. Your own weather also sets the beach scene's weather.
- A plan is a `bucket_items` row with `due_at` set. The old `events` table is empty and read-only; it stays so older app versions keep loading.

## Daily question

- `get_or_create_today` picks the day's question (in the space's home timezone) and returns it with your answer, your partner's answer only once you've answered, whether they've answered, and when the next question arrives. Row-level security enforces the same reveal for every read, including history.
- `SyncService` holds today's question and the history (newest first), refreshes just after the rollover, and reports your partner's answer once per day through `onPartnerAnswered` (a watermark in the cache stops repeats after a restart).
- Answering offline puts the answer in the outbox ("Will send when online"); its outbox id is the row's `client_id`, so a retry lands once. Answering twice counts as success and keeps the first answer.
- Drafts are saved per day in the cache every 2 s and when the box loses focus or the window hides. The popup saves through the bus, so closing it never loses text.
- Today's card opens from the Today button on the Beach. Past days, with both answers side by side, are in Us, where search covers the cached questions and answers.
- Desktop: the tray shows the unread dot while your partner has answered and you haven't, and a notification says so (switchable; silent during quiet hours). It never includes the answer.
- Either person can move the shared day's timezone in Settings → Account. Today's question stays; the next arrives at midnight in the new timezone.

## Daily snapshot

- Phone camera button: shutter (camera file input) → preview → Send, one photo per person per day. `packages/core/images/photo.ts` decodes with the camera's rotation, resizes to 2048 px (long edge) plus a 480 px thumbnail and re-encodes to JPEG, which drops all EXIF/GPS. HEIC works where the browser can read it (iPhones and Macs), through an `<img>` when `createImageBitmap` refuses. Safari writes its own EXIF block into every JPEG it makes, so `stripMetadata` removes it and `hasExif` checks both files before upload. Files over 25 MB or that can't be decoded (e.g. HEIC on Windows) get a friendly error.
- Files go to `snapshots/{space}/{day}/{user}.jpg` and `_thumb.jpg`, then the row is inserted. Storage and row rules hide your partner's photo, even its signed link, until you've sent yours. Clients read through 1-hour signed links, reused for 50 minutes (`SyncService.photoUrls`).
- Snapshots aren't queued offline: a photo is large and belongs to the moment, so the Send button shows the error and can be tried again.
- Past days are in Us, with lazy-loaded thumbnails and a full-size viewer with ←/→/Esc and Save to PC (a normal download).
- Desktop popup: who has sent today's snapshot, with thumbnails once revealed; clicking opens today's snapshots. The tray shows the unread dot while your partner has sent one and you haven't, and a notification says so (switchable, silent in quiet hours, never showing the photo).

## Scrapbook

- A memory is a row in `scrapbook_entries` (date, title, note, up to 8 tags) plus up to 20 rows in `scrapbook_photos`. Photos go through the same resize/EXIF-strip as snapshots and are stored at `scrapbook/{space}/{entry}/{photo}.jpg` and `_thumb.jpg`. Either member can edit or delete any memory.
- Saving a memory writes the row first, then uploads photos one at a time in the background. `SyncState.uploads` shows each photo as waiting, resizing, uploading or failed, with Retry and Skip. Uploads aren't queued across restarts: a failed photo stays in the form to try again.
- Deleting a photo or memory removes the rows, then the client deletes the files. A trigger also queues the paths for the server cleanup job, so files the client couldn't remove are still deleted.
- Desktop `/us`: the timeline grouped by month, search over titles, notes, tags and answers, tag filter chips, and dropping photos anywhere starts a new memory. `/us/{id}` shows the photos (full size only for the one on screen, ←/→/Esc), note, tags and who added it, with Edit and Delete.
- Phone: the same timeline, with + to add a memory.

## Next (the shared list)

- `bucket_items` rows, each with an optional date (`due_at`). Adding a date turns an idea into a plan; clearing it turns it back. The old `category` is still stored but not shown. Either of you can add, edit, reorder, check off or delete. The server stamps `done_at`/`done_by` when an item is checked off and refuses a link to a memory from another space.
- Undated items have a fractional `sort` (`packages/core/bucket/bucket.ts`): a move writes only the moved row, with a value halfway between its new neighbours. When two neighbours get too close (after ~30 moves into the same gap), the list is renumbered first.
- Changes show at once and go back if the server refuses. Adding an idea offline queues it in the outbox (kind `bucket`) and shows it as "Will add when online"; the client id makes the retry land once.
- `/next`: Coming up (by date), Someday (drag to reorder, or Alt+arrow keys), then "Done and past", folded. Checking something off offers to add a memory, prefilled with the title and linked when saved.
- Popup: "Idea for tonight" shows a random undated item, kept until it's checked off or Shuffle asks the host for another. Only the title is sent to the popup.

## Photo cache

- `packages/core/images/cache.ts` keeps downloaded photos in Cache Storage, keyed by bucket and path (never the signed URL, which changes). Photos never change once uploaded, so a cached copy is always right. Opening Us again shows photos with no network.
- The cache is cleared on sign-out and when a different account signs in. Where Cache Storage isn't available, the signed URL is used directly.

## Notifications

- Choices live on the profile (`notify_prefs`, `quiet_hours`), so both devices follow them: desktop toasts/chime/tray per event, phone push per event (memory on, bucket list off by default), an optional daily reminder time, quiet hours, and a pause (1 hour, or until quiet hours end tomorrow; also from the popup's bell).
- Desktop: the host shows toasts itself while running (`host/shell.ts`). Quiet hours and pauses silence toasts and the chime; the tray still updates. The daily reminder fires once a day within five minutes of the chosen time if today's question is unanswered.
- Phone push: inserts into `pings`, `prompt_answers`, `snapshots`, `scrapbook_entries` and a bucket item being checked off call `private.post_notify`, which posts `{kind, space_id, actor, target, day}` to the `notify` Edge Function through `pg_net` with a shared secret. Nothing is sent until `private.settings` has the function's URL and secret. A `pg_cron` job checks for due daily reminders every 5 minutes.
- `notify` (`supabase/functions/notify`) finds the partner (or the reminder's person), applies `shouldPush` (per-kind switch, quiet hours, pause; `_shared/push-rules.ts`, checked against the app's prefs parsing in tests), and sends a content-free message ("🐟 is thinking of you") to each of their subscriptions. 404/410 removes a subscription. Messages carry a tag, so repeats replace each other.
- Web Push is done with WebCrypto only (`_shared/webpush.ts`): RFC 8291 aes128gcm encryption (tested byte-for-byte against the RFC's example) and RFC 8292 VAPID.
- Phone service worker (`apps/phone/src/sw.ts`, built to `/sw.js` with the list of built files): keeps the app shell offline, shows pushes, opens the right tab on tap (`?tab=` or a message to the open app), and resubscribes on `pushsubscriptionchange`. A new version waits until the app's "Reload" banner is tapped. Not registered in development.
- Turning notifications on is only offered in the installed app (iOS and Android require it) and asks for permission from the tap. The subscription is saved per person and refreshed on each start; signing out deletes it so the next person on that phone doesn't get the previous person's notifications.

## Hearts

- One tap sends a heart (`SyncService.sendHeart`). Hearts are not queued offline: one should arrive now or not at all. The server allows 30 per 10 minutes.
- `SyncService` keeps the last 24 hours of hearts for today's tally and reports new hearts from your partner through `onHearts`. A watermark saved in the cache means hearts are announced once and never replayed after a restart or reconnect.
- Desktop, when a heart arrives: the tray heart animation, a Windows notification ("🐢 is thinking of you") and a short synthesised chime, each switchable in Settings → Notifications. During quiet hours (default 23:00–08:00) only the tray animates. Several hearts within a minute become one more notification with the total. The scene plays a heart flying to you, in the main window and the popup.

## Hits and kisses

- Action, the last button in the bottom bar, opens a rainbow over your character (`ActionMenu`) with Kiss, Heart and Hit. Today's counts for both of you (`actionsToday`) are on the Today page. Hits and kisses are rows in `pokes` (`SyncService.sendPoke`, 60 per 10 minutes), a table of its own so older versions don't count them as hearts and nothing is pushed to a phone.
- A row waits with `seen_at` empty until the other person has the beach in front of them (on desktop, the window has to be showing). `PoolScene` then plays everything waiting, one animation per kind ("hit you 4 times!"), and `markPokesSeen` clears it on every device. Played rows are deleted after a day, unplayed ones after 30 days (`tidepool-poke-cleanup`).
- `scene/antics.ts` works out where both characters are at each moment, for a swimming fish, a fish in its ball and a turtle; `PoolEngine.play` queues and draws them. The same action again starts from where the last one ended. With reduced motion nobody moves and the screen doesn't shake.
- Five hits within a minute make a character dizzy for a minute (`scene/dizzy.ts`). Each device works this out for itself. Hitting or kissing gets you back on your feet.
- The bonk and smooch follow the chime switch, its volume, quiet hours and pauses.

## Desktop shell

- **Tray:** right-click toggles the popup beside the icon (above a bottom taskbar, below a top one, kept inside the work area; bottom-right corner if the icon position is unknown). Left-click shows the main window. Icon states (idle, unread dot, dimmed offline, "!" for a paused server, a floating heart) are drawn from the app icon in Rust (`tray_icons.rs`). The host sets the state and a tooltip with the partner's local time, checked every 30 s.
- **Popup:** created on first use, then hidden and reused. Hides on blur and Esc. A tray click right after a blur-hide doesn't reopen it, so a second right-click closes it.
- **Updates:** `host/updates.ts` reads `latest.json` from the newest GitHub release 15 seconds after launch and every six hours. The update bar's button downloads the installer, checks its signature against the public key in `tauri.conf.json`, and installs it; Windows then reopens Tidepool.
- **Main window:** closing hides it. A second launch focuses it (single instance). Size and position are remembered (not visibility). Launched with `--hidden` by the autostart entry, so a login start only shows the tray.
- **Start with Windows:** turned on once on the first run of an installed build, then only the Settings toggle changes it. Dev builds never register it.
- **Sleep:** a gap of over 90 s between the host's 30 s ticks means the PC slept, so it refreshes everything.
- **Logs:** `%LOCALAPPDATA%\com.tidepool.app\logs\tidepool.log`, 1 MB per file, last 5 kept. Lifecycle events and error codes only. "Copy diagnostics" in Settings copies the version, Windows version, sync status, last sync time and recent error codes.
- **Notifications:** the notification plugin is allowed in the host window only.
- **Popup isolation:** its capability allows only events, hiding itself, `open_main` and `app_quit` (Quit must work even if the host is stuck). ESLint blocks server, cache and host imports in popup and bus code, and CI scans the built popup bundle for the server client (`scripts/check-popup-bundle.mjs`).

## Look

- Ported from `docs/design/tidepool-mockup.html`. Everything sits on one pixel grid: one art pixel is `--P` CSS pixels, chosen so it covers a whole screen pixel at any display scaling (about one screen pixel; two on phones and other dense screens). Small print (Tiny5) is drawn at twice the grid. Spacing and card widths are in grid units too. Click targets are 30 px with a mouse and 44 px on touch screens. Fonts are Jersey 10 (text), Jersey 15 (headings) and Tiny5 (small print), bundled in `packages/ui/tokens/fonts`.
- Settings is split into sections in a tab row (Profile, Your character for the fish, Notifications and This PC on desktop, Account with the shared day, About), one shown at a time.
- Panels, buttons and fields are drawn with 8×8 pixel frames used as `border-image`. `Look.svelte` sets the colours on `<html>` from the time of day where you are (cream paper with dark text by day, dark paper at night), your character (buttons) and your partner's (name tags, strip marker).
- Both apps put one full-window beach scene behind everything. The home screen (desktop) and Glance tab (phone) are the scene itself, with a status strip on top and an icon menu at the bottom. Other screens float over it as cards, and the scene is decoration only there.
