create table if not exists public.jf_jobs (
 id uuid primary key default gen_random_uuid(), source text not null, source_id text not null, title text not null, company text not null, location text, description text, job_url text not null, apply_url text, category text, level text, status text not null default 'active' check (status in ('active','unknown','closed')), first_seen timestamptz not null default now(), last_seen timestamptz not null default now(), unique(source,source_id));
create table if not exists public.jf_applications (
 user_id uuid not null references auth.users(id) on delete cascade, job_id uuid not null references public.jf_jobs(id) on delete cascade, status text not null default 'not_applied' check(status in ('not_applied','saved','applied','interview','rejected','offer')), notes text not null default '', updated_at timestamptz not null default now(), primary key(user_id,job_id));
create table if not exists public.jf_sources (id text primary key, name text not null, url text not null, last_checked timestamptz, last_success timestamptz, state text not null default 'pending', error text, count int not null default 0);
alter table public.jf_jobs enable row level security;
alter table public.jf_applications enable row level security;
alter table public.jf_sources enable row level security;
create policy "jobs public read" on public.jf_jobs for select to anon, authenticated using (true);
create policy "sources public read" on public.jf_sources for select to anon, authenticated using (true);
create policy "applications own read" on public.jf_applications for select to authenticated using ((select auth.uid())=user_id);
create policy "applications own insert" on public.jf_applications for insert to authenticated with check ((select auth.uid())=user_id);
create policy "applications own update" on public.jf_applications for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy "applications own delete" on public.jf_applications for delete to authenticated using ((select auth.uid())=user_id);
grant select on public.jf_jobs, public.jf_sources to anon, authenticated;
grant select,insert,update,delete on public.jf_applications to authenticated;
create index if not exists jf_jobs_last_seen_idx on public.jf_jobs(last_seen desc);
