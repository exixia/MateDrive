import { NextResponse } from 'next/server'
import {
  ALL_API_TOKEN_SCOPES,
  resolveActiveApiTokenFromRequest,
  scopeLabelEn,
  tokenHasScope,
  type ApiTokenScope,
  type PublicApiToken,
} from '@/lib/api-tokens'
import { resolveApiCoordSystem, type CoordSystem } from '@/lib/coord-system'
import { isDemoRequest } from '@/lib/demo-mode'
import { APP_VERSION } from '@/lib/version'

export const dynamic = 'force-dynamic'

interface EndpointDoc {
  method: 'GET'
  path: string
  scope: ApiTokenScope
  summary: string
  query?: string[]
  returns: string
}

function getEndpointCatalog(
  defaultCoord: CoordSystem,
  locationRedacted: boolean
): EndpointDoc[] {
  return [
    {
      method: 'GET',
      path: '/api/docs',
      scope: 'base',
      summary: 'Fetch this live read-only API specification tailored to your token permissions (Markdown by default; pass ?format=json for structured JSON).',
      query: ['format=markdown|json'],
      returns: 'Markdown specification or JSON endpoint manifest',
    },
    {
      method: 'GET',
      path: '/api/vehicles',
      scope: 'base',
      summary: 'List vehicles accessible to this token (call this first in multi-car setups to discover carId).',
      returns: '[{ id, name, model, trimBadging, exteriorColor, efficiency, ... }]',
    },
    {
      method: 'GET',
      path: '/api/status',
      scope: 'base',
      summary: locationRedacted
        ? 'Live vehicle status: SoC, rated range, TPMS, cabin/outside temps, odometer, firmware, active charging, and parked drain (NOTE: live location `place` is redacted because `location_trips` scope is disabled).'
        : 'Live vehicle status: SoC, rated range, TPMS, cabin/outside temps, odometer, firmware, active charging, live place, and current parked drain.',
      query: ['carId=<id>'],
      returns: locationRedacted
        ? '{ date, state, place: null, locationRedacted: true, batteryLevel, rangeKm, outsideTemp, insideTemp, isClimateOn, odometerKm, softwareVersion, chargerPowerKw, parkedSince, parkedMinutes, parkedDrainPct, parkedDrainKwh, batteryHealthPct, tires }'
        : '{ date, state, place, batteryLevel, rangeKm, outsideTemp, insideTemp, isClimateOn, odometerKm, softwareVersion, chargerPowerKw, parkedSince, parkedMinutes, parkedDrainPct, parkedDrainKwh, batteryHealthPct, tires }',
    },
    {
      method: 'GET',
      path: '/api/daily',
      scope: 'base',
      summary: 'Daily rollup (one row per local calendar day: distance, trip count, driving energy kWh, charging energy & cost — ideal for weekly/monthly reports and trends).',
      query: ['carId=<id>', 'preset=today|yesterday|7d|30d|month|lastMonth|3m|year|all (default 30d)', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'order=desc|asc'],
      returns: '{ carId, dayCount, totals, days: [{ date, tripCount, distanceKm, drivingDurationMin, drivingEnergyKwh, avgWhPerKm, chargeCount, chargeAddedKwh, chargeUsedKwh, chargeCost, pricedChargeCount, unpricedChargeCount }] }',
    },
    {
      method: 'GET',
      path: '/api/analytics',
      scope: 'base',
      summary: 'Period efficiency summary, 6 temperature-band breakdown, average driving scores, and highlight trips.',
      query: ['carId=<id>', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'preset=today|7d|30d|month|lastMonth|3m|year|all (default month)'],
      returns: '{ summary, tempBuckets, driving, highlights }',
    },
    {
      method: 'GET',
      path: '/api/battery-health',
      scope: 'base',
      summary: 'Estimated battery State of Health (SoH) and historical high-SoC degradation curve.',
      query: ['carId=<id>'],
      returns: '{ healthPct, currentFullRangeKm, baselineFullRangeKm, degradationPct, currentOdometerKm, sampleCount, points, recentSamples }',
    },
    {
      method: 'GET',
      path: '/api/recap',
      scope: 'base',
      summary: 'Annual or rolling 12-month driving & charging recap.',
      query: ['carId=<id>', 'period=YYYY|last_12m|all (default last_12m)'],
      returns: '{ period, availableYears, driving, charging }',
    },
    {
      method: 'GET',
      path: '/api/updates',
      scope: 'base',
      summary: 'Vehicle firmware OTA update timeline (useful for comparing efficiency before/after an update).',
      query: ['carId=<id>', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'preset=all', 'limit=1..500 (default 100)'],
      returns: '{ carId, total, updates: [{ id, version, startDate, endDate, durationMin }] }',
    },
    {
      method: 'GET',
      path: '/api/charges',
      scope: 'charging_parking',
      summary: 'Charging summary, honest priced/unpriced cost breakdown, and session list (each record includes latitude & longitude).',
      query: ['carId=<id>', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'preset=month|3m|year|all (default all)', `coord=gcj02|wgs84 (default ${defaultCoord})`],
      returns: '{ coordSystem, totalKwh, sessionCount, acKwh, dcKwh, pricedCost, pricedEnergyKwh, avgCostPerKwh, unpricedCount, records: [{ id, startDate, endDate, durationMin, startBattery, endBattery, energyKwh, energyUsedKwh, cost, costSource, powerKw, chargeType, geofenceId, place, address, latitude, longitude, outsideTemp }] }',
    },
    {
      method: 'GET',
      path: '/api/charges/{id}',
      scope: 'charging_parking',
      summary: 'Single charge detail, power/SoC curve samples, and TOU tariff cost breakdown.',
      query: [`coord=gcj02|wgs84 (default ${defaultCoord})`],
      returns: '{ coordSystem, charge, samples: [{ time, powerKw, battery }] }',
    },
    {
      method: 'GET',
      path: '/api/parking',
      scope: 'charging_parking',
      summary: 'Historical parking sessions and vehicle state timeline (sleep ratio, standby drain % / kWh, sentry mode detection, location).',
      query: ['carId=<id>', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'preset=7d|30d|month|3m|year (default 30d)', 'limit=1..200 (default 60)', `coord=gcj02|wgs84 (default ${defaultCoord})`],
      returns: '{ carId, coordSystem, summary: { sessionCount, totalParkedMin, totalAsleepMin, totalOnlineMin, totalOfflineMin, sleepRatioPct, totalDrainKwh, sentrySessions }, sessions: [{ startDate, endDate, ongoing, durationMin, asleepMin, onlineMin, offlineMin, sleepRatioPct, startBattery, endBattery, drainPct, drainKwh, sentryActive, place, latitude, longitude }], stateTimeline }',
    },
    {
      method: 'GET',
      path: '/api/geofences',
      scope: 'charging_parking',
      summary: 'Configured geofences with center coordinates, radius (meters), and unit cost.',
      query: [`coord=gcj02|wgs84 (default ${defaultCoord})`],
      returns: '[{ id, name, latitude, longitude, radius, costPerUnit, coordSystem }]',
    },
    {
      method: 'GET',
      path: '/api/trips',
      scope: 'location_trips',
      summary: 'Paginated trip list with start/end addresses, coordinates, actual energy consumption (energy_kwh), and driving score.',
      query: ['carId=<id>', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'preset=today|7d|30d|month|lastMonth|3m|year|all', 'city=<name>', 'sort=newest|longest|oldest', 'page=1', 'limit=10..50', `coord=gcj02|wgs84 (default ${defaultCoord})`],
      returns: '{ trips: [{ id, start_date, end_date, distance, duration_min, energy_kwh, start_address, end_address, start_latitude, start_longitude, end_latitude, end_longitude, start_battery_level, end_battery_level, speed_max, outside_temp_avg, overall_score, ... }], total, hasMore, coordSystem }',
    },
    {
      method: 'GET',
      path: '/api/trips/{id}',
      scope: 'location_trips',
      summary: 'Single trip detail and downsampled per-point telemetry track (lat/lng, speed, elevation, power, batteryLevel).',
      query: ['maxPoints=10..1000 (default 160)', `coord=gcj02|wgs84 (default ${defaultCoord})`],
      returns: '{ trip, samples: [{ time, latitude, longitude, speed, elevation, power, batteryLevel }], hasElevation, coordSystem }',
    },
    {
      method: 'GET',
      path: '/api/trips/{id}/score',
      scope: 'location_trips',
      summary: 'Detailed 4-axis driving efficiency score for a single trip.',
      returns: '{ overall, acceleration, braking, smoothness, efficiency, hardAccelerations, hardBrakings, ... }',
    },
    {
      method: 'GET',
      path: '/api/footprint',
      scope: 'location_trips',
      summary: 'Visited cities, visit counts, and intercity route connections.',
      query: ['carId=<id>', 'from=YYYY-MM-DD|ISO', 'to=YYYY-MM-DD|ISO', 'preset=7d|30d|month|3m|year|all', 'type=cities|all'],
      returns: 'CityFootprint[] or { cities, connections, positions, totalCount, hasNextPage }',
    },
  ]
}

