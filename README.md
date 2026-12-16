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
6. **Integrations.** The owner pastes the Google and Meta keys on the Integrations page (they are stored encrypted in
   the database; no Netlify variable or redeploy needed), then presses Connect on each card. The page shows the
   redirect, webhook and push addresses to copy, step by step. Environment variables with the same meaning
   (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GMAIL_PUBSUB_TOPIC`, `META_APP_ID`, `META_APP_SECRET`,
   `META_LOGIN_CONFIG_ID`, `RESEND_API_KEY`, `MAIL_FROM`) still work and win over the page.
   - **Google** (Gmail, Calendar, Meet): enable the Gmail, Google Calendar and Cloud Pub/Sub APIs, make an OAuth
     client of type Web application, and **publish** the app (In production) so access does not end every 7 days.
     - Redirect URIs: `…/api/integrations/gmail/callback` and `…/api/integrations/google_calendar/callback`.
     - Instant mail: a Pub/Sub topic (give `gmail-api-push@system.gserviceaccount.com` the Publisher role) with a
       push subscription to the address on the Integrations page. Gmail's watch covers INBOX and SENT and is
       renewed by the regular check.
     - On connect, all earlier mail is imported in steps (everything except spam, trash, drafts and Gmail's
       Promotions/Social/Updates/Forums tabs; archived mail and mail you sent are included).
   - **Meta** (Instagram, Messenger): a Business app with Facebook Login (for Business), Messenger and Instagram.
     - OAuth redirect: `…/api/integrations/meta/callback`.
     - Webhook: `…/api/webhooks/meta` with the verify token on the Integrations page, for Page and Instagram,
       fields messages and message_echoes.
     - Earlier conversations are imported in steps. Meta gives only the newest 20 messages of each older
       conversation. Replies are only possible within 24 hours of the customer's last message.
   - **Zoom**: `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` in Netlify. General app with user-managed OAuth; redirect
     `…/api/integrations/zoom/callback`; scopes meeting:write:meeting, meeting:update:meeting,
     meeting:delete:meeting, user:read:user.

**Alerts.** Every new client email, Instagram or Facebook message, website inquiry and meeting request rings the
bell, sends a push to every phone and browser that turned alerts on (Settings), and sends an email to the
addresses in Settings, Email alerts (default: everyone who can sign in). Alert emails go out through the connected
Gmail; one addressed to that same Gmail is placed in its inbox as new unread mail so the Gmail app rings. Alert
emails carry `X-MSM-Alert: 1` and are never imported. At most 30 alert emails an hour.

**Regular check.** `netlify/functions/check-inbox.mjs` runs every 10 minutes and, every `CHECK_EVERY_MINUTES`
(default 720, twice a day, on Netlify Database; 10 on any other database), calls `/api/cron`: new Gmail mail and Meta messages
(the safety net behind Gmail push and Meta webhooks), more of the history import, and the Gmail watch renewal.
The open dashboard checks for news every 20 seconds while you use it, every 10 minutes when idle, and at once
when a push arrives.

**Forgot the password and no email is set up?** Add `RESET_CODE` (a long private value) in Netlify's environment
variables, redeploy, then use "No email? Use the reset code" on `/forgot-password`.

**Netlify plan.** Netlify Database bills compute while the database is awake (10 credits an hour; it sleeps after
5 idle minutes). The Free plan has 300 credits a month and caps a database at 48 compute hours a month, after
which it stops until the next month. For an inbox that must never miss a message, use the Personal plan or a
Postgres database elsewhere (set `DATABASE_URL`; then the regular check runs every 10 minutes).

## Develop

```
npm install
cp .env.example .env.local   # DATABASE_URL=postgres://… for a local Postgres
npm run dev                  # http://localhost:8600
npm test                     # schema checks (PGlite) and unit checks
npm run build
```
