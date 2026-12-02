# Firststep — Sri Lanka early-career job finder

React/Vite dashboard with Supabase Auth, PostgreSQL, and a Supabase Edge Function collector. Users can browse jobs, view original job links, and privately track application statuses. Clicking a source link does not automatically mark a job applied.

## Careers directory

The [Careers directory](https://firststep-job-finder.vercel.app/#companies) lists 300 employer careers pages with source references and link-check status. Its data is stored in `src/companies.json` and can be browsed without an account. Employer pages in this directory open directly on the original site. Automated job collection coverage is listed below.

## Current coverage

The live collector supports **Lanka.dev** only. It checks the upstream robots.txt, reads public jobs, excludes obvious senior roles, and shows experience-unclear jobs as `Unspecified`. Other company careers pages and job boards need individual, permitted adapters; they are not automatically monitored. Descriptions are a best-effort text extract and the original listing is authoritative. Last seen and source errors are tracked; a job is marked unknown rather than closed when it goes missing.

A Supabase pg_cron job invokes the Edge Function every five minutes using pg_net and a private secret in Vault. Timing is best-effort and affected by source availability, network, runtime and plan limits. Current scheduled collector and project are already set up for the original deployment. To monitor another Supabase project, deploy `supabase/functions/collect-jobs/index.ts` with a fresh secret replacing `__DEPLOY_SECRET__`; configure the same secret in Vault and schedule a matching `x-collector-secret` request via pg_cron and pg_net. Never commit the deployed secret or service role key.

## Local setup

1. Install Node 20+ and run `npm ci`.
2. Copy `.env.example` to `.env.local` and provide `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for your project. This repo defaults to the original project's public publishable key. Never put database passwords or service role keys in Vite variables or in Git.
3. Apply `supabase/schema.sql` to a new Supabase project. Configure Auth email confirmations and Site URL / redirect URLs in the Supabase dashboard.
4. Run `npm run dev`; production build: `npm run build`.

The Python collector in `worker/` is an optional locally runnable alternative requiring `DATABASE_URL` and `worker/requirements.txt`. Do not run it on a second schedule alongside the Edge Function unless intentionally replacing that schedule. Direct Postgres requires network access; use the correct Supabase session pooler where needed.

Login is required to save application statuses. Email signup may require email confirmation, depending on Supabase Auth settings. Owner-based RLS policies prevent users reading each other's applications. A publishable key is safe in the browser only when RLS remains enabled.
