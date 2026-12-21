import type { AnalyticsResponse } from '@/app/api/analytics/route'
import type { RecapResponse } from '@/app/api/recap/route'
import type { DemoLocale } from './demo-mode'
import type { PaginatedTrips, Position, Trip, TripDrivingScore, TripSortOrder } from './database'
import type { TimeRange } from './periods'
import type {
  BatteryHealthSummary,
  ChargeRecord,
  ChargeSample,
  ChargesResponse,
  VehicleStatus,
} from './vehicle-data'

export interface DemoCar {
  id: number
  name: string
  model: string
  marketing_name: string
  trim_badging: string
  exterior_color: string
  wheel_type: string
  spoiler_type: string | null
  efficiency: number
  display_priority: number
  vin_last4: string
  model_override: string | null
  settings_id: number | null
  inserted_at: string
  updated_at: string
}

const DEMO_CARS: DemoCar[] = [
  {
    id: 1,
    name: '星钻黑 Y',
    model: 'Y',
    marketing_name: 'Model Y',
    trim_badging: '74D',
    exterior_color: 'DiamondBlack',
    wheel_type: 'Induction20Black',
    spoiler_type: null,
    efficiency: 0.148,
    display_priority: 1,
    vin_last4: '8A92',
    model_override: null,
    settings_id: null,
    inserted_at: '2024-03-15T08:00:00.000Z',
    updated_at: '2026-12-12T06:00:00.000Z',
  },
  {
    id: 2,
    name: '烈焰红 3',
    model: '3',
    marketing_name: 'Model 3 Highland',
    trim_badging: 'P',
    exterior_color: 'UltraRed',
    wheel_type: 'Photon18',
    spoiler_type: 'CarbonFiber',
    efficiency: 0.136,
    display_priority: 2,
    vin_last4: '3F17',
    model_override: 'model-3-highland',
    settings_id: null,
    inserted_at: '2025-01-20T08:00:00.000Z',
    updated_at: '2026-12-12T06:00:00.000Z',
  },
]

export function getDemoCars(locale: DemoLocale = 'zh'): DemoCar[] {
  if (locale === 'en') {
    return DEMO_CARS.map((c) => ({
      ...c,
      name: c.id === 1 ? 'Midnight Y' : 'Ultra Red 3',
    }))
  }
  return DEMO_CARS
}

export function resolveDemoCarId(rawCarId: string | number | null | undefined): number {
  const n = typeof rawCarId === 'number' ? rawCarId : Number(rawCarId)
  if (DEMO_CARS.some((c) => c.id === n)) return n
  return DEMO_CARS[0].id
}

function daysAgo(days: number, hour = 9, minute = 0): Date {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - days)
  d.setUTCHours(Math.max(0, hour - 8), minute, 0, 0)
  return d
}

function inRange(date: Date, range?: TimeRange): boolean {
  if (!range) return true
  if (range.start && date.getTime() < range.start.getTime()) return false
  if (range.end && date.getTime() >= range.end.getTime()) return false
  return true
}

export function getDemoVehicleStatus(carId: number, locale: DemoLocale = 'zh'): VehicleStatus {
  const id = resolveDemoCarId(carId)
  const now = new Date()
  if (id === 2) {
    return {
      date: new Date(now.getTime() - 2 * 60_000).toISOString(),
      batteryLevel: 64,
      rangeKm: 338,
      outsideTemp: 17.2,
      insideTemp: 22.5,
      isClimateOn: false,
      state: 'charging',
      place: locale === 'en' ? 'Pier 70 Garage' : '滨海创意园',
      odometerKm: 12940,
      softwareVersion: '2026.14.3',
      chargerPowerKw: 11,
      parkedSince: null,
      parkedMinutes: null,
      parkedDrainPct: null,
      parkedDrainKwh: null,
      batteryHealthPct: 98.2,
      tires: { fl: 2.8, fr: 2.8, rl: 2.8, rr: 2.8 },
    }
  }
  return {
    date: new Date(now.getTime() - 3 * 60_000).toISOString(),
    batteryLevel: 80,
    rangeKm: 412,
    outsideTemp: 16.5,
    insideTemp: 21.0,
    isClimateOn: false,
    state: 'online',
    place: locale === 'en' ? 'Home · Palo Alto' : '星河湾地库',
    odometerKm: 28460,
    softwareVersion: '2026.14.3',
    chargerPowerKw: null,
    parkedSince: new Date(now.getTime() - 195 * 60_000).toISOString(),
    parkedMinutes: 195,
    parkedDrainPct: 0,
    parkedDrainKwh: 0,
    batteryHealthPct: 96.4,
    tires: { fl: 2.9, fr: 2.9, rl: 2.8, rr: 2.9 },
  }
}

interface DemoTripSeed {
  id: number
  carId: number
  daysBack: number
  startHour: number
  durationMin: number
  distanceKm: number
  startAddress: string
  endAddress: string
  startCity: string
  endCity: string
  startBattery: number
  endBattery: number
  outsideTempAvg: number
  speedMax: number
  powerMax: number
  powerMin: number
  ascent: number
  descent: number
  waypoints: Array<[number, number, number]> // [lat, lng, elevation]
}

