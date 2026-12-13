import type { Position } from '@/lib/database'

export interface CityPinItem {
  city: string
  province: string
  latitude: number
  longitude: number
  visit_count: number
  total_km: number
  first_visit: string | Date
  last_visit: string | Date
}

export interface CityConnectionItem {
  from: string
  to: string
  trip_count: number
  total_km: number
}

export interface FootprintMapCanvasProps {
  positions: Position[]
  cities: CityPinItem[]
  connections?: CityConnectionItem[]
  viewMode: 'cities' | 'heat'
  selectedCity: string | null
  onSelectCity: (city: string) => void
  loaded?: boolean
  fitKey?: string
}

export interface TripMapProps {
  positions: Position[]
}
