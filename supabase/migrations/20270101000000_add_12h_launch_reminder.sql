-- Add the intermediate 12-hour reminder without changing existing device preferences.
alter table public.notification_devices
  add column if not exists alert_12h boolean not null default true;

-- Keep the notification job constraint in sync with the dispatcher.
alter table public.notification_jobs
  drop constraint if exists notification_jobs_job_type_check;

alter table public.notification_jobs
  add constraint notification_jobs_job_type_check
  check (job_type in (
    'reminder_24h',
    'reminder_12h',
    'reminder_1h',
    'schedule_changed',
    'status_changed'
  ));