const DEMO_TRIP_SEEDS: DemoTripSeed[] = [
  {
    id: 9001,
    carId: 1,
    daysBack: 1,
    startHour: 8,
    durationMin: 68,
    distanceKm: 64.8,
    startAddress: '星河湾地库',
    endAddress: '莫干山裸心谷',
    startCity: '杭州市',
    endCity: '湖州市',
    startBattery: 88,
    endBattery: 71,
    outsideTempAvg: 15.2,
    speedMax: 112,
    powerMax: 168,
    powerMin: -58,
    ascent: 472,
    descent: 64,
    waypoints: [
      [30.2741, 120.1551, 18],
      [30.3385, 120.1184, 34],
      [30.4218, 120.0562, 68],
      [30.5112, 119.9685, 145],
      [30.5786, 119.8924, 312],
      [30.6148, 119.8492, 485],
    ],
  },
  {
    id: 9002,
    carId: 1,
    daysBack: 3,
    startHour: 18,
    durationMin: 34,
    distanceKm: 21.4,
    startAddress: '未来科技城 EFC',
    endAddress: '星河湾地库',
    startCity: '杭州市',
    endCity: '杭州市',
    startBattery: 79,
    endBattery: 74,
    outsideTempAvg: 18.4,
    speedMax: 78,
    powerMax: 114,
    powerMin: -42,
    ascent: 28,
    descent: 24,
    waypoints: [
      [30.2812, 120.0085, 22],
      [30.2896, 120.0542, 26],
      [30.2845, 120.0981, 21],
      [30.2782, 120.1326, 20],
      [30.2741, 120.1551, 18],
    ],
  },
  {
    id: 9003,
    carId: 1,
    daysBack: 11,
    startHour: 9,
    durationMin: 126,
    distanceKm: 158.6,
    startAddress: '星河湾地库',
    endAddress: '金鸡湖音乐喷泉',
    startCity: '杭州市',
    endCity: '苏州市',
    startBattery: 92,
    endBattery: 52,
    outsideTempAvg: 12.6,
    speedMax: 121,
    powerMax: 182,
    powerMin: -54,
    ascent: 112,
    descent: 118,
    waypoints: [
      [30.2741, 120.1551, 18],
      [30.4820, 120.3412, 26],
      [30.7615, 120.5180, 15],
      [31.0245, 120.6184, 14],
      [31.3182, 120.6924, 12],
    ],
  },
  {
    id: 9004,
    carId: 1,
    daysBack: 26,
    startHour: 10,
    durationMin: 118,
    distanceKm: 146.2,
    startAddress: '星河湾地库',
    endAddress: '东钱湖环湖驿站',
    startCity: '杭州市',
    endCity: '宁波市',
    startBattery: 90,
    endBattery: 55,
    outsideTempAvg: 21.5,
    speedMax: 118,
    powerMax: 175,
    powerMin: -49,
    ascent: 165,
    descent: 150,
    waypoints: [
      [30.2741, 120.1551, 18],
      [30.1650, 120.4820, 25],
      [30.0320, 120.8950, 42],
      [29.9210, 121.3140, 31],
      [29.7845, 121.6512, 28],
    ],
  },
  {
    id: 9005,
    carId: 1,
    daysBack: 54,
    startHour: 7,
    durationMin: 42,
    distanceKm: 32.5,
    startAddress: '星河湾地库',
    endAddress: '萧山国际机场 T4',
    startCity: '杭州市',
    endCity: '杭州市',
    startBattery: 85,
    endBattery: 78,
    outsideTempAvg: 6.4,
    speedMax: 104,
    powerMax: 142,
    powerMin: -45,
    ascent: 36,
    descent: 38,
    waypoints: [
      [30.2741, 120.1551, 18],
      [30.2512, 120.2385, 16],
      [30.2368, 120.3420, 15],
      [30.2295, 120.4344, 14],
    ],
  },
  {
    id: 9006,
    carId: 1,
    daysBack: 110,
    startHour: 14,
    durationMin: 82,
    distanceKm: 96.4,
    startAddress: '星河湾地库',
    endAddress: '乌镇西栅景区',
    startCity: '杭州市',
    endCity: '嘉兴市',
    startBattery: 84,
    endBattery: 62,
    outsideTempAvg: 29.8,
    speedMax: 116,
    powerMax: 165,
    powerMin: -47,
    ascent: 58,
    descent: 62,
    waypoints: [
      [30.2741, 120.1551, 18],
      [30.4120, 120.2890, 20],
      [30.5840, 120.4020, 15],
      [30.7465, 120.4872, 11],
    ],
  },
  {
    id: 9101,
    carId: 2,
    daysBack: 2,
    startHour: 9,
    durationMin: 74,
    distanceKm: 88.4,
    startAddress: '滨海创意园',
    endAddress: '阳澄湖半岛',
    startCity: '上海市',
    endCity: '苏州市',
    startBattery: 86,
    endBattery: 67,
    outsideTempAvg: 17.8,
    speedMax: 119,
    powerMax: 215,
    powerMin: -62,
    ascent: 44,
    descent: 42,
    waypoints: [
      [31.2304, 121.4737, 12],
      [31.2810, 121.2420, 15],
      [31.3340, 120.9850, 14],
      [31.4125, 120.7680, 11],
    ],
  },
  {
    id: 9102,
    carId: 2,
    daysBack: 8,
    startHour: 17,
    durationMin: 28,
    distanceKm: 18.6,
    startAddress: '陆家嘴国金中心',
    endAddress: '滨海创意园',
    startCity: '上海市',
    endCity: '上海市',
    startBattery: 74,
    endBattery: 70,
    outsideTempAvg: 19.2,
    speedMax: 72,
    powerMax: 132,
    powerMin: -48,
    ascent: 18,
    descent: 16,
    waypoints: [
      [31.2362, 121.5015, 10],
      [31.2240, 121.4910, 11],
      [31.2190, 121.4795, 12],
      [31.2304, 121.4737, 12],
    ],
  },
]

const EN_TRIP_OVERRIDES: Record<
  number,
  {
    startAddress: string
    endAddress: string
    startCity: string
    endCity: string
    waypoints: Array<[number, number, number]>
  }
> = {
  9001: {
    startAddress: 'Home · Palo Alto',
    endAddress: 'Napa Valley Vineyard',
    startCity: 'Palo Alto',
    endCity: 'Napa',
    waypoints: [
      [37.4419, -122.1430, 18],
      [37.6547, -122.1820, 42],
      [37.8272, -122.2913, 86],
      [38.0180, -122.2640, 195],
      [38.1740, -122.2750, 340],
      [38.2975, -122.2869, 485],
    ],
  },
  9002: {
    startAddress: 'Cupertino Park',
    endAddress: 'Home · Palo Alto',
    startCity: 'Cupertino',
    endCity: 'Palo Alto',
    waypoints: [
      [37.3346, -122.0090, 22],
      [37.3688, -122.0363, 26],
      [37.3947, -122.0789, 21],
      [37.4210, -122.1120, 20],
      [37.4419, -122.1430, 18],
    ],
  },
  9003: {
    startAddress: 'Home · Palo Alto',
    endAddress: 'Monterey Bay Aquarium',
    startCity: 'Palo Alto',
    endCity: 'Monterey',
    waypoints: [
      [37.4419, -122.1430, 18],
      [37.2431, -121.8600, 38],
      [37.0058, -121.5683, 52],
      [36.7980, -121.7420, 24],
      [36.6183, -121.9018, 12],
    ],
  },
  9004: {
    startAddress: 'Home · Palo Alto',
    endAddress: 'Santa Cruz Wharf',
    startCity: 'Palo Alto',
    endCity: 'Santa Cruz',
    waypoints: [
      [37.4419, -122.1430, 18],
      [37.3180, -122.0450, 65],
      [37.1850, -122.0210, 182],
      [37.0580, -122.0190, 88],
      [36.9580, -122.0175, 28],
    ],
  },
  9005: {
    startAddress: 'Home · Palo Alto',
    endAddress: 'SFO Terminal 2',
    startCity: 'Palo Alto',
    endCity: 'San Francisco',
    waypoints: [
      [37.4419, -122.1430, 18],
      [37.5020, -122.2380, 16],
      [37.5630, -122.3255, 15],
      [37.6213, -122.3790, 14],
    ],
  },
  9006: {
    startAddress: 'Home · Palo Alto',
    endAddress: 'Carmel-by-the-Sea',
    startCity: 'Palo Alto',
    endCity: 'Carmel',
    waypoints: [
      [37.4419, -122.1430, 18],
      [37.1250, -121.7800, 44],
      [36.8240, -121.8120, 32],
      [36.5552, -121.9233, 11],
    ],
  },
  9101: {
    startAddress: 'Pier 70 Garage',
    endAddress: 'Sausalito Waterfront',
    startCity: 'San Francisco',
    endCity: 'Sausalito',
    waypoints: [
      [37.7595, -122.3834, 12],
      [37.7980, -122.4260, 28],
      [37.8199, -122.4783, 68],
      [37.8591, -122.4853, 11],
    ],
  },
  9102: {
    startAddress: 'Ferry Building',
    endAddress: 'Pier 70 Garage',
    startCity: 'San Francisco',
    endCity: 'San Francisco',
    waypoints: [
      [37.7955, -122.3937, 10],
      [37.7820, -122.3910, 11],
      [37.7710, -122.3870, 12],
      [37.7595, -122.3834, 12],
    ],
  },
}

