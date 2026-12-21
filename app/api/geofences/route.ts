import { NextResponse } from 'next/server'
import { convertCoordPoint, resolveApiCoordSystem, type CoordSystem } from '@/lib/coord-system'
import { pool } from '@/lib/database'
import { colOrNull, getTableColumns } from '@/lib/db-schema'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { CACHE_TTL, serverCaches, shouldBypassCache } from '@/lib/server-cache'

export interface GeofenceItem {
  id: number
  name: string
  latitude: number | null
  longitude: number | null
  radius: number | null
  costPerUnit: number | null
  coordSystem: CoordSystem
}

interface RawGeofenceRow {
  id: number
  name: string
  latitude: number | null
  longitude: number | null
  radius: number | null
  costPerUnit: number | null
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function formatGeofences(rows: RawGeofenceRow[], coordSystem: CoordSystem): GeofenceItem[] {
  return rows.map((row) => {
    const pt = convertCoordPoint(row.latitude, row.longitude, coordSystem)
    return {
      id: row.id,
      name: row.name,
      latitude: pt.latitude,
      longitude: pt.longitude,
      radius: row.radius,
      costPerUnit: row.costPerUnit,
      coordSystem,
    }
  })
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const demo = isDemoRequest(request)
  const coordSystem = await resolveApiCoordSystem(params.get('coord'), demo)

  if (demo) {
    const demoLocale = resolveDemoLocaleFromRequest(request)
    const rawItems: RawGeofenceRow[] =
      demoLocale === 'en'
        ? [
            { id: 1, name: 'Palo Alto Home', latitude: 37.4419, longitude: -122.143, radius: 120, costPerUnit: 0.24 },
            { id: 2, name: 'Pier 70 Garage', latitude: 37.7586, longitude: -122.3837, radius: 150, costPerUnit: null },
          ]
        : [
            { id: 1, name: '星河湾地库', latitude: 30.2084, longitude: 120.212, radius: 120, costPerUnit: 0.33 },
            { id: 2, name: '滨海创意园', latitude: 30.2512, longitude: 120.1654, radius: 150, costPerUnit: null },
          ]
    return NextResponse.json(formatGeofences(rawItems, coordSystem), {
      headers: {
        'Cache-Control': 'no-store',
        'X-MateDrive-Demo': '1',
        'X-MateDrive-Coord-System': coordSystem,
      },
    })
  }
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json([])
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const { value, hit } = await serverCaches.vehicles.getOrLoad(
      'geofences-v2',
      CACHE_TTL.VEHICLES_MS,
      async () => {
        const cols = await getTableColumns('geofences')
        const result = await pool.query(
          `SELECT
            id,
            name,
            ${colOrNull(cols, null, 'latitude', 'double precision')},
            ${colOrNull(cols, null, 'longitude', 'double precision')},
            ${colOrNull(cols, null, 'radius', 'integer')},
            ${colOrNull(cols, null, 'cost_per_unit', 'double precision')}
           FROM geofences
           WHERE name IS NOT NULL AND name != ''
           ORDER BY id ASC`
        )
        return result.rows.map((row) => ({
          id: Number(row.id),
          name: String(row.name),
          latitude: numOrNull(row.latitude),
          longitude: numOrNull(row.longitude),
          radius: numOrNull(row.radius),
          costPerUnit: numOrNull(row.cost_per_unit),
        })) satisfies RawGeofenceRow[]
      },
      { forceRefresh }
    )
    return NextResponse.json(formatGeofences(value as RawGeofenceRow[], coordSystem), {
      headers: {
        'X-MateDrive-Cache': hit ? 'HIT' : 'MISS',
        'X-MateDrive-Coord-System': coordSystem,
      },
    })
  } catch (error) {
    console.error('获取地理围栏列表失败:', error)
    return NextResponse.json({ error: '获取地理围栏失败' }, { status: 500 })
  }
}
