const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000

const KNOWN_PRESETS = new Set([
  'today',
  'yesterday',
  '7d',
  '30d',
  '3m',
  'month',
  'lastMonth',
  'year',
  'all',
  'custom',
])

interface CacheEntry<V> {
  value: V
  expiresAt: number
}

export interface CacheResult<V> {
  value: V
  hit: boolean
}

export class TtlLruCache<V = unknown> {
  private readonly store = new Map<string, CacheEntry<V>>()
  private readonly inflight = new Map<string, Promise<V>>()
  private generation = 0

  constructor(private readonly maxEntries: number) {}

  get(key: string): CacheResult<V> | null {
    const entry = this.store.get(key)
    if (!entry) return null
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key)
      return null
    }
    this.store.delete(key)
    this.store.set(key, entry)
    return { value: entry.value, hit: true }
  }

  set(key: string, value: V, ttlMs: number): void {
    if (ttlMs <= 0) return
    if (this.store.has(key)) {
      this.store.delete(key)
    }
    this.store.set(key, { value, expiresAt: Date.now() + ttlMs })
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value
      if (oldest === undefined) break
      this.store.delete(oldest)
    }
  }

  async getOrLoad(
    key: string,
    ttlMs: number,
    loader: () => Promise<V>,
    options?: {
      shouldCache?: (value: V) => boolean
      forceRefresh?: boolean
    }
  ): Promise<CacheResult<V>> {
    const forceRefresh = Boolean(options?.forceRefresh)
    if (!forceRefresh) {
      const cached = this.get(key)
      if (cached) return cached
      const pending = this.inflight.get(key)
      if (pending) {
        return { value: await pending, hit: true }
      }
    }

    const gen = this.generation
    const promise = loader()
      .then((value) => {
        // 若执行期间发生过 clear()，丢弃回填避免旧数据重新污染缓存
        if (gen === this.generation && (!options?.shouldCache || options.shouldCache(value))) {
          this.set(key, value, ttlMs)
        }
        return value
      })
      .finally(() => {
        if (this.inflight.get(key) === promise) {
          this.inflight.delete(key)
        }
      })

    if (!forceRefresh) {
      this.inflight.set(key, promise)
    }

    return { value: await promise, hit: false }
  }

  clear(): void {
    this.generation += 1
    this.store.clear()
    this.inflight.clear()
  }
}

interface ServerCacheRegistry {
  version: TtlLruCache<string>
  vehicles: TtlLruCache<unknown>
  status: TtlLruCache<unknown>
  query: TtlLruCache<unknown>
  detail: TtlLruCache<unknown>
}

const globalForCache = globalThis as typeof globalThis & {
  __matedriveServerCache?: ServerCacheRegistry
}

const registry: ServerCacheRegistry =
  globalForCache.__matedriveServerCache ??
  (globalForCache.__matedriveServerCache = {
    version: new TtlLruCache<string>(32),
    vehicles: new TtlLruCache<unknown>(8),
    status: new TtlLruCache<unknown>(32),
    query: new TtlLruCache<unknown>(200),
    detail: new TtlLruCache<unknown>(80),
  })

export const CACHE_TTL = {
  VERSION_MS: 20 * 1000,
  VEHICLES_MS: 5 * 60 * 1000,
  STATUS_MS: 3 * 1000,
  QUERY_MS: 30 * 60 * 1000,
  IMMUTABLE_DETAIL_MS: 24 * 60 * 60 * 1000,
} as const

export const serverCaches = registry

export function shouldBypassCache(request: Request): boolean {
  const value = new URL(request.url).searchParams.get('refresh')
  return value === '1' || value === 'true'
}

export function parsePositiveInt32(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,10}$/.test(raw.trim())) return null
  const num = Number(raw.trim())
  if (!Number.isInteger(num) || num <= 0 || num > 2147483647) return null
  return num
}

export function shanghaiDayKey(date = new Date()): string {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS)
  const y = shifted.getUTCFullYear()
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const d = String(shifted.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function rangeCacheKey(preset: string, from?: string | null, to?: string | null): string {
  const normalized = KNOWN_PRESETS.has(preset) ? preset : 'today'
  if (normalized === 'all') return 'all'
  if (normalized === 'custom') {
    const safeFrom = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : ''
    const safeTo = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : ''
    return `custom:${safeFrom}:${safeTo}`
  }
  return `${normalized}:${shanghaiDayKey()}`
}