function localizeTripSeed(seed: DemoTripSeed, locale: DemoLocale): DemoTripSeed {
  if (locale !== 'en') return seed
  const ov = EN_TRIP_OVERRIDES[seed.id]
  return ov ? { ...seed, ...ov } : seed
}

function buildTripFromSeed(seed: DemoTripSeed): Trip {
  const car = DEMO_CARS.find((c) => c.id === seed.carId) ?? DEMO_CARS[0]
  const startDate = daysAgo(seed.daysBack, seed.startHour, 15)
  const endDate = new Date(startDate.getTime() + seed.durationMin * 60_000)
  const usedRangeKm = Number((seed.distanceKm * 1.04).toFixed(1))
  const startRange = Number((seed.startBattery * 5.15).toFixed(1))
  const endRange = Number((startRange - usedRangeKm).toFixed(1))
  const firstWp = seed.waypoints[0]
  const lastWp = seed.waypoints[seed.waypoints.length - 1]
  return {
    id: seed.id,
    start_date: startDate,
    end_date: endDate,
    start_address_id: seed.id * 10 + 1,
    end_address_id: seed.id * 10 + 2,
    start_geofence_id: seed.carId === 1 ? 1 : 2,
    end_geofence_id: null,
    start_km: 28000,
    end_km: 28000 + seed.distanceKm,
    start_address: seed.startAddress,
    end_address: seed.endAddress,
    start_city: seed.startCity,
    end_city: seed.endCity,
    distance: seed.distanceKm,
    duration_min: seed.durationMin,
    outside_temp_avg: seed.outsideTempAvg,
    inside_temp_avg: 22.0,
    speed_max: seed.speedMax,
    power_max: seed.powerMax,
    power_min: seed.powerMin,
    start_ideal_range_km: startRange,
    end_ideal_range_km: endRange,
    start_rated_range_km: startRange,
    end_rated_range_km: endRange,
    car_id: seed.carId,
    start_latitude: firstWp[0],
    start_longitude: firstWp[1],
    end_latitude: lastWp[0],
    end_longitude: lastWp[1],
    start_battery_level: seed.startBattery,
    end_battery_level: seed.endBattery,
    ascent: seed.ascent,
    descent: seed.descent,
    car_efficiency: car.efficiency,
    energy_kwh: Number(Math.max(0, (startRange - endRange) * car.efficiency).toFixed(2)),
    overall_score: seed.carId === 1 ? 91 : 88,
  }
}

export function getDemoTripById(id: number, locale: DemoLocale = 'zh'): Trip | null {
  const seed = DEMO_TRIP_SEEDS.find((s) => s.id === id)
  return seed ? buildTripFromSeed(localizeTripSeed(seed, locale)) : null
}

export function getDemoTripPositions(tripId: number, locale: DemoLocale = 'zh'): Position[] {
  const rawSeed = DEMO_TRIP_SEEDS.find((s) => s.id === tripId)
  if (!rawSeed) return []
  const seed = localizeTripSeed(rawSeed, locale)
  const startDate = daysAgo(seed.daysBack, seed.startHour, 15)
  const totalMs = seed.durationMin * 60_000
  const pointCount = 60
  const positions: Position[] = []

  for (let i = 0; i < pointCount; i += 1) {
    const t = i / (pointCount - 1)
    const wpPos = t * (seed.waypoints.length - 1)
    const idx = Math.min(seed.waypoints.length - 2, Math.floor(wpPos))
    const frac = wpPos - idx
    const a = seed.waypoints[idx]
    const b = seed.waypoints[idx + 1]
    // 轻微正弦弯道扰动，让轨迹更贴近真实道路折线
    const curveOffset = Math.sin(t * Math.PI * 5) * 0.0025 * Math.sin(t * Math.PI)
    const lat = a[0] + (b[0] - a[0]) * frac + curveOffset
    const lng = a[1] + (b[1] - a[1]) * frac - curveOffset * 0.6
    const elev = Math.round(
      a[2] + (b[2] - a[2]) * frac + Math.sin(t * Math.PI * 6) * (seed.ascent > 100 ? 12 : 3)
    )

    // 真实感速度曲线：起步加速 -> 巡航波动 -> 减速进城停车
    const cruiseEnvelope = Math.sin(t * Math.PI)
    const wave = 0.72 + 0.28 * Math.sin(t * Math.PI * 7)
    const speed =
      i === 0 || i === pointCount - 1
        ? 0
        : Math.max(8, Math.round(seed.speedMax * Math.pow(cruiseEnvelope, 0.55) * wave))
    const power =
      i === 0 || i === pointCount - 1
        ? 0
        : Math.round(Math.sin(t * Math.PI * 9) * 34 + (speed > 80 ? 22 : 12))
    const soc = Math.round(
      seed.startBattery + (seed.endBattery - seed.startBattery) * t
    )

    positions.push({
      id: tripId * 1000 + i,
      date: new Date(startDate.getTime() + t * totalMs),
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      speed,
      power,
      odometer: Number((28000 + seed.distanceKm * t).toFixed(2)),
      ideal_battery_range_km: Number((soc * 5.15).toFixed(1)),
      battery_level: soc,
      outside_temp: seed.outsideTempAvg,
      inside_temp: 22.0,
      elevation: elev,
      drive_id: tripId,
    })
  }
  return positions
}

export function getDemoTripsPaginated(
  page: number,
  limit: number,
  carId: number,
  range?: TimeRange,
  city?: string,
  sort: TripSortOrder = 'newest',
  locale: DemoLocale = 'zh'
): PaginatedTrips {
  const id = resolveDemoCarId(carId)
  let trips = DEMO_TRIP_SEEDS.filter((s) => s.carId === id)
    .map((s) => buildTripFromSeed(localizeTripSeed(s, locale)))
    .filter((t) => inRange(new Date(t.start_date), range))

  if (city) {
    trips = trips.filter((t) => t.start_city === city || t.end_city === city)
  }

  if (sort === 'longest') {
    trips.sort((a, b) => (b.distance ?? 0) - (a.distance ?? 0))
  } else if (sort === 'oldest') {
    trips.sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())
  } else {
    trips.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
  }

  const start = (page - 1) * limit
  const slice = trips.slice(start, start + limit)
  return {
    trips: slice,
    total: trips.length,
    hasMore: start + slice.length < trips.length,
  }
}

export function getDemoTripScore(tripId: number): TripDrivingScore {
  const seed = DEMO_TRIP_SEEDS.find((s) => s.id === tripId) ?? DEMO_TRIP_SEEDS[0]
  const now = new Date()
  return {
    id: tripId,
    trip_id: tripId,
    overall_score: seed.carId === 1 ? 91 : 88,
    acceleration_score: 92,
    braking_score: 89,
    smoothness_score: 90,
    efficiency_score: 93,
    hard_accelerations: 1,
    hard_brakings: 0,
    rapid_speed_changes: 2,
    avg_speed_variation: 4.2,
    power_efficiency: 93,
    data_points: 60,
    created_at: now,
    updated_at: now,
  }
}

