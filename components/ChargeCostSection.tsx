'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { clearClientCaches } from '@/lib/client-cache'
import type { ChargeCostBreakdown } from '@/lib/tariff'

interface ChargeCostSectionProps {
  chargeId: number
  initialBreakdown: ChargeCostBreakdown
}

function formatUnitPrice(price: number): string {
  const fixed = price.toFixed(4).replace(/0+$/, '')
  const [intPart, decPart = ''] = fixed.split('.')
  return `${intPart}.${decPart.padEnd(2, '0')}`
}

export default function ChargeCostSection({ chargeId, initialBreakdown }: ChargeCostSectionProps) {
  const router = useRouter()
  const initialSig = `${chargeId}:${initialBreakdown.source ?? ''}:${initialBreakdown.total ?? ''}:${initialBreakdown.lines.length}`
  const [overrideState, setOverrideState] = useState<{
    sig: string
    breakdown: ChargeCostBreakdown
  } | null>(null)
  const breakdown = overrideState?.sig === initialSig ? overrideState.breakdown : initialBreakdown

  const [editing, setEditing] = useState(false)
  const [inputVal, setInputVal] = useState(
    initialBreakdown.source === 'manual' && initialBreakdown.total != null
      ? String(initialBreakdown.total)
      : ''
  )
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  async function saveManualCost(cost: number | null) {
    setSaving(true)
    setMessage('')
    try {
      const response = await fetch(`/api/charges/${chargeId}/cost`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cost }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.error || '保存失败')
        return
      }
      clearClientCaches()
      if (data.costBreakdown) {
        setOverrideState({ sig: initialSig, breakdown: data.costBreakdown as ChargeCostBreakdown })
      } else if (cost == null) {
        setOverrideState({
          sig: initialSig,
          breakdown: { hasCost: false, source: null, total: null, lines: [] },
        })
      } else {
        setOverrideState({
          sig: initialSig,
          breakdown: { hasCost: true, source: 'manual', total: Number(cost.toFixed(2)), lines: [] },
        })
      }
      if (cost == null) setInputVal('')
      setEditing(false)
      setMessage(cost == null ? '已清除补录费用' : '已保存补录费用')
      router.refresh()
    } catch {
      setMessage('保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-6 pt-1 text-[12px] tabular-nums">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold ink-primary">电费明细</h2>
        {breakdown.source === 'manual' && !editing ? (
          <button
            type="button"
            onClick={() => {
              setInputVal(breakdown.total != null ? String(breakdown.total) : '')
              setEditing(true)
            }}
            className="min-h-[36px] px-1 text-[12px] font-medium active:opacity-60"
            style={{ color: 'var(--accent-sky)' }}
          >
            修改
          </button>
        ) : null}
      </div>

      {breakdown.source === 'geofence' ? (
        <div className="space-y-2">
          {breakdown.lines.map((line, idx) => (
            <div key={`${line.label}-${idx}`} className="flex justify-between gap-2">
              <span className="ink-secondary">
                {line.label} ({line.range}) · {line.kwh.toFixed(1)} 度 × ¥{formatUnitPrice(line.price)}
              </span>
              <span className="shrink-0 ink-primary">¥{line.subtotal.toFixed(2)}</span>
            </div>
          ))}
          <div className="flex justify-between pt-2.5 text-[14px] font-semibold ink-primary hairline-t">
            <span>合计电费</span>
            <span>¥{breakdown.total?.toFixed(2) ?? '0.00'}</span>
          </div>
        </div>
      ) : breakdown.source === 'teslamate' ? (
        <div className="flex items-center justify-between py-1.5">
          <span className="ink-secondary">合计电费</span>
          <span className="text-[14px] font-semibold ink-primary">¥{breakdown.total?.toFixed(2)}</span>
        </div>
      ) : breakdown.source === 'manual' && !editing ? (
        <div className="flex items-center justify-between py-1.5">
          <span className="ink-secondary">合计电费（手动补录）</span>
          <span className="text-[14px] font-semibold ink-primary">¥{breakdown.total?.toFixed(2)}</span>
        </div>
      ) : (
        <div>
          {!editing ? (
            <div className="flex items-center justify-between py-1">
              <span className="ink-muted">未记录费用</span>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="min-h-[36px] px-1 text-[12px] font-medium active:opacity-60"
                style={{ color: 'var(--accent-sky)' }}
              >
                手动补录费用
              </button>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                aria-label="电费金额（元）"
                value={inputVal}
                onChange={(event) => setInputVal(event.target.value)}
                placeholder="输入费用（元）"
                className="min-w-0 flex-1 rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                style={{ background: 'var(--surface-tint)' }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const parsed = parseFloat(inputVal)
                  if (!Number.isFinite(parsed) || parsed < 0) {
                    setMessage('请输入有效金额')
                    return
                  }
                  saveManualCost(parsed)
                }}
                className="btn-primary min-h-[36px] rounded-full px-4 py-2 text-[12px] font-medium active:opacity-80"
              >
                保存
              </button>
              {breakdown.source === 'manual' ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveManualCost(null)}
                  className="min-h-[36px] px-2 py-2 text-[12px] ink-muted"
                >
                  清除
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-[36px] px-2 py-2 text-[12px] ink-muted"
                >
                  取消
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {message ? <p className="mt-2 text-[12px] ink-muted">{message}</p> : null}
    </section>
  )
}
