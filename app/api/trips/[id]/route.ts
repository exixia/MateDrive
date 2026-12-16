import { NextResponse } from 'next/server'
import { getTripById, getTripPositions, isPgTimeoutError, type Position } from '@/lib/database'
import { getDemoTripById, getDemoTripPositions } from '@/lib/demo-data'
import { isDemoRequest, resolveDemoLocaleFromRequest } from '@/lib/demo-mode'
import { parsePositiveInt32 } from '@/lib/server-cache'
import { downsampleTelemetryEnvelope } from '@/lib/trajectory'

export const dynamic = 'force-dynamic'

export interface TripTelemetrySample {
  time: string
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

function downsamplePositions(positions: Position[], maxPoints = 160): TripTelemetrySample[] {
  if (positions.length === 0) return []
  const toSample = (p: Position): TripTelemetrySample => ({
    time: new Date(p.date).toISOString(),
    speed: numOrNull(p.speed),
    elevation: numOrNull(p.elevation),
    power: numOrNull(p.power),
    batteryLevel: numOrNull(p.battery_level),
  })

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
    return NextResponse.json({ error: '无效的行程 ID' }, { status: 400 })
  }

  if (isDemoRequest(request)) {
    const demoLocale = resolveDemoLocaleFromRequest(request)
    const trip = getDemoTripById(tripId, demoLocale)
    if (!trip) {
      return NextResponse.json({ error: '未找到该行程' }, { status: 404 })
    }
    const samples = downsamplePositions(getDemoTripPositions(tripId, demoLocale), 160)
    return NextResponse.json({
      trip,
      samples,
      hasElevation: samples.filter((s) => s.elevation != null).length >= 2,
    })
  }

  if (process.env.SKIP_DB_CONNECTION === 'true') {
    return NextResponse.json({ error: '构建阶段跳过数据库连接' }, { status: 503 })
  }

  try {
    const trip = await getTripById(tripId)
    if (!trip) {
      return NextResponse.json({ error: '未找到该行程' }, { status: 404 })
    }

    const positions = await getTripPositions(tripId, Boolean(trip.end_date), {
      carId: trip.car_id,
    })
    const samples = downsamplePositions(positions, 160)
    const validElevationCount = samples.filter((s) => s.elevation != null).length

    return NextResponse.json({
      trip,
      samples,
      hasElevation: validElevationCount >= 2,
    })
  } catch (error) {
    console.error('获取行程遥测序列失败:', error)
    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '获取行程遥测序列失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}