export function getDemoFootprint(
  carId: number,
  range: TimeRange,
  type: string,
  locale: DemoLocale = 'zh'
) {
  const id = resolveDemoCarId(carId)
  const seeds = DEMO_TRIP_SEEDS.filter((s) => s.carId === id)
    .map((s) => localizeTripSeed(s, locale))
    .filter((s) => inRange(daysAgo(s.daysBack, s.startHour, 15), range))

  const cityMap = new Map<
    string,
    {
      city: string
      province: string
      latSum: number
      lngSum: number
      count: number
      totalKm: number
      first: Date
      last: Date
    }
  >()

  const allPositions: Position[] = []
  const connMap = new Map<
    string,
    {
      cityA: string
      cityB: string
      abCount: number
      baCount: number
      firstAb: Date | null
      firstBa: Date | null
      trip_count: number
      total_km: number
    }
  >()

  for (const s of seeds) {
    const startDate = daysAgo(s.daysBack, s.startHour, 15)
    const wp0 = s.waypoints[0]
    const wpEnd = s.waypoints[s.waypoints.length - 1]
    const pairs: Array<[string, number, number]> = [
      [s.startCity, wp0[0], wp0[1]],
      [s.endCity, wpEnd[0], wpEnd[1]],
    ]
    for (const [cityName, lat, lng] of pairs) {
      const demoProvince =
        locale === 'en'
          ? 'California'
          : cityName === '苏州市'
            ? '江苏省'
            : cityName === '上海市'
              ? '上海市'
              : '浙江省'
      const prev = cityMap.get(cityName)
      if (!prev) {
        cityMap.set(cityName, {
          city: cityName,
          province: demoProvince,
          latSum: lat,
          lngSum: lng,
          count: 1,
          totalKm: s.distanceKm,
          first: startDate,
          last: startDate,
        })
      } else {
        prev.latSum += lat
        prev.lngSum += lng
        prev.count += 1
        prev.totalKm += s.distanceKm
        if (startDate < prev.first) prev.first = startDate
        if (startDate > prev.last) prev.last = startDate
      }
    }
    if (s.startCity && s.endCity && s.startCity !== s.endCity) {
      const isForward = s.startCity < s.endCity
      const [cityA, cityB] = isForward ? [s.startCity, s.endCity] : [s.endCity, s.startCity]
      const key = `${cityA}|${cityB}`
      const prevConn = connMap.get(key)
      if (!prevConn) {
        connMap.set(key, {
          cityA,
          cityB,
          abCount: isForward ? 1 : 0,
          baCount: isForward ? 0 : 1,
          firstAb: isForward ? startDate : null,
          firstBa: isForward ? null : startDate,
          trip_count: 1,
          total_km: Number(s.distanceKm.toFixed(1)),
        })
      } else {
        if (isForward) {
          prevConn.abCount += 1
          if (!prevConn.firstAb || startDate < prevConn.firstAb) prevConn.firstAb = startDate
        } else {
          prevConn.baCount += 1
          if (!prevConn.firstBa || startDate < prevConn.firstBa) prevConn.firstBa = startDate
        }
        prevConn.trip_count += 1
        prevConn.total_km = Number((prevConn.total_km + s.distanceKm).toFixed(1))
      }
    }
    allPositions.push(...getDemoTripPositions(s.id, locale))
  }

  const cities = Array.from(cityMap.values())
    .map((c) => ({
      city: c.city,
      province: c.province,
      latitude: Number((c.latSum / c.count).toFixed(5)),
      longitude: Number((c.lngSum / c.count).toFixed(5)),
      visit_count: c.count,
      total_km: Number(c.totalKm.toFixed(1)),
      first_visit: c.first,
      last_visit: c.last,
    }))
    .sort((a, b) => b.visit_count - a.visit_count)

  const connections = Array.from(connMap.values())
    .map((c) => {
      const preferAB =
        c.abCount > c.baCount ||
        (c.abCount === c.baCount &&
          (c.firstAb?.getTime() ?? Infinity) <= (c.firstBa?.getTime() ?? Infinity))
      return {
        from: preferAB ? c.cityA : c.cityB,
        to: preferAB ? c.cityB : c.cityA,
        trip_count: c.trip_count,
        total_km: c.total_km,
      }
    })
    .sort((a, b) => b.trip_count - a.trip_count || b.total_km - a.total_km)

  if (type === 'cities') return cities

  return {
    cities,
    connections,
    positions: allPositions,
    totalCount: allPositions.length,
    hasNextPage: false,
    summary: {
      cityCount: cities.length,
      tripCount: seeds.length,
      totalDistanceKm: Number(seeds.reduce((sum, s) => sum + s.distanceKm, 0).toFixed(1)),
    },
  }
}

interface DemoChargeSeed {
  id: number
  carId: number
  daysBack: number
  startHour: number
  durationMin: number
  startBattery: number
  endBattery: number
  energyKwh: number
  cost: number | null
  costSource: ChargeRecord['costSource']
  powerKw: number
  chargeType: 'AC' | 'DC'
  geofenceId: number | null
  place: string
  address: string | null
  outsideTemp: number
}

const DEMO_CHARGE_SEEDS: DemoChargeSeed[] = [
  {
    id: 8001,
    carId: 1,
    daysBack: 2,
    startHour: 22,
    durationMin: 218,
    startBattery: 32,
    endBattery: 80,
    energyKwh: 36.4,
    cost: 12.01,
    costSource: 'geofence',
    powerKw: 11,
    chargeType: 'AC',
    geofenceId: 1,
    place: '星河湾地库',
    address: '杭州市西湖区星河湾地下车库',
    outsideTemp: 14.5,
  },
  {
    id: 8002,
    carId: 1,
    daysBack: 6,
    startHour: 14,
    durationMin: 31,
    startBattery: 22,
    endBattery: 82,
    energyKwh: 44.8,
    cost: null,
    costSource: null,
    powerKw: 148,
    chargeType: 'DC',
    geofenceId: null,
    place: '高速服务区超充站',
    address: '沪杭高速嘉兴服务区',
    outsideTemp: 16.0,
  },
  {
    id: 8003,
    carId: 1,
    daysBack: 12,
    startHour: 23,
    durationMin: 264,
    startBattery: 24,
    endBattery: 85,
    energyKwh: 46.2,
    cost: 15.25,
    costSource: 'geofence',
    powerKw: 11,
    chargeType: 'AC',
    geofenceId: 1,
    place: '星河湾地库',
    address: '杭州市西湖区星河湾地下车库',
    outsideTemp: 11.8,
  },
  {
    id: 8004,
    carId: 1,
    daysBack: 24,
    startHour: 15,
    durationMin: 26,
    startBattery: 31,
    endBattery: 80,
    energyKwh: 37.1,
    cost: null,
    costSource: null,
    powerKw: 132,
    chargeType: 'DC',
    geofenceId: null,
    place: '苏州中心第三方快充',
    address: '苏州市工业园区苏州中心',
    outsideTemp: 19.2,
  },
  {
    id: 8005,
    carId: 1,
    daysBack: 42,
    startHour: 22,
    durationMin: 240,
    startBattery: 28,
    endBattery: 82,
    energyKwh: 41.0,
    cost: 13.53,
    costSource: 'geofence',
    powerKw: 11,
    chargeType: 'AC',
    geofenceId: 1,
    place: '星河湾地库',
    address: '杭州市西湖区星河湾地下车库',
    outsideTemp: 9.5,
  },
  {
    id: 8006,
    carId: 1,
    daysBack: 78,
    startHour: 23,
    durationMin: 290,
    startBattery: 18,
    endBattery: 88,
    energyKwh: 52.6,
    cost: 17.36,
    costSource: 'geofence',
    powerKw: 11,
    chargeType: 'AC',
    geofenceId: 1,
    place: '星河湾地库',
    address: '杭州市西湖区星河湾地下车库',
    outsideTemp: 24.0,
  },
  {
    id: 8007,
    carId: 1,
    daysBack: 115,
    startHour: 13,
    durationMin: 29,
    startBattery: 25,
    endBattery: 79,
    energyKwh: 40.5,
    cost: null,
    costSource: null,
    powerKw: 156,
    chargeType: 'DC',
    geofenceId: null,
    place: '宁波东钱湖超充站',
    address: '宁波市鄞州区东钱湖',
    outsideTemp: 28.4,
  },
  {
    id: 8101,
    carId: 2,
    daysBack: 1,
    startHour: 22,
    durationMin: 195,
    startBattery: 36,
    endBattery: 82,
    energyKwh: 32.8,
    cost: 10.82,
    costSource: 'geofence',
    powerKw: 11,
    chargeType: 'AC',
    geofenceId: 2,
    place: '滨海创意园',
    address: '上海市浦东新区滨海创意园',
    outsideTemp: 16.8,
  },
  {
    id: 8102,
    carId: 2,
    daysBack: 9,
    startHour: 16,
    durationMin: 24,
    startBattery: 28,
    endBattery: 78,
    energyKwh: 35.4,
    cost: null,
    costSource: null,
    powerKw: 162,
    chargeType: 'DC',
    geofenceId: null,
    place: '阳澄湖服务区快充',
    address: '京沪高速阳澄湖服务区',
    outsideTemp: 18.1,
  },
]

