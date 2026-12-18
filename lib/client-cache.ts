'use client'

import { withBasePath } from './base-path'
import { clearHomeSnapshots } from './home-snapshot'

interface SwrEntry<T> {
  data: T
  updatedAt: number
}

const MAX_CLIENT_ENTRIES = 80
const swrStore = new Map<string, SwrEntry<unknown>>()
let cacheEpoch = 0

export function getClientCacheEpoch(): number {
  return cacheEpoch
}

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

export function setClientCache<T>(key: string, data: T, expectedEpoch?: number): void {
  if (expectedEpoch !== undefined && expectedEpoch !== cacheEpoch) return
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

const VEHICLES_FETCH_TIMEOUT_MS = 6_000

export async function fetchSharedVehicles<T>(options?: {
  force?: boolean
  timeoutMs?: number
}): Promise<T[]> {
  const force = Boolean(options?.force)
  const timeoutMs = options?.timeoutMs ?? VEHICLES_FETCH_TIMEOUT_MS
  if (!force && vehiclesState.data && vehiclesState.expiresAt > Date.now()) {
    return vehiclesState.data as T[]
  }
  if (!force && vehiclesState.inflight) {
    return vehiclesState.inflight as Promise<T[]>
  }
  const reqEpoch = cacheEpoch
  const controller = new AbortController()
  const timer = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null
  const promise = fetch(withBasePath('/api/vehicles'), {
    cache: 'no-store',
    signal: controller.signal,
  })
    .then((response) => {
      if (!response.ok) throw new Error('Failed to load vehicles')
      return response.json()
    })
    .then((data: unknown) => {
      const list = Array.isArray(data) ? data : []
      if (reqEpoch === cacheEpoch) {
        vehiclesState.data = list
        vehiclesState.expiresAt = Date.now() + VEHICLES_CLIENT_TTL_MS
      }
      return list as T[]
    })
    .finally(() => {
      if (timer) clearTimeout(timer)
      if (vehiclesState.inflight === promise) {
        vehiclesState.inflight = null
      }
    })
  vehiclesState.inflight = promise
  return promise
}

export function clearClientCaches(): void {
  cacheEpoch += 1
  swrStore.clear()
  vehiclesState.data = null
  vehiclesState.expiresAt = 0
  vehiclesState.inflight = null
  clearHomeSnapshots()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('matedrive-cache-cleared'))
  }
}
