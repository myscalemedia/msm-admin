# My Scale Media Admin

The private dashboard for My Scale Media, meant for admin.myscalemedia.com. It brings together Gmail, Instagram and Facebook messages, website inquiries, meetings and clients.

It is built with Next.js 16 (App Router, JavaScript) and Supabase: Auth, Postgres with Row Level Security, and Realtime. It is designed to run on Vercel.

- Only admins can sign in. Every table has Row Level Security, so the public key alone cannot read anything.
- OAuth tokens for Gmail, Google Calendar, Zoom and Meta are encrypted on the server (AES-256-GCM) and the browser never sees them.
- Every number in the dashboard comes from database records. Nothing is simulated.

## Set up

1. **Supabase.** Create a project and turn off public sign-ups (Authentication → Sign In / Providers → Email → "Allow new users to sign up" off).
   - Set the Site URL to `https://admin.myscalemedia.com`.
   - Add `https://admin.myscalemedia.com/auth/callback` as a Redirect URL.
   - Add your user under Authentication → Users → Add user.
2. **Database.** Use one of these:
   - In the Supabase SQL editor, run `supabase/migrations/0001_admin.sql`.
   - Or set `POSTGRES_URL_NON_POOLING` and press "Create the tables" on `/setup`.
3. **Keys.** Run `npm run secrets`. It writes `private-keys-for-vercel.txt`, which is not committed.
4. **Vercel.** Import this repository as a new project.
   - Add the environment variables from `.env.example`. The random ones are in the file from step 3.
   - Add the domain `admin.myscalemedia.com`. At the DNS provider (Hostinger), create a CNAME record `admin` pointing to `cname.vercel-dns.com`.
5. **Website forms.** In the website's own Vercel project, set both of these, then redeploy the website:
   - `ADMIN_WEBHOOK_URL=https://admin.myscalemedia.com/api/webhooks/website`
   - `WEBSITE_WEBHOOK_SECRET`, with the same value as in the dashboard.
6. **Integrations.** Open Integrations in the dashboard and connect each service. Each card lists the permissions that service needs.
   - **Google** (Gmail, Calendar, Meet). In Google Cloud Console, enable the Gmail API and the Google Calendar API, then create an OAuth client of type Web application.
     - Redirect URIs: `…/api/integrations/gmail/callback` and `…/api/integrations/google_calendar/callback`.
     - `gmail.modify` is a restricted scope. While the app is in Testing, access must be renewed every 7 days (Reconnect). After Google's verification it lasts.
     - Optional, for instant mail: create a Pub/Sub topic and give `gmail-api-push@system.gserviceaccount.com` the Publisher role on it. Then add a push subscription to `…/api/webhooks/gmail?token=<GMAIL_PUSH_TOKEN>`.
   - **Meta** (Instagram, Messenger). Create a Business app with Facebook Login for Business, Messenger and Instagram.
     - OAuth redirect: `…/api/integrations/meta/callback`.
     - Webhook: `…/api/webhooks/meta`, with `META_WEBHOOK_VERIFY_TOKEN`. Subscribe to the fields messages, messaging_postbacks, message_echoes and message_reads.
     - Messages from customers need Advanced Access, which means App Review and Business Verification.
     - Replies are only possible within 24 hours of the customer's last message.
   - **Zoom.** Create a General app with user-managed OAuth.
     - Redirect: `…/api/integrations/zoom/callback`.
     - Scopes: meeting:write:meeting, meeting:update:meeting, meeting:delete:meeting, user:read:user.

## Develop

```
npm install
cp .env.example .env.local   # fill in
npm run dev                  # http://localhost:8600
npm test                     # schema + RLS checks (PGlite) and unit checks
npm run build
```
