import { NextResponse } from 'next/server'
import { resolveAuthorizedCarId } from '@/lib/car-auth'
import { convertCoordPoint, resolveApiCoordSystem, type CoordSystem } from '@/lib/coord-system'
import { addressDisplaySql, isPgTimeoutError, pool } from '@/lib/database'
import { coalesceColsExpr, colOrNull, getTableColumns } from '@/lib/db-schema'
import { getDemoParking, resolveDemoCarId } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { resolveHomeRange } from '@/lib/periods'
import {
  rangeCacheKey,
  resolveRangeQueryTtl,
  serverCaches,
  shouldBypassCache,
} from '@/lib/server-cache'
import { simplifyAddress } from '@/lib/utils'
import { getCarDataVersion } from '@/lib/vehicle-data'

export const dynamic = 'force-dynamic'

export interface ParkingSessionItem {
  startDate: string
  endDate: string | null
  ongoing: boolean
  durationMin: number
  asleepMin: number
  onlineMin: number
  offlineMin: number
  sleepRatioPct: number
  startBattery: number | null
  endBattery: number | null
  drainPct: number | null
  drainKwh: number | null
  sentryActive: boolean | null
  place: string | null
  latitude: number | null
  longitude: number | null
}

export interface StateTimelineItem {
  state: string
  startDate: string
  endDate: string | null
  durationMin: number
}

export interface ParkingResponse {
  carId: number
  coordSystem: CoordSystem
  summary: {
    sessionCount: number
    totalParkedMin: number
    totalAsleepMin: number
    totalOnlineMin: number
    totalOfflineMin: number
    sleepRatioPct: number
    totalDrainKwh: number
    sentrySessions: number
  }
  sessions: ParkingSessionItem[]
  stateTimeline: StateTimelineItem[]
}

interface ActiveEvent {
  startMs: number
  endMs: number
  startBattery: number | null
  endBattery: number | null
  startRangeKm: number | null
  endRangeKm: number | null
  endPlace: string | null
  endLat: number | null
  endLng: number | null
}

interface StateSpan {
  state: string
  startMs: number
  endMs: number
  ongoing: boolean
}

const MIN_PARKING_MS = 5 * 60 * 1000
const ANCHOR_LOOKBACK_MS = 14 * 24 * 60 * 60 * 1000
const MAX_STATE_TIMELINE = 300

