-- Run as the project administrator. The collector secret must already exist in Vault.
alter table public.jf_jobs add column if not exists posted_at timestamptz;
alter table public.jf_jobs add column if not exists feed_date timestamptz
  generated always as (coalesce(posted_at, first_seen)) stored;
create index if not exists jf_jobs_feed_date_idx on public.jf_jobs (feed_date desc, id);

alter table public.jf_sources add column if not exists scan_method text not null default 'manual';
alter table public.jf_sources add column if not exists scan_batch integer not null default 0;
alter table public.jf_sources add column if not exists enabled boolean not null default false;

create or replace function public.jf_authorize_collector(candidate text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'firststep_collector_secret'
      and decrypted_secret <> '' and decrypted_secret = candidate
  )
$$;
revoke all on function public.jf_authorize_collector(text) from public, anon, authenticated;
grant execute on function public.jf_authorize_collector(text) to service_role;
