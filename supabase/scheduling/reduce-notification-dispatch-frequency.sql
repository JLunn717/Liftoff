-- Liftoff: reduce notification dispatcher database reads.
-- Run this once in the Supabase SQL Editor for project uwfzodvfjdstnckroadu.
-- It updates the existing named cron job; it does not alter Vault secrets.
-- Notification jobs will be checked every 5 minutes instead of every minute.
-- 24-hour and 1-hour reminders can therefore arrive up to 5 minutes late.

select cron.schedule(
  'liftoff-dispatch-notifications',
  '*/5 * * * *',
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

-- Confirm the updated schedule.
select jobid, jobname, schedule, active
from cron.job
where jobname = 'liftoff-dispatch-notifications';
