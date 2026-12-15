# My Scale Media admin dashboard (PHP + MySQL)

A private dashboard for My Scale Media: one inbox for Gmail, Instagram, Facebook and website forms, website inquiries,
meetings with Google Meet or Zoom links, a small CRM, analytics, notifications (bell, live updates, browser push),
integrations and settings.

Plain PHP 8.1+ and MySQL 5.7+/MariaDB 10.4+, with HTML, CSS and a little vanilla JavaScript. No build step, no
Composer packages, no Node. It runs on ordinary shared hosting such as Hostinger.

Nothing private lives in this repository. The database login and the generated keys are written by the installer to
`storage/config.php`, which is git-ignored and blocked from the web. Keys for Google, Meta and Zoom are typed into the
Integrations page and stored encrypted in the database.

## Put it on Hostinger (admin.myscalemedia.com)

1. **PHP version.** hPanel, Advanced, PHP Configuration: choose PHP 8.2 or newer.
2. **Add the site.** hPanel, Websites, Add website, and use `admin.myscalemedia.com`.
   Do **not** move the main domain's nameservers to Hostinger, and do not change the `@` or `www` records: the
   public website stays on Vercel. Only add one DNS record where the domain's DNS is managed:
   `A` record, name `admin`, value = the IP address hPanel shows for this site.
3. **SSL.** hPanel, Security, SSL: install the free certificate for `admin.myscalemedia.com`.
4. **Database.** hPanel, Databases, MySQL Databases: create a database and a user with a strong password.
   Keep the three values (database name, user, password); the host is `localhost`.
5. **Code from GitHub.** hPanel, Advanced, Git: repository URL, branch `main`, folder empty (the site's own folder).
   If the repository is private, copy the SSH key hPanel shows into GitHub (repository Settings, Deploy keys).
   Press Deploy. Turn on Auto deployment and paste its webhook URL into GitHub (repository Settings, Webhooks), so
   every push to `main` updates the site.
6. **Install.** Open `https://admin.myscalemedia.com/install`, fill in the database values, your name, email and a
   new password (at least 10 characters), then press Install. The installer creates the tables, the encryption key,
   the website secret, the cron key and the browser-push keys.
7. **Background sync.** hPanel, Advanced, Cron Jobs: type **PHP**, and paste the file path shown in the dashboard
   (Settings, Background sync; it ends in `/app/cron-cli.php`). Run it every 15 minutes. (hPanel does not accept
   special characters such as `>` or `"` in cron commands, which is why it runs a file instead of opening an address.)
8. **Website forms.** In the dashboard, Settings, Website forms: copy `ADMIN_WEBHOOK_URL` and
   `WEBSITE_WEBHOOK_SECRET` into the website's Vercel project (Settings, Environment Variables), then redeploy the
   website. `https://myscalemedia.com/api/contact?status=1` should then show the dashboard as set.
9. **Email sending.** Connect Gmail on the Integrations page (used first), or fill in a mailbox's SMTP details in
   Settings, Sending email. Press "Send a test email to me".
10. **Channels.** Integrations page, "Keys for outside apps": each step and the exact addresses to copy are shown there
    (Google Cloud for Gmail, Calendar and Meet; Meta for Instagram and Facebook; Zoom Marketplace for Zoom). Then press
    Connect on each card.

## Forgot the password and email is not working?

Upload a file named `reset-password.txt` into the `storage` folder (hPanel, File Manager) containing only your email
address. Open `/forgot-password`, enter the same email, and a one-time reset link appears on the page. The file is
deleted as soon as it is used.

## Run it on a computer for testing

```
php -S 127.0.0.1:8500 dev-router.php
```

Then open `http://localhost:8500/install` and point it at a local MySQL database.

## Folders

- `index.php` routes every address. `.htaccess` sends everything except `assets/`, `sw.js` and `robots.txt` to it,
  forces HTTPS and blocks `app/` and `storage/`.
- `app/` the code: `pages/` (screens and their form actions), `api/` (live updates, push, webhooks, cron, OAuth),
  `integrations/` (Gmail, Google Calendar and Meet, Zoom, Meta), and shared helpers.
- `app/schema.sql` the database tables (created by the installer).
- `assets/` styles, script, fonts and icons. `sw.js` shows browser notifications.
- `storage/` private, written on the server: `config.php` and `logs/`.
