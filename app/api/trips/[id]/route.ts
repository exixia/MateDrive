import { NextResponse } from 'next/server'
import { checkTokenCarOwnership } from '@/lib/car-auth'
import { convertCoordPoint, resolveApiCoordSystem, type CoordSystem } from '@/lib/coord-system'
import { getTripById, getTripPositions, isPgTimeoutError, type Position, type Trip } from '@/lib/database'
import { getDemoTripById, getDemoTripPositions } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { downsampleTelemetryEnvelope } from '@/lib/trajectory'

export const dynamic = 'force-dynamic'

export type TripCoordSystem = CoordSystem

export interface TripTelemetrySample {
  time: string
  latitude: number | null
  longitude: number | null
  speed: number | null
  elevation: number | null
  power: number | null
  batteryLevel: number | null
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function convertTripEndpoints(trip: Trip, coordSystem: TripCoordSystem): Trip {
  if (coordSystem !== 'gcj02') return trip
  const start = convertCoordPoint(trip.start_latitude, trip.start_longitude, 'gcj02')
  const end = convertCoordPoint(trip.end_latitude, trip.end_longitude, 'gcj02')
  return {
    ...trip,
    start_latitude: start.latitude,
    start_longitude: start.longitude,
    end_latitude: end.latitude,
    end_longitude: end.longitude,
  }
}

function parseMaxPoints(raw: string | null): number {
  if (!raw) return 160
  const n = Number(raw)
  if (!Number.isFinite(n)) return 160
  return Math.max(10, Math.min(1000, Math.round(n)))
}

function downsamplePositions(
  positions: Position[],
  maxPoints: number,
  coordSystem: TripCoordSystem
): TripTelemetrySample[] {
  if (positions.length === 0) return []
  const toSample = (p: Position): TripTelemetrySample => {
    const coords = convertCoordPoint(p.latitude, p.longitude, coordSystem)
    return {
      time: new Date(p.date).toISOString(),
      latitude: coords.latitude,
      longitude: coords.longitude,
      speed: numOrNull(p.speed),
      elevation: numOrNull(p.elevation),
      power: numOrNull(p.power),
      batteryLevel: numOrNull(p.battery_level),
    }
  }

  if (positions.length <= maxPoints) {
    return positions.map(toSample)
  }

  return downsampleTelemetryEnvelope(positions, maxPoints, (p) => numOrNull(p.speed)).map(
    toSample
  )
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const tripId = parsePositiveInt32(id)
  if (tripId == null) {
    return NextResponse.json(
      { error: '无效的行程 ID' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const searchParams = new URL(request.url).searchParams
  const maxPoints = parseMaxPoints(searchParams.get('maxPoints'))
  const demo = isDemoRequest(request)
  const coordSystem = await resolveApiCoordSystem(searchParams.get('coord'), demo)

  if (demo) {
    const demoLocale = resolveDemoLocaleFromRequest(request)
    const trip = getDemoTripById(tripId, demoLocale)
    if (!trip) {
      return NextResponse.json(
        { error: '未找到该行程' },
        { status: 404, headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' } }
      )
    }
    const samples = downsamplePositions(
      getDemoTripPositions(tripId, demoLocale),
      maxPoints,
      coordSystem
    )
    return NextResponse.json(
      {
        trip: convertTripEndpoints(trip, coordSystem),
        samples,
        hasElevation: samples.filter((s) => s.elevation != null).length >= 2,
        coordSystem,
      },
      { headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' } }
    )
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json(
      { error: '构建阶段跳过数据库连接' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  try {
    const trip = await getTripById(tripId)
    if (!trip) {
      return NextResponse.json(
        { error: '未找到该行程' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      )
    }
    const denied = checkTokenCarOwnership(request, trip.car_id)
    if (denied) return denied

    const positions = await getTripPositions(tripId, Boolean(trip.end_date), {
      carId: trip.car_id,
    })
    const samples = downsamplePositions(positions, maxPoints, coordSystem)
    const validElevationCount = samples.filter((s) => s.elevation != null).length

    return NextResponse.json(
      {
        trip: convertTripEndpoints(trip, coordSystem),
        samples,
        hasElevation: validElevationCount >= 2,
        coordSystem,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (error) {
    console.error('获取行程遥测序列失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取行程遥测序列失败', timedOut },
      { status: timedOut ? 504 : 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
