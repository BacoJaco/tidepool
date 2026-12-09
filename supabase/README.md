# supabase/

Phase 1 starts with `supabase init` (writes `config.toml`), then migrations, seeds, functions and pgTAP tests per handoff §8.

- `migrations/` forward-only, timestamped
- `seed/` prompts + avatars
- `functions/` notify, delete-account, export-data, `_shared`
- `tests/` pgTAP RLS tests
