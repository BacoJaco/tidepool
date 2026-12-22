# Tidepool

**A tiny shared beach for two people who are far apart.** One of you is the turtle, one is the fish. Tidepool sits quietly in your Windows tray and on your phone, and gives you small ways to be together during the day.

![The Tidepool beach on a summer afternoon: a turtle on the sand under a rainbow of a kiss, a heart and a boxing glove, a fish in the tide pool, and both cities' time and weather along the top](docs/screenshots/beach-day.png)

## What you can do

- **Send a heart.** One tap, and it lands on the other person's screen and phone.
- **Hit or kiss.** Pick one from Action in the bottom bar. The fish rams, the turtle headbutts, and they can get you back.
- **Answer today's question.** You both get the same one each day. Neither answer shows until you've both written yours. It's under Today on the beach, where a coral dot means something is new.
- **Swap a snapshot.** One photo each, every day, revealed once you've both sent one.
- **Look back.** Your memories, answers and snapshots sit together in one timeline, with photos, notes and tags.
- **Plan what's next.** One list of things to do together. Give one a date and it counts down at the top of the beach; finish one and it can become a memory.
- **Make your character yours.** Recolour it, paint on it, dress it up, and keep up to five looks to switch between. Your partner sees it too.

The beach follows your day. It gets dark when you do, changes with the seasons, and rains or snows when it does outside.

![The same beach on a snowy winter night, with the lantern and the house windows lit](docs/screenshots/beach-night.png)

| Today                                                                                              | Us                                                                               | Next                                                                   |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| ![Today's hearts, kisses and hits, above both answers to the question](docs/screenshots/today.png) | ![A day's answers and snapshots, above a sunset memory](docs/screenshots/us.png) | ![One list, with dated plans counting down](docs/screenshots/next.png) |

### On your phone

| Beach                                                              | Us                                                               | Next                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------------------------------------- |
| ![The beach at night on a phone](docs/screenshots/phone-beach.png) | ![The shared timeline on a phone](docs/screenshots/phone-us.png) | ![The list of plans on a phone](docs/screenshots/phone-next.png) |

<sub>Screenshots use made-up people and answers.</sub>

## Install

Tidepool is private: you need an account from the person who runs your server. They can also give you the phone app's address.

### Windows 10 or 11

1. Download `Tidepool_…_x64-setup.exe` from the [latest release](https://github.com/BacoJaco/tidepool/releases/latest) and run it. It doesn't need admin rights.
2. If Windows says "Windows protected your PC", click **More info → Run anyway**. That appears because the app isn't code-signed.
3. Sign in. Tidepool lives in the tray by the clock and starts with Windows; you can turn that off in Settings.

When a new version is out, Tidepool offers **Restart to update**. Your sign-in and settings stay. Versions before 0.1.3 don't have this: run the newer installer over the old one, once.

### iPhone (iOS 16.4 or newer)

1. Open the phone app's address in **Safari**.
2. Tap **Share → Add to Home Screen**, then open Tidepool from its new icon.
3. Sign in, then go to **Settings → Notifications → Turn on notifications**.

### Android

1. Open the phone app's address in **Chrome**.
2. Open the menu and tap **Install app**, then open Tidepool from its icon.
3. Sign in, then go to **Settings → Notifications → Turn on notifications**.

### Find each other

The first time, one of you picks **Create space** and sends the code. The other enters it and picks **Join**. You only do this once.

## Good to know

- **Too small or too big?** On Windows, hold **Ctrl** and press **+** or **-** to resize everything. **Ctrl+0** goes back to normal.
- **It works offline.** You can read recent things, and answers and new list ideas you write are sent when you're back online.
- **"The server is sleeping."** Free servers pause after about a week without use. Whoever runs yours can wake it from the Supabase dashboard; what you wrote waits until then.
- **Your data.** There are no ads, tracking or read receipts, and notifications never include what you wrote. [Everything stored, and why](docs/PRIVACY.md). Save a copy any time in **Settings → Account → Download my data**.

## More

- [Run your own](docs/GOING_LIVE.md): server, phone app and installer, step by step
- [Development](docs/DEVELOPMENT.md): building, testing, releases and backups
- [Architecture](docs/ARCHITECTURE.md) and [decisions](docs/DECISIONS.md)

## License

All rights reserved (see [LICENSE](LICENSE)). The code is public to read, not to reuse. Third-party parts keep their own licenses, listed in [docs/THIRD_PARTY_NOTICES.md](docs/THIRD_PARTY_NOTICES.md).
