# Going live

Everything needed to go from this repository to Tidepool running on two PCs and two phones. Do the parts in order; each one needs values from the ones before it. Run commands in PowerShell at the repository root.

Keep a password-manager note open as you go. You'll collect:

| Value                                 | Where it comes from | Secret?                     |
| ------------------------------------- | ------------------- | --------------------------- |
| Database password                     | Part A              | Yes                         |
| Project ref (`abcdefghijklmnop`)      | Part A              | No                          |
| Anon / publishable key                | Part A              | No (it ships in the apps)   |
| `service_role` key                    | Part A              | **Yes**: full access        |
| VAPID public key                      | Part C              | No                          |
| VAPID private key, `NOTIFY_SECRET`    | Part C              | Yes                         |
| Phone app URL (`https://….pages.dev`) | Part D              | No                          |
| Backup passphrase                     | Part E              | Yes: needed to open backups |

## A. Create the Supabase project

1. Go to <https://supabase.com/dashboard> → **New project**. Free plan, the region closest to you both. Save the database password.
2. **Project Settings → General**: copy the **Project ref**.
3. **Project Settings → API Keys**: copy the **anon** (or **publishable**) key. On the **Legacy API keys** tab, copy the **service_role** key too.
4. Push the database (tables, security rules, photo buckets, scheduled jobs):
   ```powershell
   pnpm exec supabase login
   pnpm exec supabase link --project-ref YOUR_PROJECT_REF
   pnpm exec supabase db push --remote
   ```
   Enter the database password when asked and answer `Y`.
5. **Integrations → Cron**: check that both `tidepool-nudges` and `tidepool-storage-cleanup` are listed. If not, open **Integrations → Cron**, enable it, then in **SQL Editor** run:
   ```sql
   select cron.schedule('tidepool-nudges', '*/5 * * * *', 'select private.send_nudges()');
   select cron.schedule('tidepool-storage-cleanup', '17 * * * *', 'select private.request_storage_cleanup()');
   ```
6. **Project Settings → Data API**: exposed schemas must be only `public` and `graphql_public` (never `private`).

## B. Accounts and sign-in settings

Supabase's built-in email only delivers to members of your Supabase team and only a few per hour, so confirmation emails to your partner may never arrive. The simplest path is to create both accounts yourself.

1. **Authentication → Sign In / Providers → Email**: keep **Confirm email** on and set **Minimum password length** to 10.
2. **Authentication → Users → Add user → Create new user**, once for each of you: email, a password, and tick **Auto Confirm User**. Share her password with her privately; she can change it later in the app.
3. **Authentication → Sign In / Providers**: turn **Allow new users to sign up** off. Nobody else can make an account.
4. **Authentication → Emails → Reset Password**: replace the message body with the contents of [`supabase/templates/recovery.html`](../supabase/templates/recovery.html). The subject can be "Reset your Tidepool password". This makes reset links work on any device. On an iPhone, the home-screen app and Safari keep separate storage.
5. Optional: for password-reset emails to reach your partner, either add her to your Supabase team, or set up custom SMTP under **Authentication → Emails → SMTP Settings**. Resend's free tier works.

The URL settings come in Part D, once the phone app has an address.

## C. Phone notifications

1. Make the keys. This prints three lines; save them, not in a file in the repo:
   ```powershell
   node scripts/vapid-keys.mjs
   ```
2. Give the server its secrets. Use your own email in the subject; push services use it to contact you if something is wrong:
   ```powershell
   pnpm exec supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... NOTIFY_SECRET=... VAPID_SUBJECT=mailto:you@example.com
   ```
3. Deploy the two server functions. `--use-api` means no Docker is needed. Both functions check who is calling themselves: `notify` uses the secret, and `delete-account` checks the signed-in user.
   ```powershell
   pnpm exec supabase functions deploy notify --no-verify-jwt --use-api
   pnpm exec supabase functions deploy delete-account --no-verify-jwt --use-api
   ```
4. Tell the database where to send events. In **SQL Editor**, with your project ref and the same `NOTIFY_SECRET`:
   ```sql
   insert into private.settings values
     ('notify_url', 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/notify'),
     ('notify_secret', 'THE_NOTIFY_SECRET');
   ```

## D. Host the phone app (Cloudflare Pages)

