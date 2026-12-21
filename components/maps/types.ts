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
  /** 仅用于地图视野聚焦与热力核心渲染（如选定省份时只按本省城市算包围盒，不被跨省飞线拉回全国） */
  focusCities?: CityPinItem[]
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
