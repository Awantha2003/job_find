-- Set firststep_telegram_bot_token and firststep_telegram_chat_id in Vault.
-- Jobs first found after setup are queued. Previously imported jobs stay in the website feed.
create schema if not exists firststep_private;
revoke all on schema firststep_private from public, anon, authenticated;

create table if not exists firststep_private.telegram_deliveries (
  job_id uuid primary key references public.jf_jobs(id) on delete cascade,
  request_id bigint,
  attempts integer not null default 0,
  last_attempt timestamptz,
  delivered_at timestamptz
);
alter table firststep_private.telegram_deliveries enable row level security;

create or replace function firststep_private.send_telegram_jobs()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  bot_token text;
  chat_id text;
  enabled_since timestamptz;
  vacancy record;
  request bigint;
begin
  if not pg_try_advisory_xact_lock(187322, 1) then return; end if;
  select t.decrypted_secret, c.decrypted_secret, greatest(t.created_at,c.created_at)
  into bot_token, chat_id, enabled_since
  from vault.decrypted_secrets t cross join vault.decrypted_secrets c
  where t.name='firststep_telegram_bot_token' and c.name='firststep_telegram_chat_id';
  if bot_token is null or bot_token !~ '^[0-9]+:[A-Za-z0-9_-]+$'
     or chat_id is null or chat_id !~ '^-?[0-9]+$' then return; end if;

  update firststep_private.telegram_deliveries d
  set delivered_at = r.created
  from net._http_response r
  where d.request_id=r.id and r.status_code=200 and d.delivered_at is null;

  for vacancy in
    select j.id,j.title,j.company,j.level,coalesce(j.apply_url,j.job_url) as url
    from public.jf_jobs j
    left join firststep_private.telegram_deliveries d on d.job_id=j.id
    where j.first_seen >= enabled_since
      and j.status='active' and j.level in ('Internship','Associate','Entry level')
      and j.category in ('Software Engineering','Quality Assurance','Data & Analytics','Business Analysis','IT Support','Other IT')
      and coalesce(j.apply_url,j.job_url) ~ '^https?://'
      and d.delivered_at is null and coalesce(d.attempts,0)<5
      and (d.last_attempt is null or d.last_attempt < now()-interval '10 minutes')
    order by j.first_seen asc,j.id
    limit 12
  loop
    select net.http_post(
      url := 'https://api.telegram.org/bot' || bot_token || '/sendMessage',
      headers := jsonb_build_object('Content-Type','application/json'),
      body := jsonb_build_object(
        'chat_id',chat_id,
        'text',left(vacancy.title,250) || E'\n' || left(vacancy.company,180) || ' · ' ||
          vacancy.level || E'\n\n' || left(vacancy.url,2000),
        'link_preview_options',jsonb_build_object('is_disabled',true)
      ),
      timeout_milliseconds := 12000
    ) into request;
    insert into firststep_private.telegram_deliveries(job_id,request_id,attempts,last_attempt)
    values (vacancy.id,request,1,now())
    on conflict (job_id) do update set request_id=excluded.request_id,
      attempts=firststep_private.telegram_deliveries.attempts+1,last_attempt=excluded.last_attempt;
  end loop;
end
$$;
revoke all on function firststep_private.send_telegram_jobs() from public, anon, authenticated;

select cron.schedule('firststep-telegram-jobs','*/5 * * * *','select firststep_private.send_telegram_jobs()');
