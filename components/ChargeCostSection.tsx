'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { usePreferences } from '@/components/PreferencesProvider'
import { withBasePath } from '@/lib/base-path'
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
  const { t, currency, formatCurrency } = usePreferences()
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
      const response = await fetch(withBasePath(`/api/charges/${chargeId}/cost`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cost }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.error || t('common.saveFailed'))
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
      setMessage(cost == null ? t('cost.cleared') : t('cost.saved'))
      router.refresh()
    } catch {
      setMessage(t('cost.saveFailedRetry'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="mt-6 pt-1 text-[12px] tabular-nums">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold ink-primary">{t('cost.title')}</h2>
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
            {t('common.edit')}
          </button>
        ) : null}
      </div>

      {breakdown.source === 'geofence' ? (
        <div className="space-y-2">
          {breakdown.lines.map((line, idx) => (
            <div key={`${line.label}-${idx}`} className="flex justify-between gap-2">
              <span className="ink-secondary">
                {t('cost.lineDetail', {
                  label: line.label,
                  range: line.range,
                  kwh: line.kwh.toFixed(1),
                  price: `${currency}${formatUnitPrice(line.price)}`,
                })}
              </span>
              <span className="shrink-0 ink-primary">{formatCurrency(line.subtotal)}</span>
            </div>
          ))}
          <div className="flex justify-between pt-2.5 text-[14px] font-semibold ink-primary hairline-t">
            <span>{t('cost.total')}</span>
            <span>{formatCurrency(breakdown.total ?? 0)}</span>
          </div>
        </div>
      ) : breakdown.source === 'teslamate' ? (
        <div className="flex items-center justify-between py-1.5">
          <span className="ink-secondary">{t('cost.total')}</span>
          <span className="text-[14px] font-semibold ink-primary">
            {formatCurrency(breakdown.total)}
          </span>
        </div>
      ) : breakdown.source === 'manual' && !editing ? (
        <div className="flex items-center justify-between py-1.5">
          <span className="ink-secondary">{t('cost.totalManual')}</span>
          <span className="text-[14px] font-semibold ink-primary">
            {formatCurrency(breakdown.total)}
          </span>
        </div>
      ) : (
        <div>
          {!editing ? (
            <div className="flex items-center justify-between py-1">
              <span className="ink-muted">{t('cost.noCost')}</span>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="min-h-[36px] px-1 text-[12px] font-medium active:opacity-60"
                style={{ color: 'var(--accent-sky)' }}
              >
                {t('cost.addManual')}
              </button>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                aria-label={t('cost.inputAria', { currency })}
                value={inputVal}
                onChange={(event) => setInputVal(event.target.value)}
                placeholder={t('cost.inputPlaceholder', { currency })}
                className="min-w-0 flex-1 rounded-lg px-3 py-2 text-[14px] outline-none ink-primary"
                style={{ background: 'var(--surface-tint)' }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const parsed = parseFloat(inputVal)
                  if (!Number.isFinite(parsed) || parsed < 0) {
                    setMessage(t('cost.invalidAmount'))
                    return
                  }
                  saveManualCost(parsed)
                }}
                className="btn-primary min-h-[36px] rounded-full px-4 py-2 text-[12px] font-medium active:opacity-80"
              >
                {t('common.save')}
              </button>
              {breakdown.source === 'manual' ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => saveManualCost(null)}
                  className="min-h-[36px] px-2 py-2 text-[12px] ink-muted"
                >
                  {t('common.clear')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="min-h-[36px] px-2 py-2 text-[12px] ink-muted"
                >
                  {t('common.cancel')}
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
