-- Liftoff: move recurring automation to Supabase Cron.
-- Run this in Supabase Dashboard > SQL Editor for project uwfzodvfjdstnckroadu.
--
-- BEFORE running:
-- 1. Replace the placeholder below with the EXISTING SYNC_SECRET value used by
--    the deployed Edge Functions and GitHub Actions. Do not send it in chat or commit it.
-- 2. Run this whole script once. If the Vault secret already exists, this script
--    leaves it unchanged.
--
-- This schedules launch sync every 15 minutes and notification dispatch every
-- minute. Keep the GitHub schedules enabled until these jobs have been verified.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select vault.create_secret(
  '212d3bc8e811be56d41ed0304b55cff48dce14d04e56704fc60788d2575f2225',
  'liftoff_sync_secret',
  'Shared secret used by Liftoff scheduled Edge Function calls'
)
where not exists (
  select 1 from vault.secrets where name = 'liftoff_sync_secret'
);

select vault.create_secret(
  'https://uwfzodvfjdstnckroadu.supabase.co',
  'liftoff_project_url',
  'Liftoff Supabase project URL'
)
where not exists (
  select 1 from vault.secrets where name = 'liftoff_project_url'
);

-- Re-running cron.schedule with the same job name updates the existing job.
select cron.schedule(
  'liftoff-sync-launches',
  '*/15 * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'liftoff_project_url')
        || '/functions/v1/sync-launches',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'liftoff_sync_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  $job$
);

select cron.schedule(
  'liftoff-dispatch-notifications',
  '* * * * *',
  $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name = 'liftoff_project_url')
        || '/functions/v1/notification-dispatch',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'liftoff_sync_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 30000
    );
  $job$
);

-- Verify that both jobs exist.
select jobid, jobname, schedule, active
from cron.job
where jobname in ('liftoff-sync-launches', 'liftoff-dispatch-notifications')
order by jobname;
