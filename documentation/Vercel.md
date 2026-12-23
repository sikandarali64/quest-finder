# QUEST Finder on Vercel Hobby

This configuration supports a small academic demonstration. Vite builds the existing interface and the public policy pages into `dist/`. One Node 24 function serves the Express API at the same origin. TiDB holds the persistent records and Cloudinary stores the processed images. There is no Redis subscription or other new hosted service.

## Before connecting a real database

1. Keep a verified backup. Test in an isolated project with fictional data, a separate TiDB schema, separate Cloudinary resources and a test sender. A [new Vercel project's first deployment](https://vercel.com/docs/deployments) targets production. Do not put real credentials into a staging project's production settings.
2. On an existing QUEST schema review and apply **only** [database/vercel.sql](../database/vercel.sql) once with a schema administrator. It creates two helper tables if absent. It does not alter, reseed or remove existing records. Check both table definitions if their names already exist. Give the runtime account only the data permissions it needs. Do not run setup or the local wizard on the live schema.
3. Confirm the TiDB endpoint supports verified TLS, the current SQL mode and database access from Hobby's [dynamic outbound addresses](https://vercel.com/docs/networking/static-ips). Keep network restrictions in place. Select a function region near the database. Check existing image records for local storage. Local files cannot be served by Vercel and must be migrated separately with authorization.
4. Keep `.env`, private photos, local editor settings and backups out of Git and deployment uploads. Include the new API and backend modules, frontend pages, lockfile and Vercel configuration in the approved release. Check usage caps for all three providers and the sender's quota. Review [Hobby terms and privacy settings](https://vercel.com/legal/terms) before using real student information.

## Project configuration

Use the repository root, Vite, Node 24.x, Fluid compute, `npm ci`, `npm run build` and output directory `dist`. Leave Vercel system variables enabled. There is no production port to configure. All HTTP calls use the same origin. Set a stable HTTPS origin for each environment. Use that origin when testing rather than an unrelated deployment alias.

| Server setting | Required value or behavior |
| --- | --- |
| `NODE_ENV`, `APP_URL` | Production and the exact HTTPS origin without a trailing slash. Do not add a path. |
| `ADMIN_EMAIL` | Verified QUEST administrator for first registration. Changing it does not change any existing roles. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL` | TiDB connection settings and `DB_SSL=true`. Use the certificate hostname. Adjust `DB_POOL_LIMIT` only after checking total connection use. The serverless default is three per instance. |
| `MEDIA_MODE`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Use `cloudinary` with authenticated images. Keep all provider credentials on the server. |
| `MAIL_MODE`, `MAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | Use `gmail_api` with the authorized sending mailbox. SMTP remains available separately. No SMTP password is needed for Gmail API mode. |
| `RUN_MAINTENANCE`, `REMINDER_DAYS`, `ARCHIVE_DAYS` | Start with `false`, 7 and 30. Enable only after reviewing which existing active reports would be affected. |

Keep credentials in Vercel Secret variables, separate per environment. Never use a `VITE_` prefix for secrets. Keep the standalone proxy settings at their defaults on Vercel. The API uses the platform's client IP header for shared counters and groups missing or malformed addresses together. Verify this with independent clients.

## Google OAuth branding

Use the canonical HTTPS origin for the homepage, followed by `/privacy` for the Privacy Policy and `/terms` for the Terms of Service. Both pages are static and readable without JavaScript, a database or a login. Check public access in a signed-out browser. Confirm the developer contact and effective date, monitor replies to the sender, and review the policy against actual retention and hosting practices. Use an authorized, verified domain and a monitored support address in [Google Auth Platform](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification). Request only Gmail sending access for the operator. These pages do not submit or complete Google's review.

## Runtime behavior and limits

- The standalone server retains Socket.IO. Vercel uses authenticated database reads every 6 seconds in chat and every 20 seconds elsewhere while visible. A tab also refreshes on return or network recovery. A revoked session loses access on the next API request. Chat, feed and admin views still load potentially large result sets. Monitor response sizes, read load and latency before increasing traffic.
- The [Hobby body limit](https://vercel.com/docs/functions/limitations) is 4.5 MB. Photos totaling up to 3 MiB use normal multipart upload. Larger submissions use parts of at most 3 MiB. Each upload belongs to its authenticated account, expires after ten minutes and is consumed once. Up to eight unfinished photos and 32 part requests per account per ten minutes are allowed. Incomplete uploads use temporary TiDB storage. Sharp checks format and pixel count, removes metadata by re-encoding, and resizes to WebP before authenticated Cloudinary storage. A failed submission can require selecting the photos again.
- The private [Vercel Schedule](https://vercel.com/docs/schedules/limits) runs hourly with Hobby jitter. It always removes expired helper rows. Expiry checks still apply if cleanup is delayed. Check schedule run history and storage usage. Only production with `RUN_MAINTENANCE=true` runs the original expired session and OTP cleanup, reminders and archiving. The schedule is a beta feature. Notification emails are best effort within function time limits. OTP sends are awaited.
- The API uses a 60-second timeout. Budget for TiDB latency, native Argon2 and Sharp, Cloudinary transfers and Gmail. Avoid relying on unlimited free traffic. Monitor invocation, CPU, memory, storage and transfer quotas. Scheduled jobs can time out on large backlogs. There is no durable email queue.

## Verification and recovery

Use a disposable MySQL-compatible database ending in `_test`, local media, console mail and fictional accounts. Run the [project tests](../README.md#tests). The Vercel tests install the helper tables in the test schema. After the normal browser suite, repeat it with `QUEST_SERVERLESS=true` to test the polling and large-upload paths locally. Reset that variable for standalone development.

After deployment is approved, check `/`, both public policy pages, static assets, `/api/session`, security headers, signup and reset with an authorized test mailbox, cross-browser chat, logout, suspension, private proof, matching, handovers and scheduled cleanup. Verify that only allowed users can fetch images. Check that production logs never include message contents, raw errors or credentials. If checks fail, disable report maintenance and restore the last compatible build or standalone server. Leave database records and the additive tables intact.
