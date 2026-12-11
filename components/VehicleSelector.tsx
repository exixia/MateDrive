'use client'

import { useEffect, useState } from 'react'
import { usePreferences } from '@/components/PreferencesProvider'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { fetchSharedVehicles } from '@/lib/client-cache'
import type { SelectedCar } from '@/hooks/use-selected-car'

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
  const controlled = propCars !== undefined
  const [internalCars, setInternalCars] = useState<SelectedCar[]>([])
  const [internalSelectedCarId, setInternalSelectedCarId] = useState<number | null>(null)
  const [loading, setLoading] = useState(!controlled)

  useEffect(() => {
    if (controlled) return
    let cancelled = false

    const fetchCars = async () => {
      try {
        const data = await fetchSharedVehicles<SelectedCar>()
        if (cancelled) return
        setInternalCars(data)

        let saved: string | null = null
        try {
          saved = window.localStorage.getItem('selectedCarId')
        } catch {
          saved = null
        }
        const savedId = saved ? parseInt(saved, 10) : NaN
        const match = data.find((car) => car.id === savedId)
        const nextId = match?.id ?? data[0]?.id
        if (nextId != null) {
          setInternalSelectedCarId(nextId)
        }
      } catch (err) {
        console.error('获取车辆列表失败:', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchCars()
    const onChange = (event: Event) => {
      const id = (event as CustomEvent<number>).detail
      if (typeof id === 'number') setInternalSelectedCarId(id)
    }
    window.addEventListener('vehicleChanged', onChange)
    return () => {
      cancelled = true
      window.removeEventListener('vehicleChanged', onChange)
    }
  }, [controlled])

  const cars = controlled ? propCars : internalCars
  const selectedCarId = controlled ? (propSelectedCarId ?? null) : internalSelectedCarId

  const handleCarChange = (carId: string) => {
    const id = parseInt(carId, 10)
    if (!Number.isFinite(id)) return
    if (onSelect) {
      onSelect(id)
    } else {
      setInternalSelectedCarId(id)
      selectVehicle(id)
    }
  }

  if ((!controlled && loading) || cars.length <= 1) return null

  return (
    <div className="inline-block">
      <Select value={selectedCarId?.toString() || ''} onValueChange={handleCarChange}>
        <SelectTrigger className="h-auto w-auto gap-1 border-0 bg-transparent p-0 text-[22px] font-semibold tracking-[-0.02em] ink-primary shadow-none focus:ring-0">
          <SelectValue placeholder={t('common.selectVehicle')} />
        </SelectTrigger>
        <SelectContent>
          {cars.map((car) => (
            <SelectItem key={car.id} value={car.id.toString()}>
              {car.name || t('common.vehicleFallback', { id: car.id })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