The phone app must be served over HTTPS at the root of a domain (not a sub-folder). Cloudflare Pages is free and does both.

1. Make a free Cloudflare account at <https://dash.cloudflare.com>.
2. Pick a project name, for example `tidepool-yourname`. The app will be at `https://tidepool-yourname.pages.dev`. Create the file `.env.production.local` at the repository root. It is git-ignored, and builds use it instead of `.env.local`:
   ```
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=the anon or publishable key
   VITE_PWA_URL=https://tidepool-yourname.pages.dev
   VITE_VAPID_PUBLIC_KEY=the VAPID public key from Part C
   ```
   `VITE_PWA_URL` has no slash at the end.
3. Build and upload. The first run opens a browser to sign in to Cloudflare and asks to create the project; choose `main` as the production branch.
   ```powershell
   pnpm build:phone
   pnpm dlx wrangler pages deploy apps/phone/dist --project-name tidepool-yourname
   ```
   To ship a new version of the phone app later, run the same two commands.
4. Back in Supabase, open **Authentication → URL Configuration**:
   - **Site URL**: `https://tidepool-yourname.pages.dev`
   - **Redirect URLs**: add `https://tidepool-yourname.pages.dev` and `https://tidepool-yourname.pages.dev/reset`
5. Open `https://tidepool-yourname.pages.dev` in a browser. You should see the sign-in screen.

## E. GitHub: backups and the Windows installer

Repository → **Settings → Secrets and variables → Actions**.

1. **Variables** tab → **New repository variable**, three times. These are built into the Windows app.
   - `VITE_SUPABASE_URL` = `https://YOUR_PROJECT_REF.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = the anon or publishable key
   - `VITE_PWA_URL` = `https://tidepool-yourname.pages.dev`
2. **Secrets** tab → **New repository secret**, four times:
   - `SUPABASE_DB_URL`: Supabase **Connect** button → **Session pooler** connection string, with your database password filled in.
   - `SUPABASE_URL` = `https://YOUR_PROJECT_REF.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = the service_role key
   - `BACKUP_PASSPHRASE`: a long random passphrase, also saved in your password manager. The repository is public, so anyone can download the encrypted backup file; only this passphrase opens it.
3. **Actions → Backup → Run workflow**. It should finish green with an artifact. After that it runs every Monday.
4. Make the installer. The version is already 0.1.0:
   ```powershell
   git tag v0.1.0
   git push origin v0.1.0
   ```
   **Actions → Release** builds it. Then go to **Releases**, open the draft, check it has `Tidepool_0.1.0_x64-setup.exe` and a `.sha256` file, and click **Publish release**.

## F. Install on both PCs

1. From the release page, download `Tidepool_0.1.0_x64-setup.exe` and run it. Windows SmartScreen will warn because the app isn't code-signed: click **More info → Run anyway**. No admin rights are needed.
2. Sign in. Then one of you chooses **Create space** and sends the code, and the other chooses **Join**.
3. Tidepool lives in the system tray and starts with Windows (you can turn that off in Settings).

## G. Install on both phones

- **iPhone** (iOS 16.4 or newer): open the app URL in **Safari** → **Share** → **Add to Home Screen**. From then on, open it from the home-screen icon; notifications only work there.
- **Android**: open the app URL in **Chrome** → menu → **Install app**.

Then sign in and go to **Settings → Notifications → Turn on notifications**, and allow the prompt.

## H. Check it works

1. Send a heart from one phone. The other phone should get a notification within a few seconds, and the PC tray should show it.
2. If no notification arrives:
   - check Supabase → **Edge Functions → notify → Logs**;
   - in **SQL Editor**, run `select status_code, content from net._http_response order by created desc limit 5;`.
3. Work through [QA.md](QA.md) when you have time.

## Good to know

- **Sleeping server:** free Supabase projects pause after about a week with no use. The app then says the server is sleeping, and anything you write waits on your device. To wake it: Supabase dashboard → your project → **Restore project**.
- **Updates:** for a new Windows version, bump it with `node scripts/set-version.mjs 0.2.0`, commit, tag `v0.2.0` and publish the release. Installed copies (0.1.3 and later) find it within six hours and offer "Restart to update". For the phone app, rerun Part D step 3; the app offers "Reload".
- **Restoring a backup:** see [Restore from a backup](DEVELOPMENT.md#restore-from-a-backup).