const EN_CHARGE_OVERRIDES: Record<number, { place: string; address: string }> = {
  8001: { place: 'Home · Palo Alto', address: '742 University Ave, Palo Alto, CA' },
  8002: { place: 'Gilroy Supercharger', address: '681 Leavesley Rd, Gilroy, CA' },
  8003: { place: 'Home · Palo Alto', address: '742 University Ave, Palo Alto, CA' },
  8004: { place: 'Monterey Supercharger', address: '1410 Del Monte Center, Monterey, CA' },
  8005: { place: 'Home · Palo Alto', address: '742 University Ave, Palo Alto, CA' },
  8006: { place: 'Home · Palo Alto', address: '742 University Ave, Palo Alto, CA' },
  8007: { place: 'Santa Cruz Supercharger', address: '1547 Pacific Ave, Santa Cruz, CA' },
  8101: { place: 'Pier 70 Garage', address: '420 22nd St, San Francisco, CA' },
  8102: { place: 'Marin Supercharger', address: '1000 Northgate Dr, San Rafael, CA' },
}

const DEMO_CHARGE_COORDS_ZH: Record<number, [number, number]> = {
  8001: [30.2084, 120.212],
  8002: [30.7642, 120.7555],
  8003: [30.2084, 120.212],
  8004: [31.3168, 120.6806],
  8005: [30.2084, 120.212],
  8006: [30.2084, 120.212],
  8007: [29.7921, 121.6534],
  8101: [31.2304, 121.4737],
  8102: [31.3041, 121.5011],
}

const DEMO_CHARGE_COORDS_EN: Record<number, [number, number]> = {
  8001: [37.4419, -122.143],
  8002: [37.2358, -121.9624],
  8003: [37.4419, -122.143],
  8004: [36.5975, -121.8947],
  8005: [37.4419, -122.143],
  8006: [37.4419, -122.143],
  8007: [36.9741, -122.0308],
  8101: [37.7586, -122.3837],
  8102: [38.0066, -122.5446],
}

function buildChargeRecord(seed: DemoChargeSeed, locale: DemoLocale = 'zh'): ChargeRecord {
  const ov = locale === 'en' ? EN_CHARGE_OVERRIDES[seed.id] : undefined
  const coords = (locale === 'en' ? DEMO_CHARGE_COORDS_EN : DEMO_CHARGE_COORDS_ZH)[seed.id]
  const place = ov?.place ?? seed.place
  const address = ov?.address ?? seed.address
  const startDate = daysAgo(seed.daysBack, seed.startHour, 10)
  const endDate = new Date(startDate.getTime() + seed.durationMin * 60_000)
  return {
    id: seed.id,
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    durationMin: seed.durationMin,
    startBattery: seed.startBattery,
    endBattery: seed.endBattery,
    energyKwh: seed.energyKwh,
    energyUsedKwh: Number((seed.energyKwh * 1.07).toFixed(1)),
    cost: seed.cost,
    costSource: seed.costSource,
    powerKw: seed.powerKw,
    chargeType: seed.chargeType,
    geofenceId: seed.geofenceId,
    place,
    address,
    latitude: coords ? coords[0] : null,
    longitude: coords ? coords[1] : null,
    outsideTemp: seed.outsideTemp,
    startRangeKm: Number((seed.startBattery * 5.15).toFixed(1)),
    endRangeKm: Number((seed.endBattery * 5.15).toFixed(1)),
    costBreakdown:
      seed.cost != null && seed.costSource === 'geofence'
        ? {
            hasCost: true,
            source: 'geofence',
            total: seed.cost,
            lines: [
              {
                label: locale === 'en' ? 'Off-Peak' : '谷时电价',
                range: '22:00-08:00',
                kwh: seed.energyKwh,
                price: 0.33,
                subtotal: seed.cost,
              },
            ],
          }
        : { hasCost: false, source: null, total: null, lines: [] },
  }
}

