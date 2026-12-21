import { NextResponse } from 'next/server'
import { isDemoRequest } from '@/lib/demo-mode'
import { parsePositiveInt32, serverCaches } from '@/lib/server-cache'
import { setManualChargeCost } from '@/lib/tariff'
import { getChargeById } from '@/lib/vehicle-data'

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (isDemoRequest(request)) {
    return NextResponse.json(
      { error: '演示模式禁止修改充电费用', code: 'DEMO_READ_ONLY' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    )
  }
  const { id } = await context.params
  const chargeId = parsePositiveInt32(id)
  if (chargeId == null) {
    return NextResponse.json({ error: '充电记录 ID 无效' }, { status: 400 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '参数无效' }, { status: 400 })
  }

  const rawCost = (body as { cost?: unknown }).cost
  let nextCost: number | null = null
  if (rawCost !== null && rawCost !== '' && rawCost !== undefined) {
    const parsed = Number(rawCost)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000) {
      return NextResponse.json({ error: '请输入有效的费用金额' }, { status: 400 })
    }
    nextCost = Number(parsed.toFixed(2))
  }

  try {
    await setManualChargeCost(chargeId, nextCost)
    // 失效服务端列表与详情缓存，并立即重算当前最新费用明细（支持清除手动费用后恢复围栏电价）
    serverCaches.query.clear()
    serverCaches.detail.clear()
    const updated = await getChargeById(chargeId)
    return NextResponse.json({
      ok: true,
      cost: updated?.cost ?? nextCost,
      costBreakdown: updated?.costBreakdown ?? null,
    })
  } catch (error) {
    console.error('保存手动充电费用失败:', error)
    return NextResponse.json({ error: '保存费用失败' }, { status: 500 })
  }
}
