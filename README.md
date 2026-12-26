# Badumching

Plan a week, keep a journal, draft social posts, and organize projects in documents, lists, boards, and Gantt charts. Start in a browser. Add Supabase to share the planner across devices, including a reMarkable Paper Pro.

**[Install the Paper Pro app](remarkable/README.md#install)** · **[Update an existing tablet](remarkable/README.md#update-the-tablet-app)** · **[Sign in with a magic link](remarkable/README.md#sign-in-on-the-tablet)**

## Run the web app

Install [Git](https://git-scm.com/downloads) and [Node.js](https://nodejs.org/en/download) 22 or newer with npm. In a terminal, run

```sh
git clone https://github.com/sdras/badumching.git
cd badumching
npm ci
npm run dev
```

Open the local URL that Vite prints, usually [http://localhost:5173](http://localhost:5173). Keep the terminal running. By default, the planner is stored in this browser’s local storage. Use the same browser profile and site address to return to it.

## Sync with Supabase

Sync is optional for a single browser and required for the tablet. If you already have a synced planner, use that same Supabase project and account. A new project starts a separate planner.

1. In a new [Supabase project](https://supabase.com/dashboard), open **SQL Editor**. Paste and run [schema.sql](supabase/schema.sql) once, then [storage.sql](supabase/storage.sql). The first creates the planner table with row-level security and Realtime. The second creates a public bucket for cover images. Anyone with a cover’s URL can read it.
2. Under **Authentication**, enable the Email provider. In [URL Configuration](https://supabase.com/docs/guides/auth/redirect-urls), set **Site URL** to the web app’s address and add it to **Redirect URLs**. For local development, use the address printed by Vite. For a deployed app, use its HTTPS origin and add any local development address you also use.
3. Supabase’s default magic link works. To also send a code that can be typed directly on the tablet, add `<p>Your sign-in code is {{ .Token }}</p>` to **Authentication → Email Templates → Magic Link**, keeping the existing link. See [Supabase’s email template guide](https://supabase.com/docs/guides/auth/auth-email-templates) for both options.
4. In the repository root, run `cp -n .env.example .env.local` to copy [the example settings](.env.example) without overwriting an existing file. Get the project URL and [publishable key](https://supabase.com/docs/guides/api/api-keys) from **Connect** in the dashboard. Replace the sample values below in `.env.local`.

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
   ```

   For an older project, replace the publishable key line with `VITE_SUPABASE_ANON_KEY` and its legacy anon value. Never put a secret or service-role key in a `VITE_` variable. Keep `.env.local` out of Git.
5. Restart the dev server with `Ctrl+C` and `npm run dev`. In the browser with the planner you want to keep, open **Settings → Sign in**, enter your email and select **Send code**. Use the code or open the email link in that browser. The first sign-in creates the cloud copy from this browser’s planner.
6. Open **Settings → Logged in** and look for **Synced**. Choose **Sync now** to retry. With the same project and email on each device, edits sync automatically. Uploaded covers sync as links. Personal API keys entered in settings are excluded from planner sync.

## reMarkable Paper Pro

Follow the **[full installation guide](remarkable/README.md)** for developer mode, AppLoad, USB pairing, sign-in, and a two-way sync check. **Enabling developer mode factory-resets the tablet. Back up your notebooks first.**

| Task | Run from the repository root |
| --- | --- |
| Install after setup | `./remarkable/deploy.sh you@example.com` |
| Sign in when the email only has a link | `./remarkable/Sign-in-to-badumching.command` |
| Install the current checkout on a configured tablet | `./remarkable/Update-badumching.command` |

For everyday sync, open badumching on the tablet with Wi-Fi connected. The update script replaces the app and keeps the existing configuration and planner.

## Development

Run `npm test` for the web and tablet backend tests, `npm run lint` to check the code, and `npm run build` to generate the web app in `dist/`. Preview the production build with `npm run preview`. For tablet builds and installer tests, see [Working on the tablet app](remarkable/README.md#working-on-it).