export function getDemoCharges(
  carId: number,
  range: TimeRange,
  locale: DemoLocale = 'zh'
): ChargesResponse {
  const id = resolveDemoCarId(carId)
  const records = DEMO_CHARGE_SEEDS.filter((s) => s.carId === id)
    .map((s) => buildChargeRecord(s, locale))
    .filter((r) => inRange(new Date(r.startDate), range))
    .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())

  let totalDurationMin = 0
  let acKwh = 0
  let dcKwh = 0
  let pricedCost = 0
  let pricedEnergyKwh = 0
  let pricedCount = 0
  let unpricedCount = 0
  let unpricedEnergyKwh = 0

  const spanDays =
    range.start && range.end
      ? (range.end.getTime() - range.start.getTime()) / (24 * 60 * 60 * 1000)
      : Infinity
  const chartGranularity: 'day' | 'month' = spanDays <= 35 ? 'day' : 'month'

  const bucketMap = new Map<
    string,
    { key: string; label: string; acKwh: number; dcKwh: number; count: number }
  >()

  for (const r of records) {
    const kwh = r.energyKwh ?? 0
    totalDurationMin += r.durationMin ?? 0
    if (r.chargeType === 'DC') dcKwh += kwh
    else acKwh += kwh

    if (r.cost != null && r.costSource != null) {
      pricedCount += 1
      pricedCost += r.cost
      pricedEnergyKwh += kwh
    } else {
      unpricedCount += 1
      unpricedEnergyKwh += kwh
    }

    const d = new Date(r.startDate)
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, '0')
    const day = String(d.getUTCDate()).padStart(2, '0')
    const key = chartGranularity === 'day' ? `${y}-${m}-${day}` : `${y}-${m}`
    const label = chartGranularity === 'day' ? `${m}/${day}` : `${String(y).slice(2)}/${m}`
    const prev = bucketMap.get(key) ?? { key, label, acKwh: 0, dcKwh: 0, count: 0 }
    if (r.chargeType === 'DC') prev.dcKwh += kwh
    else prev.acKwh += kwh
    prev.count += 1
    bucketMap.set(key, prev)
  }

  const chartBuckets = Array.from(bucketMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-14)
    .map((b) => ({
      key: b.key,
      label: b.label,
      acKwh: Number(b.acKwh.toFixed(1)),
      dcKwh: Number(b.dcKwh.toFixed(1)),
      totalKwh: Number((b.acKwh + b.dcKwh).toFixed(1)),
      count: b.count,
    }))

  return {
    records,
    totalKwh: Number((acKwh + dcKwh).toFixed(1)),
    sessionCount: records.length,
    totalDurationMin,
    acKwh: Number(acKwh.toFixed(1)),
    dcKwh: Number(dcKwh.toFixed(1)),
    pricedCost: Number(pricedCost.toFixed(2)),
    pricedEnergyKwh: Number(pricedEnergyKwh.toFixed(1)),
    pricedCount,
    avgCostPerKwh:
      pricedCount > 0 && pricedEnergyKwh > 0
        ? Number((pricedCost / pricedEnergyKwh).toFixed(3))
        : null,
    unpricedCount,
    unpricedEnergyKwh: Number(unpricedEnergyKwh.toFixed(1)),
    chartGranularity,
    chartBuckets,
  }
}

export function getDemoChargeById(id: number, locale: DemoLocale = 'zh'): ChargeRecord | null {
  const seed = DEMO_CHARGE_SEEDS.find((s) => s.id === id)
  return seed ? buildChargeRecord(seed, locale) : null
}

export function getDemoChargeSamples(id: number): ChargeSample[] {
  const seed = DEMO_CHARGE_SEEDS.find((s) => s.id === id)
  if (!seed) return []
  const startMs = daysAgo(seed.daysBack, seed.startHour, 10).getTime()
  const totalMs = seed.durationMin * 60_000
  const count = 36
  const samples: ChargeSample[] = []
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1)
    const battery = Math.round(seed.startBattery + (seed.endBattery - seed.startBattery) * t)
    const powerKw =
      seed.chargeType === 'AC'
        ? i === count - 1
          ? 7.2
          : seed.powerKw
        : Number((seed.powerKw * Math.pow(1 - t * 0.68, 1.15)).toFixed(1))
    samples.push({
      time: new Date(startMs + t * totalMs).toISOString(),
      powerKw,
      battery,
    })
  }
  return samples
}

export function getDemoBatteryHealth(carId: number): BatteryHealthSummary {
  const id = resolveDemoCarId(carId)
  const baseRange = id === 1 ? 520 : 540
  const curPct = id === 1 ? 96.4 : 98.2
  const points = Array.from({ length: 10 }).map((_, idx) => {
    const frac = idx / 9
    const healthPct = Number((99.4 - (99.4 - curPct) * frac).toFixed(1))
    const fullRangeKm = Number(((baseRange * healthPct) / 100).toFixed(1))
    return {
      date: daysAgo(Math.round((1 - frac) * 320), 22, 0).toISOString(),
      odometerKm: Math.round((id === 1 ? 4500 : 2000) + frac * (id === 1 ? 23960 : 10940)),
      fullRangeKm,
      healthPct,
      endBattery: 85,
    }
  })

  const latest = points[points.length - 1]
  return {
    healthPct: latest.healthPct,
    currentFullRangeKm: latest.fullRangeKm,
    baselineFullRangeKm: baseRange,
    degradationPct: Number((100 - latest.healthPct).toFixed(1)),
    currentOdometerKm: latest.odometerKm,
    sampleCount: points.length,
    points,
    recentSamples: [...points].reverse().slice(0, 6),
  }
}

export function getDemoAnalytics(
  carId: number,
  range: TimeRange,
  locale: DemoLocale = 'zh'
): AnalyticsResponse {
  const id = resolveDemoCarId(carId)
  const trips = DEMO_TRIP_SEEDS.filter((s) => s.carId === id)
    .map((s) => buildTripFromSeed(localizeTripSeed(s, locale)))
    .filter((t) => inRange(new Date(t.start_date), range))

  const totalDistanceKm = Number(
    trips.reduce((sum, t) => sum + (t.distance ?? 0), 0).toFixed(1)
  )
  const avgWhPerKm = trips.length > 0 ? (id === 1 ? 148 : 134) : null
  const longest =
    trips.length > 0
      ? [...trips].sort((a, b) => (b.distance ?? 0) - (a.distance ?? 0))[0]
      : null
  const mostEff = trips.length > 0 ? trips[0] : null

  return {
    summary: {
      totalDistanceKm,
      tripCount: trips.length,
      avgWhPerKm,
      rangeEfficiencyPct: trips.length > 0 ? (id === 1 ? 94 : 97) : null,
    },
    tempBuckets: [
      { id: 'lt_m10', label: '<-10°', trips: 0, avgWhPerKm: null, rangeEfficiencyPct: null },
      { id: 'm10_0', label: '-10~0°', trips: 2, avgWhPerKm: 186, rangeEfficiencyPct: 79 },
      { id: '0_10', label: '0~10°', trips: 8, avgWhPerKm: 164, rangeEfficiencyPct: 88 },
      { id: '10_20', label: '10~20°', trips: 24, avgWhPerKm: 142, rangeEfficiencyPct: 98 },
      { id: '20_30', label: '20~30°', trips: 19, avgWhPerKm: 149, rangeEfficiencyPct: 95 },
      { id: 'gt30', label: '>30°', trips: 5, avgWhPerKm: 168, rangeEfficiencyPct: 86 },
    ],
    driving: {
      scoredTrips: Math.max(trips.length, 1),
      overall: id === 1 ? 91 : 88,
      acceleration: id === 1 ? 92 : 86,
      braking: 89,
      smoothness: 90,
      efficiency: id === 1 ? 93 : 91,
    },
    highlights: {
      mostEfficient: mostEff
        ? {
            id: mostEff.id,
            distanceKm: mostEff.distance ?? 0,
            durationMin: mostEff.duration_min ?? 0,
            whPerKm: id === 1 ? 132 : 121,
            speedMax: mostEff.speed_max ?? null,
            startAddress: mostEff.start_address || '—',
            endAddress: mostEff.end_address || '—',
          }
        : null,
      longest: longest
        ? {
            id: longest.id,
            distanceKm: longest.distance ?? 0,
            durationMin: longest.duration_min ?? 0,
            whPerKm: id === 1 ? 152 : 138,
            speedMax: longest.speed_max ?? null,
            startAddress: longest.start_address || '—',
            endAddress: longest.end_address || '—',
          }
        : null,
    },
  }
}

