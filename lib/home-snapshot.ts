'use client'

import type { VehicleStatus } from './vehicle-data'

const VEHICLES_SNAPSHOT_KEY = 'matedrive_vehicles_snapshot_v1'
const STATUS_SNAPSHOT_PREFIX = 'matedrive_status_snapshot_v1:'

interface StoredSnapshot<T> {
  data: T
  savedAt: number
  locale?: string
}

export function readVehiclesSnapshot<T>(): T[] | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(VEHICLES_SNAPSHOT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSnapshot<T[]>
    if (!parsed || !Array.isArray(parsed.data) || parsed.data.length === 0) return null
    return parsed.data
  } catch {
    return null
  }
}

export function writeVehiclesSnapshot<T>(cars: T[]): void {
  if (typeof window === 'undefined' || !Array.isArray(cars) || cars.length === 0) return
  try {
    const payload: StoredSnapshot<T[]> = { data: cars, savedAt: Date.now() }
    window.localStorage.setItem(VEHICLES_SNAPSHOT_KEY, JSON.stringify(payload))
  } catch {
    // 忽略无痕模式或配额限制
  }
}

export function readStatusSnapshot(carId: number | null, locale?: string): VehicleStatus | null {
  if (typeof window === 'undefined' || carId == null) return null
  try {
    const raw = window.localStorage.getItem(`${STATUS_SNAPSHOT_PREFIX}${carId}`)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSnapshot<VehicleStatus>
    if (!parsed || !parsed.data || typeof parsed.data !== 'object') return null
    if (locale && parsed.locale && parsed.locale !== locale) return null
    return parsed.data
  } catch {
    return null
  }
}

export function writeStatusSnapshot(
  carId: number | null,
  status: VehicleStatus,
  locale?: string
): void {
  if (typeof window === 'undefined' || carId == null) return
  try {
    const payload: StoredSnapshot<VehicleStatus> = {
      data: status,
      savedAt: Date.now(),
      ...(locale ? { locale } : {}),
    }
    window.localStorage.setItem(`${STATUS_SNAPSHOT_PREFIX}${carId}`, JSON.stringify(payload))
  } catch {
    // 忽略无痕模式或配额限制
  }
}

export function clearHomeSnapshots(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(VEHICLES_SNAPSHOT_KEY)
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i)
      if (key && key.startsWith(STATUS_SNAPSHOT_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // 忽略存储清理异常
  }
}
