# Architecture

Source of truth for intent: `Tidepool-handoff.md` §4–§8. This file records what is actually built.

## Status: phase 0 (scaffold)

| Piece                | Path                               | State                                         |
| -------------------- | ---------------------------------- | --------------------------------------------- |
| Desktop host window  | `apps/desktop/src/host`            | Boots, shows placeholder                      |
| Desktop popup        | `apps/desktop/src/popup`           | Entry point builds; window created in phase 3 |
| Host⇄popup bus types | `apps/desktop/src/bus/protocol.ts` | Types only                                    |
| Rust core            | `apps/desktop/src-tauri`           | Tauri core only, host window                  |
| Phone PWA            | `apps/phone`                       | Boots, tab bar placeholder                    |
| Core                 | `packages/core`                    | `t()` i18n, `Result`/`AppError`               |
| UI                   | `packages/ui`                      | Theme tokens (§13.4), `Card`                  |
| Supabase             | `supabase/`                        | Folders only (phase 1)                        |

## Rules

- `packages/core` never imports Svelte or Tauri (ESLint enforces).
- Only the host webview talks to Supabase. The popup uses the bus.
- No user strings in components; use `t()`.