export function getDemoRecap(
  carId: number,
  period: string,
  range: TimeRange,
  locale: DemoLocale = 'zh'
): RecapResponse {
  const id = resolveDemoCarId(carId)
  const trips = DEMO_TRIP_SEEDS.filter((s) => s.carId === id)
    .map((s) => buildTripFromSeed(localizeTripSeed(s, locale)))
    .filter((t) => inRange(new Date(t.start_date), range))
  const charges = getDemoCharges(id, range, locale)

  const totalDistanceKm = Number(
    trips.reduce((sum, t) => sum + (t.distance ?? 0), 0).toFixed(1)
  )
  const totalDurationMin = trips.reduce((sum, t) => sum + (t.duration_min ?? 0), 0)
  const cities = new Set<string>()
  const cityCounts = new Map<string, number>()
  for (const t of trips) {
    if (t.start_city) {
      cities.add(t.start_city)
      cityCounts.set(t.start_city, (cityCounts.get(t.start_city) ?? 0) + 1)
    }
    if (t.end_city) {
      cities.add(t.end_city)
      cityCounts.set(t.end_city, (cityCounts.get(t.end_city) ?? 0) + 1)
    }
  }
  let topCity: { name: string; count: number } | null = null
  cityCounts.forEach((count, name) => {
    if (!topCity || count > topCity.count) topCity = { name, count }
  })

  const longest =
    trips.length > 0
      ? [...trips].sort((a, b) => (b.distance ?? 0) - (a.distance ?? 0))[0]
      : null
  const temps = trips
    .map((t) => t.outside_temp_avg)
    .filter((v): v is number => v != null && Number.isFinite(v))

  const acDcSum = charges.acKwh + charges.dcKwh
  const acPct = acDcSum > 0 ? Math.round((charges.acKwh / acDcSum) * 100) : 0
  const dcPct = acDcSum > 0 ? 100 - acPct : 0

  const currentYear = new Date().getUTCFullYear()

  return {
    period,
    availableYears: [currentYear, currentYear - 1],
    driving: {
      totalDistanceKm,
      tripCount: trips.length,
      totalDurationMin,
      cityCount: cities.size,
      avgWhPerKm: trips.length > 0 ? (id === 1 ? 148 : 134) : null,
      minOutsideTemp: temps.length > 0 ? Math.min(...temps) : null,
      maxOutsideTemp: temps.length > 0 ? Math.max(...temps) : null,
      longestTrip: longest
        ? {
            id: longest.id,
            distanceKm: longest.distance ?? 0,
            durationMin: longest.duration_min,
            startDate: new Date(longest.start_date).toISOString(),
            startAddress: longest.start_address,
            endAddress: longest.end_address,
            startCity: longest.start_city ?? null,
            endCity: longest.end_city ?? null,
          }
        : null,
      topCity,
    },
    charging: {
      sessionCount: charges.sessionCount,
      totalKwh: charges.totalKwh,
      acKwh: charges.acKwh,
      dcKwh: charges.dcKwh,
      acPct,
      dcPct,
      pricedCost: charges.pricedCost,
      pricedEnergyKwh: charges.pricedEnergyKwh,
      pricedCount: charges.pricedCount,
      avgCostPerKwh: charges.avgCostPerKwh,
      unpricedCount: charges.unpricedCount,
      unpricedEnergyKwh: charges.unpricedEnergyKwh,
      topPlace:
        charges.sessionCount > 0
          ? {
              name:
                locale === 'en'
                  ? id === 1
                    ? 'Home · Palo Alto'
                    : 'Pier 70 Garage'
                  : id === 1
                    ? '星河湾地库'
                    : '滨海创意园',
              count: Math.max(1, charges.pricedCount),
              totalKwh: charges.pricedEnergyKwh,
              category: 'home',
            }
          : null,
    },
  }
}

export function getDemoUpdates(carId: number, range: TimeRange, limit = 100) {
  const id = resolveDemoCarId(carId)
  const seeds = [
    { id: id * 100 + 4, version: '2026.26.300.12', daysBack: 4, durationMin: 26 },
    { id: id * 100 + 3, version: '2026.20.9', daysBack: 32, durationMin: 22 },
    { id: id * 100 + 2, version: '2026.14.8', daysBack: 74, durationMin: 31 },
    { id: id * 100 + 1, version: '2026.8.7', daysBack: 118, durationMin: 25 },
  ]
  const all = seeds
    .map((s) => {
      const start = daysAgo(s.daysBack, 2, 15)
      const end = new Date(start.getTime() + s.durationMin * 60_000)
      return {
        id: s.id,
        version: s.version,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        durationMin: s.durationMin,
      }
    })
    .filter((item) => inRange(new Date(item.startDate), range))
  return {
    carId: id,
    total: all.length,
    updates: all.slice(0, limit),
  }
}

export function getDemoParking(
  carId: number,
  range: TimeRange,
  limit = 60,
  locale: DemoLocale = 'zh'
) {
  const id = resolveDemoCarId(carId)
  const isEn = locale === 'en'
  const homePlace = isEn
    ? id === 1
      ? 'Home · Palo Alto'
      : 'Pier 70 Garage'
    : id === 1
      ? '星河湾地库'
      : '滨海创意园'
  const homeCoords: [number, number] = isEn
    ? id === 1
      ? [37.4419, -122.143]
      : [37.7586, -122.3837]
    : id === 1
      ? [30.2084, 120.212]
      : [31.2304, 121.4737]
  const mallPlace = isEn ? 'Stanford Shopping Center' : '西湖银泰城地库'
  const mallCoords: [number, number] = isEn ? [37.4436, -122.1714] : [30.2458, 120.1636]

  const rawSeeds = [
    {
      daysBack: 0,
      startHour: 8,
      durationMin: 340,
      asleepMin: 310,
      onlineMin: 30,
      offlineMin: 0,
      startBattery: 81,
      endBattery: 80,
      drainKwh: 0.6,
      sentryActive: false,
      ongoing: true,
      place: homePlace,
      coords: homeCoords,
    },
    {
      daysBack: 1,
      startHour: 20,
      durationMin: 690,
      asleepMin: 655,
      onlineMin: 35,
      offlineMin: 0,
      startBattery: 76,
      endBattery: 75,
      drainKwh: 0.5,
      sentryActive: false,
      ongoing: false,
      place: homePlace,
      coords: homeCoords,
    },
    {
      daysBack: 3,
      startHour: 13,
      durationMin: 185,
      asleepMin: 15,
      onlineMin: 170,
      offlineMin: 0,
      startBattery: 68,
      endBattery: 65,
      drainKwh: 2.1,
      sentryActive: true,
      ongoing: false,
      place: mallPlace,
      coords: mallCoords,
    },
    {
      daysBack: 7,
      startHour: 21,
      durationMin: 740,
      asleepMin: 700,
      onlineMin: 30,
      offlineMin: 10,
      startBattery: 84,
      endBattery: 83,
      drainKwh: 0.6,
      sentryActive: false,
      ongoing: false,
      place: homePlace,
      coords: homeCoords,
    },
  ]

  const sessions = rawSeeds
    .map((s) => {
      const start = daysAgo(s.daysBack, s.startHour, 10)
      const end = s.ongoing ? null : new Date(start.getTime() + s.durationMin * 60_000)
      return {
        startDate: start.toISOString(),
        endDate: end ? end.toISOString() : null,
        ongoing: s.ongoing,
        durationMin: s.durationMin,
        asleepMin: s.asleepMin,
        onlineMin: s.onlineMin,
        offlineMin: s.offlineMin,
        sleepRatioPct: Number(((s.asleepMin / s.durationMin) * 100).toFixed(1)),
        startBattery: s.startBattery,
        endBattery: s.endBattery,
        drainPct: Math.max(0, s.startBattery - s.endBattery),
        drainKwh: s.drainKwh,
        sentryActive: s.sentryActive,
        place: s.place,
        latitude: s.coords[0],
        longitude: s.coords[1],
      }
    })
    .filter((s) => inRange(new Date(s.startDate), range))
    .slice(0, limit)

  const totalParkedMin = sessions.reduce((acc, s) => acc + s.durationMin, 0)
  const totalAsleepMin = sessions.reduce((acc, s) => acc + s.asleepMin, 0)
  const totalOnlineMin = sessions.reduce((acc, s) => acc + s.onlineMin, 0)
  const totalOfflineMin = sessions.reduce((acc, s) => acc + s.offlineMin, 0)
  const totalDrainKwh = Number(sessions.reduce((acc, s) => acc + (s.drainKwh ?? 0), 0).toFixed(2))
  const sentrySessions = sessions.filter((s) => s.sentryActive).length

  const stateTimeline = sessions.flatMap((s) => {
    const startMs = new Date(s.startDate).getTime()
    const onlineEnd = new Date(startMs + s.onlineMin * 60_000)
    const items = [
      {
        state: 'asleep',
        startDate: onlineEnd.toISOString(),
        endDate: s.endDate,
        durationMin: s.asleepMin,
      },
      {
        state: 'online',
        startDate: s.startDate,
        endDate: onlineEnd.toISOString(),
        durationMin: s.onlineMin,
      },
    ]
    return items.filter((i) => i.durationMin > 0)
  })

  return {
    carId: id,
    coordSystem: 'wgs84' as const,
    summary: {
      sessionCount: sessions.length,
      totalParkedMin,
      totalAsleepMin,
      totalOnlineMin,
      totalOfflineMin,
      sleepRatioPct:
        totalParkedMin > 0 ? Number(((totalAsleepMin / totalParkedMin) * 100).toFixed(1)) : 0,
      totalDrainKwh,
      sentrySessions,
    },
    sessions,
    stateTimeline,
  }
}

