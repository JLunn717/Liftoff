-- Keep the mobile client from downloading every historical launch on each refresh.
-- The public app feed contains launches in the last 48 hours or later, plus
-- recently synced records whose launch time is still unannounced.
create or replace view public.mobile_launch_feed
with (security_invoker = true)
as
select id, app_data, net, window_start
from public.launches
where coalesce(net, window_start) >= now() - interval '48 hours'
   or (
     net is null
     and window_start is null
     and last_seen_at >= now() - interval '14 days'
   );

create index if not exists launches_mobile_feed_time_idx
  on public.launches ((coalesce(net, window_start)));

create index if not exists launches_mobile_feed_undated_idx
  on public.launches (last_seen_at desc)
  where net is null and window_start is null;

grant select on public.mobile_launch_feed to anon, authenticated;
