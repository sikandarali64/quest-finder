# QUEST Finder
Sikandar Ali · Computer Systems Engineering · QUEST Nawabshah

React + Vite frontend, Express server, Socket.IO, MySQL 8, Sharp, optional Cloudinary and email delivery through SMTP or the Gmail API. One project, one package installation. The built frontend in dist is served by Express. Opening the HTML directly or using Live Server will not connect to the API.

## Windows quick start (local demo)
1. Install Node.js 24 and MySQL Server 8.0. Run the MySQL service. In PowerShell you can check with Get-Service MySQL80 (the service name may differ).
2. Extract the ZIP. Open the folder containing package.json in VS Code. Use its terminal.
3. Run these commands one at a time.

~~~powershell
node -v
npm.cmd ci
npm.cmd run local
npm.cmd start
~~~

For a new installation the local wizard asks for an administrator email and MySQL port. Press Enter for demo@quest.edu.pk and 3306 if appropriate. Choose root to create a missing database and initialize its tables and example offices. With an existing database the wizard skips initialization. For future runs use npm.cmd start. To stop, press Ctrl+C.

4. Visit http://localhost:3000 and choose Create account. Register the exact email entered in setup to see Admin. Use only fictional data in development. Choose a role, department, student roll number where applicable, and a test phone number. Select Send verification code. In local mode read the six digits from the VS Code server terminal. Use a new test password of at least ten characters and confirm it. Never use your university password here.
5. Open an incognito window to register a second address such as finder@quest.edu.pk. Use a separate browser profile for each role. There are no pre-created users.

## Reconnect an existing local database

1. Leave MySQL running. Skip the setup command. Only use it to initialize an empty database.
2. Run `npm.cmd run local` from your own terminal. If .env is missing, enter the admin email and MySQL port first. With a working .env this command just checks the connection.
3. At the username prompt enter your existing MySQL app username, or press Enter for root. Wait for the hidden password prompt before typing your MySQL password. The root option creates a new local account with data permissions in quest_finder. It saves only the app login in .env. Existing accounts and QUEST records are left in place.
4. After the checks pass, run `npm.cmd start` and open http://localhost:3000. ADMIN_EMAIL applies when a person signs up. Changing it leaves existing user roles unchanged.

Reconnection sets RUN_MAINTENANCE=false to pause automatic expiry cleanup, reminders and archiving. Set it to true and restart when you want these jobs to resume. Expired sessions and verification codes remain invalid while cleanup is paused.

## Email delivery

Set `MAIL_MODE` in the server's private `.env` and restart the server. The selected mode handles signup codes, password resets and alerts.

