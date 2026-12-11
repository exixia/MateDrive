'use client'

import FootprintMap from '@/components/FootprintMap'
import { useGlobalDateRange } from '@/hooks/use-date-range'
import { useSelectedCar } from '@/hooks/use-selected-car'

export default function FootprintPage() {
  const { carId } = useSelectedCar()
  const { preset, from, to } = useGlobalDateRange()

  return <FootprintMap selectedCarId={carId} preset={preset} from={from} to={to} />
}
