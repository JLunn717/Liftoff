import { createClient } from 'npm:@supabase/supabase-js@2'

const trackedStates = new Set(['FL', 'CA', 'VA', 'TX'])
const launchLibraryUrl =
  'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?format=json&limit=100&mode=detailed'

type ProviderLaunch = {
  id: string
  name?: string
  net?: string | null
  net_precision?: { name?: string; abbrev?: string } | null
  window_start?: string | null
  updated_at?: string | null
  status?: { name?: string; abbrev?: string; description?: string } | null
  pad?: { name?: string; location?: { name?: string } | null } | null
  launch_service_provider?: { name?: string } | null
}

type ExistingLaunch = {
  id: string
  net: string | null
  window_start: string | null
  status_name: string | null
  status_abbrev: string | null
  net_precision_name: string | null
  net_precision_abbrev: string | null
}

function effectiveScheduledAt(
  net: string | null,
  windowStart: string | null,
  statusName: string | null | undefined,
  statusAbbrev: string | null | undefined,
  precision: { name?: string; abbrev?: string } | null | undefined,
): string | null {
  const status = `${statusName ?? ''} ${statusAbbrev ?? ''}`.toLowerCase()
  const precisionName = `${precision?.name ?? ''} ${precision?.abbrev ?? ''}`.toLowerCase()
  if (/\b(tbd|tbc|to be determined|to be confirmed|scrubbed|cancelled|canceled)\b/.test(status)) return null
  if (/\b(day|month|quarter|year|unknown)\b/.test(precisionName)) return null
  return net ?? windowStart
}

function stateFromLocation(location = ''): string | null {
  const match = location.match(/,\s*([A-Z]{2}),\s*USA\s*$/i)
  const code = match?.[1]?.toUpperCase() ?? null
  return code && trackedStates.has(code) ? code : null
}

function compactAppData(item: ProviderLaunch): Record<string, unknown> {
  const source = item as Record<string, any>
  const rocket = source.rocket?.configuration
  const mission = source.mission
  const payloads = Array.isArray(mission?.payloads) ? mission.payloads : []
  return {
    id: item.id,
    name: item.name ?? null,
    image: source.image ?? null,
    net: item.net ?? null,
    window_start: item.window_start ?? null,
    net_precision: item.net_precision ?? null,
    status: item.status ?? null,
    launch_service_provider: item.launch_service_provider ?? null,
    rocket: rocket ? { configuration: {
      name: rocket.name ?? null,
      full_name: rocket.full_name ?? null,
      family: rocket.family ?? null,
      variant: rocket.variant ?? null,
      manufacturer: rocket.manufacturer ? { name: rocket.manufacturer.name ?? null } : null,
    } } : null,
    mission: mission ? {
      name: mission.name ?? null,
      description: mission.description ?? null,
      type: mission.type ?? null,
      orbit: mission.orbit ? { name: mission.orbit.name ?? null } : null,
      agencies: Array.isArray(mission.agencies) ? mission.agencies.map((agency: any) => ({ name: agency.name ?? null })) : [],
      payloads: payloads.map((payload: any) => ({
        name: payload.name ?? null,
        description: payload.description ?? null,
        manufacturer: typeof payload.manufacturer === 'string'
          ? payload.manufacturer
          : payload.manufacturer ? { name: payload.manufacturer.name ?? null } : null,
        orbit: payload.orbit ? { name: payload.orbit.name ?? null } : null,
        agencies: Array.isArray(payload.agencies) ? payload.agencies.map((agency: any) => ({ name: agency.name ?? null })) : [],
        customer: payload.customer ?? null,
      })),
    } : null,
    pad: item.pad ?? null,
    vid_urls: Array.isArray(source.vid_urls) ? source.vid_urls.map((entry: any) => ({ url: entry.url ?? null, title: entry.title ?? null })) : [],
    infoURLs: Array.isArray(source.infoURLs) ? source.infoURLs.map((entry: any) => ({ url: entry.url ?? null, title: entry.title ?? null })) : [],
    updated_at: item.updated_at ?? null,
  }
}

