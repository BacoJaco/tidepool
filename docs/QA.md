# Manual QA checklist (desktop)

Run on the installed build. Fill in per release.

- [ ] `pnpm dev:desktop` opens the Tidepool window (phase 0)
- [ ] Tray right-click toggles popup; left-click focuses main (phase 3)
- [ ] Popup position correct with taskbar bottom / top / left / right (phase 3)
- [ ] Autostart launches hidden to tray (phase 3)
- [ ] Sleep/resume triggers full refresh (phase 3)
- [ ] Toasts show branded identity in installed build (phase 4)
- [ ] Usable at 100% / 150% / 200% scaling (phase 10). Checked in the browser at 480×360 (about a 960×720 window at 200%): every page fits the width and scrolls clear of the section bar.
- [ ] With Windows "Animation effects" off, the beach stops moving straight away and no bubbles show
- [ ] Settings → Look → Light at night (and Dark by day): panel text stays easy to read
- [ ] Settings → Your character: recolour and paint, save to a slot, wear another slot; the beach and your partner's screen show the new look within a few seconds
- [ ] Heart chimes: each one previews from Settings and the volume slider changes it
- [ ] Settings → Account → Download my data: the Save dialog opens, the ZIP opens in Explorer, and photos and `data.json` are inside
- [ ] On the phone, Download my data opens the share sheet (iPhone) or downloads the ZIP (Android)
- [ ] Clean install on a fresh Windows user account: SmartScreen shows More info → Run anyway, no admin prompt, the app starts in the tray, sign-in and pairing work
- [ ] Installing a newer version over an older one keeps the sign-in and settings
- [ ] With a newer release published: the update bar appears, Restart to update installs it and reopens the window, and you're still signed in
- [ ] Settings → About shows the version from the release tag
- [ ] Ctrl and +/- resize the interface in five steps, Ctrl+0 resets, the size survives a restart, and the tray popup opens at a matching size
