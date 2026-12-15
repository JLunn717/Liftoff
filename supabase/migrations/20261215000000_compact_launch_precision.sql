-- Keep scheduling precision in compact columns so the minute-by-minute
-- notification dispatcher never needs to download each launch's full raw JSON.
alter table public.launches
  add column if not exists net_precision_name text,
  add column if not exists net_precision_abbrev text;

-- Backfill existing rows from the provider payload once.
update public.launches
set
  net_precision_name = coalesce(net_precision_name, raw_data #>> '{net_precision,name}'),
  net_precision_abbrev = coalesce(net_precision_abbrev, raw_data #>> '{net_precision,abbrev}')
where net_precision_name is null or net_precision_abbrev is null;
