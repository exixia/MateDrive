import { NextResponse } from 'next/server'
import { pool } from '@/lib/database'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { CACHE_TTL, serverCaches, shouldBypassCache } from '@/lib/server-cache'

export interface GeofenceItem {
  id: number
  name: string
}

export async function GET(request: Request) {
  if (isDemoRequest(request)) {
    const demoLocale = resolveDemoLocaleFromRequest(request)
    const items: GeofenceItem[] =
      demoLocale === 'en'
        ? [
            { id: 1, name: 'Palo Alto Home' },
            { id: 2, name: 'Pier 70 Garage' },
          ]
        : [
            { id: 1, name: '星河湾地库' },
            { id: 2, name: '滨海创意园' },
          ]
    return NextResponse.json(items, {
      headers: {
        'Cache-Control': 'no-store',
        'X-MateDrive-Demo': '1',
      },
    })
  }
  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json([])
  }
  try {
    const forceRefresh = shouldBypassCache(request)
    const { value, hit } = await serverCaches.vehicles.getOrLoad(
      'geofences',
      CACHE_TTL.VEHICLES_MS,
      async () => {
        const result = await pool.query(
          `SELECT id, name FROM geofences WHERE name IS NOT NULL AND name != '' ORDER BY id ASC`
        )
        return result.rows.map((row) => ({
          id: Number(row.id),
          name: String(row.name),
        })) satisfies GeofenceItem[]
      },
      { forceRefresh }
    )
    return NextResponse.json(value, {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取地理围栏列表失败:', error)
    return NextResponse.json({ error: '获取地理围栏失败' }, { status: 500 })
  }
}
