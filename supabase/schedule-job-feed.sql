-- Apply after deploying scan-sources. Existing Lanka.dev collection continues separately.
-- Batch 0 keeps each public job board in its own worker request.
-- Employer scans use two origins per request to stay within Edge Function CPU limits.
create or replace function public.jf_enqueue_feed_scans(batch_number integer)
returns setof bigint
language sql
security invoker
set search_path = ''
as $$
  with sources as (
    select id, split_part(url, '/', 3) as host
    from public.jf_sources
    where enabled and scan_batch=batch_number and scan_method <> 'manual'
  ),
  groups as (
    select id,
      (dense_rank() over (order by host)-1) / (case when batch_number=0 then 1 else 2 end) as worker
    from sources
  ),
  chunks as (
    select jsonb_agg(id order by id) as ids from groups group by worker
  )
  select net.http_post(
    url := 'https://mgxawilhnlewsckefqdl.supabase.co/functions/v1/scan-sources',
    headers := jsonb_build_object('Content-Type','application/json','x-collector-secret', v.decrypted_secret),
    body := jsonb_build_object('batch',batch_number,'ids',chunks.ids),
    timeout_milliseconds := 140000
  )
  from chunks cross join vault.decrypted_secrets v
  where v.name='firststep_collector_secret'
$$;
revoke all on function public.jf_enqueue_feed_scans(integer) from public, anon, authenticated;

-- Keep one hostname on a single schedule shard. Batch 0 is reserved for the job boards.
update public.jf_sources
set scan_batch = 1 + mod(abs(hashtext(split_part(url, '/', 3))::bigint),11)
where enabled and scan_method='generic';

do $setup$
declare
  batch integer;
begin
  if not exists (select 1 from vault.secrets where name = 'firststep_collector_secret') then
    raise exception 'Collector secret is missing from Vault';
  end if;
  for batch in 0..11 loop
    perform cron.schedule(
      'firststep-scan-' || batch,
      '*/5 * * * *',
      format('select public.jf_enqueue_feed_scans(%s)', batch)
    );
  end loop;
end
$setup$;