export function getDemoDaily(
  carId: number,
  range: TimeRange,
  order: 'asc' | 'desc' = 'desc',
  locale: DemoLocale = 'zh'
) {
  const id = resolveDemoCarId(carId)
  const trips = DEMO_TRIP_SEEDS.filter((s) => s.carId === id)
    .map((s) => buildTripFromSeed(localizeTripSeed(s, locale)))
    .filter((t) => inRange(new Date(t.start_date), range))
  const charges = getDemoCharges(id, range, locale)

  type DayAcc = {
    date: string
    tripCount: number
    distanceKm: number
    drivingDurationMin: number
    drivingEnergyKwh: number
    avgWhPerKm: number | null
    chargeCount: number
    chargeAddedKwh: number
    chargeUsedKwh: number
    chargeCost: number
    pricedChargeCount: number
    unpricedChargeCount: number
  }
  const byDay = new Map<string, DayAcc>()
  const ensure = (dateKey: string): DayAcc => {
    let cur = byDay.get(dateKey)
    if (!cur) {
      cur = {
        date: dateKey,
        tripCount: 0,
        distanceKm: 0,
        drivingDurationMin: 0,
        drivingEnergyKwh: 0,
        avgWhPerKm: null,
        chargeCount: 0,
        chargeAddedKwh: 0,
        chargeUsedKwh: 0,
        chargeCost: 0,
        pricedChargeCount: 0,
        unpricedChargeCount: 0,
      }
      byDay.set(dateKey, cur)
    }
    return cur
  }
  const toDayKey = (d: Date) => {
    const shifted = new Date(d.getTime() + 8 * 60 * 60 * 1000)
    const y = shifted.getUTCFullYear()
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
    const day = String(shifted.getUTCDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  for (const t of trips) {
    const row = ensure(toDayKey(new Date(t.start_date)))
    row.tripCount += 1
    row.distanceKm = Number((row.distanceKm + (t.distance ?? 0)).toFixed(1))
    row.drivingDurationMin += t.duration_min ?? 0
    row.drivingEnergyKwh = Number((row.drivingEnergyKwh + (t.energy_kwh ?? 0)).toFixed(2))
  }
  for (const c of charges.records) {
    const row = ensure(toDayKey(new Date(c.startDate)))
    row.chargeCount += 1
    row.chargeAddedKwh = Number((row.chargeAddedKwh + (c.energyKwh ?? 0)).toFixed(2))
    row.chargeUsedKwh = Number(
      (row.chargeUsedKwh + (c.energyUsedKwh ?? c.energyKwh ?? 0)).toFixed(2)
    )
    if (c.cost != null && c.costSource != null) {
      row.chargeCost = Number((row.chargeCost + c.cost).toFixed(2))
      row.pricedChargeCount += 1
    } else {
      row.unpricedChargeCount += 1
    }
  }

  const days = Array.from(byDay.values())
    .map((d) => ({
      ...d,
      avgWhPerKm:
        d.distanceKm > 0.5 && d.drivingEnergyKwh > 0
          ? Math.round((d.drivingEnergyKwh * 1000) / d.distanceKm)
          : null,
    }))
    .sort((a, b) => (order === 'asc' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)))

  const totals = days.reduce(
    (acc, d) => {
      acc.tripCount += d.tripCount
      acc.distanceKm = Number((acc.distanceKm + d.distanceKm).toFixed(1))
      acc.drivingDurationMin += d.drivingDurationMin
      acc.drivingEnergyKwh = Number((acc.drivingEnergyKwh + d.drivingEnergyKwh).toFixed(2))
      acc.chargeCount += d.chargeCount
      acc.chargeAddedKwh = Number((acc.chargeAddedKwh + d.chargeAddedKwh).toFixed(2))
      acc.chargeUsedKwh = Number((acc.chargeUsedKwh + d.chargeUsedKwh).toFixed(2))
      acc.chargeCost = Number((acc.chargeCost + d.chargeCost).toFixed(2))
      acc.pricedChargeCount += d.pricedChargeCount
      acc.unpricedChargeCount += d.unpricedChargeCount
      return acc
    },
    {
      tripCount: 0,
      distanceKm: 0,
      drivingDurationMin: 0,
      drivingEnergyKwh: 0,
      avgWhPerKm: null as number | null,
      chargeCount: 0,
      chargeAddedKwh: 0,
      chargeUsedKwh: 0,
      chargeCost: 0,
      pricedChargeCount: 0,
      unpricedChargeCount: 0,
    }
  )
  totals.avgWhPerKm =
    totals.distanceKm > 0.5 && totals.drivingEnergyKwh > 0
      ? Math.round((totals.drivingEnergyKwh * 1000) / totals.distanceKm)
      : null

  return {
    carId: id,
    dayCount: days.length,
    totals,
    days,
  }
}
