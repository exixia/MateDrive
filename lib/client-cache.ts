'use client'

import { withBasePath } from './base-path'
import { clearHomeSnapshots } from './home-snapshot'

interface SwrEntry<T> {
  data: T
  updatedAt: number
}

const MAX_CLIENT_ENTRIES = 80
const swrStore = new Map<string, SwrEntry<unknown>>()

export function getClientCache<T>(key: string): { data: T; ageMs: number } | null {
  const entry = swrStore.get(key)
  if (!entry) return null
  return { data: entry.data as T, ageMs: Date.now() - entry.updatedAt }
}

export function invalidateClientCachePrefix(prefix: string): void {
  for (const key of Array.from(swrStore.keys())) {
    if (key.startsWith(prefix)) {
      swrStore.delete(key)
    }
  }
}

export function setClientCache<T>(key: string, data: T): void {
  if (swrStore.has(key)) swrStore.delete(key)
  swrStore.set(key, { data, updatedAt: Date.now() })
  while (swrStore.size > MAX_CLIENT_ENTRIES) {
    const oldest = swrStore.keys().next().value
    if (oldest === undefined) break
    swrStore.delete(oldest)
  }
}

interface SharedVehiclesState<T> {
  data: T[] | null
  expiresAt: number
  inflight: Promise<T[]> | null
}

const VEHICLES_CLIENT_TTL_MS = 5 * 60 * 1000
const vehiclesState: SharedVehiclesState<unknown> = {
  data: null,
  expiresAt: 0,
  inflight: null,
}

export async function fetchSharedVehicles<T>(): Promise<T[]> {
  if (vehiclesState.data && vehiclesState.expiresAt > Date.now()) {
    return vehiclesState.data as T[]
  }
  if (vehiclesState.inflight) {
    return vehiclesState.inflight as Promise<T[]>
  }
  const promise = fetch(withBasePath('/api/vehicles'))
    .then((response) => {
      if (!response.ok) throw new Error('Failed to load vehicles')
      return response.json()
    })
    .then((data: unknown) => {
      const list = Array.isArray(data) ? data : []
      vehiclesState.data = list
      vehiclesState.expiresAt = Date.now() + VEHICLES_CLIENT_TTL_MS
      return list as T[]
    })
    .finally(() => {
      if (vehiclesState.inflight === promise) {
        vehiclesState.inflight = null
      }
    })
  vehiclesState.inflight = promise
  return promise
}

export function clearClientCaches(): void {
  swrStore.clear()
  vehiclesState.data = null
  vehiclesState.expiresAt = 0
  vehiclesState.inflight = null
  clearHomeSnapshots()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('matedrive-cache-cleared'))
  }
}
