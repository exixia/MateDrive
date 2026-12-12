'use client'

import { useEffect, useState } from 'react'
import {
  useSelectedCarContext,
  type SelectedCar,
} from '@/components/SelectedCarProvider'
import { fetchSharedVehicles } from '@/lib/client-cache'

export type { SelectedCar }

function safeReadSelectedCarId(): number {
  try {
    const parsed = Number(window.localStorage.getItem('selectedCarId'))
    return Number.isInteger(parsed) && parsed > 0 ? parsed : NaN
  } catch {
    return NaN
  }
}

function safeWriteSelectedCarId(id: number): void {
  try {
    window.localStorage.setItem('selectedCarId', String(id))
  } catch {
    // 忽略无痕模式或禁用存储时的异常
  }
}

export function useSelectedCar() {
  const ctx = useSelectedCarContext()
  const [fallbackCars, setFallbackCars] = useState<SelectedCar[]>([])
  const [fallbackCarId, setFallbackCarId] = useState<number | null>(null)
  const [fallbackLoading, setFallbackLoading] = useState(!ctx)

  useEffect(() => {
    if (ctx) return
    let cancelled = false
    const apply = (id: number) => {
      setFallbackCarId(id)
      safeWriteSelectedCarId(id)
    }

    fetchSharedVehicles<SelectedCar>()
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return
        setFallbackCars(data)
        const saved = safeReadSelectedCarId()
        const match = data.find((car) => car.id === saved)
        const next = match?.id ?? data[0]?.id
        if (next != null) apply(next)
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setFallbackLoading(false)
      })

    const onChange = (event: Event) => {
      const id = (event as CustomEvent<number>).detail
      if (typeof id === 'number') setFallbackCarId(id)
    }
    window.addEventListener('vehicleChanged', onChange)
    return () => {
      cancelled = true
      window.removeEventListener('vehicleChanged', onChange)
    }
  }, [ctx])

  if (ctx) {
    return ctx
  }

  const selectCar = (id: number) => {
    setFallbackCarId(id)
    safeWriteSelectedCarId(id)
    window.dispatchEvent(new CustomEvent('vehicleChanged', { detail: id }))
  }

  return {
    cars: fallbackCars,
    carId: fallbackCarId,
    car: fallbackCars.find((item) => item.id === fallbackCarId) || null,
    loading: fallbackLoading,
    selectCar,
    refreshCars: async () => {},
  }
}
