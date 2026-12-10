'use client'

import { useEffect, useState } from 'react'

export interface SelectedCar {
  id: number
  name: string | null
  model: string | null
  marketing_name: string | null
  exterior_color: string | null
  trim_badging: string | null
  wheel_type: string | null
}

export function useSelectedCar() {
  const [cars, setCars] = useState<SelectedCar[]>([])
  const [carId, setCarId] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    const apply = (id: number) => {
      setCarId(id)
      window.localStorage.setItem('selectedCarId', String(id))
    }

    fetch('/api/vehicles')
      .then((response) => response.json())
      .then((data: SelectedCar[]) => {
        if (cancelled || !Array.isArray(data)) return
        setCars(data)
        const saved = Number(window.localStorage.getItem('selectedCarId'))
        const match = data.find((car) => car.id === saved)
        const next = match?.id ?? data[0]?.id
        if (next != null) apply(next)
      })
      .catch(() => undefined)

    const onChange = (event: Event) => {
      const id = (event as CustomEvent<number>).detail
      if (typeof id === 'number') setCarId(id)
    }
    window.addEventListener('vehicleChanged', onChange)
    return () => {
      cancelled = true
      window.removeEventListener('vehicleChanged', onChange)
    }
  }, [])

  const selectCar = (id: number) => {
    setCarId(id)
    window.localStorage.setItem('selectedCarId', String(id))
    window.dispatchEvent(new CustomEvent('vehicleChanged', { detail: id }))
  }

  return { cars, carId, car: cars.find((item) => item.id === carId) || null, selectCar }
}
