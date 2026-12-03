create schema if not exists firststep_private;
create table firststep_private.push_devices (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users on delete cascade,
 endpoint text unique not null,
 p256dh text not null,
 auth_key text not null
);
create index push_devices_owner on firststep_private.push_devices(owner);
create table firststep_private.push_queue (
 device uuid references firststep_private.push_devices on delete cascade,
 job uuid references public.jf_jobs on delete cascade,
 tries integer not null default 0,
 next_try timestamptz not null default now(),
 primary key(device,job)
);
alter table firststep_private.push_devices enable row level security;
alter table firststep_private.push_queue enable row level security;
revoke all on firststep_private.push_devices,firststep_private.push_queue from public,anon,authenticated;

create function public.jf_push_device(action text, endpoint_url text, key_p256dh text default '', key_auth text default '')
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
 if uid is null then raise exception 'Sign in first'; end if;
 if action='status' then
  return exists(select from firststep_private.push_devices where owner=uid and endpoint=endpoint_url);
 elsif action='remove' then
  delete from firststep_private.push_devices where owner=uid and endpoint=endpoint_url;
  return true;
 elsif action <> 'enable' or action is null then raise exception 'Unknown action';
 end if;
 if length(endpoint_url)>4096 or endpoint_url !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com|([a-z0-9-]+\.)*push\.apple\.com)/[^[:space:]]+$'
 or key_p256dh !~ '^B[A-Za-z0-9_-]{86}$' or key_auth !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'Unsupported push subscription'; end if;
 insert into firststep_private.push_devices(owner,endpoint,p256dh,auth_key) values(uid,endpoint_url,key_p256dh,key_auth)
 on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key where push_devices.owner=uid;
 return found;
end $$;
revoke all on function public.jf_push_device(text,text,text,text) from public,anon;
grant execute on function public.jf_push_device(text,text,text,text) to authenticated;

create function firststep_private.enqueue_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='active' then
  insert into firststep_private.push_queue(device,job)
  select d.id,new.id from firststep_private.push_devices d join auth.users u on u.id=d.owner
  where (u.raw_user_meta_data->'job_preferences'->'categories') ? new.category
    and (u.raw_user_meta_data->'job_preferences'->'levels') ? new.level;
 end if;
 return new;
end $$;
revoke all on function firststep_private.enqueue_push() from public,anon,authenticated;
create trigger jf_job_push_insert after insert on public.jf_jobs for each row execute function firststep_private.enqueue_push();

create function public.jf_claim_job_push() returns table(device uuid,job uuid,attempt integer,endpoint text,p256dh text,auth_key text,title text,company text,url text)
language sql security definer set search_path='' as $$
 with batch as (
  select q.device,q.job from firststep_private.push_queue q
  join firststep_private.push_devices d on d.id=q.device
  join public.jf_jobs j on j.id=q.job join auth.users u on u.id=d.owner
  where q.tries<5 and q.next_try<=now() and j.status='active'
   and u.raw_user_meta_data->'job_preferences'->'categories' ? j.category
   and u.raw_user_meta_data->'job_preferences'->'levels' ? j.level
   and not exists(select from public.jf_applications a where a.user_id=d.owner and a.job_id=j.id and (a.hidden_from_explore or a.status in ('applied','interview','offer','rejected')))
  order by q.next_try limit 40 for update of q skip locked
 ), claimed as (
  update firststep_private.push_queue q set tries=tries+1,next_try=now()+interval '5 minutes'*(tries+1)
  from batch b where (q.device,q.job)=(b.device,b.job) returning q.*
 )
 select q.device,q.job,q.tries,d.endpoint,d.p256dh,d.auth_key,j.title,j.company,j.job_url from claimed q
 join firststep_private.push_devices d on d.id=q.device join public.jf_jobs j on j.id=q.job
$$;
create function public.jf_finish_job_push(device_id uuid,job_id uuid,attempt integer,code integer) returns void
language plpgsql security definer set search_path='' as $$
begin
 if code in (404,410) then delete from firststep_private.push_devices where id=device_id;
 elsif code between 200 and 299 then delete from firststep_private.push_queue where device=device_id and job=job_id and tries=attempt;
 end if;
end $$;
create function public.jf_push_vapid_key() returns text language sql security definer set search_path='' as $$
 select decrypted_secret from vault.decrypted_secrets where name='firststep_vapid_private'
$$;
revoke all on function public.jf_claim_job_push(),public.jf_finish_job_push(uuid,uuid,integer,integer),public.jf_push_vapid_key() from public,anon,authenticated;
grant execute on function public.jf_claim_job_push(),public.jf_finish_job_push(uuid,uuid,integer,integer),public.jf_push_vapid_key() to service_role;
select cron.schedule('firststep-web-push','*/5 * * * *',$task$
 select net.http_post(url:='https://mgxawilhnlewsckefqdl.supabase.co/functions/v1/send-job-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-collector-secret',decrypted_secret),
 body:='{}'::jsonb,timeout_milliseconds:=55000)
 from vault.decrypted_secrets where name='firststep_collector_secret';
$task$);
select cron.schedule('firststep-web-push-cleanup','17 3 * * *',$task$
 delete from firststep_private.push_queue q using public.jf_jobs j where j.id=q.job and (q.tries>=5 or j.first_seen < now()-interval '3 days');
$task$);
