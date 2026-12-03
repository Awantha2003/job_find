# Firststep — Sri Lanka job finder

React/Vite dashboard with Supabase Auth, PostgreSQL, and a Supabase Edge Function collector. Users can browse jobs, view original job links, and privately track application statuses. Clicking a source link does not automatically mark a job applied.

## Job collection

Firststep collects Sri Lanka-relevant vacancies across career fields and experience levels. On registration, choose one or more fields and levels. Explore includes jobs matching both selections. Change them under Job preferences. Removing a job hides it from your personal Explore feed and preserves its tracking status. The feed orders jobs by the publisher's date when available and otherwise uses the time Firststep first found the listing. Open a job to view its information and its direct application link. Saved jobs can be removed with the bookmark button. Application status is tracked separately from opening an application page.

- **Lanka.dev** runs through the existing `collect-jobs` function.
- **ITPro.lk** is checked through its public jobs, internship and software engineering listings.
- **intern.lk** is checked through its public IT/software listing and newest-jobs RSS feed.
- **XpressJobs** is checked through its public job search endpoint.
- **Rekiya** is checked through its public job feed and supplies Sri Lanka-based early-career listings.
- **Employer career portals** are checked through structured job postings and supported job-detail links. The workbook supplies 62 direct careers/ATS URLs. Another 29 employers were matched to previously checked public careers pages. The remaining search-result fallbacks need a direct employer URL or permitted feed before they can be monitored.
- **TopJobs.lk** is recorded as restricted pending a verified automated-access policy or permitted feed.

Supabase Cron starts each batch on a five-minute schedule. Per-source access rules, publisher request limits, incomplete listings, and source availability affect coverage. The first scan imports matching jobs visible on supported endpoints. Subsequent scans update records by source and listing ID. The database stores one record per source and listing ID.

### Set up the scanner

1. Apply `supabase/job-feed.sql` and `supabase/job-feed-sources.sql` after the base schema. A second project may use its own approved source list.
2. Set `firststep_collector_secret` in Supabase Vault. Deploy `supabase/functions/scan-sources` with platform JWT verification disabled so it can authenticate the scheduler using the Vault-backed request header. The RPC that checks this header is executable only by the service role.
3. Apply `supabase/schedule-job-feed.sql` for the target project URL. The schedule invokes the worker while the website is closed.

### Telegram job alerts

Run `supabase/telegram-alerts.sql` on the existing Supabase project. Start the bot in Telegram, then set `firststep_telegram_bot_token` and `firststep_telegram_chat_id` in Supabase Vault. Use a newly issued bot token and the numeric chat ID returned by Telegram after sending `/start`. The scheduler sends newly found vacancies with the application link and skips listings already in the feed when alerts are configured.

## Local setup

1. Install Node 20+ and run `npm ci`.
2. Copy `.env.example` to `.env.local` and provide `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for your project. This repo defaults to the original project's public publishable key. Never put database passwords or service role keys in Vite variables or in Git.
3. Apply `supabase/schema.sql` and `supabase/explore-visibility.sql` to a new Supabase project. Configure Auth email confirmations and Site URL / redirect URLs in the Supabase dashboard.
4. Run `npm run dev`; production build: `npm run build`.

The Python collector in `worker/` is an optional locally runnable alternative requiring `DATABASE_URL` and `worker/requirements.txt`. Do not run it on a second schedule alongside the Edge Function unless intentionally replacing that schedule. Direct Postgres requires network access; use the correct Supabase session pooler where needed.

Login is required to save application statuses. Email signup may require email confirmation, depending on Supabase Auth settings. Owner-based RLS policies prevent users reading each other's applications. A publishable key is safe in the browser only when RLS remains enabled.

## Application email drafts

Apply `supabase/account-cv.sql` to enable private per-account CV storage. Sign in and open **My CV** to upload, replace, or remove a PDF up to 2 MB. Open a vacancy and choose **Draft an application email**. Firststep checks the application link, description, and accessible pages on the registered source domain for a recruitment address. Enter the address manually if none is identified. Generating a draft shares the saved CV and vacancy with Gemini.

Set the server-only `GEMINI_API_KEY` on the Vercel project and redeploy. Optionally set `GEMINI_API_KEY_BACKUP` for a single automatic retry on transient provider or network failures. Keys in one Google project share quota. The API uses `gemini-3.5-flash-lite` by default. Set `GEMINI_MODEL` to override it with a compatible model. Use Vercel's local runtime to test the API alongside the Vite app.

The editable draft uses short paragraphs and includes the personal portfolio URL when the CV identifies one. Download the .eml to keep the saved PDF attached. To create drafts directly in Gmail, enable Gmail API in Google Cloud, configure the consent screen for the gmail.compose scope, register the production site as an authorized JavaScript origin on a Web OAuth client, and set VITE_GOOGLE_CLIENT_ID to the public client ID before building. The user grants access when creating the draft and reviews it in Gmail before sending.

## Phone notifications

Sign in, select career fields and levels, then enable phone alerts in Explore and grant notification permission. On iOS 16.4+, add Firststep to the Home Screen and open that installed app before enabling alerts. New matching vacancies are queued when inserted, with a five-minute sender schedule. Applied and hidden vacancies are checked again before delivery. Push delivery timing depends on the browser and phone notification settings.

Deploy send-job-push with its own collector-header authentication, apply supabase/job-push.sql, and store the VAPID private key in Vault as firststep_vapid_private. Its matching public key is in functions/_shared/push-key.js. Keep that key pair stable for existing subscriptions. Signing out disconnects phone alerts on that browser. Telegram requires firststep_telegram_bot_token and firststep_telegram_chat_id in Vault and a started private bot chat.
