'use client'

import { useEffect, useState } from 'react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Car } from '@/lib/car-info'

export function selectVehicle(id: number) {
  window.localStorage.setItem('selectedCarId', id.toString())
  window.dispatchEvent(new CustomEvent('vehicleChanged', { detail: id }))
}

export default function VehicleSelector() {
  const [cars, setCars] = useState<Car[]>([])
  const [selectedCarId, setSelectedCarId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const fetchCars = async () => {
      try {
        const response = await fetch('/api/vehicles')
        if (!response.ok) throw new Error('获取车辆列表失败')
        const data: Car[] = await response.json()
        if (cancelled) return
        setCars(data)

        const saved = window.localStorage.getItem('selectedCarId')
        const savedId = saved ? parseInt(saved, 10) : NaN
        const match = data.find((car) => car.id === savedId)
        const nextId = match?.id ?? data[0]?.id
        if (nextId != null) {
          setSelectedCarId(nextId)
          selectVehicle(nextId)
        }
      } catch (err) {
        console.error('获取车辆列表失败:', err)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchCars()
    return () => {
      cancelled = true
    }
  }, [])

  const handleCarChange = (carId: string) => {
    const id = parseInt(carId, 10)
    setSelectedCarId(id)
    selectVehicle(id)
  }

  if (loading || cars.length <= 1) return null

  return (
    <div className="inline-block">
      <Select value={selectedCarId?.toString() || ''} onValueChange={handleCarChange}>
        <SelectTrigger className="h-auto w-auto gap-1 border-0 bg-transparent p-0 text-sm text-neutral-500 shadow-none focus:ring-0">
          <SelectValue placeholder="选择车辆" />
        </SelectTrigger>
        <SelectContent>
          {cars.map((car) => (
            <SelectItem key={car.id} value={car.id.toString()}>
              {car.name || `车辆 ${car.id}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
