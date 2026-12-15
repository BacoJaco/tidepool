# supabase/

Configuration is in `config.jsonc`.

- `migrations/`: the schema. Forward-only and timestamped.
- `seed/`: local test users (prompts and avatars are in the migrations).
- `functions/`: `notify` (push notifications and the hourly photo cleanup), `delete-account`, and shared code in `_shared/`.
- `templates/`: the password-reset email. The hosted project needs it pasted in by hand (see `docs/GOING_LIVE.md`).
- `tests/`: pgTAP tests (`pnpm exec supabase test db`).
