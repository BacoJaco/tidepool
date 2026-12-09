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