- `console` is for local development only. Read the code in the server terminal.
- `smtp` uses `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER` and `SMTP_PASS`. For Gmail over SMTP, `npm.cmd run local -- --gmail` saves the sender address and Gmail App Password and selects SMTP.
- `gmail_api` uses OAuth. Enable the Gmail API in your Google Cloud project and [authorize the sender for offline access](https://developers.google.com/identity/protocols/oauth2/web-server#offline) with the [send-only scope](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send#authorization-scopes) `https://www.googleapis.com/auth/gmail.send`. Set `MAIL_FROM` to the sender's email address and fill in `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and `GMAIL_REFRESH_TOKEN` for the same OAuth client.

The server keeps Gmail access tokens in memory and refreshes them automatically when sending. If the refresh token is revoked, authorize the sender again and replace it in `.env`. Gmail failures never fall back to SMTP or the console. Keep credentials and verification codes private.

## Showcase
- First account posts a Lost wallet, black, at CC Lawn today. Add a private mark.
- Second account can open the Lost listing, type in I Found Your Item, and send a private message. Alternatively use I found an item to post independently. Select Wallet, Black and CC Lawn with the same date for a likely match.
- Save without handover first. The planned desk is hidden from others. After simulated drop-off, edit the report, confirm receipt by staff, and enter collection instructions.
- First account checks Alerts and opens the Found report. A claim stores private proof for the claimant to show in person. Item not available is offered after making a claim. The finder is notified of the claim status without the private proof.
- After collection, the claimant confirms collection and the author of each report closes their own listing. A finder can mark their Found report returned. No clerk login. No claim can close another user's report. An archive can be reopened. Confirmations are self-reported, not independently verified.
- Admin manages sample offices, users, complaints and visibility. Only publish authorized office contacts. No example office is approved by the university through this software.

## Administration

After signing in, administrators can open **Admin** from the navigation menu or visit `/#admin`. If a role changed while the site was open, reload the page. The server reads the current account status and administrator flag on every request. Only active, verified administrators can read the panel or make changes.

- Active listings exclude hidden reports. The report totals table includes all listings, including those hidden by a moderator.
- The recovery rate is the share of non-hidden Lost reports marked Recovered. Archived losses remain in the denominator. Returned Found reports are counted separately.
- Suspending a regular account ends its sessions. Reactivation allows a fresh sign-in. The panel cannot change admin roles or suspend another administrator.
- Hiding or restoring a report keeps its status and ownership. Resolving a complaint keeps its history.
- Deactivate an office to remove it from new handover choices. Only publish confirmed office details with authorization.
- An unchanged inactive office can remain on an existing report. To confirm a planned drop-off, select an active office and enter collection instructions. A completed drop-off keeps its original office.
- Restoring an active listing recalculates matches. Archived or hidden listings keep their message history read-only. Withdrawing a claim ends access to the listing and its photos after the listing closes.
- The activity log displays the latest 100 events. Each admin action and its log entry are saved together.

## Troubleshooting
- Connection refused usually means MySQL is stopped or you chose the wrong port. Access denied means check the MySQL username, host and password. Do not paste passwords into chat.
- If the wizard reports missing tables or empty choices, check the database and port before making any changes. Never drop an existing database to retry.
- For manual setup, copy .env.example to .env. Set DB_NAME, DB_HOST, DB_PORT, DB_USER, DB_PASSWORD and ADMIN_EMAIL. Use an installation account with schema privileges on the empty database for npm.cmd run setup. Then switch to an application account with SELECT, INSERT, DELETE, UPDATE only. The local wizard does both automatically. Public key retrieval is enabled only for trusted local development on 127.0.0.1. For remote databases use verified TLS and DB_SSL=true.
- If using a different HTTP port, also update APP_URL to the exact browser origin, without a trailing slash.
- If no OTP appears, check the address and mode. Signup only sends for unused addresses, reset only for existing accounts. Codes expire after ten minutes or five incorrect attempts.
- For frontend changes run npm.cmd run build and restart. During development npm.cmd run dev in a second terminal serves Vite on localhost:5173 with a proxy to the running backend on 3000.

## Production configuration
For the Vercel Hobby demonstration, follow the [Vercel deployment checklist](documentation/Vercel.md). It covers the two new helper tables, public branding URLs, serverless polling, upload limits and testing. Keep the database schema and credentials outside the static build. The standalone Node server instructions below apply to a persistent host.

Never publish development mode, .env, test data or private/. Configure NODE_ENV=production, a dedicated database, APP_URL with HTTPS and a real ADMIN_EMAIL before signup. Configure [email delivery](#email-delivery) with `MAIL_MODE=smtp` or `MAIL_MODE=gmail_api`. Set MEDIA_MODE=cloudinary, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. Development images are kept in private/ and do not sync automatically to cloud storage. Images use authenticated delivery via the API. Do not upload real identity documents or sensitive information. Automatic detection of personal information in photos is not provided.
Build with npm ci and npm run build, start with npm start. For a future Railway deployment use a Node service and a private MySQL service, provision the schema separately, and configure secrets outside Git. GitHub Pages alone cannot run this server. Run one application instance for this pilot. The reminder and archive checks run at startup and hourly. Set REMINDER_DAYS and ARCHIVE_DAYS (defaults 7 and 30, zero disables). Archiving never means recovered.
Before campus use, verify email delivery, Cloudinary permissions, official addresses, data retention, consent, backups and university approval. Role and roll number are self-reported. Matching scores are suggestions. Email alert delivery is best effort. Rate limits are in memory, so review proxy settings and scaling before public launch. The feed is intended for a small pilot. Private details are permission-controlled, not end-to-end encrypted.

### Production proxies and rate limits

Proxy trust is off by default. In production, set `TRUSTED_PROXY_CIDRS` to a comma-separated list of **verified reverse proxy addresses or CIDRs** only. Leave it empty for direct connections. Boolean trust, hop counts, malformed addresses and zero-length network prefixes are rejected. Keep the application reachable only through the intended proxy path when trusting forwarded headers.

- `PROXY_IP_HEADER=X-Forwarded-For` uses [Express proxy handling](https://expressjs.com/en/guide/behind-proxies/) to identify the nearest untrusted address in the chain.
- `PROXY_IP_HEADER=X-Real-IP` is for a trusted direct proxy that overwrites this header with one client IP. [Railway documents this header](https://docs.railway.com/networking/public-networking/specs-and-limits). This mode ignores other forwarded IPs and falls back to the connection address if the header is missing or malformed.

Confirm the proxy ranges with the host before enabling trust. Verify in staging that two different client networks get independent rate limits. Keep one app instance for in-memory limits and Socket.IO session revocation. Set `RUN_MAINTENANCE=false` to keep scheduled jobs paused. Store each environment variable once and keep credentials outside version control.

## Tests
Run `node --test tests/mail.test.js` to check the mail transports with simulated Google requests and no database or live credentials.

Use a separate disposable MySQL database ending in _test, never the main database. Use a test copy of the project with MAIL_MODE=console, MEDIA_MODE=local, an empty test database and an installation account in its .env. Tests insert fictional records and run archive checks.
~~~powershell
npm.cmd run setup
npm.cmd test
npm.cmd run build
$env:CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe"
npm.cmd run browser
~~~
Set CHROME_PATH to your actual Chrome or Edge executable. The browser suite starts and stops its own server on port 3100. Set BROWSER_TEST_PORT to another free port if needed. The main app can keep running on port 3000.

See documentation/Database.md for the ER diagram, data dictionary, business rules and matching score. database/queries.sql contains DBMS examples.

## Updating an existing installation
Back up the installation, keep the existing .env and private directory, and update the frontend, backend and package files together. Run `npm.cmd run build` before restarting the server. The standalone server needs no schema change. Serverless mode additionally needs [database/vercel.sql](database/vercel.sql). Never run setup against an existing installation.

The maintenance test injects TEST_INSERT_FAILURE once on purpose. It checks rollback, continuation, retry and duplicate prevention using default reminder/archive settings. The media test covers returned and archived listings, withdrawn claims, hidden reports, unrelated accounts and private proof. The browser test creates both kinds of reports and reloads each detail page.
