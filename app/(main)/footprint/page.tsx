'use client'

import { useState } from 'react'
import DateFilters from '@/components/DateFilters'
import FootprintMap from '@/components/FootprintMap'
import { useSelectedCar } from '@/components/use-selected-car'

const PRESETS = [
  { id: '7d', label: '近7天' },
  { id: '30d', label: '近30天' },
  { id: 'year', label: '今年' },
  { id: 'all', label: '全部' },
  { id: 'custom', label: '自定义' },
]

export default function FootprintPage() {
  const { carId } = useSelectedCar()
  const [preset, setPreset] = useState('7d')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  return (
    <div className="pt-6">
      <DateFilters
        presets={PRESETS}
        value={preset}
        from={from}
        to={to}
        onChange={(next, nextFrom, nextTo) => {
          setPreset(next)
          setFrom(nextFrom)
          setTo(nextTo)
        }}
      />
      <div className="mt-4">
        <FootprintMap selectedCarId={carId} preset={preset} from={from} to={to} />
      </div>
    </div>
  )
}
