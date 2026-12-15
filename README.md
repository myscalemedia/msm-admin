# My Scale Media Admin

The private dashboard for My Scale Media. It brings together Gmail, Instagram and Facebook messages, website
inquiries, meetings and clients.

It is built with Next.js 16 (App Router, JavaScript) and runs on **Netlify**, with **Netlify Database** (Postgres)
for its data. There is no other service to sign up for.

- Only admins can sign in. Passwords are hashed (scrypt); a sign-in is a random token in an HttpOnly cookie, and
  the database keeps only its SHA-256. Ten failed tries from one address (or six for one email) in 15 minutes are
  refused.
- OAuth tokens for Gmail, Google Calendar, Zoom and Meta are encrypted on the server (AES-256-GCM) and the browser
  never sees them. The browser never talks to the database.
- Every number in the dashboard comes from database records. Nothing is simulated.

## Put it on Netlify

1. **Project.** In Netlify: Add new project, Import an existing project, GitHub, this repository, branch `main`.
   Netlify reads `netlify.toml` (build command `npm run build`). If the project already exists, check
   Project configuration, Build & deploy, that it is linked to this repository.
2. **Database.** In the project: Data & Storage, Database, create the database. Then Deploys, Trigger deploy.
   Netlify gives the dashboard the address as `NETLIFY_DB_URL` by itself.
3. **Setup.** Open `https://<your-site>/setup`.
   - Press "Set up the database": it creates the tables and the dashboard's own keys (encryption, website secret,
     webhook tokens, push keys) and keeps them in the database.
   - Create your account: it becomes the owner. Add your team later in Settings.
   - Optional: set `ADMIN_EMAILS` before this, so only that email can create the owner.
4. **Domain (optional).** Project configuration, Domain management: add `admin.myscalemedia.com`, and at the DNS
   provider add the CNAME record `admin` that Netlify shows. Do not change the `@` or `www` records: the public
   website stays on Vercel. Then set `APP_URL=https://admin.myscalemedia.com` and redeploy.
5. **Website forms.** Settings, Website forms shows two values. Put them in the website's Vercel project
   (Settings, Environment Variables) as `ADMIN_WEBHOOK_URL` and `WEBSITE_WEBHOOK_SECRET`, then redeploy the website.
6. **Integrations.** Add the keys below in Netlify (Project configuration, Environment variables), redeploy, then
   open Integrations and press Connect on each card. Each card lists the permissions that service needs.
   - **Google** (Gmail, Calendar, Meet): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. In Google Cloud Console,
     enable the Gmail API and the Google Calendar API, then create an OAuth client of type Web application.
     - Redirect URIs: `…/api/integrations/gmail/callback` and `…/api/integrations/google_calendar/callback`.
     - `gmail.modify` is a restricted scope. While the app is in Testing, access must be renewed every 7 days
       (Reconnect). After Google's verification it lasts.
     - Optional, for instant mail: `GMAIL_PUBSUB_TOPIC`. Create the Pub/Sub topic, give
       `gmail-api-push@system.gserviceaccount.com` the Publisher role on it, and add a push subscription to the
       endpoint shown on the Gmail card.
   - **Meta** (Instagram, Messenger): `META_APP_ID`, `META_APP_SECRET`. Create a Business app with Facebook Login for
     Business, Messenger and Instagram.
     - OAuth redirect: `…/api/integrations/meta/callback`.
     - Webhook: `…/api/webhooks/meta`, with the verify token shown on the Facebook card. Subscribe to the fields
       messages, messaging_postbacks, message_echoes and message_reads.
     - Messages from customers need Advanced Access, which means App Review and Business Verification.
     - Replies are only possible within 24 hours of the customer's last message.
   - **Zoom**: `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`. Create a General app with user-managed OAuth.
     - Redirect: `…/api/integrations/zoom/callback`.
     - Scopes: meeting:write:meeting, meeting:update:meeting, meeting:delete:meeting, user:read:user.
   - **Email without Gmail** (optional): `RESEND_API_KEY`, `MAIL_FROM`.

A scheduled function (`netlify/functions/daily-sync.mjs`) catches up Gmail and Meta once a day. The open dashboard
checks for news every 20 seconds.

**Forgot the password and no email is set up?** Add `RESET_CODE` (a long private value) in Netlify's environment
variables, redeploy, then use "No email? Use the reset code" on `/forgot-password`.

**Netlify plan.** Netlify Database counts compute time while the database is awake (it sleeps after 5 idle
minutes). The Free plan includes a monthly allowance; heavy daily use may need the Personal plan.

## Develop

```
npm install
cp .env.example .env.local   # DATABASE_URL=postgres://… for a local Postgres
npm run dev                  # http://localhost:8600
npm test                     # schema checks (PGlite) and unit checks
npm run build
```
