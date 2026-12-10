import { NextResponse } from 'next/server'
import { getTripsPaginated } from '@/lib/database'
import { resolveHomeRange } from '@/lib/periods'
import { z } from 'zod'

const querySchema = z.object({
  page: z.string().optional(),
  limit: z.string().optional(),
  carId: z.string().optional(),
  preset: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
})

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const queryParams = Object.fromEntries(searchParams.entries())
    
    // 验证查询参数
    const parsed = querySchema.parse(queryParams)
    
    const page = Math.max(1, parseInt(parsed.page || '1') || 1)
    const limit = Math.min(50, Math.max(1, parseInt(parsed.limit || '10') || 10))
    const carId = parsed.carId ? parseInt(parsed.carId) : undefined
    const range = parsed.preset ? resolveHomeRange(parsed.preset, parsed.from, parsed.to) : undefined

    const tripsData = await getTripsPaginated(page, limit, carId, range)
    
    return NextResponse.json(tripsData)
  } catch (error: any) {
    console.error('获取行程列表失败:', error)
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: '参数验证失败', details: error },
        { status: 400 }
      )
    }
    
    return NextResponse.json(
      { error: '获取行程列表失败' },
      { status: 500 }
    )
  }
}