function numOrNull(v: unknown): number | null {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function parseLimit(raw: string | null): number {
  if (!raw) return 60
  const n = Number(raw)
  if (!Number.isFinite(n)) return 60
  return Math.max(1, Math.min(200, Math.round(n)))
}

function mapParkingCoords(data: ParkingResponse, coordSystem: CoordSystem): ParkingResponse {
  if (coordSystem === data.coordSystem) return data
  return {
    ...data,
    coordSystem,
    sessions: data.sessions.map((item) => {
      const pt = convertCoordPoint(item.latitude, item.longitude, coordSystem)
      return {
        ...item,
        latitude: pt.latitude,
        longitude: pt.longitude,
      }
    }),
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const preset = params.get('preset') || '30d'
  const from = params.get('from')
  const to = params.get('to')
  const limit = parseLimit(params.get('limit'))
  const demo = isDemoRequest(request)
  const coordSystem = await resolveApiCoordSystem(params.get('coord'), demo)
  const range = resolveHomeRange(preset, from, to)

  if (demo) {
    const demoCarId = resolveDemoCarId(params.get('carId'))
    const payload = getDemoParking(demoCarId, range, limit, resolveDemoLocaleFromRequest(request))
    return NextResponse.json(mapParkingCoords(payload, coordSystem), {
      headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
    })
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json({
      carId: 0,
      coordSystem,
      summary: {
        sessionCount: 0,
        totalParkedMin: 0,
        totalAsleepMin: 0,
        totalOnlineMin: 0,
        totalOfflineMin: 0,
        sleepRatioPct: 0,
        totalDrainKwh: 0,
        sentrySessions: 0,
      },
      sessions: [],
      stateTimeline: [],
    } satisfies ParkingResponse)
  }

  try {
    const forceRefresh = shouldBypassCache(request)
    const authCar = await resolveAuthorizedCarId(request, params.get('carId'), { forceRefresh })
    if (!authCar.ok) return authCar.response
    const { carId } = authCar
    if (carId == null) {
      return NextResponse.json({ error: '暂无可用车辆' }, { status: 404 })
    }

    const version = await getCarDataVersion(carId, forceRefresh)
    const cacheKey = `parking-v1:${carId}:${rangeCacheKey(preset, from, to)}:l${limit}:${version}`
    const { value, hit } = await serverCaches.query.getOrLoad(
      cacheKey,
      resolveRangeQueryTtl(preset, to),
      async () => {
        const nowMs = Date.now()
        const windowStartMs = range.start ? range.start.getTime() : nowMs - 30 * 24 * 60 * 60 * 1000
        const windowEndMs = range.end ? Math.min(range.end.getTime(), nowMs) : nowMs
        const anchorStart = new Date(windowStartMs - ANCHOR_LOOKBACK_MS)
        const windowEndDate = new Date(windowEndMs)
        const windowStartDate = new Date(windowStartMs)

        const [driveCols, cpCols, posCols, carCols, stateCols] = await Promise.all([
          getTableColumns('drives'),
          getTableColumns('charging_processes'),
          getTableColumns('positions'),
          getTableColumns('cars'),
          getTableColumns('states'),
        ])

        const driveStartRange = coalesceColsExpr(driveCols, 'd', ['start_rated_range_km', 'start_ideal_range_km'])
        const driveEndRange = coalesceColsExpr(driveCols, 'd', ['end_rated_range_km', 'end_ideal_range_km'])
        const cpStartRange = coalesceColsExpr(cpCols, 'cp', ['start_rated_range_km', 'start_ideal_range_km'])
        const cpEndRange = coalesceColsExpr(cpCols, 'cp', ['end_rated_range_km', 'end_ideal_range_km'])

        const [carRes, drivesRes, chargesRes, statesRes, latestPosRes] = await Promise.all([
          pool.query(
            `SELECT ${colOrNull(carCols, null, 'efficiency', 'double precision')} FROM cars WHERE id = $1`,
            [carId]
          ),
          pool.query(
            `
              SELECT
                d.start_date,
                d.end_date,
                ${driveStartRange} AS start_range_km,
                ${driveEndRange} AS end_range_km,
                ${colOrNull(posCols, 'sp', 'battery_level', 'integer', 'start_battery')},
                ${colOrNull(posCols, 'ep', 'battery_level', 'integer', 'end_battery')},
                ep.latitude AS end_lat,
                ep.longitude AS end_lng,
                ${addressDisplaySql('ea', 'eg')} AS end_place
              FROM drives d
              LEFT JOIN positions sp ON sp.id = d.start_position_id
              LEFT JOIN positions ep ON ep.id = d.end_position_id
              LEFT JOIN addresses ea ON ea.id = d.end_address_id
              LEFT JOIN geofences eg ON eg.id = d.end_geofence_id
              WHERE d.car_id = $1
                AND d.end_date IS NOT NULL
                AND d.end_date >= $2
                AND d.start_date < $3
              ORDER BY d.start_date ASC
              LIMIT 2000
            `,
            [carId, anchorStart, windowEndDate]
          ),
          pool.query(
            `
              SELECT
                cp.start_date,
                cp.end_date,
                ${cpStartRange} AS start_range_km,
                ${cpEndRange} AS end_range_km,
                ${colOrNull(cpCols, 'cp', 'start_battery_level', 'integer', 'start_battery')},
                ${colOrNull(cpCols, 'cp', 'end_battery_level', 'integer', 'end_battery')},
                p.latitude AS end_lat,
                p.longitude AS end_lng,
                ${addressDisplaySql('a', 'g')} AS end_place
              FROM charging_processes cp
              LEFT JOIN positions p ON p.id = cp.position_id
              LEFT JOIN addresses a ON a.id = cp.address_id
              LEFT JOIN geofences g ON g.id = cp.geofence_id
              WHERE cp.car_id = $1
                AND cp.end_date IS NOT NULL
                AND cp.end_date >= $2
                AND cp.start_date < $3
              ORDER BY cp.start_date ASC
              LIMIT 2000
            `,
            [carId, anchorStart, windowEndDate]
          ),
          stateCols.has('state') && stateCols.has('start_date')
            ? pool.query(
                `
                  SELECT state, start_date, end_date
                  FROM states
                  WHERE car_id = $1
                    AND (end_date IS NULL OR end_date >= $2)
                    AND start_date < $3
                  ORDER BY start_date ASC
                  LIMIT 5000
                `,
                [carId, anchorStart, windowEndDate]
              )
            : Promise.resolve({ rows: [] as Array<{ state: string; start_date: Date; end_date: Date | null }> }),
          pool.query(
            `
              SELECT
                date,
                ${colOrNull(posCols, null, 'battery_level', 'integer')},
                ${coalesceColsExpr(posCols, null, ['rated_battery_range_km', 'ideal_battery_range_km'])} AS range_km
              FROM positions
              WHERE car_id = $1
              ORDER BY date DESC
              LIMIT 1
            `,
            [carId]
          ),
        ])

        const efficiency = numOrNull(carRes.rows[0]?.efficiency)

        const events: ActiveEvent[] = []
        for (const row of drivesRes.rows) {
          const startMs = new Date(row.start_date).getTime()
          const endMs = new Date(row.end_date).getTime()
          if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) continue
          events.push({
            startMs,
            endMs,
            startBattery: numOrNull(row.start_battery),
            endBattery: numOrNull(row.end_battery),
            startRangeKm: numOrNull(row.start_range_km),
            endRangeKm: numOrNull(row.end_range_km),
            endPlace: row.end_place ? simplifyAddress(String(row.end_place)) : null,
            endLat: numOrNull(row.end_lat),
            endLng: numOrNull(row.end_lng),
          })
        }
        for (const row of chargesRes.rows) {
          const startMs = new Date(row.start_date).getTime()
          const endMs = new Date(row.end_date).getTime()
          if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) continue
          events.push({
            startMs,
            endMs,
            startBattery: numOrNull(row.start_battery),
            endBattery: numOrNull(row.end_battery),
            startRangeKm: numOrNull(row.start_range_km),
            endRangeKm: numOrNull(row.end_range_km),
            endPlace: row.end_place ? simplifyAddress(String(row.end_place)) : null,
            endLat: numOrNull(row.end_lat),
            endLng: numOrNull(row.end_lng),
          })
        }
        events.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs)

        const states: StateSpan[] = statesRes.rows
          .map((row) => {
            const startMs = new Date(row.start_date).getTime()
            const ongoing = row.end_date == null
            const endMs = ongoing ? windowEndMs : new Date(row.end_date).getTime()
            return {
              state: String(row.state || 'unknown'),
              startMs,
              endMs: Math.max(startMs, endMs),
              ongoing,
            }
          })
          .filter((s) => Number.isFinite(s.startMs) && Number.isFinite(s.endMs))

        const computeStateDurations = (startMs: number, endMs: number) => {
          let asleepMs = 0
          let onlineMs = 0
          let offlineMs = 0
          for (const st of states) {
            if (st.endMs <= startMs) continue
            if (st.startMs >= endMs) break
            const overlap = Math.min(st.endMs, endMs) - Math.max(st.startMs, startMs)
            if (overlap <= 0) continue
            if (st.state === 'asleep') asleepMs += overlap
            else if (st.state === 'offline') offlineMs += overlap
            else if (st.state === 'online' || st.state === 'updating') onlineMs += overlap
          }
          return {
            asleepMin: Math.round(asleepMs / 60000),
            onlineMin: Math.round(onlineMs / 60000),
            offlineMin: Math.round(offlineMs / 60000),
          }
        }

        const rawSessions: ParkingSessionItem[] = []
        let prevEvent: ActiveEvent | null = null

        for (const ev of events) {
          if (prevEvent) {
            const gapStart = prevEvent.endMs
            const gapEnd = ev.startMs
            if (gapEnd - gapStart >= MIN_PARKING_MS && gapEnd >= windowStartMs && gapStart < windowEndMs) {
              const durationMin = Math.round((gapEnd - gapStart) / 60000)
              const st = computeStateDurations(gapStart, gapEnd)
              const startBat = prevEvent.endBattery
              const endBat = ev.startBattery
              const drainPct =
                startBat != null && endBat != null ? Math.max(0, Math.round(startBat - endBat)) : null
              let drainKwh: number | null = null
              if (
                prevEvent.endRangeKm != null &&
                ev.startRangeKm != null &&
                efficiency != null &&
                efficiency > 0
              ) {
                const rawKwh = Math.max(0, (prevEvent.endRangeKm - ev.startRangeKm) * efficiency)
                drainKwh = rawKwh < 0.05 ? 0 : Number(rawKwh.toFixed(2))
              } else if (drainPct === 0) {
                drainKwh = 0
              }
              rawSessions.push({
                startDate: new Date(gapStart).toISOString(),
                endDate: new Date(gapEnd).toISOString(),
                ongoing: false,
                durationMin,
                asleepMin: st.asleepMin,
                onlineMin: st.onlineMin,
                offlineMin: st.offlineMin,
                sleepRatioPct:
                  durationMin > 0 ? Number(Math.min(100, (st.asleepMin / durationMin) * 100).toFixed(1)) : 0,
                startBattery: startBat,
                endBattery: endBat,
                drainPct,
                drainKwh,
                sentryActive: null,
                place: prevEvent.endPlace,
                latitude: prevEvent.endLat,
                longitude: prevEvent.endLng,
              })
            }
          }
          if (!prevEvent || ev.endMs > prevEvent.endMs) {
            prevEvent = ev
          }
        }

        // 若查询窗口覆盖当前时刻，补充最后一次行程/充电结束至今的「当前进行中驻车」
        const isCurrentWindow = !range.end || range.end.getTime() >= nowMs - 60_000
        if (prevEvent && isCurrentWindow && nowMs - prevEvent.endMs >= MIN_PARKING_MS) {
          const gapStart = prevEvent.endMs
          const gapEnd = nowMs
          if (gapStart < windowEndMs) {
            const latestPos = latestPosRes.rows[0] ?? null
            const endBat = numOrNull(latestPos?.battery_level)
            const endRange = numOrNull(latestPos?.range_km)
            const durationMin = Math.round((gapEnd - gapStart) / 60000)
            const st = computeStateDurations(gapStart, gapEnd)
            const startBat = prevEvent.endBattery
            const drainPct =
              startBat != null && endBat != null ? Math.max(0, Math.round(startBat - endBat)) : null
            let drainKwh: number | null = null
            if (
              prevEvent.endRangeKm != null &&
              endRange != null &&
              efficiency != null &&
              efficiency > 0
            ) {
              const rawKwh = Math.max(0, (prevEvent.endRangeKm - endRange) * efficiency)
              drainKwh = rawKwh < 0.05 ? 0 : Number(rawKwh.toFixed(2))
            } else if (drainPct === 0) {
              drainKwh = 0
            }
            rawSessions.push({
              startDate: new Date(gapStart).toISOString(),
              endDate: null,
              ongoing: true,
              durationMin,
              asleepMin: st.asleepMin,
              onlineMin: st.onlineMin,
              offlineMin: st.offlineMin,
              sleepRatioPct:
                durationMin > 0 ? Number(Math.min(100, (st.asleepMin / durationMin) * 100).toFixed(1)) : 0,
              startBattery: startBat,
              endBattery: endBat,
              drainPct,
              drainKwh,
              sentryActive: null,
              place: prevEvent.endPlace,
              latitude: prevEvent.endLat,
              longitude: prevEvent.endLng,
            })
          }
        }

        // 按最新驻车倒序截断到 limit
        rawSessions.sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())
        const sessions = rawSessions.slice(0, limit)

        // 仅针对有在线时长的驻车段，利用 (car_id, date) 索引 + EXISTS 短路精准检测哨兵是否开启
        if (posCols.has('sentry_mode') && sessions.length > 0) {
          const checkIndices: number[] = []
          const starts: string[] = []
          const ends: string[] = []
          sessions.forEach((s, idx) => {
            if (s.onlineMin >= 3 || s.ongoing) {
              checkIndices.push(idx)
              starts.push(s.startDate)
              ends.push(s.endDate ?? new Date(nowMs).toISOString())
            } else {
              s.sentryActive = false
            }
          })
          if (checkIndices.length > 0) {
            const sentryRes = await pool
              .query(
                `
                  SELECT
                    u.idx,
                    EXISTS (
                      SELECT 1
                      FROM positions p
                      WHERE p.car_id = $1
                        AND p.date >= u.s_date
                        AND p.date < u.e_date
                        AND p.sentry_mode = true
                      LIMIT 1
                    ) AS has_sentry
                  FROM UNNEST($2::int[], $3::timestamptz[], $4::timestamptz[]) AS u(idx, s_date, e_date)
                `,
                [carId, checkIndices, starts, ends]
              )
              .catch(() => ({ rows: [] as Array<{ idx: number; has_sentry: boolean }> }))
            for (const row of sentryRes.rows) {
              const target = sessions[Number(row.idx)]
              if (target) target.sentryActive = Boolean(row.has_sentry)
            }
          }
        }

        let totalParkedMin = 0
        let totalAsleepMin = 0
        let totalOnlineMin = 0
        let totalOfflineMin = 0
        let totalDrainKwhRaw = 0
        let sentrySessions = 0
        for (const s of sessions) {
          totalParkedMin += s.durationMin
          totalAsleepMin += s.asleepMin
          totalOnlineMin += s.onlineMin
          totalOfflineMin += s.offlineMin
          if (s.drainKwh != null) totalDrainKwhRaw += s.drainKwh
          if (s.sentryActive) sentrySessions += 1
        }

        // 状态时间线（仅窗口内，按时间倒序最多 300 条，供 Agent 细查唤醒/休眠片段）
        const stateTimeline: StateTimelineItem[] = states
          .filter((s) => s.endMs >= windowStartDate.getTime() && s.startMs < windowEndDate.getTime())
          .slice(-MAX_STATE_TIMELINE)
          .reverse()
          .map((s) => ({
            state: s.state,
            startDate: new Date(s.startMs).toISOString(),
            endDate: s.ongoing ? null : new Date(s.endMs).toISOString(),
            durationMin: Math.max(0, Math.round((s.endMs - s.startMs) / 60000)),
          }))

        return {
          carId,
          coordSystem: 'wgs84' as CoordSystem,
          summary: {
            sessionCount: sessions.length,
            totalParkedMin,
            totalAsleepMin,
            totalOnlineMin,
            totalOfflineMin,
            sleepRatioPct:
              totalParkedMin > 0
                ? Number(Math.min(100, (totalAsleepMin / totalParkedMin) * 100).toFixed(1))
                : 0,
            totalDrainKwh: Number(totalDrainKwhRaw.toFixed(2)),
            sentrySessions,
          },
          sessions,
          stateTimeline,
        } satisfies ParkingResponse
      },
      { forceRefresh }
    )

    return NextResponse.json(mapParkingCoords(value as ParkingResponse, coordSystem), {
      headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
    })
  } catch (error) {
    console.error('获取驻车与状态时间线失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取驻车与状态时间线失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
