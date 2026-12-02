-- Apply after deploying scan-sources. Existing Lanka.dev collection continues separately.
do $setup$
declare
  batch integer;
  project_url text := 'https://mgxawilhnlewsckefqdl.supabase.co';
begin
  if not exists (select 1 from vault.secrets where name = 'firststep_collector_secret') then
    raise exception 'Collector secret is missing from Vault';
  end if;
  for batch in 0..11 loop
    perform cron.schedule(
      'firststep-scan-' || batch,
      '*/5 * * * *',
      format($job$
        select net.http_post(
          url := %L,
          headers := jsonb_build_object('Content-Type','application/json','x-collector-secret', v.decrypted_secret),
          body := jsonb_build_object('batch',%s),
          timeout_milliseconds := 140000
        )
        from vault.decrypted_secrets v
        where v.name = 'firststep_collector_secret'
        limit 1
      $job$, project_url || '/functions/v1/scan-sources', batch)
    );
  end loop;
end
$setup$;
