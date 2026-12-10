# Threat model

Full version of §14.1. Each row: threat → mitigation → where it's enforced → test. ✅ = in place.

| Threat                            | Mitigation                                                                                      | Enforced in                     | Test                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------ |
| Stranger joins the space          | Single-use codes expiring in 48 h ✅, `max_members = 2` ✅, join limited to 5 tries / 15 min ✅ | DB                              | pgTAP `02_pairing` ✅                      |
| Peeking before revealing          | RLS ✅ + storage policies ✅ + server-stamped `day` ✅                                          | DB                              | pgTAP `03_daily`, `04_storage` ✅          |
| Spoofed owner/space/day on writes | BEFORE INSERT triggers overwrite them from the JWT ✅; ownership can't change on update ✅      | DB                              | pgTAP `03_daily`, `05_shared_and_leave` ✅ |
| Stolen laptop / shared PC         | Refresh token in Credential Manager, sign out everywhere                                        | Rust `secure_store` (phase 2–3) | cargo test                                 |
| Leaked anon key                   | RLS is the boundary ✅; `anon` has no table or function grants ✅                               | DB                              | pgTAP `01_schema` ✅                       |
| Leaked service-role key           | Edge Function secrets only; rotate if exposed                                                   | Ops                             | gitleaks in CI ✅                          |
| XSS in webview                    | No `{@html}` (ESLint error ✅), strict CSP ✅, `freezePrototype` ✅, minimal capabilities ✅    | Desktop app                     | lint                                       |
| Malicious images                  | Client re-encode; buckets JPEG-only, 10 MB ✅                                                   | Phase 6 + DB                    | Vitest + pgTAP `01_schema` ✅              |
| Ping/notification spam            | Pings 30 / 10 min ✅, client collapse, quiet hours                                              | DB + phase 4, 9                 | pgTAP `03_daily` ✅                        |
| Supply chain                      | Lockfiles, `pnpm audit` ✅, `cargo audit` ✅, Dependabot ✅, pnpm min-release-age ✅            | CI                              | CI                                         |
| Tampered updates                  | Updater signatures, key offline                                                                 | Phase 11                        | —                                          |
