# Threat model

Full version of §14.1. Each row: threat → mitigation → where it's enforced → test.

| Threat                    | Mitigation                                                                                   | Enforced in                     | Test                        |
| ------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------- | --------------------------- |
| Stranger joins the space  | Single-use expiring codes, `max_members = 2`, rate-limited join                              | DB (phase 1)                    | pgTAP (phase 1)             |
| Peeking before revealing  | RLS + storage policies + server-stamped `day`                                                | DB (phase 1)                    | pgTAP (phase 1)             |
| Stolen laptop / shared PC | Refresh token in Credential Manager, sign out everywhere                                     | Rust `secure_store` (phase 2–3) | cargo test                  |
| Leaked anon key           | RLS is the boundary; CI fails if a public table lacks RLS                                    | DB + CI (phase 1)               | SQL check                   |
| Leaked service-role key   | Edge Function secrets only; rotate if exposed                                                | Ops                             | gitleaks in CI (phase 0 ✅) |
| XSS in webview            | No `{@html}` (ESLint error ✅), strict CSP ✅, `freezePrototype` ✅, minimal capabilities ✅ | Phase 0 → 3                     | lint                        |
| Malicious images          | Client re-encode; bucket JPEG-only, 10 MB                                                    | Phase 6                         | Vitest + pgTAP              |
| Ping/notification spam    | Server rate limits, collapse, quiet hours                                                    | Phase 4, 9                      | pgTAP                       |
| Supply chain              | Lockfiles, `pnpm audit` ✅, `cargo audit` ✅, Dependabot ✅, pnpm min-release-age            | CI                              | CI                          |
| Tampered updates          | Updater signatures, key offline                                                              | Phase 11                        | —                           |
