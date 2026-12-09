# Release readiness (don't build; don't block)

Checklist from §18. Tick only when actually done.

- [ ] Paid Supabase plan, staging + prod, DPA, region, status page, monitoring
- [ ] Privacy policy, ToS, 18+ minimum age, GDPR/US state-law compliance
- [ ] Commercial weather license
- [ ] Trademark search on "Tidepool"
- [ ] Windows code-signing cert, signed auto-updates
- [ ] Support contact + illegal-content reporting path
- [ ] Link invites, per-space quotas, server thumbnails, per-IP limits, a11y audit
- [ ] (Optional) E2E encryption plan

Already shaped for it: `spaces`/`space_members`, space-scoped RLS, generic avatars, `DataSource` seam, i18n, in-app export/delete, content-free notifications, no tracking.
