import { NextResponse } from 'next/server'
import { resolveActiveApiTokenFromRequest } from '@/lib/api-tokens'
import { checkTokenCarOwnership } from '@/lib/car-auth'
import {
  getTripPositions,
  getCachedTripScore,
  cacheTripScore,
  getTripById,
  ensureMateDriveTables,
  isPgTimeoutError,
} from '@/lib/database'
import { calculateDrivingScore } from '@/lib/driving-score'
import { getDemoTripScore } from '@/lib/demo-data'
import { isDemoRequest } from '@/lib/demo-mode'
import { CACHE_TTL, parsePositiveInt32, serverCaches } from '@/lib/server-cache'
import { z } from 'zod'

const paramsSchema = z.object({
  id: z.string(),
})

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const parsed = paramsSchema.parse(await context.params)
    const tripId = parsePositiveInt32(parsed.id)

    if (tripId == null) {
      return NextResponse.json(
        { error: '无效的行程ID' },
        { status: 400 }
      )
    }

    if (isDemoRequest(request)) {
      const demoScore = getDemoTripScore(tripId)
      return NextResponse.json(
        {
          tripId,
          dataPoints: demoScore.data_points,
          score: {
            overall: demoScore.overall_score,
            acceleration: demoScore.acceleration_score,
            braking: demoScore.braking_score,
            smoothness: demoScore.smoothness_score,
            efficiency: demoScore.efficiency_score,
            details: {
              hardAccelerations: demoScore.hard_accelerations,
              hardBrakings: demoScore.hard_brakings,
              rapidSpeedChanges: demoScore.rapid_speed_changes,
              avgSpeedVariation: demoScore.avg_speed_variation,
              powerEfficiency: demoScore.power_efficiency,
            },
          },
          calculatedAt: demoScore.updated_at.toISOString(),
          fromCache: true,
        },
        {
          headers: { 'Cache-Control': 'no-store', 'X-MateDrive-Demo': '1' },
        }
      )
    }

    await ensureMateDriveTables().catch(() => {})

    // 若携带受车辆范围限制的只读令牌，先校验该行程归属车辆权限（防止绕过评分缓存越权）
    const activeToken = resolveActiveApiTokenFromRequest(request)
    if (activeToken?.allowedCarIds && activeToken.allowedCarIds.length > 0) {
      const ownedTrip = await getTripById(tripId)
      if (!ownedTrip) {
        return NextResponse.json({ error: '行程不存在' }, { status: 404 })
      }
      const denied = checkTokenCarOwnership(request, ownedTrip.car_id)
      if (denied) return denied
    }

    type ScorePayload = {
      tripId: number
      dataPoints: number
      score: {
        overall: number
        acceleration: number
        braking: number
        smoothness: number
        efficiency: number
        details: {
          hardAccelerations: number
          hardBrakings: number
          rapidSpeedChanges: number
          avgSpeedVariation: number
          powerEfficiency: number
        }
      }
      calculatedAt: string
      fromCache: boolean
    }

    type CachedScoreEntry = {
      payload: ScorePayload | null
      cacheable: boolean
    }

    const { value: result, hit } = await serverCaches.detail.getOrLoad(
      `trip-score:${tripId}`,
      CACHE_TTL.IMMUTABLE_DETAIL_MS,
      async (): Promise<CachedScoreEntry> => {
        const cachedScore = await getCachedTripScore(tripId)
        if (cachedScore) {
          return {
            cacheable: true,
            payload: {
              tripId,
              dataPoints: cachedScore.data_points,
              score: {
                overall: parseFloat(cachedScore.overall_score.toString()),
                acceleration: parseFloat(cachedScore.acceleration_score.toString()),
                braking: parseFloat(cachedScore.braking_score.toString()),
                smoothness: parseFloat(cachedScore.smoothness_score.toString()),
                efficiency: parseFloat(cachedScore.efficiency_score.toString()),
                details: {
                  hardAccelerations: cachedScore.hard_accelerations,
                  hardBrakings: cachedScore.hard_brakings,
                  rapidSpeedChanges: cachedScore.rapid_speed_changes,
                  avgSpeedVariation: parseFloat(cachedScore.avg_speed_variation.toString()),
                  powerEfficiency: parseFloat(cachedScore.power_efficiency.toString()),
                },
              },
              calculatedAt: cachedScore.updated_at.toISOString(),
              fromCache: true,
            },
          }
        }

        // 2. 缓存未命中，获取行程和位置数据并计算
        const trip = await getTripById(tripId)
        if (!trip) {
          return { cacheable: false, payload: null }
        }

        const isCompleted = Boolean(trip.end_date)
        const positions = await getTripPositions(tripId, isCompleted, {
          carId: trip.car_id,
        })
        if (positions.length === 0) {
          return { cacheable: false, payload: null }
        }

        const score = calculateDrivingScore(positions, trip)

        // 仅已完成行程持久化评分并刷新查询缓存（避免冻结进行中行程）
        if (isCompleted) {
          cacheTripScore(tripId, score, positions.length)
            .then(() => {
              serverCaches.query.clear()
            })
            .catch((error) => {
              console.error('缓存评分失败:', error)
            })
        }

        return {
          cacheable: isCompleted,
          payload: {
            tripId,
            dataPoints: positions.length,
            score,
            calculatedAt: new Date().toISOString(),
            fromCache: false,
          },
        }
      },
      {
        shouldCache: (entry) => {
          const typed = entry as CachedScoreEntry | null | undefined
          return Boolean(typed?.cacheable && typed.payload !== null)
        },
      }
    )

    const loaded = result as CachedScoreEntry
    if (!loaded.payload) {
      return NextResponse.json(
        { error: '未找到行程数据' },
        { status: 404 }
      )
    }

    return NextResponse.json(
      hit ? { ...loaded.payload, fromCache: true } : loaded.payload,
      {
        headers: { 'X-MateDrive-Cache': hit ? 'HIT' : 'MISS' },
      }
    )
  } catch (error: unknown) {
    console.error('计算驾驶评分失败:', error)

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: '参数验证失败' },
        { status: 400 }
      )
    }

    const timedOut = isPgTimeoutError(error)
    return NextResponse.json(
      { error: timedOut ? '数据库响应超时' : '计算驾驶评分失败', timedOut },
      { status: timedOut ? 504 : 500 }
    )
  }
}