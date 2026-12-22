# Privacy

Every piece of data stored, why, where, and how it is deleted (§14.2). Update with every migration.

No analytics, tracking, ads or third-party SDKs. All tables live in one Supabase Postgres project; photos in Supabase Storage.

| Data                                            | Why                 | Where                                                       | Visible to                        | Deleted when                                                     |
| ----------------------------------------------- | ------------------- | ----------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------- |
| Email, password hash                            | Sign-in             | `auth.users` (Supabase Auth)                                | Nobody via the API                | Account deletion                                                 |
| Display name, avatar, theme                     | Shown to partner    | `profiles`                                                  | You + partner                     | Account deletion                                                 |
| Timezone, city label                            | Clocks, weather     | `profiles`                                                  | You + partner                     | Account deletion                                                 |
| Latitude/longitude, rounded to 0.01° (~1 km)    | Weather only        | `profiles`                                                  | You + partner                     | Account deletion                                                 |
| Sleep window (self-set)                         | Awake/asleep sprite | `profiles`                                                  | You + partner                     | Account deletion                                                 |
| Notification prefs, quiet hours                 | Notifications       | `profiles`                                                  | You + partner                     | Account deletion                                                 |
| Space (home timezone, invite code)              | Pairing, ritual day | `spaces`                                                    | Members                           | Rows cascade when the space is deleted                           |
| Membership                                      | Who is in the space | `space_members`                                             | Members                           | Leaving or account deletion                                      |
| Daily prompt choice                             | Shared question     | `daily_prompts`                                             | Members                           | With the space                                                   |
| Answers                                         | Daily question      | `prompt_answers`                                            | You; partner only after answering | Leaving (unless kept), account deletion                          |
| Snapshots (row + JPEG, EXIF stripped)           | Daily photo swap    | `snapshots`, bucket `snapshots`                             | You; partner only after snapping  | Leaving (unless kept), account deletion                          |
| Hearts                                          | "Thinking of you"   | `pings`                                                     | Members                           | Leaving (unless kept), account deletion                          |
| Hits and kisses                                 | Playing together    | `pokes`                                                     | Members                           | A day after playing, 30 days unplayed, leaving, account deletion |
| Scrapbook entries + photos                      | Memories            | `scrapbook_entries`, `scrapbook_photos`, bucket `scrapbook` | Members                           | Edit/delete, leaving (unless kept)                               |
| Plans and ideas, with optional dates            | Planning, countdown | `bucket_items`                                              | Members                           | Edit/delete, leaving (unless kept)                               |
| Push subscription (endpoint + keys, user agent) | Phone notifications | `push_subscriptions`                                        | You only                          | Unsubscribe, dead endpoint, account deletion                     |
| Rate-limit counters                             | Abuse prevention    | `private.rate_limits`                                       | Server only                       | Old windows pruned on use; account deletion                      |
| Pending file deletions (paths only)             | Storage cleanup     | `private.storage_deletions`                                 | Server only                       | When the cleanup job runs                                        |
| Encrypted copy of everything above              | Disaster recovery   | GitHub Actions artifact (see Backups)                       | Whoever holds the passphrase      | 90 days after each weekly backup                                 |

Phone notifications go through your phone's push service (Apple, Google or Mozilla). Messages are encrypted for your phone and say only what kind of thing happened ("🐢 is thinking of you"), never answers, notes, titles or photos.

Sent to a third party: the rounded coordinates (no name, account or other data) go to Open-Meteo to fetch current weather, about every 30 minutes while the app runs. City search sends the typed text to Open-Meteo geocoding.

On your device: a copy of recent data for offline use, and downloaded snapshot and scrapbook photos so they open without downloading again. Both are cleared when you sign out or another account signs in.

Not stored: location history, "last online", read receipts, typing status, device identifiers, analytics events.

## Backups

Once a week a GitHub Actions job copies the whole database and every photo, encrypts it (GPG, AES-256) with a passphrase kept as an encrypted GitHub secret, and stores the encrypted file as a workflow artifact on GitHub for 90 days. The repository is public, so anyone signed in to GitHub can download that file, but without the passphrase it can't be read. Keep the passphrase long and random. Because backups last 90 days, deleted answers, photos or accounts can stay in an encrypted backup for up to 90 days after they're deleted here, then they're gone.

## Your copy

Settings → Account → **Download my data** saves a ZIP with everything you can see: both profiles, the space, daily questions and answers (up to two years), snapshots, scrapbook memories, the list of plans and ideas as `data.json`, plus the original photos. It's built on your device from what the server already lets you read, so it never contains more than the app shows you, and it isn't uploaded anywhere. Hearts aren't included (they only last a day).