function buildMarkdownDoc(
  defaultCoord: CoordSystem,
  demo: boolean,
  token: PublicApiToken | null
): string {
  const grantedScopes: readonly ApiTokenScope[] = token ? token.scopes : ALL_API_TOKEN_SCOPES
  const deniedScopes = ALL_API_TOKEN_SCOPES.filter((s) => !grantedScopes.includes(s))
  const locationRedacted = Boolean(token && !tokenHasScope(token, 'location_trips'))

  const allEndpoints = getEndpointCatalog(defaultCoord, locationRedacted)
  const allowedEndpoints = allEndpoints.filter((ep) => grantedScopes.includes(ep.scope))
  const deniedEndpoints = allEndpoints.filter((ep) => !grantedScopes.includes(ep.scope))

  const lines: string[] = [
    `# MateDrive Read-Only API Specification (v${APP_VERSION})`,
    '',
    '> Dynamically generated by this MateDrive instance for AI agents and automation scripts.',
    '> All paths below use `<BASE_URL>` as a placeholder — **prepend the actual reachable MateDrive origin you use (LAN, Tailscale, or reverse-proxy URL)**.',
    '',
    '## 1. Authentication & Current Token Scope',
    '',
    '- **Headers**: `Authorization: Bearer <YOUR_API_TOKEN>` (also accepts `X-API-Key: <YOUR_API_TOKEN>`)',
    '- **Hard Read-Only Scope**: Only `GET` and `HEAD` requests to your granted endpoints below are permitted. All write methods (`POST` / `PUT` / `PATCH` / `DELETE`), settings/password/token-management routes, and the map security proxy return `403`.',
    `- **Instance Mode**: ${demo ? 'Demo Mode (simulated vehicle data)' : 'Self-Hosted (live read-only TeslaMate data)'}`,
  ]

  if (token) {
    lines.push(`- **Token Label**: \`${token.name}\` (\`${token.masked}\`)`)
    lines.push(
      `- **Granted Permission Groups**: ${grantedScopes
        .map((s) => `\`${s}\` (${scopeLabelEn(s)})`)
        .join(', ')}`
    )
    lines.push(
      `- **Allowed Vehicles**: ${
        token.allowedCarIds && token.allowedCarIds.length > 0
          ? `Restricted to \`carId\` in [${token.allowedCarIds.join(', ')}] (other vehicles return \`403 CAR_FORBIDDEN\`)`
          : 'All vehicles'
      }`
    )
    lines.push(
      `- **Expiration**: ${token.expiresAt ? token.expiresAt : 'Never (no expiration set)'}`
    )
    if (deniedScopes.length > 0) {
      lines.push('')
      lines.push('> **IMPORTANT — Disabled Scopes (DO NOT PROBE)**:')
      lines.push(
        `> The owner has NOT granted: ${deniedScopes
          .map((s) => `\`${s}\` (${scopeLabelEn(s)})`)
          .join(', ')}.`
      )
      if (deniedEndpoints.length > 0) {
        lines.push(
          `> **Do NOT call**: ${deniedEndpoints.map((ep) => `\`${ep.path}\``).join(', ')} — these return \`403 SCOPE_FORBIDDEN\`.`
        )
      }
      if (locationRedacted) {
        lines.push(
          '> Additionally, `GET /api/status` redacts `place` to `null` (`locationRedacted: true`).'
        )
      }
      lines.push(
        '> If the user asks for data from a disabled scope, explain clearly which permission group is not enabled on this token instead of retrying blocked endpoints.'
      )
    }
  }

  lines.push('')
  lines.push('## 2. Query Conventions')
  lines.push('')
  lines.push(
    '- **Multi-Vehicle (`carId`)**: All vehicle endpoints accept optional `?carId=<id>` (defaults to the first vehicle accessible to this token). Call `GET <BASE_URL>/api/vehicles` first when multiple cars exist.'
  )
  lines.push('- **Date Range Filtering (`from` / `to`)**:')
  lines.push(
    '  - Passing `from` and/or `to` automatically filters by custom range (**no `preset=custom` required**; single-sided `from` or `to` is supported).'
  )
  lines.push(
    '  - Accepts `YYYY-MM-DD` (`to` is inclusive of the entire local calendar day) and ISO 8601 timestamps (e.g. `2026-12-01T08:00:00+08:00` or `2026-12-01T00:00:00Z`).'
  )
  lines.push(
    '  - Example: `GET <BASE_URL>/api/daily?from=2026-01-10&to=2026-01-13`.'
  )
  if (grantedScopes.includes('charging_parking') || grantedScopes.includes('location_trips')) {
    lines.push('- **Coordinate System (`coord`)**:')
    lines.push(
      `  - Instance default: **\`${defaultCoord.toUpperCase()}\`** (automatically follows map provider: AMap -> \`gcj02\`, OpenStreetMap -> \`wgs84\`).`
    )
    lines.push(
      '  - Coordinate-bearing endpoints accept `?coord=gcj02` or `?coord=wgs84` and include `coordSystem` in the response.'
    )
  }
  lines.push(
    '- **Units**: Distance in `km`, speed in `km/h`, battery in `%`, energy in `kWh`, efficiency in `Wh/km`, power in `kW`, temperature in `°C`, elevation & geofence radius in `m`.'
  )
  lines.push('')
  lines.push(`## 3. Available Read-Only Endpoints (${allowedEndpoints.length} Granted)`)
  lines.push('')

  for (const ep of allowedEndpoints) {
    lines.push(`### \`${ep.method} <BASE_URL>${ep.path}\`  _(scope: \`${ep.scope}\`)_`)
    lines.push(`- **Summary**: ${ep.summary}`)
    if (ep.query && ep.query.length > 0) {
      lines.push(`- **Query Params**: ${ep.query.map((q) => `\`${q}\``).join(' · ')}`)
    }
    lines.push(`- **Response**: \`${ep.returns}\``)
    lines.push('')
  }

  lines.push('## 4. Recommended Agent Query Recipes')
  lines.push('')
  lines.push(
    '- **Weekly / Monthly Summary & Cost Trends**: Start with `GET <BASE_URL>/api/daily?from=...&to=...` (1 row/day) and `GET <BASE_URL>/api/analytics?from=...&to=...`.'
  )
  lines.push(
    '- **Firmware Update Efficiency Impact**: Fetch `GET <BASE_URL>/api/updates` for OTA dates, then compare `/api/analytics` or `/api/daily` before and after each date.'
  )
  if (grantedScopes.includes('charging_parking')) {
    lines.push(
      '- **Standby / Sentry Drain Investigation**: Query `GET <BASE_URL>/api/parking?from=...&to=...` and inspect `sleepRatioPct`, `drainKwh`, `sentryActive`, and `stateTimeline`.'
    )
  }
  if (grantedScopes.includes('location_trips')) {
    lines.push(
      '- **Trip Map & Energy Accounting**: Query `/api/trips?from=...&to=...` for `id` and `energy_kwh`, then fetch `/api/trips/{id}?maxPoints=300` for per-point GPS, speed, and elevation.'
    )
  }
  lines.push('')

  return lines.join('\n')
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const demo = isDemoRequest(request)
  const defaultCoord = await resolveApiCoordSystem(null, demo)
  const token = demo ? null : resolveActiveApiTokenFromRequest(request)
  const format = (params.get('format') || 'markdown').trim().toLowerCase()

  const grantedScopes: readonly ApiTokenScope[] = token ? token.scopes : ALL_API_TOKEN_SCOPES
  const deniedScopes = ALL_API_TOKEN_SCOPES.filter((s) => !grantedScopes.includes(s))
  const locationRedacted = Boolean(token && !tokenHasScope(token, 'location_trips'))
  const allEndpoints = getEndpointCatalog(defaultCoord, locationRedacted)
  const allowedEndpoints = allEndpoints.filter((ep) => grantedScopes.includes(ep.scope))
  const deniedEndpoints = allEndpoints.filter((ep) => !grantedScopes.includes(ep.scope))

  if (format === 'json') {
    return NextResponse.json(
      {
        name: 'MateDrive Read-Only API',
        version: APP_VERSION,
        demoMode: demo,
        baseUrlPlaceholder: '<BASE_URL>',
        auth: {
          headers: ['Authorization: Bearer <TOKEN>', 'X-API-Key: <TOKEN>'],
          methods: ['GET', 'HEAD'],
          readOnly: true,
        },
        tokenScope: token
          ? {
              name: token.name,
              masked: token.masked,
              grantedScopes,
              deniedScopes,
              deniedRoutes: deniedEndpoints.map((ep) => ep.path),
              locationRedacted,
              allowedCarIds: token.allowedCarIds,
              expiresAt: token.expiresAt,
              notice:
                deniedScopes.length > 0
                  ? 'Do not probe deniedRoutes; they return 403 SCOPE_FORBIDDEN. Inform the owner if additional scopes are needed.'
                  : null,
            }
          : null,
        conventions: {
          defaultCoordSystem: defaultCoord,
          coordOverrideParam: 'coord=gcj02|wgs84',
          dateRangeParams: {
            from: 'YYYY-MM-DD or ISO 8601 (no preset=custom required)',
            to: 'YYYY-MM-DD (inclusive whole day) or ISO 8601',
          },
        },
        endpoints: allowedEndpoints,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
          ...(demo ? { 'X-MateDrive-Demo': '1' } : {}),
        },
      }
    )
  }

  const markdown = buildMarkdownDoc(defaultCoord, demo, token)
  return new NextResponse(markdown, {
    status: 200,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(demo ? { 'X-MateDrive-Demo': '1' } : {}),
    },
  })
}
