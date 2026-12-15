-- A compact provider-shaped record for the mobile app. Keep raw_data for
-- backend history/debugging, but do not send it to every app installation.
alter table public.launches
  add column if not exists app_data jsonb not null default '{}'::jsonb;

update public.launches
set app_data = jsonb_strip_nulls(jsonb_build_object(
  'id', raw_data->'id', 'name', raw_data->'name', 'image', raw_data->'image',
  'net', raw_data->'net', 'window_start', raw_data->'window_start',
  'net_precision', raw_data->'net_precision', 'status', raw_data->'status',
  'launch_service_provider', raw_data->'launch_service_provider',
  'rocket', jsonb_build_object('configuration', jsonb_strip_nulls(jsonb_build_object(
    'name', raw_data #> '{rocket,configuration,name}',
    'full_name', raw_data #> '{rocket,configuration,full_name}',
    'family', raw_data #> '{rocket,configuration,family}',
    'variant', raw_data #> '{rocket,configuration,variant}',
    'manufacturer', raw_data #> '{rocket,configuration,manufacturer}'
  ))),
  'mission', jsonb_strip_nulls(jsonb_build_object(
    'name', raw_data #> '{mission,name}', 'description', raw_data #> '{mission,description}',
    'type', raw_data #> '{mission,type}', 'orbit', raw_data #> '{mission,orbit}',
    'agencies', raw_data #> '{mission,agencies}',
    'payloads', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'name', p.value->'name', 'description', p.value->'description',
        'manufacturer', p.value->'manufacturer', 'orbit', p.value->'orbit',
        'agencies', p.value->'agencies', 'customer', p.value->'customer'
      )))
      from jsonb_array_elements(coalesce(raw_data #> '{mission,payloads}', '[]'::jsonb)) as p(value)
    ), '[]'::jsonb)
  )),
  'pad', raw_data->'pad',
  'vid_urls', coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('url', v.value->'url', 'title', v.value->'title')))
    from jsonb_array_elements(coalesce(raw_data->'vid_urls', '[]'::jsonb)) as v(value)
  ), '[]'::jsonb),
  'infoURLs', coalesce((
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('url', v.value->'url', 'title', v.value->'title')))
    from jsonb_array_elements(coalesce(raw_data->'infoURLs', '[]'::jsonb)) as v(value)
  ), '[]'::jsonb),
  'updated_at', raw_data->'updated_at'
))
where app_data = '{}'::jsonb and raw_data is not null;
