'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import type { SelectedCar } from '@/hooks/use-selected-car'
import { useSelectedCar } from '@/hooks/use-selected-car'
import { carModelLabel, inferCarModel } from '@/lib/car-models'
import { trimTitle } from '@/lib/tesla-image'

export function selectVehicle(id: number) {
  try {
    window.localStorage.setItem('selectedCarId', id.toString())
  } catch {
    // 忽略存储不可用错误
  }
  window.dispatchEvent(new CustomEvent('vehicleChanged', { detail: id }))
}

interface VehicleSelectorProps {
  cars?: SelectedCar[]
  selectedCarId?: number | null
  onSelect?: (id: number) => void
}

export default function VehicleSelector({
  cars: propCars,
  selectedCarId: propSelectedCarId,
  onSelect,
}: VehicleSelectorProps = {}) {
  const { t } = usePreferences()
  const ctx = useSelectedCar()
  const cars = propCars ?? ctx.cars
  const selectedCarId = propSelectedCarId !== undefined ? propSelectedCarId : ctx.carId
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown, { passive: true })
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // 统计重名车辆，若存在同名车则在副标题自动追加 VIN 后 4 位防混淆
  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of cars) {
      const normalized = (item.name || '').trim().toLowerCase()
      if (!normalized) continue
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1)
    }
    const dupes = new Set<string>()
    counts.forEach((count, key) => {
      if (count > 1) dupes.add(key)
    })
    return dupes
  }, [cars])

  // 单车模式零视觉干扰：不渲染切换胶囊或箭头
  if (cars.length <= 1) return null

  const activeCar = cars.find((item) => item.id === selectedCarId) ?? cars[0]
  const activeName =
    activeCar?.name?.trim() || t('common.vehicleFallback', { id: activeCar?.id ?? 1 })

  const handleSelect = (id: number) => {
    setOpen(false)
    if (id === selectedCarId) return
    if (onSelect) {
      onSelect(id)
    } else {
      ctx.selectCar(id)
    }
  }

  return (
    <div ref={containerRef} className="relative min-w-0 max-w-full">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('common.selectVehicle')}
        className="group inline-flex max-w-full items-center gap-2 text-left transition-opacity active:opacity-70"
      >
        <span className="truncate text-[22px] font-semibold leading-snug tracking-[-0.02em] ink-primary">
          {activeName}
        </span>
        <span
          className="inline-flex h-6 shrink-0 items-center justify-center rounded-full px-2 transition-colors"
          style={{
            background: 'var(--surface-tint)',
            color: 'var(--ink-secondary)',
          }}
        >
          <svg
            className={`h-3.5 w-3.5 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label={t('common.selectVehicle')}
          className="absolute left-0 top-[calc(100%+8px)] z-50 w-[min(calc(100vw-3rem),310px)] overflow-hidden rounded-2xl p-1.5"
          style={{
            background: 'var(--dock-bg)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            border: '1px solid var(--dock-border)',
            boxShadow: 'var(--dock-shadow)',
          }}
        >
          <div className="max-h-[60vh] overflow-y-auto">
            {cars.map((item) => {
              const isSelected = item.id === activeCar?.id
              const displayName =
                item.name?.trim() || t('common.vehicleFallback', { id: item.id })
              const modelId = inferCarModel(
                item.model ?? null,
                item.marketing_name ?? null,
                item.trim_badging ?? null,
                item.model_override ?? null,
                item.exterior_color ?? null
              )
              const modelPart = carModelLabel(modelId, t)
              const trimPart = trimTitle(item.marketing_name, item.trim_badging, t)
              const isDuplicateName = duplicateNames.has((item.name || '').trim().toLowerCase())
              const vinPart =
                isDuplicateName && item.vin_last4
                  ? t('common.vinLast4', { vin: item.vin_last4 })
                  : null
              const subtitle = [modelPart, trimPart, vinPart]
                .filter((part): part is string => Boolean(part && part !== '—'))
                .join(' · ')

              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(item.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors active:opacity-70"
                  style={{
                    background: isSelected ? 'var(--surface-tint)' : 'transparent',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-medium leading-snug ink-primary">
                      {displayName}
                    </div>
                    {subtitle ? (
                      <div className="mt-0.5 truncate text-[13px] leading-snug ink-muted">
                        {subtitle}
                      </div>
                    ) : null}
                  </div>
                  {isSelected ? (
                    <svg
                      className="h-4 w-4 shrink-0 ink-primary"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : null}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
