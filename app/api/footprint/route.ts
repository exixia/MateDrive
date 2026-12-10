import { NextResponse } from 'next/server'
import type { PoolClient } from 'pg'
import { pool, type Position } from '@/lib/database'
import { resolveFootprintRange, appendTimeRange, type TimeRange } from '@/lib/periods'

interface CityFootprint {
  city: string
  province: string
  latitude: number
  longitude: number
  visit_count: number
  first_visit: Date
  last_visit: Date
}

async function queryCityFootprints(
  client: PoolClient,
  carId: number | null,
  range: TimeRange
): Promise<CityFootprint[]> {
  let cityQuery = `
    WITH city_visits AS (
      SELECT
        CASE
          WHEN a.display_name IS NOT NULL AND a.display_name != '' THEN
            COALESCE(
              (SELECT part FROM unnest(string_to_array(a.display_name, ',')) AS part
               WHERE part LIKE '%市'
               ORDER BY array_position(string_to_array(a.display_name, ','), part) DESC
               LIMIT 1),
              split_part(a.display_name, ',', GREATEST(1, array_length(string_to_array(a.display_name, ','), 1) - 2)),
              a.state,
              COALESCE(g.name, a.city)
            )
          ELSE COALESCE(a.state, g.name, a.city)
        END AS city,
        COALESCE(a.country, '') AS province,
        AVG(p.latitude) AS avg_latitude,
        AVG(p.longitude) AS avg_longitude,
        COUNT(DISTINCT d.id) AS visit_count,
        MIN(d.start_date) AS first_visit,
        MAX(d.start_date) AS last_visit
      FROM drives d
      LEFT JOIN addresses a ON d.start_address_id = a.id
      LEFT JOIN geofences g ON d.start_geofence_id = g.id
      LEFT JOIN positions p ON p.id = d.start_position_id
      WHERE d.end_date IS NOT NULL
        AND (
          a.city IS NOT NULL OR
          a.state IS NOT NULL OR
          (a.display_name IS NOT NULL AND a.display_name != '') OR
          g.name IS NOT NULL
        )
        AND p.latitude IS NOT NULL
        AND p.longitude IS NOT NULL
  `

  const cityParams: unknown[] = []
  if (carId != null) {
    cityQuery += ` AND d.car_id = $${cityParams.length + 1}`
    cityParams.push(carId)
  }
  cityQuery = appendTimeRange(cityQuery, cityParams, range, 'd.start_date')

  cityQuery += `
      GROUP BY 1, 2
    )
    SELECT
      city,
      province,
      avg_latitude AS latitude,
      avg_longitude AS longitude,
      visit_count,
      first_visit,
      last_visit
    FROM city_visits
    WHERE city IS NOT NULL AND city != ''
    ORDER BY visit_count DESC, last_visit DESC
  `

  const cityResult = await client.query(cityQuery, cityParams)
  return cityResult.rows.map((row) => ({
    city: row.city,
    province: row.province,
    latitude: parseFloat(row.latitude),
    longitude: parseFloat(row.longitude),
    visit_count: parseInt(row.visit_count, 10),
    first_visit: new Date(row.first_visit),
    last_visit: new Date(row.last_visit),
  }))
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const rawCarId = searchParams.get('carId')
    const parsedCarId = rawCarId ? parseInt(rawCarId, 10) : NaN
    const carId = Number.isInteger(parsedCarId) && parsedCarId > 0 ? parsedCarId : null
    const range = resolveFootprintRange(
      searchParams.get('preset') || '7d',
      searchParams.get('from'),
      searchParams.get('to')
    )
    const type = searchParams.get('type') || 'cities'
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const requestedLimit = parseInt(searchParams.get('limit') || '1500', 10)
    const limit = Math.min(3000, Math.max(1, Number.isFinite(requestedLimit) ? requestedLimit : 1500))
    const offset = (page - 1) * limit

    if (process.env.SKIP_DB_CONNECTION === 'true') {
      return NextResponse.json(
        type === 'cities' ? [] : { cities: [], positions: [], totalCount: 0, hasNextPage: false }
      )
    }

    const client = await pool.connect()

    try {
      if (type === 'cities') {
        const footprints = await queryCityFootprints(client, carId, range)
        return NextResponse.json(footprints)
      }

      // 直接命中 positions(car_id, date) / positions(date) 索引倒序取最近点位，避免全表扫描与排序
      let positionsQuery = `
        SELECT
          p.id,
          p.date,
          p.latitude,
          p.longitude,
          p.speed,
          p.power,
          p.odometer,
          p.ideal_battery_range_km,
          p.battery_level,
          p.outside_temp,
          p.inside_temp,
          p.drive_id
        FROM positions p
        WHERE p.drive_id IS NOT NULL
      `

      const positionsParams: unknown[] = []
      if (carId != null) {
        positionsQuery += ` AND p.car_id = $${positionsParams.length + 1}`
        positionsParams.push(carId)
      }
      positionsQuery = appendTimeRange(positionsQuery, positionsParams, range, 'p.date')
      positionsQuery += ` ORDER BY p.date DESC LIMIT $${positionsParams.length + 1} OFFSET $${positionsParams.length + 2}`
      positionsParams.push(limit + 1, offset)

      const [positionsResult, cities] = await Promise.all([
        client.query(positionsQuery, positionsParams),
        page === 1 ? queryCityFootprints(client, carId, range) : Promise.resolve<CityFootprint[]>([]),
      ])

      const hasNextPage = positionsResult.rows.length > limit
      const pageRows = hasNextPage ? positionsResult.rows.slice(0, limit) : positionsResult.rows

      const positions: Position[] = pageRows
        .reverse()
        .map((row) => ({
          id: parseInt(row.id, 10),
          date: new Date(row.date),
          latitude: row.latitude,
          longitude: row.longitude,
          speed: row.speed != null ? parseFloat(row.speed) : null,
          power: row.power != null ? parseFloat(row.power) : null,
          odometer: row.odometer != null ? parseFloat(row.odometer) : null,
          ideal_battery_range_km: row.ideal_battery_range_km != null ? parseFloat(row.ideal_battery_range_km) : null,
          battery_level: row.battery_level != null ? parseInt(row.battery_level, 10) : null,
          outside_temp: row.outside_temp != null ? parseFloat(row.outside_temp) : null,
          inside_temp: row.inside_temp != null ? parseFloat(row.inside_temp) : null,
          drive_id: parseInt(row.drive_id, 10),
        }))

      const totalCount = offset + positions.length + (hasNextPage ? 1 : 0)

      return NextResponse.json({
        cities,
        positions,
        totalCount,
        hasNextPage,
      })
    } finally {
      client.release()
    }
  } catch (error) {
    console.error('获取足迹数据失败:', error)
    return NextResponse.json({ error: '获取足迹数据失败' }, { status: 500 })
  }
}