function sameInstant(a: string | null, b: string | null): boolean {
  if (!a || !b) return a === b
  const aTime = Date.parse(a)
  const bTime = Date.parse(b)
  return Number.isFinite(aTime) && Number.isFinite(bTime) && aTime === bTime
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 })
  }

  const syncSecret = Deno.env.get('SYNC_SECRET')
  if (!syncSecret || request.headers.get('x-sync-secret') !== syncSecret) {
    return new Response('Unauthorized', { status: 401 })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) {
    return Response.json({ error: 'Supabase environment is not configured.' }, { status: 500 })
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  try {
    const headers = new Headers({ Accept: 'application/json' })
    const providerToken = Deno.env.get('SPACEDEVS_API_TOKEN')
    if (providerToken) headers.set('Authorization', `Token ${providerToken}`)

    const upstream = await fetch(launchLibraryUrl, { headers })
    if (upstream.status === 429) {
      return Response.json({
        ok: false,
        skipped: true,
        reason: 'Launch Library rate-limited this sync. Existing launch data was left unchanged.',
        retryAfter: upstream.headers.get('Retry-After'),
      })
    }
    if (!upstream.ok) {
      return Response.json(
        { error: `Launch Library returned HTTP ${upstream.status}.` },
        { status: 502 },
      )
    }

    const payload = await upstream.json()
    const providerRecords = Array.isArray(payload) ? payload : payload.results
    if (!Array.isArray(providerRecords)) {
      return Response.json({ error: 'Unexpected Launch Library response.' }, { status: 502 })
    }

    const normalized = (providerRecords as ProviderLaunch[]).flatMap((item) => {
      const location = item.pad?.location?.name ?? ''
      const stateCode = stateFromLocation(location)
      if (!stateCode) return []

      return [{
        id: item.id,
        name: item.name ?? 'Unnamed launch',
        state_code: stateCode,
        net: item.net ?? null,
        window_start: item.window_start ?? null,
        status_name: item.status?.name ?? null,
        status_abbrev: item.status?.abbrev ?? null,
        net_precision_name: item.net_precision?.name ?? null,
        net_precision_abbrev: item.net_precision?.abbrev ?? null,
        status_description: item.status?.description ?? null,
        launch_location_name: location || null,
        launch_site_name: item.pad?.name ?? null,
        provider_name: item.launch_service_provider?.name ?? null,
        source_updated_at: item.updated_at ?? null,
        raw_data: item,
        app_data: compactAppData(item),
        last_seen_at: new Date().toISOString(),
        synced_at: new Date().toISOString(),
      }]
    })

    const ids = normalized.map((item) => item.id)
    let existingById = new Map<string, ExistingLaunch>()
    if (ids.length) {
      const { data, error } = await supabase
        .from('launches')
        .select('id, net, window_start, status_name, status_abbrev, net_precision_name, net_precision_abbrev')
        .in('id', ids)
      if (error) throw error
      existingById = new Map((data ?? []).map((item) => [item.id, item as ExistingLaunch]))
    }

    const history: Array<Record<string, unknown>> = []
    for (const launch of normalized) {
      const previous = existingById.get(launch.id)
      if (!previous) {
        history.push({
          launch_id: launch.id,
          event_type: 'first_seen',
          current_net: launch.net,
          current_status: launch.status_name,
          source_updated_at: launch.source_updated_at,
        })
        continue
      }

      const previousPrecision = { name: previous.net_precision_name ?? undefined, abbrev: previous.net_precision_abbrev ?? undefined }
      const currentPrecision = { name: launch.net_precision_name ?? undefined, abbrev: launch.net_precision_abbrev ?? undefined }
      const previousScheduledAt = effectiveScheduledAt(previous.net, previous.window_start, previous.status_name, previous.status_abbrev, previousPrecision)
      const currentScheduledAt = effectiveScheduledAt(launch.net, launch.window_start, launch.status_name, launch.status_abbrev, currentPrecision)
      if (!sameInstant(previousScheduledAt, currentScheduledAt)) {
        history.push({
          launch_id: launch.id,
          event_type: 'schedule_changed',
          previous_net: previous.net,
          current_net: launch.net,
          previous_status: previous.status_name,
          current_status: launch.status_name,
          source_updated_at: launch.source_updated_at,
          details: {
            change_kind: !currentScheduledAt && /scrub|cancel/i.test(`${launch.status_name ?? ''} ${launch.status_abbrev ?? ''}`)
              ? 'scrubbed'
              : !currentScheduledAt
                ? 'time_unconfirmed'
                : !previousScheduledAt
                  ? 'new_time_posted'
                  : Date.parse(currentScheduledAt) > Date.parse(previousScheduledAt)
                    ? 'delayed'
                    : 'rescheduled',
            previous_scheduled_at: previousScheduledAt,
            current_scheduled_at: currentScheduledAt,
            previous_time_source: previous.net ? 'net' : 'window_start',
            current_time_source: launch.net ? 'net' : 'window_start',
          },
        })
      }

      const oldStatus = previous.status_abbrev ?? previous.status_name
      const newStatus = launch.status_abbrev ?? launch.status_name
      if (oldStatus !== newStatus) {
        history.push({
          launch_id: launch.id,
          event_type: 'status_changed',
          previous_net: previous.net,
          current_net: launch.net,
          previous_status: previous.status_name,
          current_status: launch.status_name,
          source_updated_at: launch.source_updated_at,
          details: {
            change_kind: /scrub|cancel/i.test(`${launch.status_name ?? ''} ${launch.status_abbrev ?? ''}`)
              ? 'scrubbed'
              : /delay|hold/i.test(`${launch.status_name ?? ''} ${launch.status_abbrev ?? ''}`)
                ? 'delayed'
                : 'status_update',
          },
        })
      }
    }

    if (normalized.length) {
      const { error } = await supabase.from('launches').upsert(normalized, { onConflict: 'id' })
      if (error) throw error
    }

    if (history.length) {
      const { error } = await supabase.from('launch_history').insert(history)
      if (error) throw error
    }

    return Response.json({
      ok: true,
      fetched: providerRecords.length,
      tracked: normalized.length,
      firstSeen: history.filter((event) => event.event_type === 'first_seen').length,
      scheduleChanges: history.filter((event) => event.event_type === 'schedule_changed').length,
      statusChanges: history.filter((event) => event.event_type === 'status_changed').length,
      syncedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Launch sync failed', error)
    const failure = error && typeof error === 'object'
      ? error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown }
      : null
    const message = error instanceof Error
      ? error.message
      : typeof failure?.message === 'string'
        ? failure.message
        : typeof error === 'string'
          ? error
          : 'Unknown launch sync error.'
    return Response.json(
      {
        error: message,
        ...(typeof failure?.code === 'string' ? { code: failure.code } : {}),
        ...(typeof failure?.details === 'string' ? { details: failure.details } : {}),
        ...(typeof failure?.hint === 'string' ? { hint: failure.hint } : {}),
      },
      { status: 500 },
    )
  }
})
